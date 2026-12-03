# Fundamental analysis ideas for Alcazar

Kalbe Farma (IDX: KLBF) is a candidate for Alcazar’s first non-bank report. An investment checklist could bring lessons from Graham, Buffett, and Munger to the existing bank reports before the first corporate report is ready.

## Features to explore

### Cash generation and owner earnings

Show reported profit, operating cash flow, capital expenditure, and free cash flow together. Show how an owner-earnings estimate starts with earnings, adds applicable noncash charges, and deducts estimated maintenance capex and any additional working capital required to sustain the business. Give a range when maintenance needs are uncertain and link each assumption to its evidence. [Buffett’s 1986 shareholder letter](https://www.berkshirehathaway.com/letters/1986.html)

Add a bridge from reported earnings to sustainable earning power. Use comparable years across a business cycle when they exist, identify cyclical peaks and troughs, and document every material adjustment. Treat recurring restructuring costs as part of earning power and account for dilution when moving to a per-share figure. Explain how a structural change affects the relevance of older results. For banks, show the sensitivity to normal credit losses and necessary capital retention. [Graham, *The Intelligent Investor*, chapters 11–12](https://books.google.com/books?vid=ISBN9780060555665) · [Bank analysis catalog](../bank-analysis.yaml)

### Capital allocation and per-share compounding

Track reinvestment, acquisitions, dividends, repurchases, share issuance, and changes in net debt over five to ten years. Show how operating profit changed relative to the extra capital committed, and how earnings and cash generation changed per share. Buffett’s accounts of See’s Candy and FlightSafety illustrate how profitable businesses can have very different reinvestment needs. [Buffett’s 1983 shareholder letter](https://www.berkshirehathaway.com/letters/1983.html) · [2007 shareholder letter, pp. 6–8](https://www.berkshirehathaway.com/letters/2007ltr.pdf#page=6)

### Competitive advantage and management checklist

Record what protects returns, the evidence against that view, how management is paid, and what would change the conclusion. For a consumer-health company, examine whether price increases hold without losing volume and whether the distribution network gives it an advantage competitors struggle to match. Give each finding a source and date, and allow an **Unknown** status when disclosures are insufficient. [Buffett’s 1996 shareholder letter](https://www.berkshirehathaway.com/letters/1996.html) · [Munger’s 2014 essay, pp. 39–40](https://www.berkshirehathaway.com/letters/2014ltr.pdf#page=39)

Make Buffett’s circle of competence an explicit part of the review. Ask how the business earns cash, which assumptions drive its value, and what could permanently impair it. Allow **Insufficient evidence to value** when the important drivers cannot be bounded. Record what evidence would justify revisiting that decision. [Buffett’s 1996 shareholder letter, “Common Stock Investments”](https://www.berkshirehathaway.com/letters/1996.html)

### Valuation range and price-implied expectations

Show downside, base, and upside values with visible assumptions for margins, reinvestment, growth, and discount rates. A reverse discounted cash flow calculation can show what growth or profitability the market price implies given the other assumptions. For banks, use the existing capital-constrained dividend and residual-income methods. [Buffett’s 1992 shareholder letter](https://www.berkshirehathaway.com/letters/1992.html) · [Bank analysis catalog](../bank-analysis.yaml)

Make Graham’s margin of safety visible by showing the discount or premium to a dated conservative value per share. Express the discount as `(conservative value − price) / conservative value` when the conservative estimate is positive and supported. Compare the price and value on the same currency and share basis. Show how the cushion changes under adverse assumptions. Buffett explained at the 1997 annual meeting that the size of the cushion depends on the underlying risk. [Graham, *The Intelligent Investor*, chapter 20](https://books.google.com/books?vid=ISBN9780060555665) · [Berkshire 1997 annual meeting, afternoon session](https://buffett.cnbc.com/video/1997/05/05/afternoon-session---1997-berkshire-hathaway-annual-meeting.html)

Apply Graham’s **Mr. Market** principle by keeping the price history beside a history of dated valuation revisions. Update the estimate when new filings, business developments, or changed assumptions warrant it, and record the reason. A price move can prompt a review. To apply Graham’s distinction between investment and speculation, ask whether the thesis offers an adequate return and reasonable protection of principal at the quoted price. Identify any return that depends on exceptional growth or multiple expansion. [Graham, *The Intelligent Investor*, chapters 1 and 8 and “The New Speculation in Common Stocks”](https://books.google.com/books?vid=ISBN9780060555665) · [Buffett’s 2013 shareholder letter, pp. 18–20](https://www.berkshirehathaway.com/letters/2013ltr.pdf#page=18)

### Asset-based bargains

For suitable non-financial issuers, add Graham’s net current asset value per share as a separate screen. Start with current assets, deduct all liabilities and senior equity claims such as preferred stock, and express the residual on the relevant common share basis. Show the reported calculation alongside a stressed recovery estimate that accounts for receivable collectability, inventory markdowns, cash burn, and liquidation costs. Use a scope that reflects amounts attributable to common owners. Treat net-nets as candidates for individual review within a diversified approach. [Graham, *The Intelligent Investor*, chapters 7 and 15](https://books.google.com/books?vid=ISBN9780060555665) · [Fundamental analysis catalog](../fundamental-analysis.yaml)

## First non-bank report

Alcazar already has a corporate report section for revenue, margins, free cash flow, ROIC, and leverage. The fundamental analysis catalog defines owner earnings, ROIC, and intrinsic value. The financial statement importer, formula applicability checks, and web publishing still assume bank issuers in several places. [Corporate report builder](../server/internal/financials/analysis_yearly_corporate.go) · [Fundamental analysis catalog](../fundamental-analysis.yaml) · [Statement parser](../server/internal/financials/statements.go) · [Formula applicability](../server/internal/financials/formulas.go) · [Web publishing configuration](../web/vite.config.ts)

1. Verify that Kalbe’s audited consolidated statements, latest comparable interim statement, and market and corporate-action records can be obtained. Aim for five audited fiscal years for the pilot.
2. Archive the filings under `data/klbf/` with source URLs, issuer identity, document hashes, and reviewed facts. [Financial data layout](../data/README.md)
3. Calculate corporate metrics from reviewed facts and validate the finished report with a corporate completeness check. Compare companies using matching metric definitions, periods, and reporting scope.

Kalbe remains a pilot candidate. The research environment could not retrieve the issuer’s annual-report archive or the IDX interim filing directly. [Kalbe annual-report archive](https://www.kalbe.co.id/en/investor-relations/annual-report) · [IDX filing archive](https://www.idx.co.id/en/listed-companies/financial-statements-and-annual-report/)

The [follow-up research](ideas2.md) covers management guidance, scenario analysis, and how to record and review investment decisions.
