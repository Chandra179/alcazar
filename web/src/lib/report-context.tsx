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
  indexError: boolean
  retryIndex: () => void
  exportReport: () => void
}

async function readReport(response: Response, company: string): Promise<AnalysisReport> {
  if (!response.ok) throw new Error(`Report request failed (${response.status})`)
  const report = (await response.json()) as AnalysisReport
  if (!Array.isArray(report?.yearly_sections) || report.company?.ticker?.toLowerCase() !== company) {
    throw new Error("Invalid report or issuer")
  }
  return report
}

const ReportContext = createContext<ReportContextValue | null>(null)

export function ReportProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [reportsByCompany, setReportsByCompany] = useState<Record<string, AnalysisReport>>({})
  const [companies, setCompanies] = useState<string[]>([])
  const [activeCompany, setActiveCompany] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [indexError, setIndexError] = useState(false)
  const [indexAttempt, setIndexAttempt] = useState(0)
  const retryIndex = useCallback(() => setIndexAttempt((attempt) => attempt + 1), [])

  const [reportErrors, setReportErrors] = useState<Record<string, string>>({})
  const cache = useRef(new Map<string, AnalysisReport>())
  const inFlight = useRef(new Map<string, Promise<AnalysisReport>>())
  const selection = useRef(0)
  const reportURLs = useRef<Record<string, string>>({})
  const activeTicker = useRef("")
  const requestedTicker = useRef("")

  const fetchCompanyReport = useCallback((company: string): Promise<AnalysisReport> => {
    const cached = cache.current.get(company)
    if (cached) return Promise.resolve(cached)
    const pending = inFlight.current.get(company)
    if (pending) return pending

    const index = reportURLs.current
    const url = index[company] ?? `/__alcazar/reports/${encodeURIComponent(company)}.json`
    const request = (async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
        const parsed = await readReport(res, company)
        if (reportURLs.current === index) {
          cache.current.set(company, parsed)
          setReportsByCompany((previous) => ({ ...previous, [company]: parsed }))
          setReportErrors((previous) => ({ ...previous, [company]: "" }))
        }
        return parsed
      } catch (cause) {
        if (reportURLs.current === index) {
          setReportErrors((previous) => ({ ...previous, [company]: `Could not load ${company.toUpperCase()}` }))
        }
        throw cause
      } finally {
        if (reportURLs.current === index) inFlight.current.delete(company)
      }
    })()
    inFlight.current.set(company, request)
    return request
  }, [])

  const selectCompany = useCallback(async (company: string) => {
    const request = ++selection.current
    requestedTicker.current = company
    setLoading(true)
    setError("")
    try {
      const parsed = await fetchCompanyReport(company)
      if (selection.current !== request) return
      setReport(parsed)
      activeTicker.current = company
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
      setIndexError(false)
      setError("")
      if (!activeTicker.current) setLoading(true)
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
        const res = await fetch("/__alcazar/reports.json", { signal, cache: "no-cache" })
        if (!res.ok) throw new Error("Could not load report index")
        const data = (await res.json()) as { companies?: string[]; reports?: Record<string, string> }
        if (!Array.isArray(data.companies) || !data.companies.length) throw new Error("No bank reports available")
        const bankIds = data.companies
        const urls = Object.fromEntries(bankIds.map((company) => {
          if (!/^[a-z0-9]+$/.test(company)) throw new Error("Invalid issuer in report index")
          const url = data.reports?.[company] ?? `/__alcazar/reports/${company}.json`
          if (url !== `/__alcazar/reports/${company}.json` &&
              !new RegExp(`^/__alcazar/versions/${company}\\.[a-f0-9]{64}\\.json$`).test(url)) {
            throw new Error("Invalid report URL in index")
          }
          return [company, url]
        }))
        const occurredAfterLoad = Boolean(Object.keys(reportURLs.current).length)
        const preferredCompany = () => bankIds.includes(requestedTicker.current)
          ? requestedTicker.current
          : bankIds[0]
        if (occurredAfterLoad && JSON.stringify(reportURLs.current) === JSON.stringify(urls)) {
          if (!controller.signal.aborted) await selectCompany(preferredCompany())
          return
        }
        let nextActive = preferredCompany()
        if (occurredAfterLoad) {
          // Keep the current release visible until a report from the new one is usable.
          let newReport = await readReport(await fetch(urls[nextActive], { signal }), nextActive)
          while (nextActive !== preferredCompany()) {
            nextActive = preferredCompany()
            newReport = await readReport(await fetch(urls[nextActive], { signal }), nextActive)
          }
          if (controller.signal.aborted) return
          ++selection.current
          reportURLs.current = urls
          cache.current = new Map([[nextActive, newReport]])
          inFlight.current.clear()
          activeTicker.current = nextActive
          requestedTicker.current = nextActive
          setActiveCompany(nextActive)
          setReport(newReport)
          setReportsByCompany({ [nextActive]: newReport })
          setReportErrors({})
          setCompanies(bankIds)
          setLoading(false)
        } else if (!controller.signal.aborted) {
          reportURLs.current = urls
          setCompanies(bankIds)
          await selectCompany(nextActive)
        }
      } catch {
        if (controller.signal.aborted) return
        setIndexError(true)
        setLoading(false)
        setError("Could not load the bank report index.")
      }
    }
    void init()
    return () => controller.abort()
  }, [indexAttempt, selectCompany])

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
        indexError,
        retryIndex,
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
