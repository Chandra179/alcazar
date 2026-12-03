import {
  extractAnnualSeries,
  extractRowCell,
  getReportTicker,
  getSectionById,
  getSectionsByKind,
  reportCellNumber,
} from "@/lib/report-data"
import type { AnalysisReport, AnnualPoint } from "@/types/analysis"

export const PEER_COLORS = ["#0f766e", "#4f46e5", "#d97706", "#e11d48"] as const

export interface CompareCompanyEntry {
  id: string
  ticker: string
  name: string
  color: string
  report: AnalysisReport
}

export type CompareSpan = "5" | "10" | "all"
export type ComparePeriodMode = "annual" | "interim"
export type CompareTrendMetric =
  | "profitIndex"
  | "returnIndex"
  | "roe"
  | "nim"
  | "casa"
  | "npl"
  | "car"
  | "pe"
  | "pbv"
  | "divYield"

export type Directionality = "high" | "low" | "neutral"

export interface ScorecardRow {
  label: string
  measurePrefix: string
  unit: "T" | "%" | "×"
  dir: Directionality
  values: {
    id: string
    display: string
    numeric: number | null
    delta: string
    isBest: boolean
  }[]
}

export interface ScorecardGroup {
  title: string
  rows: ScorecardRow[]
}

export interface AlignedSeriesPoint {
  year: number
  label: string
  [companyId: string]: number | string | null
}

export interface Pillar3Row {
  measure: string
  cells: {
    id: string
    display: string
    numeric: number | null
    period: string
    scope: string
  }[]
}

export interface ScenarioCompareCard {
  id: string
  ticker: string
  color: string
  currencySymbol: string
  normalizedRoe: number | null
  costOfEquity: number | null
  earningsGrowth: number | null
  rwaGrowth: number | null
  payout: number | null
  dividendValuePerShare: number | null
  residualIncomeValuePerShare: number | null
  stressedCet1Ratio: number | null
  cet1Target: number | null
}

export function buildCompanyEntries(
  selectedIds: string[],
  reportsByCompany: Record<string, AnalysisReport>,
): CompareCompanyEntry[] {
  const entries: CompareCompanyEntry[] = []
  selectedIds.forEach((id, idx) => {
    const report = reportsByCompany[id]
    if (!report) return
    const ticker = report.company?.ticker || getReportTicker(report) || id.toUpperCase()
    const name = report.company?.short_name || report.company?.name || ticker
    entries.push({
      id,
      ticker: ticker.toUpperCase(),
      name,
      color: PEER_COLORS[idx % PEER_COLORS.length],
      report,
    })
  })
  return entries
}

export function getLatestPeriodLabel(
  report: AnalysisReport,
  mode: ComparePeriodMode,
): string {
  const sections = getSectionsByKind(report, mode)
  const sec = sections[0]
  if (!sec) return "—"
  if (mode === "annual") {
    return sec.period_label ? `FY${sec.period_label}` : "FY"
  }
  const table = sec.tables?.[0]
  if (table) {
    const col =
      table.current_column && table.current_column > 0
        ? table.current_column
        : Math.max(0, table.headers.length - 1)
    if (table.headers[col]) return table.headers[col]
  }
  return sec.period_label || "Interim"
}

function formatDelta(val: number | null, base: number | null, unit: "T" | "%" | "×"): string {
  if (val === null || base === null) return ""
  const diff = val - base
  if (Math.abs(diff) < 1e-6) return "0.00"
  const sign = diff > 0 ? "+" : ""
  if (unit === "%") return `${sign}${diff.toFixed(2)}pp`
  if (unit === "×") return `${sign}${diff.toFixed(2)}×`
  return `${sign}${diff.toFixed(1)}T`
}

