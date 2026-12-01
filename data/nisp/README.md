# NISP / OCBC Indonesia financial reports

PT Bank OCBC NISP Tbk source archive from its [annual report library](https://www.ocbc.id/id/tentang-ocbc/hubungan-investor/laporan-tahunan) and [financial information library](https://www.ocbc.id/id/tentang-ocbc/hubungan-investor/informasi-keuangan). The manifest lists a direct source URL for each local document.

- Annual reports cover FY2016–FY2025. The FY2016 highlights provide comparative results back to FY2012.
- Audited consolidated statements cover FY2015–FY2025, including both the original and reissued FY2015 statement.
- Year end publications cover FY2015–FY2025 and supply bank-only NIM and gross NPL. Consolidated capital disclosures verify the FY2019–FY2025 group CAR series. Earlier years have gaps in annual market and regulatory figures.
- The 2026 archive includes three quarterly statements and corresponding public reports, seven monthly disclosures, the investor presentations, and regulatory capital and liquidity disclosures.
- The analysis uses the BBCA and BMRI formula catalog. It includes FY2012–FY2025 financial history, a FY2011 entry based on the issuer's share history, September 2026 risk measures, and three illustrative scenarios on the September consolidated balances. FY2011 financial statements still need to be located.
- The 2026 filing restates December 2025 and September 2025 for the common control acquisitions of PTOS and GELI. Annual history retains the original audited annual reporting basis. The interim income comparison uses the restated September 2025 column.
- Market prices before the May 2018 one-for-one share issue are converted onto the current share basis. Fiscal dividend amounts and calendar dividend amounts are separate observations. The report documents open coverage in the early annual series.
- The credit cost and deposit cost ratios for June and September use disclosed group expenses on the applicable year to date basis. The NPL coverage proxy applies the bank-only published NPL ratio to bank-only accounting loans.

## Import and regenerate

From the repository root, import into a fresh analysis database, replay the reviewed facts, and build the report.

```sh
go run ./server/cmd/bbca import --data data/nisp --db data/nisp/analysis/analysis.db --skip-ocr
go run ./server/cmd/bbca approve --db data/nisp/analysis/analysis.db --file data/nisp/analysis/review.csv
make bbca-analysis COMPANY=nisp ANALYSIS_FORMAT=json > /tmp/nisp-analysis.json
```
