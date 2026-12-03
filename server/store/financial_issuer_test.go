package store

import (
	"path/filepath"
	"testing"
)

func TestFinancialIssuerBinding(t *testing.T) {
	ctx := t.Context()
	db, err := NewSQLite(ctx, filepath.Join(t.TempDir(), "bank.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := EnsureFinancialSchema(ctx, db); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if err := BindFinancialIssuer(ctx, db, "BBRI", nil); err != nil {
			t.Fatal(err)
		}
	}
	if err := BindFinancialIssuer(ctx, db, "BBCA", map[string]string{}); err == nil {
		t.Fatal("an explicitly adopted database must still reject a different issuer")
	}
	var foreignKeys, busyTimeout int
	if err := db.QueryRow("PRAGMA foreign_keys").Scan(&foreignKeys); err != nil || foreignKeys != 1 {
		t.Fatalf("foreign keys = %d, error = %v", foreignKeys, err)
	}
	if err := db.QueryRow("PRAGMA busy_timeout").Scan(&busyTimeout); err != nil || busyTimeout != 5000 {
		t.Fatalf("busy timeout = %d, error = %v", busyTimeout, err)
	}
}
