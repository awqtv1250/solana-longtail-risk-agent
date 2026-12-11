// Solana Long-Tail Token Risk Agent — zero-dependency Node 22 server.
//   npm start            -> http://localhost:3000 (sample mode works keyless)
//   COINGECKO_API_KEY=…  -> enables live mode (key stays server-side)

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyQuery, scoreToken } from "./src/risk.mjs";
import { SAMPLE_TOKENS, findSample } from "./src/sample.mjs";
import {
  hasApiKey, fetchCoinById, fetchCoinByContract, fetchSolanaPools, normalizeLive,
} from "./src/coingecko.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

const steps = (mode) => [
  { id: "identify", label: "Identify token", detail: mode === "live" ? "Resolving contract / CoinGecko id" : "Loading sample snapshot" },
  { id: "market", label: "Fetch CoinGecko market data", detail: "Price, mcap, FDV, volume, 24h/7d change" },
  { id: "pools", label: "Fetch GeckoTerminal Solana pools", detail: "Liquidity, pool age, buy/sell flow" },
  { id: "score", label: "Run risk engine", detail: "7 weighted factors + hard safety flags" },
  { id: "report", label: "Compile due-diligence report", detail: "Score, alerts, verdict, explorer links" },
];

function linksFor(token) {
  const links = [];
  if (token.contract) {
    links.push({ label: "Solscan", url: `https://solscan.io/token/${token.contract}` });
    links.push({ label: "GeckoTerminal", url: `https://www.geckoterminal.com/solana/tokens/${token.contract}` });
    links.push({ label: "DexScreener", url: `https://dexscreener.com/solana/${token.contract}` });
  }
  if (token.coingeckoId)
    links.push({ label: "CoinGecko", url: `https://www.coingecko.com/en/coins/${token.coingeckoId}` });
  return links;
}

async function analyze(query, mode) {
  const classified = classifyQuery(query);
  if (mode !== "live") {
    const t = findSample(query);
    return {
      mode: "sample", query, classified,
      token: { name: t.name, symbol: t.symbol, contract: t.contract, priceUsd: t.priceUsd, sparkline: t.sparkline },
      snapshot: t.snapshot, pools: t.pools,
      report: scoreToken(t.snapshot),
      links: linksFor(t), steps: steps("sample"),
      dataSource: "Built-in sample snapshot (illustrative, not live market data)",
    };
  }

  if (!hasApiKey())
    throw Object.assign(new Error("Live mode needs COINGECKO_API_KEY on the server. Sample mode works without a key."), { status: 400 });
  if (classified.kind === "empty" || classified.kind === "unknown")
    throw Object.assign(new Error("Enter a Solana contract address or a CoinGecko coin id (e.g. bonk)."), { status: 400 });

  let coin, contract = null;
  if (classified.kind === "solana-contract") {
    contract = classified.value;
    coin = await fetchCoinByContract(contract).catch(() => null);
  } else {
    coin = await fetchCoinById(classified.value);
    contract = coin?.platforms?.solana ?? null;
  }
  const pools = contract ? await fetchSolanaPools(contract).catch(() => []) : [];
  if (!coin && pools.length === 0)
    throw Object.assign(new Error("No CoinGecko / GeckoTerminal data found for that token."), { status: 404 });

  const token = normalizeLive({ coin, pools, contract });
  return {
    mode: "live", query, classified,
    token: { name: token.name, symbol: token.symbol, contract: token.contract, priceUsd: token.priceUsd, image: token.image, sparkline: token.sparkline, coingeckoId: coin?.id },
    snapshot: token.snapshot, pools: token.pools,
    report: scoreToken(token.snapshot),
    links: linksFor({ contract: token.contract, coingeckoId: coin?.id }),
    steps: steps("live"),
    dataSource: "CoinGecko API + GeckoTerminal (Solana) via server",
  };
}

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/api/health")
      return json(res, 200, { ok: true, liveMode: hasApiKey(), samplePresets: SAMPLE_TOKENS.map((t) => t.id) });

    if (url.pathname === "/api/presets")
      return json(res, 200, SAMPLE_TOKENS.map((t) => ({ id: t.id, name: t.name, symbol: t.symbol })));

    if (url.pathname === "/api/analyze" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const { query = "", mode = "sample" } = JSON.parse(raw || "{}");
      return json(res, 200, await analyze(String(query), mode === "live" ? "live" : "sample"));
    }

    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = normalize(join(ROOT, "public", path));
    if (!file.startsWith(join(ROOT, "public"))) return json(res, 403, { error: "forbidden" });
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch (err) {
    if (err.code === "ENOENT") return json(res, 404, { error: "not found" });
    json(res, err.status || 502, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Solana Long-Tail Risk Agent → http://localhost:${PORT}`);
  console.log(hasApiKey() ? "Live mode: CoinGecko key detected (server-side only)" : "Sample mode only (set COINGECKO_API_KEY for live mode)");
});
