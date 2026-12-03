package store

import (
	"context"
	"database/sql"
	_ "embed"
	"fmt"
	"strings"
)

//go:embed migrations/sqlite/00002_create_bbca_financials.sql
var bbcaFinancialSchema string

//go:embed migrations/sqlite/00003_create_financial_fact_sources.sql
var bbcaFinancialFactSourcesSchema string

//go:embed migrations/sqlite/00004_version_financial_review.sql
var bbcaFinancialReviewSchema string

//go:embed migrations/sqlite/00005_financial_issuer.sql
var financialIssuerSchema string

//go:embed migrations/sqlite/00006_verified_financial_documents.sql
var verifiedFinancialDocumentsSchema string

//go:embed migrations/sqlite/00001_create_examples.sql
var exampleSchema string

func EnsureExampleSchema(ctx context.Context, db *sql.DB) error {
	up := strings.SplitN(exampleSchema, "-- +goose Down", 2)[0]
	_, err := db.ExecContext(ctx, strings.Replace(up, "CREATE TABLE examples", "CREATE TABLE IF NOT EXISTS examples", 1))
	return err
}

// EnsureFinancialSchema installs the financial statement tables. The migration is
// idempotent so both the importer and API can start against a fresh SQLite DB.
func EnsureFinancialSchema(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, migration := range []string{bbcaFinancialSchema, bbcaFinancialFactSourcesSchema, bbcaFinancialReviewSchema, financialIssuerSchema, verifiedFinancialDocumentsSchema} {
		up := strings.SplitN(migration, "-- +goose Down", 2)[0]
		if _, err := tx.ExecContext(ctx, up); err != nil {
			return fmt.Errorf("ensure financial schema: %w", err)
		}
	}
	return tx.Commit()
}
