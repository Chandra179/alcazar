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
  companies: string[]
  activeCompany: string
  loading: boolean
  error: string
  selectCompany: (company: string) => Promise<void>
  exportReport: () => void
}

const ReportContext = createContext<ReportContextValue | null>(null)

export function ReportProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [companies, setCompanies] = useState<string[]>([])
  const [activeCompany, setActiveCompany] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const selectCompany = useCallback(async (company: string) => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch(`/__alcazar/reports/${encodeURIComponent(company)}.json`)
      if (!res.ok) throw new Error(`Failed to load ${company}`)
      const parsed = (await res.json()) as AnalysisReport
      if (parsed && Array.isArray(parsed.yearly_sections)) {
        setReport(parsed)
        setActiveCompany(company)
      }
    } catch {
      setError(`Could not load ${company.toUpperCase()} from data/.`)
    } finally {
      setLoading(false)
    }
  }, [])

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
        companies,
        activeCompany,
        loading,
        error,
        selectCompany,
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
