package financials

import (
	"fmt"
	"slices"
)

func (r *AnalysisReport) yearlyBankRisk() reportSection {
	year := r.latestFiscalYear()
	annualPeriod := fmt.Sprint(year)
	yearEnd := reportPeriod(year, 12)
	quarterMonth := r.groupInterimMonth() - 3
	quarterYear := year + 1
	if quarterMonth <= 0 {
		quarterMonth += 12
		quarterYear--
	}
	previousQuarter := reportPeriod(quarterYear, quarterMonth)
	currentPeriod := reportPeriod(year+1, r.groupInterimMonth())
	metricAt := func(id, period, basis string) reportCell {
		for _, metric := range r.BankMetrics {
			if metric.EntityID == id && metric.Period == period && (basis == "" || metric.Basis == basis) {
				return reportCell{Text: metricText(metric), Value: metric.Value}
			}
		}
		return reportCell{Text: "—"}
	}

	compare := reportTable{Headers: []string{"Measure", periodLabel(yearEnd, "Jan 2006"), periodLabel(previousQuarter, "Jan 2006"), periodLabel(currentPeriod, "Jan 2006"), "Scope"},
		NumericColumns: []int{1, 2, 3}, CurrentColumn: 3, Periods: []string{"", yearEnd, previousQuarter, currentPeriod}}
	for _, measure := range []struct{ id, label string }{
		{bankStage2Rule, "Gross Stage 2 loan share"},
		{bankStage3Rule, "Gross Stage 3 loan share"},
	} {
		basis, scope := "unconsolidated", "Bank only"
		if metricAt(measure.id, currentPeriod, basis).Text == "—" && metricAt(measure.id, currentPeriod, "consolidated").Text != "—" {
			basis, scope = "consolidated", "Group"
			switch r.companyTicker() {
			case "BMRI", "BNGA", "BBRI":
				scope = "Group (conventional staged loans)"
			}
		}
		row := []reportCell{{Text: measure.label},
			metricAt(measure.id, annualPeriod, basis),
			metricAt(measure.id, previousQuarter, basis),
			metricAt(measure.id, currentPeriod, basis),
			{Text: scope}}
		compare.Rows = append(compare.Rows, row)
	}
	observationValue := func(key, period, basis, unit string, scale float64) reportCell {
		item, ok, _, _ := bankObservation(key, period, basis, r.bankObservations, r.bankConflicts)
		if !ok || item.Unit != unit {
			return reportCell{Text: "—"}
		}
		switch unit {
		case "%":
			return reportCell{Text: fmt.Sprintf("%.2f%%", *item.Value), Value: item.Value}
		case "years":
			return reportCell{Text: fmt.Sprintf("%.0f years", *item.Value), Value: item.Value}
		default:
			value := *item.Value * scale
			return reportCell{Text: fmt.Sprintf("%.2fT", value), Value: &value}
		}
	}
	for _, measure := range []struct{ key, label, unit string }{
		{"Common Equity Tier 1 capital", "Common Equity Tier 1 (CET1)", "IDR million"},
		{"Risk-weighted assets", "Risk-weighted assets", "IDR million"},
		{"CET1 ratio", "CET1 ratio", "%"},
		{"CET1 available after minimum capital", "CET1 available after minimum capital", "%"},
		{"CET1 buffer requirements", "Bank-specific CET1 buffer requirements", "%"},
		{"Maximum EVE reduction relative to Tier 1", "Maximum EVE reduction / Tier 1 capital", "%"},
		{"Maximum NII reduction relative to projected income", "Maximum NII reduction / projected income", "%"},
		{"Capital adequacy ratio (KM1)", "Total capital ratio (CAR)", "%"},
	} {
		annual := observationValue(measure.key, annualPeriod, "consolidated", measure.unit, 1e-6)
		june := observationValue(measure.key, previousQuarter, "consolidated", measure.unit, 1e-6)
		september := observationValue(measure.key, currentPeriod, "consolidated", measure.unit, 1e-6)
		if measure.key == "Capital adequacy ratio (KM1)" {
			if annual.Text == "—" {
				annual = yearlyCitationCell(r.yearlyObservation(measure.key, yearEnd, "consolidated", "%", "percent", 1), "percent")
			}
			if september.Text == "—" {
				september = yearlyCitationCell(r.yearlyObservation(measure.key, currentPeriod, "consolidated", "%", "percent", 1), "percent")
			}
		}
		compare.Rows = append(compare.Rows, []reportCell{{Text: measure.label}, annual, june, september, {Text: "Group"}})
	}

	ratios := reportTable{
		Title:          "Bank efficiency, credit & Pillar 3 ratios",
		Headers:        []string{"Measure", "FY " + annualPeriod, periodLabel(previousQuarter, "Jan 2006"), periodLabel(currentPeriod, "Jan 2006"), "Scope"},
		NumericColumns: []int{1, 2, 3},
		CurrentColumn:  3,
		Periods:        []string{"", yearEnd, previousQuarter, currentPeriod},
	}
	for _, item := range []struct {
		id, label, annualPeriod, scope, basis string
	}{
		{bankCIRRule, "Cost-to-income ratio", annualPeriod, "Group", "consolidated"},
		{bankLDRRule, "Loan-to-deposit ratio", annualPeriod, "Bank only (accounting balances)", "unconsolidated"},
		{bankCreditCostRule, "Credit cost ratio (YTD)", annualPeriod, "Bank only", "unconsolidated"},
		{bankNPLCoverageRule, "NPL coverage proxy", annualPeriod, "Bank only", "unconsolidated"},
		{bankDepositCostRule, "Deposit cost ratio (YTD)", annualPeriod, "Group", "consolidated"},
		{bankLeverageRatioRule, "Basel III leverage ratio", annualPeriod, "Group", "consolidated"},
		{bankLCRRule, "Liquidity coverage ratio (LCR)", annualPeriod, "Group", "consolidated"},
		{bankNSFRRule, "Net stable funding ratio (NSFR)", annualPeriod, "Group", "consolidated"},
	} {
		if item.id == bankCreditCostRule && metricAt(item.id, currentPeriod, item.basis).Text == "—" &&
			metricAt(item.id, currentPeriod, "consolidated").Text != "—" {
			item.basis, item.scope = "consolidated", "Group"
		}
		if item.id == bankDepositCostRule && r.companyTicker() == "BMRI" {
			item.scope = "Group (conventional deposit proxy)"
		}
		vAnnual := metricAt(item.id, item.annualPeriod, item.basis)
		vJun := metricAt(item.id, previousQuarter, item.basis)
		vSep := metricAt(item.id, currentPeriod, item.basis)
		if vAnnual.Text == "—" && vJun.Text == "—" && vSep.Text == "—" {
			continue
		}
		ratios.Rows = append(ratios.Rows, []reportCell{{Text: item.label}, vAnnual, vJun, vSep, {Text: item.scope}})
	}
	if published := observationValue("Published loan-to-deposit ratio", currentPeriod, "unconsolidated", "%", 1); published.Text != "—" {
		ratios.Rows = append(ratios.Rows, []reportCell{{Text: "Published regulatory loan-to-deposit ratio"},
			observationValue("Published loan-to-deposit ratio", annualPeriod, "unconsolidated", "%", 1),
			observationValue("Published loan-to-deposit ratio", previousQuarter, "unconsolidated", "%", 1), published, {Text: "Bank only"}})
	}

	peers := reportTable{Title: "Issuer-reported CASA at " + periodLabel(currentPeriod, "January 2006"), Headers: []string{"Bank", "Share", "Reported scope"},
		NumericColumns: []int{1}}
	for _, item := range r.bankObservations {
		if item.Key != "Reported CASA share" || item.Period != currentPeriod || item.Unit != "%" || item.Value == nil {
			continue
		}
		peers.Rows = append(peers.Rows, []reportCell{{Text: item.Subject, Links: r.sourceLinks(item.Source)},
			{Text: fmt.Sprintf("%.1f%%", *item.Value)}, {Text: item.Basis}})
	}
	for _, item := range []struct{ key, label string }{
		{"Reported bank-only liquidity coverage ratio", "Reported liquidity coverage ratio (bank only)"},
		{"Reported bank-only net stable funding ratio", "Reported net stable funding ratio (bank only)"},
	} {
		at := func(period string) reportCell {
			return yearlyCitationCell(r.yearlyObservation(item.key, period, "bank only", "%", "percent", 1), "percent")
		}
		current := at(currentPeriod)
		if current.Value != nil {
			ratios.Rows = append(ratios.Rows, []reportCell{
				{Text: item.label}, at(yearEnd), at(previousQuarter), current, {Text: "Bank only"},
			})
		}
	}
	if previousQuarter == yearEnd {
		for _, table := range []*reportTable{&compare, &ratios} {
			table.Headers = slices.Delete(table.Headers, 2, 3)
			table.Periods = slices.Delete(table.Periods, 2, 3)
			table.NumericColumns = []int{1, 2}
			table.CurrentColumn = 2
			for i := range table.Rows {
				table.Rows[i] = slices.Delete(table.Rows[i], 2, 3)
			}
		}
	}
	section := reportSection{
		ID: "yearly-bank-risk", Kind: "analysis", Title: "Bank risk and funding",
		Paragraphs: []reportCell{
			{Label: "Credit", Text: "Stage 2 indicates a significant increase in credit risk. Stage 3 measures credit-impaired loans under the accounting policy. Read both alongside the separately defined prudential NPL series."},
			{Label: "Capital", Text: "Risk-weighted assets grew faster than CET1 between December 2025 and September 2026. Disclosed regulatory buffers and the scenario’s management targets answer different questions."},
			{Label: "Rates", Text: "BCA’s end-2025 and June 2026 rate shocks measure the change in economic value of equity (EVE) and net interest income (NII). Each uses the denominator shown below."},
			{Label: "Funding", Text: "CASA comparisons retain each issuer’s definition. A matched series of funding costs, deposit repricing and withdrawals is still needed."},
			{Label: "Incentives", Text: "BCA’s FY2025 report discloses three-year deferred pay and conditional bonus reduction or clawback for material risk takers. Application of the policy remains a research gap."},
			{Label: "Sources", Links: r.sourceLinks("bank-loan-stages", "bank-2026-09-capital-risk", "bank-2026-06-capital-risk", "bank-2026-06-irrbb", "bank-fy25-irrbb", "bank-2025-pl", "bank-2026-06-pl", "bank-2026-09-pl", "bank-2025-12-pub", "bank-2026-06-pub", "bank-2026-09-pub", "bank-fy25-remuneration")},
		},
		Tables: []reportTable{compare, ratios, peers},
	}
	if r.companyTicker() != "BBCA" || currentPeriod != "2026-09" || year != 2025 {
		section.Paragraphs = []reportCell{
			{Label: "Credit", Text: "Staging ratios cover the disclosed loan balances. Read impairment stages alongside separately defined prudential NPLs."},
			{Label: "Capital", Text: "Capital and liquidity ratios on a group basis come from the consolidated KM1 disclosure."},
			{Label: "Funding", Text: "The calculated loan-to-deposit ratio uses accounting balances. Reported CASA comparisons retain each issuer’s definition."},
		}
		if metricAt(bankLeverageRatioRule, currentPeriod, "consolidated").Value == nil ||
			metricAt(bankLCRRule, currentPeriod, "consolidated").Value == nil ||
			metricAt(bankNSFRRule, currentPeriod, "consolidated").Value == nil {
			section.Paragraphs = append(section.Paragraphs, reportCell{
				Label: "Disclosure gap",
				Text:  "A dash identifies an unavailable consolidated ratio for the displayed period. Bank-only liquidity disclosures use separate rows.",
			})
		}
		if r.BankScenarios != nil {
			var keys []string
			for _, input := range r.BankScenarios.Inputs {
				keys = append(keys, input.Source)
			}
			section.Paragraphs = append(section.Paragraphs, reportCell{Label: "Sources", Links: r.sourceLinks(keys...)})
		}
	}
	return section
}

