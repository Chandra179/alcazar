-- +goose Up
CREATE TABLE IF NOT EXISTS verified_financial_documents (
  document_id TEXT PRIMARY KEY REFERENCES financial_documents(id) ON DELETE CASCADE
);

-- +goose Down
DROP TABLE IF EXISTS verified_financial_documents;
