import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { URL } from "node:url"

import { buildScenarioOutputTables, evaluateBankScenario, extractScenarioInputs } from "../src/lib/bank-scenario-sim.ts"

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)),
    `expected ${actual} to match ${expected}`)
}

for (const bank of ["bbca", "bbri", "bmri", "bnga", "nisp"]) {
  const path = new URL(`../../data/${bank}/analysis/analysis.json`, import.meta.url)
  const { bank_scenarios } = JSON.parse(readFileSync(path, "utf8"))

  test(`${bank} live scenarios reconcile to stored Go results`, () => {
    const inputs = extractScenarioInputs(bank_scenarios)
    assert.ok(inputs)
    for (const saved of bank_scenarios.results) {
      const result = evaluateBankScenario(saved.assumptions, inputs, bank_scenarios.owner_earnings_inputs)
      assert.ok(result)
      near(result.dividend_value_per_share, saved.dividend_value_per_share)
      near(result.residual_income_value_per_share, saved.residual_income_value_per_share)
      near(result.dividend_value_at_cost_plus_1pp, saved.dividend_value_at_cost_plus_1pp)
      near(result.stressed_cet1_idr_million, saved.stressed_cet1_idr_million)
      near(result.forecast[0].cet1, saved.forecast[0].closing_cet1_idr_million)
      near(result.year_one_required_cet1_retention_idr_million, saved.year_one_required_cet1_retention_idr_million)
      near(result.year_one_distributable_earnings_idr_million, saved.year_one_distributable_earnings_idr_million)
      const sensitivity = result.year_one_owner_earnings_sensitivity_idr_million
      const savedSensitivity = saved.year_one_owner_earnings_sensitivity_idr_million
      assert.ok(sensitivity && savedSensitivity)
      near(sensitivity.at_depreciation, savedSensitivity.at_depreciation)
      near(sensitivity.at_cash_purchases, savedSensitivity.at_cash_purchases)
    }
  })
}

test("valuation shows calculated distributable earnings and handles unavailable values", () => {
  const assumptions = { name: "Base" }
  const available = { assumptions, year_one_distributable_earnings_idr_million: 0 }
  const legacy = { assumptions }
  for (const sharePrice of [undefined, 1000]) {
    const [, table] = buildScenarioOutputTables([available, legacy, null], [available, legacy], "Rp", undefined, sharePrice)
    const column = table.headers.indexOf("Year 1 distributable earnings (total)")
    assert.ok(table.numeric_columns.includes(column))
    for (const row of table.rows) assert.equal(row.length, table.headers.length)
    assert.deepEqual(table.rows.map(row => row[column].text), ["0.00T", "—", "—"])
    assert.equal(table.rows[0][column].changed, undefined)
  }
})

test("rejects invalid terminal discount assumptions", () => {
  const bank = JSON.parse(readFileSync(new URL("../../data/bbca/analysis/analysis.json", import.meta.url)))
  const inputs = extractScenarioInputs(bank.bank_scenarios)
  const item = bank.bank_scenarios.results[0].assumptions
  for (const discount of [0, item.terminal_growth, NaN, Infinity]) {
    assert.equal(evaluateBankScenario({ ...item, cost_of_equity: discount }, inputs), null)
  }
  assert.ok(evaluateBankScenario({ ...item, cost_of_equity: item.terminal_growth + 0.00001 }, inputs))
})
