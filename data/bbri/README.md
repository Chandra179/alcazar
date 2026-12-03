# BBRI / Bank Rakyat Indonesia financial reports

The manifest records 82 issuer documents. Annual reports cover FY2008–FY2025, and audited consolidated statements cover FY2006–FY2025. The archive includes 2025 and 2026 interim statements, presentations, and seven additional December regulatory publications for FY2017–FY2023. The December 2025 regulatory publication includes the capital adequacy tables. The consolidated FY2025 KM1 and leverage disclosures also appear in the FY2025 annual report, starting on PDF page 350. The main sources are the [annual report library](https://www.ir-bri.com/ar.html), [financial report library](https://www.ir-bri.com/financials.html), and [corporate presentations](https://www.ir-bri.com/slides.html).

The analysis covers FY2010–FY2025, January–September 2026 consolidated earnings, and January–October 2026 bank-only earnings. The October monthly publications report bank-only profit of Rp44.30 trillion in 2026 and Rp40.68 trillion in 2025, an increase of 8.88%. It uses the September 2026 filing's December 2025 comparator for interim loans and the annual report's presentation for annual results. Staging shares use the conventional staging table. The loan loss coverage proxy applies the published bank-only NPL ratio to bank-only accounting loans. Historical EPS before the November 2017 share split is divided by five where the source reports it on the old share basis.

Annual consolidated ROE uses profit attributable to the parent and average opening and closing parent equity. The FY2010 calculation uses the December 2009 opening balance. Price and shareholder return history starts in FY2010 using the December 2009 close. The price and cash dividend series use a common share basis after the January 2011 and November 2017 splits. Historical payments use the actual per-share distributions in BRI's annual reports, and the [issuer dividend calendar](https://www.ir-bri.com/dividend.html) supplies entitlement and payment timing.

The September 2021 rights issue granted 230,128,553 rights per billion existing shares at Rp3,400 each. The annual return assumes the holder exercised every right, retained the new shares and received the April dividend on the opening shares. Per opening share, take the year-end value of all shares, add the Rp98.90 dividend, subtract the subscription cost and compare the net amount with the Rp4,170 opening price. This yields a 4.85% nominal return and a 2.93% real return using 1.87% calendar-year CPI. The audited price series uses actual year-end closes on the post-2017 split share basis. [2021 annual report, PDF pages 39 and 182](https://ir-bri.com/misc/AR/Final-AR-BRI-2021-English-Version-R.pdf#page=182)

FY2010–FY2025 price-to-book uses audited closing shares less treasury shares on the same split basis as prices. FY2016 CASA uses the audited customer deposit breakdown, including wadiah and mudharabah balances. FY2017–FY2020 CASA uses the consolidated current, savings, and time deposit breakdown in the FY2021 financial highlights. Annual consolidated CAR uses the as-filed regulatory capital tables.

June and September 2026 consolidated leverage exposure, high-quality liquid assets and net cash outflows, and available and required stable funding remain unverified. The September investor presentation reports **bank-only** LCR of 144.4% and NSFR of 121.4% on PDF page 21. Consolidated December 2025 ratios use the KM1 figures. The latest consolidated capital and RWA inputs come from the published quarterly capital tables. The three valuation cases use the September consolidated opening balances and illustrative assumptions from the scenario file.

## Regenerate the report

```sh
go run ./server/cmd/bbca import --data data/bbri --db data/bbri/analysis/analysis.db --skip-ocr
go run ./server/cmd/bbca approve --db data/bbri/analysis/analysis.db --file data/bbri/analysis/reviewed-facts.csv
make bbca-analysis COMPANY=bbri ANALYSIS_FORMAT=json > /tmp/bbri-analysis.json
python3 scripts/verify_bank_report.py bbri
```
