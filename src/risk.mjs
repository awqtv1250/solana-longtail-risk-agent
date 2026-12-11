// Risk scoring engine for Solana long-tail tokens.
// Pure functions, no I/O: the same engine scores sample snapshots and
// live CoinGecko / GeckoTerminal data, so the demo behaves identically
// with or without an API key.

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isSolanaAddress(value) {
  return typeof value === "string" && BASE58.test(value.trim());
}

export function classifyQuery(raw) {
  const q = String(raw ?? "").trim();
  if (!q) return { kind: "empty", value: q };
  if (isSolanaAddress(q)) return { kind: "solana-contract", value: q };
  // CoinGecko coin ids are lowercase slugs, e.g. "bonk", "dogwifcoin".
  if (/^[a-z0-9][a-z0-9-]{1,80}$/.test(q.toLowerCase())) {
    return { kind: "coingecko-id", value: q.toLowerCase() };
  }
  return { kind: "unknown", value: q };
}

const clamp = (n, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));
const logScale = (value, lo, hi) => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const t = (Math.log10(value) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo));
  return clamp(t * 100);
};

/**
 * Score a normalized token snapshot.
 * snapshot: {
 *   liquidityUsd, volume24hUsd, marketCapUsd, fdvUsd,
 *   priceChange24hPct, priceChange7dPct, poolAgeDays,
 *   txns24h, buys24h, sells24h, topHolderPct (nullable),
 *   mintAuthorityActive (nullable bool), freezeAuthorityActive (nullable bool),
 *   poolCount
 * }
 * Returns { score 0-100 (higher = safer), grade, factors[], alerts[] }
 */
