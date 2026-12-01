import { BarChart3, Table2 } from "lucide-react"
import { useState } from "react"

import { AnnualReturnsChart } from "@/components/charts/annual-returns-chart"
import { RatiosSmallMultiples } from "@/components/charts/ratios-small-multiples"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { AnalysisRule, AnnualPoint } from "@/types/analysis"

interface RatiosSectionProps {
  series: AnnualPoint[]
  rules?: AnalysisRule[]
}

const METRICS: {
  key: keyof AnnualPoint
  label: string
  ruleId?: string
  meaning: string
  formula: string
  unit: string
  decimals: number
}[] = [
  {
    key: "roe",
    label: "Return on equity (ROE)",
    ruleId: "return-on-equity",
    meaning: "Net profit available to common shareholders compared with average common equity.",
    formula: "(net_income_available_to_common_shareholders / average_common_shareholders_equity) * 100",
    unit: "%",
    decimals: 2,
  },
  {
    key: "roa",
    label: "Return on assets (ROA)",
    ruleId: "return-on-assets",
    meaning: "Net profit compared with average total assets.",
    formula: "(net_earnings / average_total_assets) * 100",
    unit: "%",
    decimals: 2,
  },
  {
    key: "nim",
    label: "Net interest margin (NIM)",
    ruleId: "bank-net-interest-margin",
    meaning: "Net interest income compared with average earning assets.",
    formula: "(net_interest_income / average_earning_assets) * 100",
    unit: "%",
    decimals: 2,
  },
  {
    key: "pe",
    label: "Price / earnings (P/E)",
    ruleId: "price-earnings-ratio",
    meaning: "Share price compared with annual earnings per share.",
    formula: "share_price / earnings_per_share",
    unit: "×",
    decimals: 1,
  },
  {
    key: "pbv",
    label: "Price / book value (P/BV)",
    ruleId: "price-to-book-ratio",
    meaning: "Share price compared with book value per common share.",
    formula: "market_price_per_share / book_value_per_common_share",
    unit: "×",
    decimals: 2,
  },
  {
    key: "divYield",
    label: "Dividend yield",
    ruleId: "dividend-yield",
    meaning: "Annual cash dividends per share as a percentage of the share price.",
    formula: "(annual_dividends_per_share / share_price) * 100",
    unit: "%",
    decimals: 2,
  },
  {
    key: "totalReturn",
    label: "Annual total return",
    meaning: "Share-price change plus cash dividends during the year, before tax and trading fees.",
    formula: "((current_share_price - prior_share_price + cash_dividends_per_share) / prior_share_price) * 100",
    unit: "%",
    decimals: 2,
  },
]

function RatioTerm({
  text,
  meaning,
  formula,
}: {
  text: string
  meaning: string
  formula: string
}) {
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
        <div className="space-y-1.5">
          <p>{meaning}</p>
          <p className="text-xs">
            <span className="font-medium">Formula: </span>
            <code className="break-words">{formula}</code>
          </p>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}

export function RatiosSection({ series, rules = [] }: RatiosSectionProps) {
  const [view, setView] = useState<"table" | "charts">("table")
  const rulesById = new Map(rules.map((item) => [item.rule.id, item.rule]))

  const rows = METRICS.map((m) => {
    const vals = series
      .map((p) => ({ label: p.label, v: p[m.key] as number | null }))
      .filter((x): x is { label: string; v: number } => x.v !== null)
    if (vals.length === 0) return null
    const latest = vals[vals.length - 1]
    const previous = vals[vals.length - 2] ?? null
    const rule = m.ruleId ? rulesById.get(m.ruleId) : undefined
    return {
      ...m,
      latest,
      previous,
      meaning: rule?.description ?? m.meaning,
      formula: rule?.formula ?? m.formula,
    }
  }).filter((r): r is NonNullable<typeof r> => r !== null)

  if (rows.length === 0) return null

  const hasReturns = series.some((p) => p.totalReturn !== null)

  return (
    <section id="sec-ratios" className="scroll-mt-14 space-y-5 border-b pb-10 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Ratios &amp; Valuation</h2>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={view === "table" ? "secondary" : "ghost"}
            onClick={() => setView("table")}
            title="Table view"
          >
            <Table2 className="size-3.5" />
            Table
          </Button>
          <Button
            type="button"
            size="xs"
            variant={view === "charts" ? "secondary" : "ghost"}
            onClick={() => setView("charts")}
            title="Chart view"
          >
            <BarChart3 className="size-3.5" />
            Charts
          </Button>
        </div>
      </div>

      {view === "table" ? (
        <div className="min-w-0">
          <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
            Compare the latest annual result with the previous year. Use Charts to see the longer history.
          </p>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pr-4">Ratio</TableHead>
                <TableHead className="text-right">Latest annual result</TableHead>
                <TableHead className="text-right">Previous year</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.key}>
                  <TableCell className="pr-4 font-medium whitespace-nowrap">
                    <RatioTerm text={r.label} meaning={r.meaning} formula={r.formula} />
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {r.latest.v.toFixed(r.decimals)}
                    {r.unit}
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      ({r.latest.label})
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                    {r.previous ? (
                      <>
                        {r.previous.v.toFixed(r.decimals)}
                        {r.unit}
                        <span className="ml-1.5 text-xs font-normal">
                          ({r.previous.label})
                        </span>
                      </>
                    ) : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="space-y-6">
          <RatiosSmallMultiples data={series} />
          {hasReturns ? (
            <div className="min-w-0 space-y-2 pt-2">
              <h3 className="text-sm font-medium">Annual Total Return (%)</h3>
              <AnnualReturnsChart data={series} />
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
