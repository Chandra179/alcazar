import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, type Plugin } from "vite"

const rootDirectory = path.dirname(fileURLToPath(import.meta.url))
const dataRoot = path.resolve(rootDirectory, "../data")
const companies = ["bbca", "bbri", "bmri", "bnga", "nisp"]
const publicFields = [
  "company", "catalog_hash", "facts_hash", "reviewed_catalog_hash", "bank_catalog_hash",
  "yearly_template", "yearly_sections", "bank_scenarios", "rules", "sections", "sources",
  "peer_comparisons", "earning_power_bridge",
]

function reportSource(company: string) {
  return path.join(dataRoot, company, "analysis", "analysis.json")
}

function loadReports() {
  const catalogHash = (filename: string) =>
    createHash("sha256").update(fs.readFileSync(path.join(rootDirectory, "..", filename))).digest("hex")
  const fundamental = catalogHash("fundamental-analysis.yaml")
  const overlay = catalogHash("bank-analysis.yaml")
  const files = new Map<string, string>()
  const reports: Record<string, string> = {}
  for (const company of companies) {
    const source = reportSource(company)
    const report = JSON.parse(fs.readFileSync(source, "utf8"))
    if (report?.company?.ticker !== company.toUpperCase() ||
        !Array.isArray(report.yearly_sections) || report.yearly_sections.length === 0 ||
        !Array.isArray(report.rules) || report.rules.length === 0 ||
        !report.sources || Object.keys(report.sources).length === 0 ||
        !/^[a-f0-9]{64}$/.test(report.facts_hash) ||
        report.catalog_hash !== fundamental ||
        report.bank_catalog_hash !== overlay ||
        report.reviewed_catalog_hash !== fundamental) {
      throw new Error(`Report snapshot failed validation: ${source}`)
    }
    const publicReport = Object.fromEntries(publicFields.map((field) => [field, report[field]]))
    // Some formula rule entries embed private calculation inputs and reviewed facts.
    publicReport.rules = report.rules.map(({ metric, ...rule }: Record<string, unknown>) => {
      void metric
      return rule
    })
    const payload = JSON.stringify(publicReport)
    const digest = createHash("sha256").update(payload).digest("hex")
    const filename = `__alcazar/versions/${company}.${digest}.json`
    reports[company] = `/${filename}`
    files.set(filename, payload)
    files.set(`__alcazar/reports/${company}.json`, payload)
  }
  files.set("__alcazar/reports.json", JSON.stringify({ companies, reports }))
  return files
}

function alcazarDataPlugin(): Plugin {
  return {
    name: "alcazar-data-plugin",
    configureServer(server) {
      let snapshotKey = ""
      let files = new Map<string, string>()
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? ""
        if (!rawUrl.startsWith("/api/quote")) return next()
        try {
          const parsed = new URL(rawUrl, "http://localhost")
          const ticker = parsed.searchParams.get("ticker")?.trim()
          if (!ticker) {
            res.statusCode = 400
            res.setHeader("Content-Type", "application/json")
            res.end(JSON.stringify({ error: "Missing ticker parameter" }))
            return
          }
          const upstream = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1d`,
            { headers: { "User-Agent": "Mozilla/5.0" } },
          )
          if (!upstream.ok) {
            throw new Error(`Yahoo Finance returned ${upstream.status}`)
          }
          const data = (await upstream.json()) as {
            chart?: { result?: Array<{ meta?: { regularMarketPrice?: number; currency?: string } }> }
          }
          const meta = data.chart?.result?.[0]?.meta
          const price = meta?.regularMarketPrice
          if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) {
            throw new Error(`No valid price returned for ${ticker}`)
          }
          res.statusCode = 200
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify({ ticker, price, currency: meta?.currency ?? "IDR" }))
        } catch (err) {
          res.statusCode = 502
          res.setHeader("Content-Type", "application/json")
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : "Failed to fetch live quote",
            }),
          )
        }
      })
      server.middlewares.use((req, res, next) => {
        const route = (req.url ?? "").split("?")[0].replace(/^\//, "")
        if (!route.startsWith("__alcazar/reports") && !route.startsWith("__alcazar/versions/")) return next()
        try {
          const canonical = route === "__alcazar/reports" ? route + ".json" : route
          const snapshotFiles = [...companies.map(reportSource),
            path.resolve(rootDirectory, "../fundamental-analysis.yaml"),
            path.resolve(rootDirectory, "../bank-analysis.yaml")]
          const key = snapshotFiles.map((filename) => {
            const stat = fs.statSync(filename)
            return `${stat.mtimeMs}:${stat.size}`
          }).join("|")
          if (key !== snapshotKey) {
            files = loadReports()
            snapshotKey = key
          }
          const payload = files.get(canonical)
          res.statusCode = payload ? 200 : 404
          res.setHeader("Content-Type", "application/json")
          res.end(payload ?? JSON.stringify({ error: "Report not found" }))
        } catch (cause) {
          server.config.logger.error(String(cause))
          res.statusCode = 500
          res.end("Report snapshot is unavailable")
        }
      })
    },
    generateBundle() {
      for (const [fileName, source] of loadReports()) {
        this.emitFile({ type: "asset", fileName, source })
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), alcazarDataPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(rootDirectory, "./src"),
    },
  },
})
