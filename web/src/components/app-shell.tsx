import {
  ArrowLeftRight,
  BookOpen,
  CalendarRange,
  Check,
  ChevronsUpDown,
  Download,
  Hexagon,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  ShieldAlert,
  Sun,
  TrendingUp,
  X,
} from "lucide-react"
import { useEffect, useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useReport } from "@/lib/report-context"
import {
  extractAnnualSeries,
  extractGlossaryTerms,
  getSectionById,
  getSectionsByKind,
} from "@/lib/report-data"

export function AppShell() {
  const [dark, setDark] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [companyOpen, setCompanyOpen] = useState(false)
  const [companyQuery, setCompanyQuery] = useState("")
  const location = useLocation()
  const isCompare = location.pathname.startsWith("/compare")
  const { report, companies, activeCompany, error, indexError, retryIndex, selectCompany, exportReport } = useReport()
  const filteredCompanies = companies.filter((c) =>
    c.toLowerCase().includes(companyQuery.trim().toLowerCase()),
  )

  const annualSections = report ? getSectionsByKind(report, "annual") : []
  const annualSeries = report ? extractAnnualSeries(report) : []
  const hasRatios = annualSeries.some(
    (p) =>
      p.roe !== null ||
      p.roa !== null ||
      p.pe !== null ||
      p.pbv !== null ||
      p.divYield !== null ||
      p.nim !== null ||
      p.totalReturn !== null,
  )
  const hasRiskOrScenarios = Boolean(
    report &&
      (getSectionById(report, "yearly-bank-risk") ||
        getSectionById(report, "yearly-bank-scenarios") ||
        report.bank_scenarios?.results?.length),
  )
  const hasAudit = Boolean(
    report && (extractGlossaryTerms(report).length > 0 || (report.rules?.length ?? 0) > 0),
  )

  const navItems = isCompare
    ? [
        { id: "cmp-scorecard", label: "Scorecard", icon: LayoutDashboard },
        { id: "cmp-trends", label: "Trends", icon: TrendingUp },
        { id: "cmp-risk", label: "Pillar 3 & Risk", icon: ShieldAlert },
        { id: "cmp-scenarios", label: "Valuation & Stress", icon: CalendarRange },
      ]
    : report
      ? [
          { id: "sec-overview", label: "Summary", icon: LayoutDashboard },
          ...(hasRatios ? [{ id: "sec-ratios", label: "Ratios", icon: TrendingUp }] : []),
          ...(hasRiskOrScenarios
            ? [{ id: "sec-risk", label: "Risk & Stress", icon: ShieldAlert }]
            : []),
          ...(annualSections.length > 0
            ? [{ id: "sec-history", label: "History", icon: CalendarRange }]
            : []),
          ...(hasAudit ? [{ id: "sec-audit", label: "Glossary & Audit", icon: BookOpen }] : []),
        ]
      : []

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])

  const firstYear = annualSeries[0]?.label
  const lastYear = annualSeries[annualSeries.length - 1]?.label
  const span = firstYear && lastYear ? `FY${firstYear}–${lastYear}` : "No report"

  return (
    <div className="flex min-h-svh w-full bg-background">
      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-56 flex-col justify-between border-r bg-background transition-transform duration-200 md:sticky md:top-0 md:h-svh md:shrink-0 md:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b px-4 py-3.5">
            <a
              href="#sec-overview"
              onClick={() => setDrawerOpen(false)}
              className="flex min-w-0 items-center gap-2"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-teal-700 text-white dark:bg-teal-600">
                <Hexagon className="size-3.5" />
              </span>
              <span className="text-sm font-semibold tracking-tight">Alcazar</span>
            </a>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="md:hidden"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </Button>
          </div>

          <nav className="space-y-0.5 p-3" aria-label="Report sections">
            {companies.length > 1 ? (
              <div className="mb-3.5 grid grid-cols-2 gap-1 rounded-lg bg-muted/60 p-1">
                <Link
                  to="/"
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                    !isCompare
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <LayoutDashboard className="size-3.5" />
                  <span>Bank</span>
                </Link>
                <Link
                  to="/compare"
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                    isCompare
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ArrowLeftRight className="size-3.5" />
                  <span>Compare</span>
                </Link>
              </div>
            ) : null}
            {!isCompare && companies.length > 1 ? (
              <div className="mb-4">
                <Popover
                  open={companyOpen}
                  onOpenChange={(open) => {
                    setCompanyOpen(open)
                    if (!open) setCompanyQuery("")
                  }}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      role="combobox"
                      aria-expanded={companyOpen}
                      aria-label="Select company from data directory"
                      className="flex w-full items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          Selected Bank
                        </span>
                        <span className="truncate font-mono text-xs font-semibold uppercase">
                          {activeCompany ? activeCompany.toUpperCase() : "Select company"}
                        </span>
                      </span>
                      <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-44 p-1.5">
                    <div className="flex items-center gap-1.5 border-b px-2 pb-1.5">
                      <Search className="size-3.5 shrink-0 text-muted-foreground" />
                      <input
                        type="text"
                        value={companyQuery}
                        onChange={(e) => setCompanyQuery(e.target.value)}
                        placeholder="Search ticker…"
                        aria-label="Search company ticker"
                        className="w-full bg-transparent py-0.5 font-mono text-xs uppercase placeholder:normal-case placeholder:text-muted-foreground focus:outline-none"
                      />
                    </div>
                    <div className="mt-1 max-h-60 overflow-y-auto space-y-0.5">
                      {filteredCompanies.length === 0 ? (
                        <p className="px-2 py-2 text-center text-xs text-muted-foreground">
                          No matching company
                        </p>
                      ) : (
                        filteredCompanies.map((c) => {
                          const active = c === activeCompany
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => {
                                void selectCompany(c)
                                setCompanyOpen(false)
                                setCompanyQuery("")
                                setDrawerOpen(false)
                              }}
                              className={`flex w-full items-center justify-between rounded-sm px-2 py-1.5 font-mono text-xs uppercase transition-colors hover:bg-accent ${
                                active ? "bg-accent/60 font-semibold text-foreground" : "text-muted-foreground"
                              }`}
                            >
                              <span>{c.toUpperCase()}</span>
                              {active ? <Check className="size-3.5 text-foreground" /> : null}
                            </button>
                          )
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            ) : null}
            {navItems.map((item) => {
              const Icon = item.icon
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Icon className="size-4 shrink-0 opacity-75" />
                  <span className="truncate">{item.label}</span>
                </a>
              )
            })}
          </nav>
        </div>

        <div className="relative border-t px-3 py-2.5">
          {error ? (
            <div role="status" className="mb-2 text-xs text-rose-700 dark:text-rose-400">
              {error} {indexError && <button type="button" className="underline" onClick={retryIndex}>Retry</button>}
            </div>
          ) : null}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate font-mono">{span}</span>
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={exportReport}
                disabled={!report}
                title="Export JSON"
                aria-label="Export JSON"
              >
                <Download className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                onClick={() => setDark((prev) => !prev)}
                title={dark ? "Light mode" : "Dark mode"}
                aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              >
                {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {drawerOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/30 md:hidden"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Minimal Mobile Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/95 px-4 py-2.5 backdrop-blur md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-4" />
            </Button>
            <span className="text-sm font-semibold tracking-tight">Alcazar</span>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={exportReport}
              disabled={!report}
              aria-label="Export JSON"
            >
              <Download className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              onClick={() => setDark((prev) => !prev)}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl min-w-0 px-4 py-6 sm:px-8 sm:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
