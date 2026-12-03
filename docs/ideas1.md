# Fundamental analysis ideas for Alcazar

Kalbe Farma (IDX: KLBF) is a candidate for Alcazar’s first non-bank report. A separate investment checklist could bring Buffett and Munger’s approach to the existing bank reports before the first corporate report is ready.

## Features to explore

### Cash generation and owner earnings

Show reported profit, operating cash flow, capital expenditure, and free cash flow together. Show how an owner-earnings estimate starts with earnings, adds applicable noncash charges, and deducts estimated maintenance capex and any additional working capital required to sustain the business. Give a range when maintenance needs are uncertain and link each assumption to its evidence. [Buffett’s 1986 shareholder letter](https://www.berkshirehathaway.com/letters/1986.html)

### Capital allocation and per-share compounding

Track reinvestment, acquisitions, dividends, repurchases, share issuance, and changes in net debt over five to ten years. Show how operating profit changed relative to the extra capital committed, and how earnings and cash generation changed per share. Buffett’s accounts of See’s Candy and FlightSafety illustrate how profitable businesses can have very different reinvestment needs. [Buffett’s 1983 shareholder letter](https://www.berkshirehathaway.com/letters/1983.html) · [2007 shareholder letter, pp. 6–8](https://www.berkshirehathaway.com/letters/2007ltr.pdf#page=6)

### Competitive advantage and management checklist

Record what protects returns, the evidence against that view, how management is paid, and what would change the conclusion. For a consumer-health company, examine whether price increases hold without losing volume and whether the distribution network gives it an advantage competitors struggle to match. Give each finding a source and date, and allow an **Unknown** status when disclosures are insufficient. [Buffett’s 1996 shareholder letter](https://www.berkshirehathaway.com/letters/1996.html) · [Munger’s 2014 essay, pp. 39–40](https://www.berkshirehathaway.com/letters/2014ltr.pdf#page=39)

### Valuation range and price-implied expectations

Show downside, base, and upside values with visible assumptions for margins, reinvestment, growth, and discount rates. A reverse discounted cash flow calculation can show what growth or profitability the market price implies given the other assumptions. For banks, use the existing capital-constrained dividend and residual-income methods. [Buffett’s 1992 shareholder letter](https://www.berkshirehathaway.com/letters/1992.html) · [Bank analysis catalog](../bank-analysis.yaml)

## First non-bank report

Alcazar already has a corporate report section for revenue, margins, free cash flow, ROIC, and leverage. The fundamental analysis catalog defines owner earnings, ROIC, and intrinsic value. The financial statement importer, formula applicability checks, and web publishing still assume bank issuers in several places. [Corporate report builder](../server/internal/financials/analysis_yearly_corporate.go) · [Fundamental analysis catalog](../fundamental-analysis.yaml) · [Statement parser](../server/internal/financials/statements.go) · [Formula applicability](../server/internal/financials/formulas.go) · [Web publishing configuration](../web/vite.config.ts)

1. Verify that Kalbe’s audited consolidated statements, latest comparable interim statement, and market and corporate-action records can be obtained. Aim for five audited fiscal years for the pilot.
2. Archive the filings under `data/klbf/` with source URLs, issuer identity, document hashes, and reviewed facts. [Financial data layout](../data/README.md)
3. Calculate corporate metrics from reviewed facts and validate the finished report with a corporate completeness check. Compare companies using matching metric definitions, periods, and reporting scope.

Kalbe remains a pilot candidate. The research environment could not retrieve the issuer’s annual-report archive or the IDX interim filing directly. [Kalbe annual-report archive](https://www.kalbe.co.id/en/investor-relations/annual-report) · [IDX filing archive](https://www.idx.co.id/en/listed-companies/financial-statements-and-annual-report/)
