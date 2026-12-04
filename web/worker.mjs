/* global URL, Response, AbortSignal, fetch, console */

function quoteError(error, status, headers = {}) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } })
}

async function readQuote(provider, url, options, parse) {
  try {
    const response = await fetch(url, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return { provider, failure: `HTTP ${response.status}` }
    const price = parse(await response.json())
    if (Number.isFinite(price) && price > 0) return { provider, price }
    return { provider, failure: "Missing or invalid IDR quote" }
  } catch (error) {
    return { provider, failure: error instanceof Error ? error.name : "Request failed" }
  }
}

function tradingViewQuote(ticker) {
  const symbol = `IDX:${ticker.slice(0, -3)}`
  return readQuote("TradingView", "https://scanner.tradingview.com/indonesia/scan", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({ symbols: { tickers: [symbol], query: { types: [] } }, columns: ["close", "currency"] }),
  }, (body) => {
    const row = body?.data?.[0]
    if (row?.s === symbol && row.d?.[1] === "IDR") return row.d[0]
  })
}

function yahooQuote(ticker) {
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}`)
  url.search = "range=1d&interval=1d"
  return readQuote("Yahoo Finance", url, { headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" } }, (body) => {
    const quote = body?.chart?.result?.[0]?.meta
    if (quote?.symbol === ticker && quote.currency === "IDR") return quote.regularMarketPrice
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== "/api/quote") return env.ASSETS.fetch(request)

    if (request.method !== "GET") {
      return quoteError("Use GET to request a quote.", 405, { Allow: "GET" })
    }
    const ticker = url.searchParams.get("ticker")?.toUpperCase() ?? ""
    if (!/^[A-Z0-9]{4}\.JK$/.test(ticker)) {
      return quoteError("Enter an IDX ticker such as BBCA.JK.", 400)
    }

    const primary = await tradingViewQuote(ticker)
    const quote = primary.price === undefined ? await yahooQuote(ticker) : primary
    if (quote.price !== undefined) {
      return Response.json({ price: quote.price, source: quote.provider }, {
        headers: { "Cache-Control": "public, max-age=60" },
      })
    }
    console.warn("IDX quote unavailable", { ticker, providers: [primary, quote] })
    return Response.json(
      { error: "Live quote unavailable.", providers: [primary, quote] },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    )
  },
}
