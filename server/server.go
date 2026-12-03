package server

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/Chandra179/alcazar/server/config"
	"github.com/Chandra179/alcazar/server/internal/example"
	"github.com/Chandra179/alcazar/server/internal/financials"
	"github.com/Chandra179/alcazar/server/logger"
	"github.com/Chandra179/alcazar/server/middleware"
	"github.com/Chandra179/alcazar/server/router"
	"github.com/Chandra179/alcazar/server/store"
)

// RunHttpServer starts the configured HTTP server and blocks until it receives
// a termination signal or the server fails.
func RunHttpServer() {
	if err := runHTTPServer(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func runHTTPServer() error {
	appEnvironment := strings.ToLower(strings.TrimSpace(os.Getenv("APP_ENVIRONMENT")))
	if appEnvironment == "" {
		appEnvironment = "dev"
	}

	configPath := filepath.Join("server", "config", "config_"+appEnvironment+".yaml")
	cfg, err := config.Load(configPath)
	if err != nil {
		return fmt.Errorf("load config %q: %w", configPath, err)
	}

	log, err := logger.NewLogger(
		appEnvironment,
		cfg.Logger.Level,
		cfg.Logger.SamplingInitial,
		cfg.Logger.SamplingThereafter,
	)
	if err != nil {
		return fmt.Errorf("create logger: %w", err)
	}
	defer func() { _ = log.Sync() }()

	db, err := store.NewSQLite(context.Background(), cfg.SQLite.DSN)
	if err != nil {
		return err
	}
	defer func() { _ = db.Close() }()
	if err := store.EnsureFinancialSchema(context.Background(), db); err != nil {
		return fmt.Errorf("initialize BBCA financial data: %w", err)
	}

	dev := appEnvironment == "dev"
	var sample gin.HandlerFunc
	if dev {
		if err := store.EnsureExampleSchema(context.Background(), db); err != nil {
			return fmt.Errorf("initialize dev example: %w", err)
		}
		sample = example.NewDependencies(&example.DependenciesConfig{Logger: log, DB: db}).HandleExample
	}
	var issuer string
	err = db.QueryRow("SELECT ticker FROM financial_issuer WHERE singleton = 1").Scan(&issuer)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if issuer != "" && issuer != "BBCA" {
		return fmt.Errorf("BBCA API cannot serve the %s database", issuer)
	}
	if dev && issuer == "" {
		var hasDocuments bool
		if err := db.QueryRow("SELECT EXISTS (SELECT 1 FROM financial_documents)").Scan(&hasDocuments); err != nil {
			return err
		}
		if hasDocuments {
			return fmt.Errorf("verify and bind the financial database to BBCA before serving it")
		}
	}

	financialDeps := financials.NewDependencies(&financials.DependenciesConfig{DB: db})
	middlewareDeps := middleware.NewDependencies(log)

	engine := router.NewDependencies(&router.DependenciesConfig{
		Logger:            log,
		RequestLog:        middlewareDeps.RequestLog(cfg.Middleware.RequestLog),
		RequestBodyLimit:  middleware.RequestBodyLimit(cfg.HTTP.MaxBodySizeInBytes),
		Readiness:         readinessHandler(db, dev),
		Example:           sample,
		FinancialCoverage: requireFinancialData(db, dev, financialDeps.HandleCoverage),
		FinancialPeriods:  requireFinancialData(db, dev, financialDeps.HandlePeriods),
		FinancialFacts:    requireFinancialData(db, dev, financialDeps.HandleFacts),
		FinancialMetrics:  requireFinancialData(db, dev, financialDeps.HandleMetrics),
	}).New()

	httpServer := &http.Server{
		Addr:         listenAddress(cfg.HTTP.Port),
		Handler:      engine,
		ReadTimeout:  seconds(cfg.HTTP.ReadTimeoutInSec),
		WriteTimeout: seconds(cfg.HTTP.WriteTimeoutInSec),
		IdleTimeout:  seconds(cfg.HTTP.IdleTimeoutInSec),
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	serverErr := make(chan error, 1)
	go func() {
		serverErr <- httpServer.ListenAndServe()
	}()

	select {
	case err := <-serverErr:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return fmt.Errorf("serve HTTP: %w", err)
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(
			context.Background(),
			seconds(cfg.HTTP.ShutdownTimeoutInSec),
		)
		defer cancel()

		if err := httpServer.Shutdown(shutdownCtx); err != nil {
			return fmt.Errorf("shutdown HTTP server: %w", err)
		}
		return nil
	}
}

func financialReady(ctx context.Context, db *sql.DB, dev bool) bool {
	if dev {
		return db.PingContext(ctx) == nil
	}
	var ready bool
	err := db.QueryRowContext(ctx, `SELECT
		EXISTS (SELECT 1 FROM financial_issuer WHERE ticker = 'BBCA')
		AND EXISTS (SELECT 1 FROM fundamental_entities)
		AND EXISTS (SELECT 1 FROM financial_facts WHERE status = 'approved')`).Scan(&ready)
	return err == nil && ready
}

func requireFinancialData(db *sql.DB, dev bool, handler gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
		ready := financialReady(ctx, db, dev)
		cancel()
		if !ready {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "financial data is not ready"})
			return
		}
		handler(c)
	}
}

func readinessHandler(db *sql.DB, dev bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
		defer cancel()
		if !financialReady(ctx, db, dev) {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "not_ready"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "ready"})
	}
}

func listenAddress(port string) string {
	port = strings.TrimSpace(port)
	if strings.Contains(port, ":") {
		return port
	}
	return ":" + port
}

func seconds(value int) time.Duration {
	return time.Duration(value) * time.Second
}
