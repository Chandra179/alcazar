import { ChevronDown, ExternalLink, Search, X } from "lucide-react"
import { lazy, Suspense, useMemo, useState } from "react"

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
  industry?: string
}

function statusVariant(status: string): "positive" | "warning" | "negative" | "outline" {
  const s = status.toLowerCase()
  if (s === "pass" || s === "verified" || s === "supported") return "positive"
  if (s.includes("partial") || s.includes("gap")) return "warning"
  if (s === "fail" || s === "missing") return "negative"
  return "outline"
}

const Formula = lazy(() => import("./audit-formula"))

const formulaCategories: Record<string, string> = {
  "bank-net-interest-margin": "Bank profitability",
  "return-on-equity": "Shareholder returns",
}

export function AuditSection({ glossary, rules, sources, industry }: AuditSectionProps) {
  const isBank = industry === "bank"
  const mergedGlossary = useMemo(
    () => mergePlainEnglishGlossary(glossary, { isBank }),
    [glossary, isBank],
  )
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

  const formulas = useMemo(
    () =>
      rules.filter(
        (item) =>
          item.rule.type === "formula" &&
          item.rule.formula &&
          (!hideNotApplicable || item.status !== "not_applicable"),
      ),
    [rules, hideNotApplicable],
  )
  const filter = query.trim().toLowerCase()
  const terms = filter.split(/\s+/).filter(Boolean)
  const visibleFormulas = formulas.filter(({ rule }) =>
    terms.every((term) => [rule.id, rule.name, rule.description, rule.formula]
      .some((value) => value?.toLowerCase().includes(term))),
  )

  if (mergedGlossary.length === 0 && rules.length === 0) return null

  return (
    <section id="sec-audit" className="scroll-mt-14 space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h2 className="text-xl font-semibold tracking-tight">Glossary &amp; Audit</h2>
          <span className="font-mono text-xs text-muted-foreground">
            {mergedGlossary.length} terms · {applicableRuleCount} rules
          </span>
        </div>

        <Button
          type="button"
          size="xs"
          variant="ghost"
          aria-expanded={expanded}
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
            <div className="flex flex-wrap items-center gap-1.5">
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
                aria-pressed={tab === "formulas"}
                variant={tab === "formulas" ? "secondary" : "ghost"}
                onClick={() => setTab("formulas")}
              >
                Formulas ({formulas.length})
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
                aria-label={tab === "formulas" ? "Search formulas" : "Filter results"}
                placeholder={tab === "formulas" ? "Search formulas" : "Filter..."}
                className="h-8 pr-9 pl-8 text-sm"
              />
              {query && (
                <Button type="button" size="icon-xs" variant="ghost"
                  aria-label="Clear search" className="absolute top-1 right-1"
                  onClick={() => setQuery("")}
                >
                  <X />
                </Button>
              )}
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
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,26rem),1fr))] gap-3">
              {visibleFormulas.length === 0 && (
                <p role="status" className="col-span-full border-y py-6 text-sm text-muted-foreground">
                  {filter ? "No formulas match your search." : "No formulas are available for this report."}
                </p>
              )}
              {visibleFormulas.map(({ rule }) => (
                <article key={rule.id} className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-3 sm:p-4">
                  <header>
                    {(rule.category || formulaCategories[rule.id]) && (
                      <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                        {rule.category || formulaCategories[rule.id]}
                      </p>
                    )}
                    <h3 className="text-base leading-snug font-semibold">{rule.name ?? rule.description ?? rule.id}</h3>
                  </header>
                  <Suspense fallback={<code>{rule.formula}</code>}>
                    <Formula expression={rule.formula ?? ""} latex={rule.formula_latex} />
                  </Suspense>
                  {rule.name && rule.description && rule.description !== rule.name && (
                    <p className="text-sm leading-relaxed text-muted-foreground">{rule.description}</p>
                  )}
                  {isBank && rule.id === "owner-earnings" && (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      For banks, estimate distributable earnings using sustainable common earnings,
                      capital needs, and applicable liquidity and payout restrictions. This formula
                      is shown as a reference.
                    </p>
                  )}
                  {(rule.id === "bank-distributable-earnings" || rule.id === "bank-owner-earnings-sensitivity") && rule.applies_when && (
                    <p className="text-sm leading-relaxed text-muted-foreground">{rule.applies_when}</p>
                  )}
                  {rule.source && (
                    <p className="mt-auto text-xs leading-relaxed text-muted-foreground">Source: {rule.source}</p>
                  )}
                </article>
              ))}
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
