import { ExternalLink, FileText, RotateCcw } from "lucide-react"
import { useEffect, useMemo, useState } from "react"

import { FinancialTable } from "@/components/financial-table"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  buildOwnerEarningsTable,
  buildScenarioOutputTables,
  evaluateBankScenario,
  scenarioValidationError,
  extractScenarioInputs,
} from "@/lib/bank-scenario-sim"
import { getPlainTermTooltipData } from "@/lib/glossary-terms"
import { useRulesMap } from "@/lib/rules-context"
import { getSectionSources } from "@/lib/report-data"
import type { BankScenarioCase, BankScenarios, ReportSection } from "@/types/analysis"

interface RiskStressSectionProps {
  ticker: string
  currencySymbol?: string
  bankRisk?: ReportSection
  scenarioSection?: ReportSection
  scenarios?: BankScenarios
}

function cloneDefaultCases(scenarios?: BankScenarios): BankScenarioCase[] {
  if (!scenarios?.results?.length) return []
  return scenarios.results
    .map((r) => r.assumptions ?? r.case)
    .filter((c): c is BankScenarioCase => Boolean(c))
    .map((c) => ({
      ...c,
      normalized_roe: c.normalized_roe ?? c.roe ?? 0,
      one_year_stress: c.one_year_stress ? { ...c.one_year_stress } : undefined,
    }))
}

function HeaderTerm({ text }: { text: string }) {
  const rulesById = useRulesMap()
  const tip = getPlainTermTooltipData(text, rulesById)
  if (!tip) return <>{text}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className="cursor-help underline decoration-dotted decoration-muted-foreground/60 underline-offset-4 focus-visible:outline-none"
        >
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-sm">
        <p>{tip.meaning}</p>
        {tip.formula ? (
          <p className="mt-1.5 border-t border-border/40 pt-1.5 font-mono text-[11px] opacity-90">
            {tip.formula}
          </p>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}

function InlinePctInput({
  value,
  step = 0.5,
  onChange,
  ariaLabel,
}: {
  value: number
  step?: number
  onChange: (pct: number) => void
  ariaLabel: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <span className="inline-flex items-baseline">
      <input
        type="number"
        step={step}
        min={0}
        max={100}
        aria-label={ariaLabel}
        value={draft ?? (Number.isFinite(value) ? Number((value * 100).toFixed(6)) : "")}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value)
          onChange(e.target.valueAsNumber)
        }}
        className="w-14 border-b border-dashed border-muted-foreground/40 bg-transparent text-right font-mono text-[13px] tabular-nums hover:border-foreground focus:border-solid focus:border-foreground focus:outline-none"
      />
      <span className="font-mono text-[13px]">%</span>
    </span>
  )
}

