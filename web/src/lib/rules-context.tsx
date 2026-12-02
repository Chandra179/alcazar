import { createContext, useContext, useMemo, type ReactNode } from "react"
import type { AnalysisRule, CatalogRule } from "@/types/analysis"

const RulesMapContext = createContext<Map<string, CatalogRule>>(new Map())

export function RulesProvider({
  rules = [],
  children,
}: {
  rules?: AnalysisRule[]
  children: ReactNode
}) {
  const map = useMemo(
    () => new Map(rules.map((item) => [item.rule.id, item.rule])),
    [rules],
  )
  return (
    <RulesMapContext.Provider value={map}>{children}</RulesMapContext.Provider>
  )
}

export function useRulesMap(): Map<string, CatalogRule> {
  return useContext(RulesMapContext)
}
