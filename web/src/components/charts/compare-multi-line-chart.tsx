import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import type { AlignedSeriesPoint, CompareCompanyEntry } from "@/lib/compare-data"

export type CompareChartUnit = "%" | "×" | "index"

interface CompareMultiLineChartProps {
  data: AlignedSeriesPoint[]
  entries: CompareCompanyEntry[]
  unit: CompareChartUnit
  logScale?: boolean
}

function formatAxisTick(value: number, unit: CompareChartUnit): string {
  if (unit === "%") return `${value.toFixed(0)}%`
  if (unit === "×") return `${value.toFixed(1)}×`
  return `${Math.round(value)}`
}

function formatTooltipValue(value: number, unit: CompareChartUnit): string {
  if (unit === "%") return `${value.toFixed(2)}%`
  if (unit === "×") return `${value.toFixed(2)}×`
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })} (base 100)`
}

export function CompareMultiLineChart({
  data,
  entries,
  unit,
  logScale = false,
}: CompareMultiLineChartProps) {
  const hasAnyPoint = data.some((pt) =>
    entries.some((e) => {
      const v = pt[e.id]
      return typeof v === "number" && Number.isFinite(v)
    }),
  )

  if (!hasAnyPoint) {
    return (
      <div className="flex h-[280px] items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
        No overlapping series available for this metric.
      </div>
    )
  }

  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 14, left: 2, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
          />
          <YAxis
            scale={logScale ? "log" : "linear"}
            domain={logScale ? ["auto", "auto"] : ["auto", "auto"]}
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => formatAxisTick(v, unit)}
            width={48}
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
              return [formatTooltipValue(Number(value), unit), String(name)]
            }}
          />
          {entries.map((entry, idx) => {
            const dash = [undefined, "6 4", "2 3", "8 3 2 3"][idx % 4]
            return (
              <Line
                key={entry.id}
                type="monotone"
                dataKey={entry.id}
                name={entry.ticker}
                stroke={entry.color}
                strokeWidth={idx === 0 ? 2.5 : 1.9}
                strokeDasharray={dash}
                dot={{ r: idx === 0 ? 3 : 2.25, strokeWidth: 0, fill: entry.color }}
                activeDot={{ r: 4.5 }}
                connectNulls={false}
              />
            )
          })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