export function RiskStressSection({
  ticker,
  currencySymbol = "Rp",
  bankRisk,
  scenarioSection,
  scenarios,
}: RiskStressSectionProps) {

  const defaultCases = useMemo(() => cloneDefaultCases(scenarios), [scenarios])
  const [override, setOverride] = useState<{
    base: BankScenarioCase[]
    cases: BankScenarioCase[]
  } | null>(null)
  const [activePreset, setActivePreset] = useState<"mild" | "severe" | null>(null)
  const [manualPrice, setManualPrice] = useState<{ ticker: string; value: string }>()
  const [quote, setQuote] = useState<{ ticker: string; price: number | null; source?: string }>()
  const activeQuote = quote?.ticker === ticker ? quote : undefined
  const hasManualPrice = manualPrice?.ticker === ticker
  const sharePriceInput = hasManualPrice ? manualPrice.value : activeQuote?.price?.toString() ?? ""
  useEffect(() => {
    if (!ticker) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    fetch(`/api/quote?ticker=${encodeURIComponent(`${ticker}.JK`)}`, { signal, headers: { Accept: "application/json" } })
      .then(async (res) => {
        if (!res.ok || !res.headers.get("Content-Type")?.includes("application/json")) {
          throw new Error("Live quote unavailable")
        }
        const { price, source } = (await res.json()) as { price?: number; source?: string }
        if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) throw new Error("Invalid live quote")
        if (!controller.signal.aborted) setQuote({ ticker, price, source: typeof source === "string" ? source : undefined })
      })
      .catch(() => {
        if (!controller.signal.aborted) setQuote({ ticker, price: null })
      })
    return () => controller.abort()
  }, [ticker])
  const parsedSharePrice = useMemo(() => {
    const n = Number(sharePriceInput.replace(/,/g, "").trim())
    return Number.isFinite(n) && n > 0 ? n : null
  }, [sharePriceInput])
  const customCases = override && override.base === defaultCases ? override.cases : defaultCases

  const simInputs = useMemo(() => extractScenarioInputs(scenarios), [scenarios])
  const canSimulate = Boolean(simInputs && customCases.length > 0)

  const isModified = useMemo(
    () => canSimulate && JSON.stringify(customCases) !== JSON.stringify(defaultCases),
    [canSimulate, customCases, defaultCases],
  )

  const liveResults = useMemo(() => {
    if (!canSimulate || !simInputs) return scenarios?.results ?? []
    return customCases.map((c) => evaluateBankScenario(c, simInputs, scenarios?.owner_earnings_inputs))
  }, [canSimulate, customCases, scenarios?.owner_earnings_inputs, scenarios?.results, simInputs])

  const outputTables = useMemo(() => {
    if (canSimulate) {
      return buildScenarioOutputTables(
        liveResults,
        scenarios?.results,
        currencySymbol,
        customCases,
        parsedSharePrice,
      )
    }
    return scenarioSection?.tables?.filter((table) => table.title !== "Owner earnings inputs" &&
      table.title !== "Year 1 owner earnings sensitivity") ?? []
  }, [
    canSimulate,
    currencySymbol,
    customCases,
    liveResults,
    parsedSharePrice,
    scenarioSection?.tables,
    scenarios?.results,
  ])

  const sourceLinks = useMemo(() => {
    const seen = new Set<string>()
    const links: { text: string; url: string }[] = []
    for (const sec of [scenarioSection, bankRisk]) {
      if (!sec) continue
      for (const cell of getSectionSources(sec)) {
        for (const link of cell.links ?? []) {
          if (!seen.has(link.url)) {
            seen.add(link.url)
            links.push(link)
          }
        }
      }
    }
    return links
  }, [scenarioSection, bankRisk])

  if (!bankRisk && !scenarioSection && !scenarios?.results?.length) {
    return null
  }

  const updateCaseField = (idx: number, key: keyof BankScenarioCase, pctValue: number) => {
    const rate = pctValue / 100
    setOverride((prev) => {
      const current = prev && prev.base === defaultCases ? prev.cases : defaultCases
      return {
        base: defaultCases,
        cases: current.map((c, i) => (i === idx ? { ...c, [key]: rate } : c)),
      }
    })
  }

  const bankRiskTables = bankRisk?.tables ?? []
  const ownerEarningsEvidence = scenarioSection?.tables?.find((table) => table.title === "Owner earnings inputs")
  const ownerEarningsNote = scenarioSection?.paragraphs?.find((paragraph) => paragraph.label === "Owner earnings sensitivity")

  return (
    <section id="sec-risk" className="scroll-mt-14 space-y-5 border-b pb-10 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight">Risk &amp; Stress</h2>
            {scenarios?.period ? (
              <span className="font-mono text-xs text-muted-foreground">
                As of {scenarios.period}
              </span>
            ) : null}
            <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Current share price:</span>
              <span className="font-mono text-foreground">{currencySymbol}</span>
              <input
                type="text"
                inputMode="numeric"
                value={sharePriceInput}
                onChange={(e) => setManualPrice({ ticker, value: e.target.value })}
                placeholder="e.g. 3950"
                className="w-20 border-b border-border bg-transparent px-1 py-0.5 font-mono text-xs text-foreground placeholder:text-muted-foreground/50 focus:border-foreground focus:outline-none"
              />
            </label>
            {activeQuote?.price === null && !hasManualPrice ? (
              <span role="status" className="text-xs text-muted-foreground">
                Live quote unavailable. Enter a share price to calculate margin of safety.
              </span>
            ) : null}
            {activeQuote?.price != null && !hasManualPrice && activeQuote.source ? (
              <span className="text-xs text-muted-foreground">{activeQuote.source} · may be delayed</span>
            ) : null}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="text-muted-foreground underline decoration-dotted underline-offset-4 hover:text-foreground"
                >
                  How it works
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                <h3 className="mb-2 text-[13px] font-semibold text-foreground">
                  How to read Risk &amp; Stress
                </h3>
                <ul className="space-y-1.5 pl-4 text-xs leading-relaxed text-muted-foreground list-disc">
                  <li>
                    <strong className="text-foreground">What it is:</strong> Estimates what one
                    share could be worth and checks if the bank&apos;s safety cushion stays healthy
                    across three cases.
                  </li>
                  <li>
                    <strong className="text-foreground">Why we use it:</strong> Good years can hide
                    risk. Stress testing shows how much trouble the bank can handle in a bad year.
                  </li>
                  <li>
                    <strong className="text-foreground">How to read it:</strong> Compare{" "}
                    <strong className="text-foreground">Downside</strong> (bad year),{" "}
                    <strong className="text-foreground">Base</strong> (normal year), and{" "}
                    <strong className="text-foreground">Favorable</strong> (strong year).
                  </li>
                </ul>
              </PopoverContent>
            </Popover>
          </div>
          <p className="max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
            Banks earn money by lending out customer deposits—which means a bad economy can quickly
            hurt them. This section tests whether the bank has enough safety cushion to survive a
            bad year without cutting dividends or raising emergency cash, and what one share could
            be worth in a bad, normal, or good year.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {sourceLinks.length > 0 ? (
            <Sheet>
              <SheetTrigger asChild>
                <Button type="button" size="xs" variant="ghost">
                  <FileText className="size-3.5" />
                  Sources ({sourceLinks.length})
                </Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>Sources</SheetTitle>
                  <SheetDescription>
                    Primary filings and disclosures for Risk &amp; Stress.
                  </SheetDescription>
                </SheetHeader>
                <ul className="flex-1 divide-y overflow-y-auto px-5 py-3">
                  {sourceLinks.map((link) => (
                    <li key={link.url} className="py-2.5">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-start gap-1.5 text-[13px] leading-snug text-teal-700 hover:underline dark:text-teal-400"
                      >
                        <span>{link.text}</span>
                        <ExternalLink className="mt-0.5 size-3 shrink-0 opacity-70" />
                      </a>
                    </li>
                  ))}
                </ul>
              </SheetContent>
            </Sheet>
          ) : null}
        </div>
      </div>

      <div className="space-y-9">
        {canSimulate ? (
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-medium text-foreground/90">Valuation assumptions</h3>
                <p className="text-xs text-muted-foreground">
                  Pick a preset or edit any % to test how growth, risk, and dividend payout affect the bank.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="xs"
                      variant={activePreset === "mild" ? "default" : "outline"}
                      onClick={() => {
                        setActivePreset("mild")
                        setOverride({
                          base: defaultCases,
                          cases: defaultCases.map((c, i) =>
                            i === 0
                              ? {
                                  ...c,
                                  earnings_growth: c.earnings_growth - 0.015,
                                  rwa_growth: c.rwa_growth + 0.005,
                                  cost_of_equity: c.cost_of_equity + 0.01,
                                  payout: Math.max(0, c.payout - 0.1),
                                }
                              : i === 1
                                ? {
                                    ...c,
                                    earnings_growth: c.earnings_growth - 0.015,
                                    cost_of_equity: c.cost_of_equity + 0.005,
                                    payout: Math.max(0, c.payout - 0.05),
                                  }
                                : c,
                          ),
                        })
                      }}
                    >
                      Mild recession
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs leading-relaxed">
                    Models a mild slowdown (like the 2020 COVID-19 downturn): slower earnings
                    growth, slightly higher credit risk, and a modest dividend trim.
                  </TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="xs"
                      variant={activePreset === "severe" ? "default" : "outline"}
                      onClick={() => {
                        setActivePreset("severe")
                        setOverride({
                          base: defaultCases,
                          cases: defaultCases.map((c, i) =>
                            i === 0
                              ? {
                                  ...c,
                                  earnings_growth: c.earnings_growth - 0.05,
                                  rwa_growth: c.rwa_growth + 0.015,
                                  cost_of_equity: c.cost_of_equity + 0.02,
                                  payout: Math.max(0, c.payout - 0.2),
                                }
                              : i === 1
                                ? {
                                    ...c,
                                    earnings_growth: c.earnings_growth - 0.03,
                                    rwa_growth: c.rwa_growth + 0.005,
                                    cost_of_equity: c.cost_of_equity + 0.015,
                                    payout: Math.max(0, c.payout - 0.1),
                                  }
                                : c,
                          ),
                        })
                      }}
                    >
                      Severe crisis
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-xs text-xs leading-relaxed">
                    Models a severe downturn (like the 2008 global financial crisis or a sharp
                    credit squeeze): negative downside earnings, rising credit risk, higher cost of
                    equity, and steeper dividend cuts.
                  </TooltipContent>
                </Tooltip>
                {isModified || activePreset !== null ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setActivePreset(null)
                      setOverride(null)
                    }}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="size-3" />
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="border-b hover:bg-transparent">
                    <TableHead className="h-9 px-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Case
                    </TableHead>
                    <TableHead className="h-9 px-2 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      <HeaderTerm text="Earnings / RWA growth" />
                    </TableHead>
                    <TableHead className="h-9 px-2 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      <HeaderTerm text="Cost of equity / terminal growth" />
                    </TableHead>
                    <TableHead className="h-9 px-2 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      <HeaderTerm text="Payout target" />
                    </TableHead>
                    <TableHead className="h-9 px-2 text-right text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      <HeaderTerm text="Value at +1 pp cost" />
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customCases.map((c, idx) => {
                    const res = liveResults[idx]
                    const higherRate =
                      res?.dividend_value_at_cost_plus_1pp ?? res?.dividend_value_higher_rate
                    const baseRes = scenarios?.results?.[idx]
                    const baseHigherRate =
                      baseRes?.dividend_value_at_cost_plus_1pp ??
                      baseRes?.dividend_value_higher_rate ??
                      higherRate
                    const higherRateChanged =
                      isModified && higherRate != null && baseHigherRate != null && Math.round(higherRate) !== Math.round(baseHigherRate)
                    return (
                      <TableRow key={c.name} className="border-b/60 hover:bg-muted/30">
                        <TableCell className="px-2 py-2.5 font-normal">
                          {c.name}
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {c.name === "Downside"
                              ? "(Bad year / recession)"
                              : c.name === "Base"
                                ? "(Typical year)"
                                : c.name === "Favorable"
                                  ? "(Good year)"
                                  : ""}
                          </span>
                        </TableCell>
                        <TableCell className="px-2 py-2.5 text-right font-mono tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <InlinePctInput
                              value={c.earnings_growth}
                              onChange={(v) => updateCaseField(idx, "earnings_growth", v)}
                              ariaLabel={`${c.name} earnings growth`}
                            />
                            <span>/</span>
                            <InlinePctInput
                              value={c.rwa_growth}
                              onChange={(v) => updateCaseField(idx, "rwa_growth", v)}
                              ariaLabel={`${c.name} RWA growth`}
                            />
                          </span>
                        </TableCell>
                        <TableCell className="px-2 py-2.5 text-right font-mono tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <InlinePctInput
                              value={c.cost_of_equity}
                              onChange={(v) => updateCaseField(idx, "cost_of_equity", v)}
                              ariaLabel={`${c.name} cost of equity`}
                            />
                            <span>/</span>
                            <InlinePctInput
                              value={c.terminal_growth}
                              onChange={(v) => updateCaseField(idx, "terminal_growth", v)}
                              ariaLabel={`${c.name} terminal growth`}
                            />
                          </span>
                        </TableCell>
                        <TableCell className="px-2 py-2.5 text-right font-mono tabular-nums">
                          <InlinePctInput
                            value={c.payout}
                            step={1}
                            onChange={(v) => updateCaseField(idx, "payout", v)}
                            ariaLabel={`${c.name} payout target`}
                          />
                        </TableCell>
                        <td
                          className={`px-2 py-2.5 text-right font-mono tabular-nums ${
                            higherRateChanged ? "font-medium text-teal-700 dark:text-teal-400" : ""
                          }`}
                        >
                          {higherRate == null ? (
                            <span role="status" className="text-xs">{scenarioValidationError(c) ?? "Unavailable"}</span>
                          ) : `${currencySymbol}${Math.round(higherRate)}`}
                        </td>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}

        {outputTables.map((table, idx) => (
          <FinancialTable key={table.title ?? idx} table={table} />
        ))}

        {scenarios?.owner_earnings_inputs ? (
          <details className="space-y-4">
            <summary className="cursor-pointer text-sm font-medium">Bank owner earnings sensitivity</summary>
            {ownerEarningsNote?.text ? (
              <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground">{ownerEarningsNote.text}</p>
            ) : null}
            <FinancialTable table={buildOwnerEarningsTable(liveResults, customCases)} />
            {ownerEarningsEvidence ? <FinancialTable table={ownerEarningsEvidence} /> : null}
          </details>
        ) : null}

        {bankRiskTables.map((table, idx) => (
          <FinancialTable
            key={table.title ?? `risk-${idx}`}
            table={
              idx === 0 && !table.title
                ? { ...table, title: "Capital & asset quality" }
                : table
            }
          />
        ))}
      </div>
    </section>
  )
}
