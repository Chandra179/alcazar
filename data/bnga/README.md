# BNGA / CIMB Niaga financial reports

The manifest records 89 issuer documents, including annual reports for FY2007–FY2025, audited consolidated statements for FY2013–FY2025, published financial statements, interim reports, presentations, and regulatory risk disclosures. The [investor library](https://investor.cimbniaga.co.id/ar.html) provides the annual archive. September 2026 risk inputs include the consolidated KM1, and the archive also includes separate conventional and sharia disclosures. The September 2022 results infographic is an additional issuer cross-check.

The analysis covers FY2007–FY2025 and 2026 interim figures through September. The FY2016 and FY2019 comparisons use the restated financial highlights published in FY2020. September staging ratios use the conventional staging table. The individual bank's reported gross NPL percentage and its accounting balances feed the coverage proxy. Credit cost, deposit cost, leverage, LCR and NSFR use consolidated figures. The three valuation cases use the September consolidated opening balances and illustrative assumptions from the scenario file. Some historical market prices, closing shares excluding treasury shares, CASA and consolidated capital inputs are still under review.

The issuer’s 176 MB FY2018 annual report is stored in consecutive PDF volumes to fit GitHub’s file size limit. The manifest records the original page range and source for each volume.

## Regenerate the report

```sh
go run ./server/cmd/bbca import --data data/bnga --db data/bnga/analysis/analysis.db --skip-ocr
go run ./server/cmd/bbca approve --db data/bnga/analysis/analysis.db --file data/bnga/analysis/reviewed-facts.csv
make bbca-analysis COMPANY=bnga ANALYSIS_FORMAT=json > /tmp/bnga-analysis.json
python3 scripts/verify_bank_report.py bnga
```
