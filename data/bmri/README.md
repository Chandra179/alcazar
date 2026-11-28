# BMRI / Bank Mandiri financial reports

PT Bank Mandiri (Persero) Tbk (BMRI) source archive.

## Files

- `audited_statements/` — 24 audited consolidated financial statement PDFs for FY2002–FY2025 (English/bilingual where available).
- `2026_interim/` — unaudited consolidated interim financial statements and published financial reports for Q1 (March), Q2 (June), and Q3 (September) 2026.
- `manifest.csv` — local filenames, reporting periods, document types, and direct source URLs from Bank Mandiri Investor Relations (`bankmandiri.co.id`).
- `extracted/` — generated page-by-page text from PDFs, written by the importer and ignored by Git.
- `analysis/` — SQLite analysis database (`analysis.db`, ignored by Git).

## Import

Run the importer from the repository root:

```sh
go run ./server/cmd/bbca import -data data/bmri -db data/bmri/analysis/analysis.db -skip-ocr
```
