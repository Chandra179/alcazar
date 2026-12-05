import {
  ArrowLeftRight,
  Check,
  Plus,
  X,
} from "lucide-react"
import { Fragment, useEffect, useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"

import { CompareGroupedBarChart } from "@/components/charts/compare-grouped-bar-chart"
import {
  CompareMultiLineChart,
  type CompareChartUnit,
} from "@/components/charts/compare-multi-line-chart"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  buildAlignedAnnualSeries,
  buildCompanyEntries,
  buildPillar3Comparison,
  buildScenarioComparison,
  buildScorecardGroups,
  getLatestPeriodLabel,
  type ComparePeriodMode,
  type CompareSpan,
  type CompareTrendMetric,
} from "@/lib/compare-data"
import { useReport } from "@/lib/report-context"

const TREND_METRICS: { key: CompareTrendMetric; label: string; unit: CompareChartUnit }[] = [
  { key: "roe", label: "ROE", unit: "%" },
  { key: "nim", label: "NIM", unit: "%" },
  { key: "casa", label: "CASA", unit: "%" },
  { key: "npl", label: "NPL", unit: "%" },
  { key: "car", label: "CAR", unit: "%" },
  { key: "pe", label: "P/E", unit: "×" },
  { key: "pbv", label: "P/BV", unit: "×" },
  { key: "divYield", label: "Div Yield", unit: "%" },
]

function formatCurrency(val: number | null, symbol: string): string {
  if (val === null || !Number.isFinite(val)) return "—"
  return `${symbol} ${Math.round(val).toLocaleString()}`
}

function formatPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—"
  const pct = val <= 1 ? val * 100 : val
  return `${pct.toFixed(1)}%`
}

