# Alcazar Agent Guidelines

## Bank Stock Data Completeness Standard

Whenever adding, updating, or auditing a bank stock under `data/<company>/`, you **must** ensure full schema and disclosure parity with `data/bbca/` before finishing:

1. **Source Archive (`data/<company>/`)**:
   - `manifest.csv`: `period,document_type,local_file,format,direct_source_url` for every source document.
   - `annual_reports/`: Full historical annual report PDFs.
   - `audited_statements/`: Full historical audited consolidated financial statement PDFs.
   - `2026_interim/` (or latest interim folder): Unaudited consolidated & published quarterly/monthly disclosures.
   - `financial_data_archives/`: Pillar 3 Capital & Risk Exposure (`KM1`, Leverage Ratio, LCR/NSFR) disclosures.
   - `presentations/`: Latest analyst/corporate presentations.
   - `README.md`: Coverage summary, gaps, and import instructions.

2. **Analysis Report (`data/<company>/analysis/analysis.json`)**:
   - **Company metadata**: `ticker`, `name`, `short_name`, `industry: "bank"`, `currency: "IDR"`, `currency_symbol: "Rp"`, `listing_year`, `peers`.
   - **Overview & Ratios**: `year-<latest>` must include `Group profit`, `Earnings per share`, `Return on equity`, `Return on assets`, `Net interest margin (bank only)`, `Low-cost deposit mix (CASA) (group)`, `Capital adequacy ratio (group)`, `Gross non-performing loans (bank only)`, plus split-adjusted market/dividend rows (`Share-price change`, `Return including cash dividends`, `Price / earnings`, `Price / book value`, `Dividend yield`, `Dividend payout`, `Return after inflation`).
   - **Interim (`year-2026`)**: Latest YTD profit, EPS, loans, CAR, ROA, ROE, NIM, NPL.
   - **Bank Risk & Pillar 3 (`yearly-bank-risk`)**: `Gross Stage 2 loan share`, `Gross Stage 3 loan share`, `Common Equity Tier 1 (CET1)`, `Risk-weighted assets`, `CET1 ratio`, `CET1 available after minimum capital`, `Bank-specific CET1 buffer requirements`, `Cost-to-income ratio`, `Loan-to-deposit ratio`, `Credit cost ratio (YTD)`, `NPL coverage proxy`, `Deposit cost ratio (YTD)`, `Basel III leverage ratio`, `Liquidity coverage ratio (LCR)`, `Net stable funding ratio (NSFR)`, and `Issuer-reported CASA` peer comparison table.
   - **Valuation & Stress (`bank_scenarios`)**: All 6 named `inputs` (`Common Equity Tier 1 capital`, `Risk-weighted assets`, `Common equity attributable to parent`, `Closing common shares ex treasury`, `Gross loans including group financing`, `Customer deposits`) and 3 `results` (`Downside`, `Base`, `Favorable`) with `assumptions`, `one_year_stress`, and 5-year `forecast`.
   - **Sources & Audit**: Populated `sources` and `rules`.

3. **Mandatory Verification Gate**:
   Before reporting completion on any bank data or web UI task, run:
   ```sh
   python3 scripts/verify_bank_report.py <company>
   make web-lint && make web-typecheck && make web-build
   ```
   Do **not** mark the task complete if `verify_bank_report.py` reports any missing required sections, KPI fields, or scenario inputs.
