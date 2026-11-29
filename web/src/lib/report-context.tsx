import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
  loadReports: (companyIds: string[]) => Promise<Record<string, AnalysisReport>>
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

  const fetchCompanyReport = useCallback(async (company: string): Promise<AnalysisReport | null> => {
    const res = await fetch(`/__alcazar/reports/${encodeURIComponent(company)}.json`)
    if (!res.ok) throw new Error(`Failed to load ${company}`)
    const parsed = (await res.json()) as AnalysisReport
    if (parsed && Array.isArray(parsed.yearly_sections)) {
      return parsed
    }
    return null
  }, [])

  const selectCompany = useCallback(
    async (company: string) => {
      setLoading(true)
      setError("")
      try {
        const cached = reportsByCompany[company]
        const parsed = cached ?? (await fetchCompanyReport(company))
        if (parsed) {
          if (!cached) {
            setReportsByCompany((prev) => ({ ...prev, [company]: parsed }))
          }
          setReport(parsed)
          setActiveCompany(company)
        }
      } catch {
        setError(`Could not load ${company.toUpperCase()} from data/.`)
      } finally {
        setLoading(false)
      }
    },
    [fetchCompanyReport, reportsByCompany],
  )

  const loadReports = useCallback(
    async (companyIds: string[]): Promise<Record<string, AnalysisReport>> => {
      const unique = Array.from(new Set(companyIds.map((c) => c.trim().toLowerCase()).filter(Boolean)))
      const missing = unique.filter((c) => !reportsByCompany[c])
      if (missing.length === 0) return reportsByCompany

      const entries = await Promise.all(
        missing.map(async (c) => {
          try {
            const parsed = await fetchCompanyReport(c)
            return parsed ? ([c, parsed] as const) : null
          } catch {
            return null
          }
        }),
      )

      const fetched: Record<string, AnalysisReport> = {}
      for (const entry of entries) {
        if (entry) fetched[entry[0]] = entry[1]
      }
      if (Object.keys(fetched).length > 0) {
        setReportsByCompany((prev) => ({ ...prev, ...fetched }))
      }
      return { ...reportsByCompany, ...fetched }
    },
    [fetchCompanyReport, reportsByCompany],
  )

  useEffect(() => {
    let cancelled = false
    async function init() {
      try {
        const res = await fetch("/__alcazar/reports.json")
        if (!res.ok) {
          if (!cancelled) setLoading(false)
          return
        }
        const data = (await res.json()) as { companies?: string[] }
        const list = data.companies ?? []
        if (cancelled) return
        setCompanies(list)
        if (list.length > 0) {
          await selectCompany(list[0])
        } else {
          setLoading(false)
        }
      } catch {
        if (!cancelled) setLoading(false)
      }
    }
    void init()
    return () => {
      cancelled = true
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
