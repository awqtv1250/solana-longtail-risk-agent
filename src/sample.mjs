// Built-in sample snapshots so the full agent flow demos with no API key.
// These are illustrative fixtures, clearly labelled SAMPLE in the UI —
// they are not live market data.

const spark = (base, drift, vol, n = 48) => {
  // Deterministic pseudo-random walk (seeded) so demos are stable.
  let seed = Math.round(base * 1000) % 9973;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const out = [];
  let p = base;
  for (let i = 0; i < n; i++) {
    p *= 1 + drift + (rnd() - 0.5) * vol;
    out.push(Number(p.toFixed(8)));
  }
  return out;
};

export const SAMPLE_TOKENS = [
  {
    id: "sample-established",
    query: "sample-established",
    name: "Solana Blue Chip (Sample)",
    symbol: "BLUE",
    contract: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    priceUsd: 0.4123,
    snapshot: {
      liquidityUsd: 4_820_000, volume24hUsd: 2_310_000,
      marketCapUsd: 86_000_000, fdvUsd: 92_000_000,
      priceChange24hPct: 3.8, priceChange7dPct: 9.4,
      poolAgeDays: 412, txns24h: 18_240, buys24h: 9_610, sells24h: 8_630,
      topHolderPct: 6.2, mintAuthorityActive: false, freezeAuthorityActive: false,
      poolCount: 14,
    },
    pools: [
      { dex: "Raydium", pair: "BLUE / SOL", liquidityUsd: 2_940_000, volume24hUsd: 1_420_000, ageDays: 412 },
      { dex: "Orca", pair: "BLUE / USDC", liquidityUsd: 1_260_000, volume24hUsd: 610_000, ageDays: 388 },
      { dex: "Meteora", pair: "BLUE / SOL", liquidityUsd: 620_000, volume24hUsd: 280_000, ageDays: 201 },
    ],
    sparkline: spark(0.39, 0.0012, 0.02),
  },
  {
    id: "sample-midcap",
    query: "sample-midcap",
    name: "Long-Tail Mid Cap (Sample)",
    symbol: "TAIL",
    contract: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM",
    priceUsd: 0.01874,
    snapshot: {
      liquidityUsd: 92_000, volume24hUsd: 18_400,
      marketCapUsd: 3_400_000, fdvUsd: 11_900_000,
      priceChange24hPct: -18.6, priceChange7dPct: 42.1,
      poolAgeDays: 23, txns24h: 2_034, buys24h: 820, sells24h: 1_214,
      topHolderPct: 19.8, mintAuthorityActive: false, freezeAuthorityActive: false,
      poolCount: 3,
    },
    pools: [
      { dex: "Raydium", pair: "TAIL / SOL", liquidityUsd: 58_000, volume24hUsd: 11_200, ageDays: 23 },
      { dex: "Orca", pair: "TAIL / USDC", liquidityUsd: 24_000, volume24hUsd: 4_900, ageDays: 19 },
      { dex: "Meteora", pair: "TAIL / SOL", liquidityUsd: 10_000, volume24hUsd: 2_300, ageDays: 9 },
    ],
    sparkline: spark(0.016, 0.002, 0.07),
  },
  {
    id: "sample-rugrisk",
    query: "sample-rugrisk",
    name: "Fresh Launch, High Risk (Sample)",
    symbol: "MOONX",
    contract: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    priceUsd: 0.000412,
    snapshot: {
      liquidityUsd: 6_400, volume24hUsd: 41_900,
      marketCapUsd: 118_000, fdvUsd: 1_450_000,
      priceChange24hPct: 164.2, priceChange7dPct: 512.0,
      poolAgeDays: 2, txns24h: 3_902, buys24h: 2_610, sells24h: 1_292,
      topHolderPct: 38.5, mintAuthorityActive: true, freezeAuthorityActive: true,
      poolCount: 1,
    },
    pools: [
      { dex: "Raydium", pair: "MOONX / SOL", liquidityUsd: 6_400, volume24hUsd: 41_900, ageDays: 2 },
    ],
    sparkline: spark(0.00015, 0.02, 0.22),
  },
];

export function findSample(query) {
  const q = String(query ?? "").trim().toLowerCase();
  return (
    SAMPLE_TOKENS.find(
      (t) => t.id === q || t.symbol.toLowerCase() === q || t.contract === String(query).trim()
    ) ?? SAMPLE_TOKENS[1]
  );
}
