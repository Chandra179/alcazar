import assert from "node:assert/strict"
import { test } from "node:test"
import { buildScorecardGroups } from "../src/lib/compare-data.ts"

function company(id, kind, year, measure, heading, text, value) {
  return {
    id,
    report: {
      yearly_sections: [{
        kind,
        period_label: kind === "annual" ? year : `${year} interim`,
        tables: [{ headers: ["Measure", heading], current_column: 1, rows: [[{ text: measure }, { text, value }]] }],
      }],
    },
  }
}

test("unmatched fiscal years do not produce rankings or deltas", () => {
  const companies = [
    company("bbca", "annual", "2025", "Group profit", "2025", "57.56T", 57.56),
    company("bmri", "annual", "2024", "Group profit", "2024", "61.17T", 61.17),
  ]
  const { values } = buildScorecardGroups(companies, "annual")[0].rows[0]
  assert.ok(values.every((cell) => !cell.isBest && cell.delta === ""))
})

test("June group profit is compared in the same month", () => {
  const companies = [
    company("bbca", "interim", "2026", "Group · January–June profit", "2026 matched period", "20.50T", 20.5),
    company("bmri", "interim", "2026", "Group · January–June profit", "2026 matched period", "22.50T", 22.5),
  ]
  const { values } = buildScorecardGroups(companies, "interim")[0].rows[0]
  assert.equal(values[1].period, "2026-06")
  assert.equal(values[1].delta, "+2.0T")
  assert.equal(values[1].isBest, true)
})
