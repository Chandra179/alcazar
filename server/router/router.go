package router

import (
	"fmt"
	"net/http"
	"runtime/debug"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/Chandra179/alcazar/server/middleware"
)

// New builds the middleware chain and mounts the configured handlers.
func (d *dependencies) New() *gin.Engine {
	r := gin.New()

	middlewareChain := []gin.HandlerFunc{middleware.RequestID}
	var metrics *requestMetrics
	if d.metricsToken != "" {
		metrics = &requestMetrics{totals: make(map[requestLabels]requestTotals)}
		middlewareChain = append(middlewareChain, metrics.record)
	}
	if d.requestLog != nil {
		middlewareChain = append(middlewareChain, d.requestLog)
	}
	middlewareChain = append(middlewareChain, gin.CustomRecoveryWithWriter(nil, func(c *gin.Context, err any) {
		c.Set(recoveredPanic, true)
		path := c.FullPath()
		if path == "" {
			path = "<unmatched>"
		}
		fields := []zap.Field{
			zap.String("panic_type", fmt.Sprintf("%T", err)),
			zap.String("stack", string(debug.Stack())),
			zap.String("method", c.Request.Method),
			zap.String("path", path),
		}
		if requestID := middleware.GetRequestID(c.Request.Context()); requestID != "" {
			fields = append(fields, zap.String("request_id", requestID))
		}
		d.logger.Error("panic recovered", fields...)
		c.AbortWithStatus(http.StatusInternalServerError)
	}))
	if d.requestBodyLimit != nil {
		middlewareChain = append(middlewareChain, d.requestBodyLimit)
	}
	r.Use(middlewareChain...)

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})
	if metrics != nil {
		r.GET("/metrics", metrics.serve(d.metricsToken))
	}
	if d.readiness != nil {
		r.GET("/ready", d.readiness)
	}
	if d.example != nil {
		r.POST("/example", d.example)
	}
	bbca := r.Group("/api/v1/companies/BBCA")
	if d.financialCoverage != nil {
		bbca.GET("/coverage", d.financialCoverage)
	}
	if d.financialPeriods != nil {
		bbca.GET("/periods", d.financialPeriods)
	}
	if d.financialFacts != nil {
		bbca.GET("/facts", d.financialFacts)
	}
	if d.financialMetrics != nil {
		bbca.GET("/metrics", d.financialMetrics)
	}
	if d.financialPrompts != nil {
		bbca.GET("/prompts", d.financialPrompts)
	}

	return r
}
