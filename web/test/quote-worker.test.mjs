/* global Request, Response */

import assert from "node:assert/strict"
import { test } from "node:test"

import worker from "../worker.mjs"

const quoteURL = "https://alcazar.test/api/quote?ticker=BBCA.JK"
const scannerURL = "https://scanner.tradingview.com/indonesia/scan"
const env = { ASSETS: { fetch: () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }) } }

test("the quote route serves JSON and leaves dashboard requests with the asset binding", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(String(url), scannerURL)
    assert.equal(options.method, "POST")
    assert.deepEqual(JSON.parse(options.body).symbols.tickers, ["IDX:BBCA"])
    assert.deepEqual(JSON.parse(options.body).columns, ["close", "currency"])
    assert.equal(options.headers.Accept, "application/json")
    return Response.json({ data: [{ s: "IDX:BBCA", d: [8250, "IDR"] }] })
  })

  const quote = await worker.fetch(new Request(quoteURL), env)
  assert.equal(quote.headers.get("Content-Type"), "application/json")
  assert.deepEqual(await quote.json(), { price: 8250, source: "TradingView" })

  const invalid = await worker.fetch(new Request(quoteURL.replace("BBCA.JK", "AAPL")), env)
  assert.equal(invalid.status, 400)
  assert.match((await invalid.json()).error, /IDX ticker/)

  const post = await worker.fetch(new Request(quoteURL, { method: "POST" }), env)
  assert.equal(post.status, 405)
  assert.equal(post.headers.get("Allow"), "GET")
  assert.equal(upstream.mock.callCount(), 1)

  const dashboard = await worker.fetch(new Request("https://alcazar.test/"), env)
  assert.equal(await dashboard.text(), "<!doctype html>")
})

test("a primary timeout or non-IDR quote falls back to Yahoo Finance", async (t) => {
  let scannerCalls = 0
  const upstream = t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === scannerURL) {
      if (++scannerCalls === 1) throw new Error("Timed out")
      return Response.json({ data: [{ s: "IDX:BBCA", d: [75, "USD"] }] })
    }
    assert.equal(String(url), "https://query1.finance.yahoo.com/v8/finance/chart/BBCA.JK?range=1d&interval=1d")
    return Response.json({ chart: { result: [{ meta: { symbol: "BBCA.JK", currency: "IDR", regularMarketPrice: 8250 } }] } })
  })

  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await worker.fetch(new Request(quoteURL), env)
    assert.deepEqual(await response.json(), { price: 8250, source: "Yahoo Finance" })
  }
  assert.equal(upstream.mock.callCount(), 4)
})

test("an HTML or mismatched upstream quote returns a JSON error", async (t) => {
  const upstream = t.mock.method(globalThis, "fetch", async () => new Response("<!doctype html>"))
  const html = await worker.fetch(new Request(quoteURL), env)
  assert.equal(html.status, 502)
  assert.deepEqual(await html.json(), {
    error: "Live quote unavailable.",
    providers: [
      { provider: "TradingView", failure: "SyntaxError" },
      { provider: "Yahoo Finance", failure: "SyntaxError" },
    ],
  })

  upstream.mock.mockImplementation(async (url) => String(url) === scannerURL
    ? Response.json({ data: [{ s: "IDX:BBRI", d: [3000, "IDR"] }] })
    : Response.json({ chart: { result: [{ meta: { symbol: "BBRI.JK", currency: "IDR", regularMarketPrice: 3000 } }] } }))
  const wrongSymbol = await worker.fetch(new Request(quoteURL), env)
  assert.equal(wrongSymbol.status, 502)
  assert.equal(wrongSymbol.headers.get("Cache-Control"), "no-store")
})