func (r *AnalysisReport) yearlyBankScenarios() reportSection {
	scenarios := r.BankScenarios
	values := reportTable{Title: "Valuation in rupiah per share", Headers: []string{"Case", "Dividend value", "Residual income", "Normalized earnings", "Year 1 distributable earnings (total)", "Year 1 dividend"},
		NumericColumns: []int{1, 2, 3, 4, 5}}
	stress := reportTable{Title: "One-year stress", Headers: []string{"Case", "Credit hit", "Funding hit", "Closing CET1 / target", "CET1 gap vs target"},
		NumericColumns: []int{1, 2, 3, 4}}
	rates := reportTable{Title: "Valuation assumptions", Headers: []string{"Case", "Earnings / RWA growth", "Cost of equity / terminal growth", "Payout target", "Value at +1 pp cost"},
		NumericColumns: []int{1, 2, 3, 4}}
	ownerEarnings := reportTable{Title: "Year 1 owner earnings sensitivity", Headers: []string{"Case", "Required CET1 retention", "At depreciation", "At cash purchases"},
		NumericColumns: []int{1, 2, 3}}
	for _, row := range scenarios.Results {
		item := row.Case
		values.Rows = append(values.Rows, textCells(item.Name, fmt.Sprintf("Rp%.0f", row.DividendValue),
			fmt.Sprintf("Rp%.0f", row.ResidualValue), fmt.Sprintf("%.2fT", row.NormalizedIncome/1e6),
			fmt.Sprintf("%.2fT", row.YearOneDistributableEarnings/1e6), fmt.Sprintf("Rp%.0f", row.Forecast[0].DividendPerShare)))
		stress.Rows = append(stress.Rows, textCells(item.Name, fmt.Sprintf("%.2fT", row.CreditLoss/1e6),
			fmt.Sprintf("%.2fT", row.FundingCost/1e6), fmt.Sprintf("%.2f%% / %.0f%%", 100*row.StressedCET1/row.StressedRWA, 100*item.CET1Target),
			fmt.Sprintf("%+.2fT", row.CET1Headroom/1e6)))
		rates.Rows = append(rates.Rows, textCells(item.Name, fmt.Sprintf("%.1f%% / %.1f%%", 100*item.EarningsGrowth, 100*item.RWAGrowth),
			fmt.Sprintf("%.1f%% / %.1f%%", 100*item.CostOfEquity, 100*item.TerminalGrowth), fmt.Sprintf("%.0f%%", 100*item.Payout), fmt.Sprintf("Rp%.0f", row.DividendValueHigherRate)))
		if row.OwnerEarnings != nil {
			ownerEarnings.Rows = append(ownerEarnings.Rows, textCells(item.Name, fmt.Sprintf("%.2fT", row.YearOneRequiredRetention/1e6),
				fmt.Sprintf("%.2fT", row.OwnerEarnings.AtDepreciation/1e6), fmt.Sprintf("%.2fT", row.OwnerEarnings.AtCashPurchases/1e6)))
		}
	}
	var sourceIDs []string
	seen := map[string]bool{}
	for _, item := range scenarios.Inputs {
		if !seen[item.Source] {
			sourceIDs = append(sourceIDs, item.Source)
			seen[item.Source] = true
		}
	}
	section := reportSection{
		ID: "yearly-bank-scenarios", Kind: "analysis", Title: "Bank stress and valuation",
		Paragraphs: []reportCell{
			{Label: "Starting point", Text: "Consolidated filing balances at " + scenarios.Period + ". ROE, growth, loss severity, funding stress and capital targets are illustrative inputs. T means IDR trillion."},
			{Label: "Capital", Text: "The one-year stress adds credit and funding costs beyond normalized earnings, then applies the assumed tax rate and stressed RWA. Closing CET1 includes modeled distributions and the case’s regulatory capital adjustments. A CET1 surplus shows additional after-tax loss capacity at fixed stressed RWA and payout."},
			{Label: "Valuation", Text: "Both methods share the five-year earnings and distributions. The dividend model caps terminal payouts by modeled capital needs and payout policy. Residual income uses common book equity and assumes terminal residual income grows at the stated rate."},
			{Label: "Distributable earnings", Text: "The Year 1 estimate uses normalized earnings after ordinary credit losses and the scenario’s CET1 target. Actual distributions also depend on payout policy, liquidity, and regulatory restrictions."},
			{Label: "Sources", Links: r.sourceLinks(sourceIDs...)},
		},
		Tables: []reportTable{rates, stress, values},
	}
	if inputs := scenarios.OwnerEarningsInputs; inputs != nil {
		evidence := reportTable{Title: "Owner earnings inputs", Headers: []string{"Consolidated disclosure", "Fiscal year", "Amount", "Source"}, NumericColumns: []int{2}}
		for _, item := range []analysisObservation{inputs.Depreciation, inputs.CashPurchases} {
			row := textCells(item.Key, item.Period, fmt.Sprintf("%.3fT", *item.Value/1e6))
			evidence.Rows = append(evidence.Rows, append(row, reportCell{Links: r.sourceLinks(item.Source)}))
		}
		section.Paragraphs = append(section.Paragraphs, reportCell{Label: "Owner earnings sensitivity", Text: "The two cases assume annual maintenance spending equals either prior-year owned fixed-asset depreciation or total fixed-asset cash purchases. Actual maintenance spending can fall outside both assumptions. The adjustment covers owned fixed assets only. T means IDR trillion."})
		section.Tables = append(section.Tables, ownerEarnings, evidence)
	}
	return section
}
