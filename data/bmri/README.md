# BMRI / Bank Mandiri financial reports

PT Bank Mandiri (Persero) Tbk (BMRI) source archive from Bank Mandiri Investor Relations (`bankmandiri.co.id`).

## Files

- `annual_reports/` — 27 English annual-report PDFs covering **FY1999–FY2025** (every year since Bank Mandiri's 1999 merger).
- `audited_statements/` — 24 audited consolidated financial statement PDFs for **FY2002–FY2025** (English/bilingual where available).
- `2026_interim/` — unaudited consolidated interim statements and published financial reports for Q1 (`2026-03`), Q2 (`2026-06`), and Q3 (`2026-09`), plus the October 2026 (`2026-10`) monthly published financial report.
- `financial_data_archives/` — Q1, Q2, and Q3 2026 capital and risk disclosures (Pillar 3), including the quarterly consolidated KM1 figures and the separate Q3 leverage disclosure.
- `presentations/` — FY2025 and 3Q26 Analyst / Corporate Presentations.
- `manifest.csv` — 64 local filenames, reporting periods, document types, and direct `bankmandiri.co.id` source URLs.
- `analysis/` — reviewed statement decisions, source-linked evidence, scenario assumptions, issuer profile and generated report JSON.
- `extracted/` — generated page-by-page text from PDFs (gitignored).

## Coverage and gaps

- The FY1999 and FY2000 annual reports are image scans. The history uses the consolidated comparatives in the FY2002 annual report when a statement input could not be verified from the scans.
- Group profit includes non-controlling interests. EPS, ROE and book value per share use parent-attributable figures. The annual series uses as-filed consolidated loans and customer deposits. CASA divides demand and savings balances by customer deposits. Separately disclosed temporary syirkah funds are excluded, including the 2009 and 2010 balances restated in the FY2011 filing. Older disclosures can classify sharia deposits differently.
- Bank-only gross NPLs come from the audited regulatory notes and annual ratio tables. Consolidated CAR is sourced from FY2008 onward. The older regulatory CAR series is published for the parent bank and is labeled bank only. Historical NIM extends back to FY2000 using the FY2004 financial highlights. The FY2005–FY2007 chart values reconcile to parent bank net interest income over average interest earning assets.
- The 2026 interim data use the as-filed statements across the February deconsolidation of Bank Syariah Indonesia. That perimeter change affects comparisons with 2025. October monthly profit is bank only and the matching October 2025 report is still missing. Consolidated EVE and NII shocks are available for FY2024 and FY2025. The comparable interim shocks still need source confirmation.
- The deposit-cost proxy divides conventional deposit interest from Note 42 by average customer deposits. The issuer's interest categories can include bank counterparties. Credit cost divides the Note 46 loan and sharia impairment charge by average gross loans. Interim cost ratios are year to date.
- Year-end prices and closing shares cover FY2003–FY2025 on the April 2023 share basis, reflecting the 2017 and 2023 splits. Calendar dividends and fiscal dividends use the disclosed dates and amounts. Full-year holding returns begin in 2004, after the 2003 listing.

## Import and regenerate

Run from the repository root with a fresh analysis database. Poppler supplies PDF text and Tesseract with the English and Indonesian language packs handles scanned pages. A text-only import is sufficient to replay the checked-in BMRI review decisions, which refer to text-layer statements.

```sh
go run ./server/cmd/bbca import --data data/bmri --db data/bmri/analysis/analysis.db --skip-ocr
go run ./server/cmd/bbca approve --db data/bmri/analysis/analysis.db --file data/bmri/analysis/review.csv
make bbca-analysis COMPANY=bmri ANALYSIS_FORMAT=json > /tmp/bmri-analysis.json
```

Run the import again without `--skip-ocr` to add OCR for sparse cached pages. The report opens the analysis database read-only and uses the same formula catalog, bank overlay and scenario engine as BBCA. Review new candidates before approving them and refresh the evidence hashes when the approved fact set changes.