const SCORECARD_SPEC: {
  title: string
  rows: {
    label: string
    prefix: string
    interimPrefix?: string
    interimLabel?: string
    unit: "T" | "%" | "×"
    dir: Directionality
    annualOnly?: boolean
  }[]
}[] = [
  {
    title: "Scale & Funding",
    rows: [
      { label: "Group profit", prefix: "Group profit", interimPrefix: "Group · January–September profit", unit: "T", dir: "high" },
      { label: "Loans (group)", prefix: "Loans (group)", interimPrefix: "Loans · group", unit: "T", dir: "neutral" },
      { label: "Customer deposits (group)", prefix: "Customer deposits (group)", unit: "T", dir: "neutral" },
      { label: "CASA mix", prefix: "Low-cost deposit mix (CASA)", unit: "%", dir: "high" },
    ],
  },
  {
    title: "Profitability",
    rows: [
      { label: "Return on equity (ROE)", prefix: "Return on equity", interimLabel: "ROE (bank only)", unit: "%", dir: "high" },
      { label: "Return on assets (ROA)", prefix: "Return on assets", interimPrefix: "Return on assets (before tax)",
        interimLabel: "ROA (before tax, bank only)", unit: "%", dir: "high" },
      { label: "Net interest margin (NIM)", prefix: "Net interest margin", interimLabel: "NIM (bank only)", unit: "%", dir: "high" },
    ],
  },
  {
    title: "Asset Quality & Capital",
    rows: [
      { label: "Gross NPL (bank only)", prefix: "Gross non-performing loans", interimPrefix: "Gross NPL", unit: "%", dir: "low" },
      { label: "Capital adequacy (CAR)", prefix: "Capital adequacy ratio", interimPrefix: "Capital adequacy · group", unit: "%", dir: "high" },
    ],
  },
  {
    title: "Valuation & Shareholder Return",
    rows: [
      { label: "Price / earnings (P/E)", prefix: "Price / earnings", unit: "×", dir: "low", annualOnly: true },
      { label: "Price / book (P/BV)", prefix: "Price / book value", unit: "×", dir: "low", annualOnly: true },
      { label: "Dividend yield", prefix: "Dividend yield", unit: "%", dir: "high", annualOnly: true },
      { label: "Dividend payout", prefix: "Dividend payout", unit: "%", dir: "neutral", annualOnly: true },
      {
        label: "Return incl. cash dividends",
        prefix: "Return including cash dividends",
        unit: "%",
        dir: "high",
        annualOnly: true,
      },
    ],
  },
]

export function buildScorecardGroups(
  entries: CompareCompanyEntry[],
  mode: ComparePeriodMode,
): ScorecardGroup[] {
  if (entries.length === 0) return []
  return SCORECARD_SPEC.map((grp) => {
    const rows: ScorecardRow[] = grp.rows
      .filter((r) => !(mode === "interim" && r.annualOnly))
      .map((spec) => {
        const prefix = mode === "interim" ? (spec.interimPrefix ?? spec.prefix) : spec.prefix
        const raw = entries.map((e) => {
          const sec = getSectionsByKind(e.report, mode)[0]
          const cell = extractRowCell(sec, prefix)
          const display = cell?.text ?? "—"
          const numeric = reportCellNumber(cell)
          return { id: e.id, display, numeric }
        })
        const validNums = raw.map((r) => r.numeric).filter((v): v is number => v !== null)
        let bestVal: number | null = null
        if (validNums.length > 1) {
          if (spec.dir === "high") bestVal = Math.max(...validNums)
          if (spec.dir === "low") bestVal = Math.min(...validNums)
        }
        const anchorNum = raw[0]?.numeric ?? null
        return {
          label: mode === "interim" ? (spec.interimLabel ?? spec.label) : spec.label,
          measurePrefix: prefix,
          unit: spec.unit,
          dir: spec.dir,
          values: raw.map((r, idx) => ({
            id: r.id,
            display: r.display,
            numeric: r.numeric,
            delta: idx > 0 ? formatDelta(r.numeric, anchorNum, spec.unit) : "",
            isBest: bestVal !== null && r.numeric !== null && Math.abs(r.numeric - bestVal) < 1e-6,
          })),
        }
      })
    return { title: grp.title, rows }
  }).filter((g) => g.rows.length > 0)
}

export function buildAlignedAnnualSeries(
  entries: CompareCompanyEntry[],
  metric: CompareTrendMetric,
  span: CompareSpan,
): AlignedSeriesPoint[] {
  if (entries.length === 0) return []

  const seriesById = new Map<string, AnnualPoint[]>()
  const yearSet = new Set<number>()

  for (const e of entries) {
    const pts = extractAnnualSeries(e.report)
    seriesById.set(e.id, pts)
    for (const p of pts) yearSet.add(p.year)
  }

  let years = Array.from(yearSet).sort((a, b) => a - b)
  if (span === "5") years = years.slice(-5)
  else if (span === "10") years = years.slice(-10)

  const baseById = new Map<string, number>()
  if (metric === "profitIndex" || metric === "returnIndex") {
    const sourceKey = metric === "profitIndex" ? "profit" : "returnIndex"
    const baseline = years.find((year) => entries.every((entry) => {
      const value = seriesById.get(entry.id)?.find((point) => point.year === year)?.[sourceKey]
      return value != null && value > 0
    }))
    for (const e of entries) {
      const value = seriesById.get(e.id)?.find((point) => point.year === baseline)?.[sourceKey]
      if (value != null) baseById.set(e.id, value)
    }
    if (baseline !== undefined) years = years.filter((year) => year >= baseline)
  }

  return years.map((year) => {
    const point: AlignedSeriesPoint = { year, label: String(year) }
    for (const e of entries) {
      const match = (seriesById.get(e.id) ?? []).find((p) => p.year === year)
      if (!match) {
        point[e.id] = null
        continue
      }
      if (metric === "profitIndex" || metric === "returnIndex") {
        const sourceVal = metric === "profitIndex" ? match.profit : match.returnIndex
        const base = baseById.get(e.id)
        point[e.id] =
          sourceVal !== null && base ? Number(((sourceVal / base) * 100).toFixed(2)) : null
      } else {
        point[e.id] = match[metric]
      }
    }
    return point
  })
}

