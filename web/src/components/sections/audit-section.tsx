import { ChevronDown, ExternalLink, Search } from "lucide-react"
import katex from "katex"
import { useMemo, useState } from "react"

import "katex/dist/katex.min.css"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { mergePlainEnglishGlossary } from "@/lib/glossary-terms"
import type { AnalysisRule, AnalysisSource, GlossaryEntry } from "@/types/analysis"

interface AuditSectionProps {
  glossary: GlossaryEntry[]
  rules: AnalysisRule[]
  sources: Record<string, AnalysisSource>
}

function statusVariant(status: string): "positive" | "warning" | "negative" | "outline" {
  const s = status.toLowerCase()
  if (s === "pass" || s === "verified" || s === "supported") return "positive"
  if (s.includes("partial") || s.includes("gap")) return "warning"
  if (s === "fail" || s === "missing") return "negative"
  return "outline"
}

function Formula({ expression }: { expression: string }) {
  const html = katex.renderToString(expression, {
    displayMode: true,
    throwOnError: false,
  })

  return (
    <div
      className="mt-3 overflow-x-auto rounded-md bg-muted px-3 py-4 text-foreground"
      role="img"
      aria-label={expression}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

export function AuditSection({ glossary, rules, sources }: AuditSectionProps) {
  const mergedGlossary = useMemo(() => mergePlainEnglishGlossary(glossary), [glossary])
  const [expanded, setExpanded] = useState(false)
  const [tab, setTab] = useState<"glossary" | "formulas" | "rules">(
    mergedGlossary.length > 0 ? "glossary" : "rules",
  )
  const [hideNotApplicable, setHideNotApplicable] = useState(true)
  const [query, setQuery] = useState("")

  const filteredGlossary = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return mergedGlossary
    return mergedGlossary.filter(
      (g) =>
        g.term.toLowerCase().includes(q) ||
        g.meaning.toLowerCase().includes(q) ||
        (g.group ?? "").toLowerCase().includes(q),
    )
  }, [mergedGlossary, query])

  const applicableRuleCount = useMemo(
    () =>
      hideNotApplicable
        ? rules.filter((r) => r.status !== "not_applicable").length
        : rules.length,
    [rules, hideNotApplicable],
  )

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rules.filter((r) => {
      if (hideNotApplicable && r.status === "not_applicable") return false
      if (!q) return true
      return (
        r.rule.id.toLowerCase().includes(q) ||
        (r.rule.title ?? "").toLowerCase().includes(q) ||
        r.finding.toLowerCase().includes(q)
      )
    })
  }, [rules, query, hideNotApplicable])

  if (mergedGlossary.length === 0 && rules.length === 0) return null

  return (
    <section id="sec-audit" className="scroll-mt-14 space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-semibold tracking-tight">Glossary &amp; Audit</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {mergedGlossary.length} terms · {rules.length} rules
          </span>
        </div>

        <Button
          type="button"
          size="xs"
          variant="ghost"
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span>{expanded ? "Hide" : "Show"}</span>
          <ChevronDown
            className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </Button>
      </div>

      {expanded ? (
        <div className="space-y-4 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {mergedGlossary.length > 0 ? (
                <Button
                  type="button"
                  size="xs"
                  variant={tab === "glossary" ? "secondary" : "ghost"}
                  onClick={() => setTab("glossary")}
                >
                  Glossary ({mergedGlossary.length})
                </Button>
              ) : null}
              <Button
                type="button"
                size="xs"
                variant={tab === "formulas" ? "secondary" : "ghost"}
                onClick={() => setTab("formulas")}
              >
                Formulas (2)
              </Button>
              {rules.length > 0 ? (
                <Button
                  type="button"
                  size="xs"
                  variant={tab === "rules" ? "secondary" : "ghost"}
                  onClick={() => setTab("rules")}
                >
                  Rules ({applicableRuleCount})
                </Button>
              ) : null}
              {tab === "rules" ? (
                <Button
                  type="button"
                  size="xs"
                  variant={hideNotApplicable ? "outline" : "ghost"}
                  onClick={() => setHideNotApplicable((prev) => !prev)}
                  className="text-muted-foreground"
                >
                  {hideNotApplicable ? "Showing applicable" : "Showing all"}
                </Button>
              ) : null}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          {tab === "glossary" ? (
            <div className="min-w-0">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pr-4">Term</TableHead>
                    <TableHead>Meaning</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredGlossary.map((item) => (
                    <TableRow key={item.term}>
                      <TableCell className="pr-4 font-medium whitespace-nowrap">
                        {item.term}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{item.meaning}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : tab === "formulas" ? (
            <div className="grid gap-3 md:grid-cols-2">
              <article className="rounded-lg border bg-card p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Bank profitability
                </div>
                <h3 className="mt-2 text-base font-semibold">Net interest margin (NIM)</h3>
                <Formula expression={String.raw`\mathrm{NIM} = \frac{\text{Net interest income}}{\text{Average earning assets}} \times 100\%`} />
                <p className="mt-3 text-sm text-muted-foreground">
                  Compares interest income after funding costs with the average assets earning that income.
                  Match reporting scope and period. Label interim figures separately from annualized results.
                </p>
                <p className="mt-3 text-xs text-muted-foreground">Source: Bank-specific formula catalog</p>
              </article>
              <article className="rounded-lg border bg-card p-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Shareholder returns
                </div>
                <h3 className="mt-2 text-base font-semibold">Return on equity (ROE)</h3>
                <Formula expression={String.raw`\mathrm{ROE} = \frac{\text{Net income available to common shareholders}}{\text{Average common shareholders' equity}} \times 100\%`} />
                <p className="mt-3 text-sm text-muted-foreground">
                  Uses the period’s average equity to match income earned over time. A small, near-zero,
                  or negative equity balance can make ROE misleading.
                </p>
                <p className="mt-3 text-xs text-muted-foreground">Source: Fundamental analysis formula catalog</p>
              </article>
            </div>
          ) : (
            <div className="max-h-[480px] min-w-0 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Rule</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Finding</TableHead>
                    <TableHead>Sources</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRules.map((item) => (
                    <TableRow key={item.rule.id}>
                      <TableCell className="font-mono text-muted-foreground">
                        {item.number}
                      </TableCell>
                      <TableCell className="align-top whitespace-nowrap">
                        <div className="font-medium">
                          {item.rule.title ?? item.rule.id}
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                      </TableCell>
                      <TableCell className="max-w-md align-top">
                        <p>{item.finding}</p>
                        {item.gap ? (
                          <p className="mt-1 text-amber-700 dark:text-amber-400">
                            Gap: {item.gap}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col gap-1">
                          {(item.sources ?? []).slice(0, 2).map((srcKey) => {
                            const src = sources[srcKey]
                            if (!src) return null
                            return (
                              <a
                                key={srcKey}
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline dark:text-teal-400"
                              >
                                <span className="max-w-[140px] truncate">{src.title}</span>
                                <ExternalLink className="size-3 shrink-0 opacity-70" />
                              </a>
                            )
                          })}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}
