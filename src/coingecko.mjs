// Live data clients. Runs ONLY on the server: the CoinGecko API key is
// read from the COINGECKO_API_KEY environment variable and is never sent
// to the browser, written to disk, or committed to the repo.

const CG_PLAN = (process.env.COINGECKO_API_PLAN || "demo").toLowerCase();
const CG_BASE =
  CG_PLAN === "pro"
    ? "https://pro-api.coingecko.com/api/v3"
    : "https://api.coingecko.com/api/v3";
const GT_BASE = "https://api.geckoterminal.com/api/v2";

export const hasApiKey = () => Boolean(process.env.COINGECKO_API_KEY);

async function getJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Upstream ${res.status} for ${new URL(url).pathname}: ${body.slice(0, 160)}`);
  }
  return res.json();
}

function cgHeaders() {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return {};
  return CG_PLAN === "pro"
    ? { "x-cg-pro-api-key": key }
    : { "x-cg-demo-api-key": key };
}

/** CoinGecko coin detail by id, e.g. "bonk". */
export async function fetchCoinById(id) {
  const url =
    `${CG_BASE}/coins/${encodeURIComponent(id)}` +
    `?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true`;
  return getJson(url, cgHeaders());
}

/** CoinGecko coin detail by Solana contract address. */
export async function fetchCoinByContract(address) {
  const url = `${CG_BASE}/coins/solana/contract/${encodeURIComponent(address)}`;
  return getJson(url, cgHeaders());
}

/** GeckoTerminal (CoinGecko's DEX data product) pools for a Solana token. */
export async function fetchSolanaPools(address) {
  const url = `${GT_BASE}/networks/solana/tokens/${encodeURIComponent(address)}/pools?page=1`;
  const json = await getJson(url);
  return (json.data ?? []).map((p) => {
    const a = p.attributes ?? {};
    const created = a.pool_created_at ? Date.parse(a.pool_created_at) : null;
    return {
      dex: p.relationships?.dex?.data?.id ?? "DEX",
      pair: a.name ?? "—",
      address: a.address,
      liquidityUsd: num(a.reserve_in_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      priceUsd: num(a.base_token_price_usd),
      priceChange24hPct: num(a.price_change_percentage?.h24),
      buys24h: a.transactions?.h24?.buys ?? null,
      sells24h: a.transactions?.h24?.sells ?? null,
      ageDays: created ? (Date.now() - created) / 86_400_000 : null,
    };
  });
}

const num = (v) => (v == null || v === "" ? null : Number(v));

/**
 * Merge CoinGecko market data + GeckoTerminal pool data into the
 * normalized snapshot the risk engine scores.
 */
export function normalizeLive({ coin, pools, contract }) {
  const md = coin?.market_data ?? {};
  const poolLiquidity = pools.reduce((a, p) => a + (p.liquidityUsd ?? 0), 0);
  const poolVolume = pools.reduce((a, p) => a + (p.volume24hUsd ?? 0), 0);
  const buys = pools.reduce((a, p) => a + (p.buys24h ?? 0), 0);
  const sells = pools.reduce((a, p) => a + (p.sells24h ?? 0), 0);
  const ages = pools.map((p) => p.ageDays).filter((v) => v != null);

  return {
    name: coin?.name ?? "Unknown token",
    symbol: (coin?.symbol ?? "?").toUpperCase(),
    contract: contract ?? coin?.platforms?.solana ?? null,
    priceUsd: md.current_price?.usd ?? pools[0]?.priceUsd ?? null,
    image: coin?.image?.small ?? null,
    sparkline: md.sparkline_7d?.price?.filter((_, i) => i % 4 === 0) ?? [],
    snapshot: {
      liquidityUsd: poolLiquidity || null,
      volume24hUsd: md.total_volume?.usd ?? (poolVolume || null),
      marketCapUsd: md.market_cap?.usd ?? null,
      fdvUsd: md.fully_diluted_valuation?.usd ?? null,
      priceChange24hPct: md.price_change_percentage_24h ?? pools[0]?.priceChange24hPct ?? null,
      priceChange7dPct: md.price_change_percentage_7d ?? null,
      poolAgeDays: ages.length ? Math.max(...ages) : null,
      txns24h: buys + sells || null,
      buys24h: buys || null,
      sells24h: sells || null,
      // Authority / concentration need an indexer; reported as unknown
      // rather than guessed. The UI labels them "unavailable".
      topHolderPct: null,
      mintAuthorityActive: null,
      freezeAuthorityActive: null,
      poolCount: pools.length,
    },
    pools: pools.slice(0, 6).map((p) => ({
      dex: p.dex, pair: p.pair,
      liquidityUsd: p.liquidityUsd, volume24hUsd: p.volume24hUsd,
      ageDays: p.ageDays != null ? Math.round(p.ageDays) : null,
    })),
  };
}
