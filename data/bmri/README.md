# BMRI / Bank Mandiri financial reports

PT Bank Mandiri (Persero) Tbk (BMRI) source archive from Bank Mandiri Investor Relations (`bankmandiri.co.id`).

## Files

- `annual_reports/` — 27 English annual-report PDFs covering **FY1999–FY2025** (every year since Bank Mandiri's 1999 merger).
- `audited_statements/` — 24 audited consolidated financial statement PDFs for **FY2002–FY2025** (English/bilingual where available).
- `2026_interim/` — unaudited consolidated interim statements and published financial reports for Q1 (`2026-03`), Q2 (`2026-06`), and Q3 (`2026-09`), plus the October 2026 (`2026-10`) monthly published financial report.
- `financial_data_archives/` — Q1 2026 & Q2 2026 Capital Disclosures (Pillar 3) and Q3 2026 Consolidated Leverage Ratio disclosure.
- `presentations/` — FY2025 and 3Q26 Analyst / Corporate Presentations.
- `manifest.csv` — 63 local filenames, reporting periods, document types, and direct `bankmandiri.co.id` source URLs.
- `analysis/analysis.json` — generated `AnalysisReport` JSON for the web UI.
- `extracted/` — generated page-by-page text from PDFs (gitignored).

## Import

Run the importer from the repository root:

```sh
go run ./server/cmd/bbca import -data data/bmri -db data/bmri/analysis/analysis.db -skip-ocr
```
