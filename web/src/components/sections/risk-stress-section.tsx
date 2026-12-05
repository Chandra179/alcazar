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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  buildHistoryStyleStressTable,
  evaluateBankScenario,
  extractScenarioInputs,
} from "@/lib/bank-scenario-sim"
import { getSectionSources } from "@/lib/report-data"
import type {
  BankScenarioCase,
  BankScenarios,
  ReportSection,
} from "@/types/analysis"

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

  const liveResults = useMemo(() => {
    if (!canSimulate || !simInputs) return scenarios?.results ?? []
    return customCases.map((c) => evaluateBankScenario(c, simInputs, scenarios?.owner_earnings_inputs))
  }, [canSimulate, customCases, scenarios?.owner_earnings_inputs, scenarios?.results, simInputs])

  const outputTables = useMemo(() => {
    if (canSimulate) {
      const scenarioLabel =
        activePreset === "severe" ? "Severe crisis" : activePreset === "mild" ? "Mild recession" : "Base"
      const baselineResult = scenarios?.results?.[1] ?? scenarios?.results?.[0]
      const activeResult = liveResults[1] ?? liveResults[0]
      return [
        buildHistoryStyleStressTable(
          baselineResult,
          activeResult,
          scenarioLabel,
          currencySymbol,
          parsedSharePrice,
        ),
      ]
    }
    return scenarioSection?.tables?.filter((table) => table.title !== "Owner earnings inputs" &&
      table.title !== "Year 1 owner earnings sensitivity") ?? []
  }, [
    activePreset,
    canSimulate,
    currencySymbol,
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

  const bankRiskTables = (bankRisk?.tables ?? []).filter(
    (table) => !table.title?.startsWith("Issuer-reported CASA"),
  )

  return (
    <section id="sec-risk" className="scroll-mt-14 space-y-5 border-b pb-10 min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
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
                className="w-12 border-b border-border bg-transparent px-0.5 py-0.5 font-mono text-xs text-foreground placeholder:text-muted-foreground/50 focus:border-foreground focus:outline-none"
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
          <p className="w-full sm:max-w-3xl text-[13px] leading-relaxed text-muted-foreground">
            Banks earn money by lending out customer deposits—which means a bad economy can quickly
            hurt them. This section compares the bank&apos;s Baseline against a Mild recession or
            Severe crisis to test its capital cushion, dividend capacity, and fair value.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 self-start sm:ml-auto sm:self-auto">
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
        <div className="space-y-3">
          {canSimulate ? (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                                earnings_growth: c.earnings_growth - 0.02,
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
              {activePreset !== null ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Reset"
                  title="Reset"
                  onClick={() => {
                    setOverride(null)
                    setActivePreset(null)
                  }}
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              ) : null}
            </div>
          ) : null}
          {outputTables.map((table, idx) => (
            <FinancialTable key={table.title ?? idx} table={table} />
          ))}
        </div>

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
