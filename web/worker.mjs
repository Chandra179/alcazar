/* global URL, Response, AbortSignal, fetch */

function quoteError(error, status, headers = {}) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } })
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

    const quoteUrl = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}`)
    quoteUrl.search = "range=1d&interval=1d"
    try {
      const response = await fetch(quoteUrl, {
        headers: { Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      })
      if (response.ok) {
        const body = await response.json()
        const quote = body?.chart?.result?.[0]?.meta
        const price = quote?.regularMarketPrice
        if (quote?.symbol === ticker && quote.currency === "IDR" && Number.isFinite(price) && price > 0) {
          return Response.json({ price }, { headers: { "Cache-Control": "public, max-age=60" } })
        }
      }
    } catch {
      // Upstream errors and timeouts use the same response as a missing quote.
    }
    return quoteError("Live quote unavailable.", 502)
  },
}
