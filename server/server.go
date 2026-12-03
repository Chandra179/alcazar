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
	expected := financialCatalog{}
	if !dev {
		gin.SetMode(gin.ReleaseMode)
		path := strings.TrimSpace(os.Getenv("BBCA_CATALOG"))
		if path == "" {
			path = "fundamental-analysis.yaml"
		}
		entries, hash, err := financials.LoadCatalog(path)
		if err != nil {
			return fmt.Errorf("load production financial catalog: %w", err)
		}
		expected = financialCatalog{hash, len(entries)}
	}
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
		MetricsToken:      strings.TrimSpace(os.Getenv("ALCAZAR_METRICS_TOKEN")),
		RequestLog:        middlewareDeps.RequestLog(cfg.Middleware.RequestLog),
		RequestBodyLimit:  middleware.RequestBodyLimit(cfg.HTTP.MaxBodySizeInBytes),
		Readiness:         readinessHandler(db, dev, expected),
		Example:           sample,
		FinancialCoverage: requireFinancialData(db, dev, expected, financialDeps.HandleCoverage),
		FinancialPeriods:  requireFinancialData(db, dev, expected, financialDeps.HandlePeriods),
		FinancialFacts:    requireFinancialData(db, dev, expected, financialDeps.HandleFacts),
		FinancialMetrics:  requireFinancialData(db, dev, expected, financialDeps.HandleMetrics),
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

type financialCatalog struct {
	hash    string
	entries int
}

type financialReadinessQuery interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func financialReady(ctx context.Context, db financialReadinessQuery, expected financialCatalog) bool {
	if expected.entries <= 0 || expected.hash == "" {
		return false
	}
	var ready bool
	err := db.QueryRowContext(ctx, `SELECT
		EXISTS (SELECT 1 FROM financial_issuer WHERE ticker = 'BBCA')
		AND (SELECT count(*) FROM fundamental_entities WHERE catalog_hash = ?) = ?
		AND NOT EXISTS (SELECT 1 FROM fundamental_entities WHERE catalog_hash <> ?)
		AND NOT EXISTS (
			SELECT 1 FROM financial_facts f WHERE f.status = 'approved' AND NOT EXISTS (
				SELECT 1 FROM verified_financial_documents v WHERE v.document_id = f.document_id
			)
		)
		AND EXISTS (
			SELECT period FROM financial_facts WHERE status = 'approved'
			AND period = (SELECT max(period) FROM financial_facts WHERE status = 'approved'
				AND length(period) = 4 AND reporting_basis = 'consolidated' AND audited_status = 'audited')
			AND reporting_basis = 'consolidated' AND audited_status = 'audited'
			AND currency = 'IDR' AND canonical_key IN ('total_assets','common_shareholders_equity','net_income_available_to_common_shareholders')
			AND normalized_value <> '' GROUP BY period HAVING count(DISTINCT canonical_key) = 3
		)`, expected.hash, expected.entries, expected.hash).Scan(&ready)
	return err == nil && ready
}

func requireFinancialData(db *sql.DB, dev bool, expected financialCatalog, handler gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		defer cancel()
		tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
		if err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "financial data is not ready"})
			return
		}
		defer tx.Rollback()
		if !dev && !financialReady(ctx, tx, expected) {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": "financial data is not ready"})
			return
		}
		c.Request = c.Request.WithContext(financials.WithReadTransaction(ctx, tx))
		handler(c)
	}
}

func readinessHandler(db *sql.DB, dev bool, expected financialCatalog) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), time.Second)
		defer cancel()
		if dev && db.PingContext(ctx) == nil || !dev && financialReady(ctx, db, expected) {
			c.JSON(http.StatusOK, gin.H{"status": "ready"})
			return
		}
		c.JSON(http.StatusServiceUnavailable, gin.H{"status": "not_ready"})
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
