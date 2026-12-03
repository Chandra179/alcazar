import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { getReportTicker } from "@/lib/report-data"
import type { AnalysisReport } from "@/types/analysis"

interface ReportContextValue {
  report: AnalysisReport | null
  reportsByCompany: Record<string, AnalysisReport>
  companies: string[]
  activeCompany: string
  loading: boolean
  error: string
  selectCompany: (company: string) => Promise<void>
  loadReports: (companyIds: string[]) => Promise<void>
  reportErrors: Record<string, string>
  exportReport: () => void
}

const ReportContext = createContext<ReportContextValue | null>(null)

export function ReportProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [reportsByCompany, setReportsByCompany] = useState<Record<string, AnalysisReport>>({})
  const [companies, setCompanies] = useState<string[]>([])
  const [activeCompany, setActiveCompany] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const [reportErrors, setReportErrors] = useState<Record<string, string>>({})
  const cache = useRef(new Map<string, AnalysisReport>())
  const inFlight = useRef(new Map<string, Promise<AnalysisReport>>())
  const selection = useRef(0)
  const reportURLs = useRef<Record<string, string>>({})

  const fetchCompanyReport = useCallback((company: string): Promise<AnalysisReport> => {
    const cached = cache.current.get(company)
    if (cached) return Promise.resolve(cached)
    const pending = inFlight.current.get(company)
    if (pending) return pending

    const url = reportURLs.current[company] ?? `/__alcazar/reports/${encodeURIComponent(company)}.json`
    const request = (async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
        if (!res.ok) throw new Error(`Report request failed (${res.status})`)
        const parsed = (await res.json()) as AnalysisReport
        if (!Array.isArray(parsed?.yearly_sections) || parsed.company?.ticker?.toLowerCase() !== company) {
          throw new Error("Invalid report or issuer")
        }
        cache.current.set(company, parsed)
        setReportsByCompany((previous) => ({ ...previous, [company]: parsed }))
        setReportErrors((previous) => ({ ...previous, [company]: "" }))
        return parsed
      } catch (cause) {
        setReportErrors((previous) => ({ ...previous, [company]: `Could not load ${company.toUpperCase()}` }))
        throw cause
      } finally {
        inFlight.current.delete(company)
      }
    })()
    inFlight.current.set(company, request)
    return request
  }, [])

  const selectCompany = useCallback(async (company: string) => {
    const request = ++selection.current
    setLoading(true)
    setError("")
    try {
      const parsed = await fetchCompanyReport(company)
      if (selection.current !== request) return
      setReport(parsed)
      setActiveCompany(company)
    } catch {
      if (selection.current === request) setError(`Could not load ${company.toUpperCase()}.`)
    } finally {
      if (selection.current === request) setLoading(false)
    }
  }, [fetchCompanyReport])

  const loadReports = useCallback(async (companyIds: string[]) => {
    await Promise.allSettled(companyIds.map(fetchCompanyReport))
  }, [fetchCompanyReport])

  useEffect(() => {
    const controller = new AbortController()
    async function init() {
      try {
        const res = await fetch("/__alcazar/reports.json", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]), cache: "no-cache" })
        if (!res.ok) throw new Error("Could not load report index")
        const data = (await res.json()) as { companies?: string[]; reports?: Record<string, string> }
        if (controller.signal.aborted) return
        if (!Array.isArray(data.companies) || !data.companies.length) throw new Error("No bank reports available")
        reportURLs.current = data.reports ?? {}
        setCompanies(data.companies)
        await selectCompany(data.companies[0])
      } catch {
        if (controller.signal.aborted) return
        setLoading(false)
        setError("Could not load the bank report index.")
      }
    }
    void init()
    return () => {
      controller.abort()
    }
  }, [selectCompany])

  const exportReport = useCallback(() => {
    if (!report) return
    const ticker = (activeCompany || getReportTicker(report) || "alcazar").toLowerCase()
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${ticker}-analysis.json`
    link.click()
    URL.revokeObjectURL(url)
  }, [report, activeCompany])

  return (
    <ReportContext.Provider
      value={{
        report,
        reportsByCompany,
        companies,
        activeCompany,
        loading,
        error,
        selectCompany,
        loadReports,
        reportErrors,
        exportReport,
      }}
    >
      {children}
    </ReportContext.Provider>
  )
}

export function useReport(): ReportContextValue {
  const ctx = useContext(ReportContext)
  if (!ctx) throw new Error("useReport must be used within ReportProvider")
  return ctx
}
