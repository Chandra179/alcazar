package store

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
)

var validTicker = regexp.MustCompile(`^[A-Z0-9]{1,12}$`)

// BindFinancialIssuer binds an empty or explicitly verified legacy database.
func BindFinancialIssuer(ctx context.Context, db *sql.DB, ticker string, adoptLegacy bool) error {
	if !validTicker.MatchString(ticker) {
		return fmt.Errorf("invalid financial issuer %q", ticker)
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var current string
	err = tx.QueryRowContext(ctx, "SELECT ticker FROM financial_issuer WHERE singleton = 1").Scan(&current)
	if err == sql.ErrNoRows {
		var hasDocuments bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM financial_documents)").Scan(&hasDocuments); err != nil {
			return err
		}
		if hasDocuments && !adoptLegacy {
			return fmt.Errorf("legacy database has source documents; verify the issuer and run bind-issuer")
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO financial_issuer (singleton, ticker) VALUES (1, ?)", ticker); err != nil {
			return err
		}
		return tx.Commit()
	}
	if err != nil {
		return err
	}
	if current != ticker {
		return fmt.Errorf("database issuer %s does not match %s", current, ticker)
	}
	return tx.Commit()
}
