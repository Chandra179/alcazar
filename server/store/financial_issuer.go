package store

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
)

var validTicker = regexp.MustCompile(`^[A-Z0-9]{1,12}$`)

// BindFinancialIssuer binds an empty or explicitly verified legacy database.
func BindFinancialIssuer(ctx context.Context, db *sql.DB, ticker string, archive map[string]string) error {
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
		if hasDocuments && archive == nil {
			return fmt.Errorf("legacy database has source documents; verify the issuer and run bind-issuer")
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO financial_issuer (singleton, ticker) VALUES (1, ?)", ticker); err != nil {
			return err
		}
		current, err = ticker, nil
	}
	if err != nil {
		return err
	}
	if current != ticker {
		return fmt.Errorf("database issuer %s does not match %s", current, ticker)
	}
	if archive != nil {
		rows, err := tx.QueryContext(ctx, "SELECT id, sha256, local_path FROM financial_documents")
		if err != nil {
			return err
		}
		var verified []string
		for rows.Next() {
			var id, digest, path string
			if err := rows.Scan(&id, &digest, &path); err != nil {
				rows.Close()
				return err
			}
			if archive[path] != digest {
				rows.Close()
				return fmt.Errorf("existing document %q is absent from the verified %s archive or its hash differs", path, ticker)
			}
			verified = append(verified, id)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		if err := rows.Close(); err != nil {
			return err
		}
		for _, id := range verified {
			if _, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO verified_financial_documents(document_id) VALUES (?)", id); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}