export function ComparePage() {
  const { companies, activeCompany, reportsByCompany, loadReports, reportErrors, loading, indexError, retryIndex } = useReport()
  const [searchParams, setSearchParams] = useSearchParams()

  const [span, setSpan] = useState<CompareSpan>("10")
  const [periodMode, setPeriodMode] = useState<ComparePeriodMode>("annual")
  const [showDeltas, setShowDeltas] = useState(true)
  const [compoundingKey, setCompoundingKey] = useState<"profitIndex" | "returnIndex">("profitIndex")
  const [ratioMetric, setRatioMetric] = useState<CompareTrendMetric>("roe")
  const [scenarioCase, setScenarioCase] = useState<"Downside" | "Base" | "Favorable">("Base")
  const [addOpen, setAddOpen] = useState(false)

  const selectedIds = useMemo(() => {
    const raw = searchParams.get("tickers") ?? ""
    const parsed = raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => companies.includes(s))
    const unique = Array.from(new Set(parsed)).slice(0, 4)
    if (unique.length >= 2) return unique

    const fallback: string[] = []
    if (activeCompany && companies.includes(activeCompany)) fallback.push(activeCompany)
    for (const c of companies) {
      if (!fallback.includes(c)) fallback.push(c)
      if (fallback.length >= Math.min(2, companies.length)) break
    }
    return fallback
  }, [searchParams, companies, activeCompany])

  const failedIds = selectedIds.filter((id) => reportErrors[id] && !reportsByCompany[id])
  const isSyncing = selectedIds.some((id) => !reportsByCompany[id] && !reportErrors[id])

  useEffect(() => {
    void loadReports(selectedIds)
  }, [selectedIds, loadReports])

  const updateTickers = (next: string[]) => {
    setSearchParams({ tickers: next.join(",") }, { replace: true })
  }

  const entries = useMemo(
    () => buildCompanyEntries(selectedIds, reportsByCompany),
    [selectedIds, reportsByCompany],
  )

  const scorecardGroups = useMemo(
    () => buildScorecardGroups(entries, periodMode),
    [entries, periodMode],
  )

  const compoundingSeries = useMemo(
    () => buildAlignedAnnualSeries(entries, compoundingKey, span),
    [entries, compoundingKey, span],
  )

  const ratioSeries = useMemo(
    () => buildAlignedAnnualSeries(entries, ratioMetric, span),
    [entries, ratioMetric, span],
  )

  const activeRatioMeta = TREND_METRICS.find((m) => m.key === ratioMetric) ?? TREND_METRICS[0]

  const pillar3Rows = useMemo(() => buildPillar3Comparison(entries), [entries])

  const { capitalChartData, assetQualityChartData, efficiencyChartData } = useMemo(() => {
    const buildChartData = (items: { match: string; label: string }[]) =>
      items
        .map((item) => {
          const row = pillar3Rows.find((r) => r.measure === item.match)
          if (!row) return null
          const comparable = row.cells.filter((cell) => cell.numeric !== null)
          const first = comparable[0]
          if (comparable.length < 2 || !first.scope || first.period === "—" ||
              comparable.some((cell) => cell.scope !== first.scope || cell.period !== first.period)) return null
          const point: { label: string; [companyId: string]: number | string | null } = {
            label: item.label,
          }
          comparable.forEach((cell) => {
            point[cell.id] = cell.numeric
          })
          return point
        })
        .filter((x): x is { label: string; [companyId: string]: number | string | null } => x !== null)

    return {
      capitalChartData: buildChartData([
        { match: "CET1 ratio", label: "CET1 Ratio" },
        { match: "Total capital ratio (CAR)", label: "Total CAR" },
        { match: "CET1 available after minimum capital", label: "CET1 Headroom" },
      ]),
      assetQualityChartData: buildChartData([
        { match: "Gross Stage 2 loan share", label: "Stage 2" },
        { match: "Gross Stage 3 loan share", label: "Stage 3 loan share" },
      ]),
      efficiencyChartData: buildChartData([
        { match: "Cost-to-income ratio", label: "Cost / Income" },
        { match: "Loan-to-deposit ratio", label: "LDR" },
      ]),
    }
  }, [pillar3Rows])

  const pillar3Groups = useMemo(() => {
    const capitalSet = new Set([
      "Common Equity Tier 1 (CET1)",
      "Risk-weighted assets",
      "CET1 ratio",
      "Total capital ratio (CAR)",
      "CET1 available after minimum capital",
      "Bank-specific CET1 buffer requirements",
    ])
    const assetSet = new Set([
      "Gross Stage 2 loan share",
      "Gross Stage 3 loan share",
    ])
    return [
      {
        title: "Capital Adequacy",
        rows: pillar3Rows.filter((r) => capitalSet.has(r.measure)),
      },
      {
        title: "Asset Quality",
        rows: pillar3Rows.filter((r) => assetSet.has(r.measure)),
      },
      {
        title: "Efficiency & Liquidity",
        rows: pillar3Rows.filter((r) => !capitalSet.has(r.measure) && !assetSet.has(r.measure)),
      },
    ].filter((g) => g.rows.length > 0)
  }, [pillar3Rows])

  const scenarioCards = useMemo(
    () => buildScenarioComparison(entries, scenarioCase),
    [entries, scenarioCase],
  )

  const availableToAdd = companies.filter((c) => !selectedIds.includes(c))

  if (loading && entries.length === 0) {
    return (
      <div className="flex min-h-[45vh] items-center text-sm text-muted-foreground">
        Loading companies from <code className="mx-1.5 font-mono">data/</code>…
      </div>
    )
  }

  if (indexError && companies.length === 0) {
    return (
      <div role="status" className="space-y-3 py-12">
        <p>The bank report index is unavailable.</p>
        <Button onClick={retryIndex}>Retry loading reports</Button>
      </div>
    )
  }

  if (companies.length < 2) {
    return (
      <div className="flex min-h-[50vh] flex-col items-start justify-center space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Need at least 2 companies</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Add another company under <code className="font-mono">data/</code> to use side-by-side comparison.
        </p>
        <Button asChild variant="outline" size="sm">
          <Link to="/">Back to Overview</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {/* Header & Sticky Selection Bar */}
      <header className="space-y-4 border-b pb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <ArrowLeftRight className="size-3.5" />
              <span>Peer Comparison</span>
              {isSyncing ? <span className="font-mono">· Syncing…</span> : null}
            </div>
            {failedIds.length > 0 && (
              <p role="status" className="mt-2 text-sm text-muted-foreground">
                Partial comparison. Could not load {failedIds.map((id) => id.toUpperCase()).join(", ")}.{" "}
                <button type="button" className="underline" onClick={() => void loadReports(failedIds)}>Retry</button>
                {" · "}<button type="button" className="underline" onClick={retryIndex}>Refresh report index</button>
              </p>
            )}
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {entries.map((e) => e.ticker).join(" vs ")}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Side-by-side benchmarking across annual compounding, Pillar 3 capital buffers, and stress valuation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDeltas((prev) => !prev)}
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              Mode:{" "}
              <span className="font-semibold text-teal-700 dark:text-teal-400">
                {showDeltas ? "Anchor + Deltas" : "Equal Peers"}
              </span>
            </button>

            <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
              {(["annual", "interim"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPeriodMode(mode)}
                  className={`rounded-sm px-2.5 py-1 font-medium transition-colors ${
                    periodMode === mode
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {mode === "annual" ? "Latest FY" : "Latest Interim"}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
              {(["5", "10", "all"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpan(s)}
                  className={`rounded-sm px-2.5 py-1 font-medium uppercase transition-colors ${
                    span === s
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {s === "all" ? "All" : `${s}Y`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Selected Company Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Comparing (2–4):</span>
          {entries.map((entry, idx) => (
            <span
              key={entry.id}
              className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium"
            >
              <span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />
              <span className="font-mono font-semibold">{entry.ticker}</span>
              {idx === 0 && showDeltas ? (
                <span className="text-[10px] uppercase text-muted-foreground">Anchor</span>
              ) : null}
              {entries.length > 2 ? (
                <button
                  type="button"
                  onClick={() => updateTickers(selectedIds.filter((id) => id !== entry.id))}
                  aria-label={`Remove ${entry.ticker}`}
                  className="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}

          {selectedIds.length < 4 && availableToAdd.length > 0 ? (
            <Popover open={addOpen} onOpenChange={setAddOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                >
                  <Plus className="size-3" />
                  <span>Add bank</span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-44 p-1">
                {availableToAdd.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      updateTickers([...selectedIds, c])
                      setAddOpen(false)
                    }}
                    className="flex w-full items-center justify-between rounded-sm px-2.5 py-1.5 font-mono text-xs uppercase hover:bg-accent"
                  >
                    <span>{c.toUpperCase()}</span>
                    <Plus className="size-3.5 opacity-60" />
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      </header>

      {/* Section 1: Executive Scorecard */}
      <section id="cmp-scorecard" className="scroll-mt-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Executive Scorecard</h2>
            <p className="text-xs text-muted-foreground">
              Green highlight marks directional leader; peer columns show delta vs. anchor when enabled.
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground">
            {periodMode === "annual" ? "Latest audited FY" : "Latest interim filing"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[640px] w-full border-collapse text-left text-xs">
            <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-[40%] py-2.5 pl-0 pr-4 font-medium">Measure</th>
                {entries.map((entry, idx) => (
                  <th
                    key={entry.id}
                    className={`py-2.5 text-right font-medium ${
                      idx === entries.length - 1 ? "pl-4 pr-0" : "px-4"
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="font-mono font-semibold text-foreground">
                        {entry.ticker}
                      </span>
                      {idx === 0 && showDeltas ? (
                        <span className="text-[10px] font-normal normal-case text-muted-foreground">
                          (Anchor)
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] font-normal normal-case text-muted-foreground">
                      {getLatestPeriodLabel(entry.report, periodMode)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {scorecardGroups.map((group) => (
                <Fragment key={group.title}>
                  <tr className="bg-muted/20">
                    <td
                      colSpan={entries.length + 1}
                      className="py-1.5 pl-0 pr-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {group.title}
                    </td>
                  </tr>
                  {group.rows.map((row) => (
                    <tr key={row.label} className="transition-colors hover:bg-accent/30">
                      <td className="py-2 pl-0 pr-4 font-medium">{row.label}</td>
                      {row.values.map((cell, idx) => (
                        <td
                          key={cell.id}
                          className={`py-2 text-right font-mono tabular-nums ${
                            idx === row.values.length - 1 ? "pl-4 pr-0" : "px-4"
                          }`}
                        >
                          <span
                            className={
                              cell.isBest
                                ? "inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300"
                                : ""
                            }
                          >
                            {cell.display}
                          </span>
                          {periodMode === "interim" && cell.period && cell.display !== "—" && (
                            <div className="text-[10px] text-muted-foreground">{cell.period}</div>
                          )}
                          {showDeltas && cell.delta ? (
                            <div className="text-[10px] text-muted-foreground">{cell.delta}</div>
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: 2-Up Trend Charts */}
      <section id="cmp-trends" className="scroll-mt-6 space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Compounding &amp; Ratio Trends</h2>
          <p className="text-xs text-muted-foreground">
            Aligned by fiscal year; compounding re-indexes to 100 at the start of the selected window.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Indexed Compounding (Base = 100)</h3>
                <p className="text-xs text-muted-foreground">
                  {compoundingKey === "profitIndex"
                    ? "Group profit trajectory"
                    : "Cumulative total return trajectory"}
                </p>
              </div>
              <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCompoundingKey("profitIndex")}
                  className={`rounded-sm px-2 py-1 font-medium ${
                    compoundingKey === "profitIndex"
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Profit
                </button>
                <button
                  type="button"
                  onClick={() => setCompoundingKey("returnIndex")}
                  className={`rounded-sm px-2 py-1 font-medium ${
                    compoundingKey === "returnIndex"
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Total Return
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {entries.map((e) => (
                <span key={e.id} className="inline-flex items-center gap-1.5 font-mono">
                  <span className="size-2 rounded-full" style={{ backgroundColor: e.color }} />
                  {e.ticker}
                </span>
              ))}
            </div>

            <CompareMultiLineChart
              data={compoundingSeries}
              entries={entries}
              unit="index"
              logScale
            />
          </div>

          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Ratio Trajectory</h3>
                <p className="text-xs text-muted-foreground">
                  Comparing {activeRatioMeta.label} across selected peers
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {TREND_METRICS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setRatioMetric(m.key)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      ratioMetric === m.key
                        ? "border-foreground bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <CompareMultiLineChart
              data={ratioSeries}
              entries={entries}
              unit={activeRatioMeta.unit}
            />
          </div>
        </div>
      </section>

      {/* Section 3: Pillar 3 & Risk Benchmarks */}
      <section id="cmp-risk" className="scroll-mt-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Pillar 3 &amp; Risk Benchmarks</h2>
          <p className="text-xs text-muted-foreground">
            Charts require a shared reporting date and scope. The table includes each bank’s available disclosures.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Capital &amp; Buffers</h3>
            <CompareGroupedBarChart data={capitalChartData} entries={entries} unit="%" />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Asset Quality</h3>
            <CompareGroupedBarChart data={assetQualityChartData} entries={entries} unit="%" />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Efficiency &amp; Liquidity</h3>
            <CompareGroupedBarChart data={efficiencyChartData} entries={entries} unit="%" />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[640px] w-full border-collapse text-left text-xs">
            <thead className="border-b text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="w-[40%] py-2.5 pl-0 pr-4 font-medium">Pillar 3 / Risk Measure</th>
                {entries.map((entry, idx) => {
                  const period = pillar3Rows
                    .flatMap((r) => r.cells)
                    .find((c) => c.id === entry.id && c.period)?.period
                  return (
                    <th
                      key={entry.id}
                      className={`py-2.5 text-right font-medium ${
                        idx === entries.length - 1 ? "pl-4 pr-0" : "px-4"
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="font-mono font-semibold text-foreground">
                          {entry.ticker}
                        </span>
                      </div>
                      {period ? (
                        <div className="mt-0.5 font-mono text-[10px] font-normal normal-case text-muted-foreground">
                          {period}
                        </div>
                      ) : null}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y">
              {pillar3Groups.map((group) => (
                <Fragment key={group.title}>
                  <tr className="bg-muted/20">
                    <td
                      colSpan={entries.length + 1}
                      className="py-1.5 pl-0 pr-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {group.title}
                    </td>
                  </tr>
                  {group.rows.map((row) => (
                    <tr key={row.measure} className="transition-colors hover:bg-accent/30">
                      <td className="py-2 pl-0 pr-4 font-medium">{row.measure}</td>
                      {row.cells.map((cell, idx) => (
                        <td
                          key={cell.id}
                          className={`py-2 text-right font-mono tabular-nums ${
                            idx === row.cells.length - 1 ? "pl-4 pr-0" : "px-4"
                          }`}
                        >
                          <span>{cell.display}</span>
                          {cell.display !== "—" && cell.scope ? (
                            <div className="text-[10px] text-muted-foreground">{cell.scope}</div>
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 4: Valuation & Stress Cases */}
      <section id="cmp-scenarios" className="scroll-mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">Valuation &amp; Stress Cases</h2>
            <p className="text-xs text-muted-foreground">
              Normalized ROE, cost of equity, implied per-share valuation, and 1-year stressed CET1 ratio.
            </p>
          </div>
          <div className="inline-flex rounded-md border bg-background p-0.5 text-xs">
            {(["Downside", "Base", "Favorable"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setScenarioCase(c)}
                className={`rounded-sm px-2.5 py-1 font-medium transition-colors ${
                  scenarioCase === c
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {scenarioCards.map((card) => (
            <div key={card.id} className="space-y-3 rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: card.color }} />
                  {card.ticker}
                </span>
                <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <Check className="size-3" />
                  {scenarioCase}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[11px] text-muted-foreground">Normalized ROE</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatPct(card.normalizedRoe)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Cost of Equity</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatPct(card.costOfEquity)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Dividend Value</div>
                  <div className="font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                    {formatCurrency(card.dividendValuePerShare, card.currencySymbol)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Residual Income</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatCurrency(card.residualIncomeValuePerShare, card.currencySymbol)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">Stressed CET1</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {card.stressedCet1Ratio !== null ? `${card.stressedCet1Ratio.toFixed(2)}%` : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted-foreground">CET1 Target</div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatPct(card.cet1Target)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
