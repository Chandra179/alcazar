package financials

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
)

type readTransactionKey struct{}

// WithReadTransaction lets HTTP queries use the same SQLite snapshot as readiness.
func WithReadTransaction(ctx context.Context, tx *sql.Tx) context.Context {
	return context.WithValue(ctx, readTransactionKey{}, tx)
}

func readTransaction(ctx context.Context) *sql.Tx {
	tx, _ := ctx.Value(readTransactionKey{}).(*sql.Tx)
	return tx
}

func (d *dependencies) HandleCoverage(c *gin.Context) {
	ctx := c.Request.Context()
	read := func() (Coverage, error) {
		if tx := readTransaction(ctx); tx != nil {
			return getCoverage(ctx, tx)
		}
		return GetCoverage(ctx, d.db)
	}
	coverage, err := read()
	if err != nil {
		financialError(c, err)
		return
	}
	c.JSON(http.StatusOK, coverage)
}

func (d *dependencies) HandlePeriods(c *gin.Context) {
	ctx := c.Request.Context()
	var query coverageQuery = d.db
	if tx := readTransaction(ctx); tx != nil {
		query = tx
	}
	periods, err := ListPeriods(ctx, query)
	if err != nil {
		financialError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"periods": periods})
}

func (d *dependencies) HandleFacts(c *gin.Context) {
	period, ok := requestedPeriod(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	var query coverageQuery = d.db
	if tx := readTransaction(ctx); tx != nil {
		query = tx
	}
	facts, err := listApprovedFacts(ctx, query, period)
	if err != nil {
		financialError(c, err)
		return
	}
	type publicFact struct {
		ID              string `json:"id"`
		DocumentID      string `json:"document_id"`
		DocumentPath    string `json:"document_path"`
		SourceURL       string `json:"source_url,omitempty"`
		PageNumber      int    `json:"page_number"`
		SourceLocator   string `json:"source_locator,omitempty"`
		Period          string `json:"period"`
		PeriodStart     string `json:"period_start,omitempty"`
		PeriodEnd       string `json:"period_end"`
		PeriodType      string `json:"period_type"`
		CanonicalKey    string `json:"canonical_key"`
		NormalizedValue string `json:"normalized_value"`
		Currency        string `json:"currency,omitempty"`
		Unit            string `json:"unit"`
		ReportingBasis  string `json:"reporting_basis"`
		AuditedStatus   string `json:"audited_status"`
		Status          string `json:"status"`
	}
	result := make([]publicFact, 0, len(facts))
	for _, fact := range facts {
		result = append(result, publicFact{
			ID: fact.ID, DocumentID: fact.DocumentID, DocumentPath: fact.DocumentPath,
			SourceURL: fact.SourceURL, PageNumber: fact.PageNumber, SourceLocator: fact.SourceLocator,
			Period: fact.Period, PeriodStart: fact.PeriodStart, PeriodEnd: fact.PeriodEnd, PeriodType: fact.PeriodType,
			CanonicalKey: fact.CanonicalKey, NormalizedValue: fact.NormalizedValue, Currency: fact.Currency, Unit: fact.Unit,
			ReportingBasis: fact.ReportingBasis, AuditedStatus: fact.AuditedStatus, Status: fact.Status,
		})
	}
	c.JSON(http.StatusOK, gin.H{"period": period, "facts": result})
}

func (d *dependencies) HandleMetrics(c *gin.Context) {
	period, ok := requestedPeriod(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	read := func() ([]Metric, error) {
		if tx := readTransaction(ctx); tx != nil {
			return calculateMetrics(ctx, tx, period, "")
		}
		return CalculateMetrics(ctx, d.db, period)
	}
	metrics, err := read()
	if err != nil {
		financialError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"period": period, "metrics": metrics})
}

func (d *dependencies) HandlePrompts(c *gin.Context) {
	period, ok := requestedPeriod(c)
	if !ok {
		return
	}
	prompts, err := ListReviewPrompts(c.Request.Context(), d.db, period)
	if err != nil {
		financialError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"period": period, "prompts": prompts})
}

func requestedPeriod(c *gin.Context) (string, bool) {
	period := c.Query("period")
	if _, _, kind := periodBounds(period); kind == "unknown" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "period must be YYYY or YYYY-MM"})
		return "", false
	}
	return period, true
}

func financialError(c *gin.Context, err error) {
	_ = c.Error(fmt.Errorf("BBCA financial API: %w", err))
	c.JSON(http.StatusInternalServerError, gin.H{"error": "internal error"})
}