export function scoreToken(s) {
  const factors = [];
  const alerts = [];
  const add = (key, label, score, weight, detail) =>
    factors.push({ key, label, score: Math.round(clamp(score)), weight, detail });

  // Liquidity depth: $1k is a puddle, $1M+ is deep for a long-tail token.
  const liq = logScale(s.liquidityUsd, 1_000, 1_000_000);
  add("liquidity", "Liquidity depth", liq, 25,
    s.liquidityUsd ? `$${fmt(s.liquidityUsd)} across ${s.poolCount ?? "?"} pool(s)` : "no liquidity data");
  if (s.liquidityUsd != null && s.liquidityUsd < 10_000)
    alerts.push({ level: "critical", text: `Liquidity under $10k ($${fmt(s.liquidityUsd)}): a single sell can crater the price.` });
  else if (s.liquidityUsd != null && s.liquidityUsd < 50_000)
    alerts.push({ level: "warning", text: `Thin liquidity ($${fmt(s.liquidityUsd)}): expect heavy slippage.` });

  // Turnover: volume relative to liquidity. Too low = dead, too high = churn/wash risk.
  const turnover = s.liquidityUsd > 0 ? s.volume24hUsd / s.liquidityUsd : null;
  let turnScore = 40;
  if (turnover != null) {
    if (turnover < 0.02) turnScore = 25;
    else if (turnover < 0.1) turnScore = 55;
    else if (turnover <= 1.5) turnScore = 90;
    else if (turnover <= 4) turnScore = 65;
    else turnScore = 35;
  }
  add("turnover", "Trading activity", turnScore, 15,
    turnover != null ? `24h volume is ${turnover.toFixed(2)}x liquidity` : "no volume data");
  if (turnover != null && turnover > 4)
    alerts.push({ level: "warning", text: `24h volume is ${turnover.toFixed(1)}x liquidity: possible wash trading or a hype spike.` });
  if (turnover != null && turnover < 0.02)
    alerts.push({ level: "warning", text: "Almost no trading in 24h: exit may be difficult." });

  // Valuation stretch: FDV vs market cap (unlock overhang) and absolute size.
  let valScore = 60;
  if (s.marketCapUsd > 0 && s.fdvUsd > 0) {
    const ratio = s.fdvUsd / s.marketCapUsd;
    valScore = ratio <= 1.2 ? 92 : ratio <= 2 ? 75 : ratio <= 4 ? 52 : ratio <= 10 ? 32 : 15;
    if (ratio > 4)
      alerts.push({ level: "warning", text: `FDV is ${ratio.toFixed(1)}x market cap: large locked supply overhang.` });
  }
  const sizeScore = logScale(s.marketCapUsd, 50_000, 100_000_000);
  add("valuation", "Valuation & size", (valScore + sizeScore) / 2, 15,
    `mcap $${fmt(s.marketCapUsd)} · FDV $${fmt(s.fdvUsd)}`);

  // Volatility: 24h and 7d swings.
  const swing = Math.max(Math.abs(s.priceChange24hPct ?? 0), Math.abs(s.priceChange7dPct ?? 0) / 2);
  const volScore = swing <= 5 ? 92 : swing <= 15 ? 76 : swing <= 35 ? 55 : swing <= 70 ? 34 : 16;
  add("volatility", "Price stability", volScore, 15,
    `24h ${pct(s.priceChange24hPct)} · 7d ${pct(s.priceChange7dPct)}`);
  if (Math.abs(s.priceChange24hPct ?? 0) > 50)
    alerts.push({ level: "warning", text: `Price moved ${pct(s.priceChange24hPct)} in 24h: extreme volatility.` });

  // Pool age: brand-new pools are the classic rug window.
  const ageScore = s.poolAgeDays == null ? 50
    : s.poolAgeDays < 1 ? 8 : s.poolAgeDays < 7 ? 30 : s.poolAgeDays < 30 ? 55
    : s.poolAgeDays < 180 ? 78 : 92;
  add("age", "Pool age", ageScore, 10,
    s.poolAgeDays != null ? `oldest pool ~${Math.round(s.poolAgeDays)} day(s)` : "pool age unknown");
  if (s.poolAgeDays != null && s.poolAgeDays < 7)
    alerts.push({ level: "critical", text: `Oldest pool is only ~${Math.round(s.poolAgeDays)} day(s) old: highest rug-pull window.` });

  // Flow balance: buys vs sells.
  let flowScore = 55;
  if (s.buys24h != null && s.sells24h != null && s.buys24h + s.sells24h > 0) {
    const buyShare = s.buys24h / (s.buys24h + s.sells24h);
    flowScore = clamp(100 - Math.abs(buyShare - 0.55) * 220);
    if (buyShare < 0.35)
      alerts.push({ level: "warning", text: `Sellers dominate: only ${Math.round(buyShare * 100)}% of 24h trades are buys.` });
  }
  add("flow", "Buy/sell balance", flowScore, 10,
    s.buys24h != null ? `${s.buys24h} buys / ${s.sells24h} sells (24h)` : "no trade split data");

  // Authority & concentration: hard safety flags when known.
  let authScore = 70;
  const authNotes = [];
  if (s.mintAuthorityActive === true) {
    authScore -= 45;
    alerts.push({ level: "critical", text: "Mint authority is still active: supply can be inflated at any time." });
    authNotes.push("mint authority active");
  } else if (s.mintAuthorityActive === false) authNotes.push("mint authority renounced");
  if (s.freezeAuthorityActive === true) {
    authScore -= 30;
    alerts.push({ level: "critical", text: "Freeze authority is still active: holder accounts can be frozen." });
    authNotes.push("freeze authority active");
  } else if (s.freezeAuthorityActive === false) authNotes.push("freeze authority renounced");
  if (s.topHolderPct != null) {
    if (s.topHolderPct > 30) {
      authScore -= 25;
      alerts.push({ level: "critical", text: `Top holder controls ${s.topHolderPct}% of supply.` });
    } else if (s.topHolderPct > 15) authScore -= 12;
    authNotes.push(`top holder ${s.topHolderPct}%`);
  }
  add("authority", "Authority & concentration", authScore, 10,
    authNotes.length ? authNotes.join(" · ") : "authority data unavailable");

  const totalWeight = factors.reduce((a, f) => a + f.weight, 0);
  const score = Math.round(factors.reduce((a, f) => a + f.score * f.weight, 0) / totalWeight);
  const grade = score >= 75 ? "LOW RISK" : score >= 55 ? "MODERATE RISK"
    : score >= 35 ? "HIGH RISK" : "EXTREME RISK";
  const verdict =
    score >= 75 ? "Deep liquidity, established pools and no hard safety flags. Still a long-tail asset: size positions accordingly."
    : score >= 55 ? "Tradeable, but respect the alerts below. Check slippage before entering and avoid market orders."
    : score >= 35 ? "Fragile market structure. Treat as speculation only, assume exit liquidity can vanish."
    : "Multiple critical flags. The agent recommends avoiding this token until the critical alerts clear.";

  return { score, grade, verdict, factors, alerts };
}

export function fmt(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(n < 1 ? 4 : 0);
}
export function pct(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  return (n >= 0 ? "+" : "") + n.toFixed(1) + "%";
}
