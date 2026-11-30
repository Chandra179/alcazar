# BMRI / Bank Mandiri financial reports

PT Bank Mandiri (Persero) Tbk (BMRI) source archive from Bank Mandiri Investor Relations (`bankmandiri.co.id`).

## Files

- `annual_reports/` — 27 English annual-report PDFs covering **FY1999–FY2025** (every year since Bank Mandiri's 1999 merger).
- `audited_statements/` — 24 audited consolidated financial statement PDFs for **FY2002–FY2025** (English/bilingual where available).
- `2026_interim/` — unaudited consolidated interim statements and published financial reports for Q1 (`2026-03`), Q2 (`2026-06`), and Q3 (`2026-09`), plus the October 2026 (`2026-10`) monthly published financial report.
- `financial_data_archives/` — Q1 2026 & Q2 2026 Capital Disclosures (Pillar 3) and Q3 2026 Consolidated Leverage Ratio disclosure.
- `presentations/` — FY2025 and 3Q26 Analyst / Corporate Presentations.
- `manifest.csv` — 64 local filenames, reporting periods, document types, and direct `bankmandiri.co.id` source URLs.
- `analysis/` — reviewed statement decisions, source-linked evidence, scenario assumptions, issuer profile and generated report JSON.
- `extracted/` — generated page-by-page text from PDFs (gitignored).

## Coverage and gaps

- The FY1999 and FY2000 annual reports are image scans. The history uses the consolidated comparatives in the FY2002 annual report when a statement input could not be verified from the scans.
- FY2025 group profit includes non-controlling interests. EPS, ROE and book value per share use parent-attributable figures. Group deposits and CASA use the audited demand, savings and time deposit rows, excluding temporary syirkah funds.
- The September 2026 as-filed group comparison spans the February 2026 deconsolidation of Bank Syariah Indonesia. The October monthly profit is bank only.
- The deposit-cost proxy uses conventional deposit interest categories from Note 42 over average customer deposits. The issuer does not split those expense categories by customer versus bank counterparty. The September credit-cost ratio uses the loan and sharia impairment charge from Note 46 and is year to date.
- The market series uses the April 2023 share basis and reflects both the 2017 and 2023 splits. Calendar dividends and fiscal dividends use the disclosed dates and amounts. The report leaves historical metrics blank where the inputs or their scope have yet to be verified.

## Import and regenerate

Run from the repository root with a fresh analysis database. Poppler supplies PDF text and Tesseract with the English and Indonesian language packs handles scanned pages. A text-only import is sufficient to replay the checked-in BMRI review decisions, which refer to text-layer statements.

```sh
go run ./server/cmd/bbca import --data data/bmri --db data/bmri/analysis/analysis.db --skip-ocr
go run ./server/cmd/bbca approve --db data/bmri/analysis/analysis.db --file data/bmri/analysis/review.csv
make bbca-analysis COMPANY=bmri ANALYSIS_FORMAT=json > /tmp/bmri-analysis.json
```

Run the import again without `--skip-ocr` to add OCR for sparse cached pages. The report opens the analysis database read-only and uses the same formula catalog, bank overlay and scenario engine as BBCA. Review new candidates before approving them and refresh the evidence hashes when the approved fact set changes.