const PILLAR3_MEASURES = [
  "Gross Stage 2 loan share",
  "Gross Stage 3 loan share",
  "Common Equity Tier 1 (CET1)",
  "Risk-weighted assets",
  "CET1 ratio",
  "Total capital ratio (CAR)",
  "CET1 available after minimum capital",
  "Bank-specific CET1 buffer requirements",
  "Cost-to-income ratio",
  "Loan-to-deposit ratio",
  "Published regulatory loan-to-deposit ratio",
  "Credit cost ratio (YTD)",
  "NPL coverage proxy",
  "Deposit cost ratio (YTD)",
  "Basel III leverage ratio",
  "Liquidity coverage ratio (LCR)",
  "Net stable funding ratio (NSFR)",
]

function extractLatestPillar3Cell(
  report: AnalysisReport,
  measure: string,
): { display: string; numeric: number | null; period: string; scope: string } {
  const section = getSectionById(report, "yearly-bank-risk")
  for (const table of section?.tables ?? []) {
    const row = table.rows.find((r) => r[0]?.text.trim() === measure)
    const current = table.current_column
    if (!row || current == null || current < 1) continue
    const scope = row[table.headers.findIndex((header) => header.toLowerCase() === "scope")]?.text ?? ""
    const display = row[current]?.text.trim() ?? "—"
    return { display, numeric: reportCellNumber(row[current]), period: table.periods?.[current] || table.headers[current] || "—", scope }
  }
  return { display: "—", numeric: null, period: "—", scope: "" }
}

export function buildPillar3Comparison(entries: CompareCompanyEntry[]): Pillar3Row[] {
  return PILLAR3_MEASURES.map((measure) => ({
    measure,
    cells: entries.map((e) => ({
      id: e.id,
      ...extractLatestPillar3Cell(e.report, measure),
    })),
  })).filter((row) => row.cells.some((c) => c.display !== "—"))
}

export function buildScenarioComparison(
  entries: CompareCompanyEntry[],
  caseName: "Downside" | "Base" | "Favorable",
): ScenarioCompareCard[] {
  return entries.map((e) => {
    const res = e.report.bank_scenarios?.results?.find((r) => {
      const a = r.assumptions ?? r.case
      return a?.name?.toLowerCase() === caseName.toLowerCase()
    })
    const a = res?.assumptions ?? res?.case
    const stressedCet1 = res?.stressed_cet1_idr_million ?? res?.stressed_cet1 ?? null
    const stressedRwa = res?.stressed_rwa_idr_million ?? res?.stressed_rwa ?? null
    const stressedCet1Ratio =
      stressedCet1 !== null && stressedRwa && stressedRwa > 0
        ? (stressedCet1 / stressedRwa) * 100
        : null

    return {
      id: e.id,
      ticker: e.ticker,
      color: e.color,
      currencySymbol: e.report.company?.currency_symbol ?? "Rp",
      normalizedRoe: a ? (a.normalized_roe ?? a.roe ?? null) : null,
      costOfEquity: a?.cost_of_equity ?? null,
      earningsGrowth: a?.earnings_growth ?? null,
      rwaGrowth: a?.rwa_growth ?? null,
      payout: a?.payout ?? null,
      dividendValuePerShare: res?.dividend_value_per_share ?? res?.dividend_value ?? null,
      residualIncomeValuePerShare:
        res?.residual_income_value_per_share ?? res?.residual_value ?? null,
      stressedCet1Ratio,
      cet1Target: a?.cet1_target ?? null,
    }
  })
}
