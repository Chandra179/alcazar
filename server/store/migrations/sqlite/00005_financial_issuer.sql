-- +goose Up
CREATE TABLE IF NOT EXISTS financial_issuer (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  ticker TEXT NOT NULL CHECK (length(ticker) BETWEEN 1 AND 12)
);

-- +goose Down
DROP TABLE IF EXISTS financial_issuer;
