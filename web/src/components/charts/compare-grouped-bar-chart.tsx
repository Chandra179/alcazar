import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import type { CompareCompanyEntry } from "@/lib/compare-data"

export interface GroupedBarPoint {
  label: string
  [companyId: string]: number | string | null
}

interface CompareGroupedBarChartProps {
  data: GroupedBarPoint[]
  entries: CompareCompanyEntry[]
  unit?: string
}

export function CompareGroupedBarChart({
  data,
  entries,
  unit = "%",
}: CompareGroupedBarChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
        No Pillar 3 metrics available to chart.
      </div>
    )
  }

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 14, left: 2, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `${v}${unit}`}
            width={44}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--popover)",
              borderColor: "var(--border)",
              borderRadius: "8px",
              fontSize: "12px",
            }}
            formatter={(value, name) => {
              if (value === null || value === undefined) return ["—", String(name)]
              return [`${Number(value).toFixed(2)}${unit}`, String(name)]
            }}
          />
          {entries.map((entry) => (
            <Bar
              key={entry.id}
              dataKey={entry.id}
              name={entry.ticker}
              fill={entry.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
