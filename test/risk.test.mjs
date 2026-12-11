import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyQuery, isSolanaAddress, scoreToken } from "../src/risk.mjs";
import { SAMPLE_TOKENS } from "../src/sample.mjs";
import { normalizeLive } from "../src/coingecko.mjs";

test("classifies Solana contract addresses", () => {
  assert.equal(isSolanaAddress("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), true);
  assert.equal(isSolanaAddress("0x1234"), false);
  assert.equal(classifyQuery("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263").kind, "solana-contract");
  assert.equal(classifyQuery("Bonk").kind, "coingecko-id");
  assert.equal(classifyQuery("").kind, "empty");
});

test("established sample scores safer than fresh-launch sample", () => {
  const [blue, tail, moonx] = SAMPLE_TOKENS.map((t) => scoreToken(t.snapshot));
  assert.ok(blue.score > tail.score, `${blue.score} > ${tail.score}`);
  assert.ok(tail.score > moonx.score, `${tail.score} > ${moonx.score}`);
  assert.equal(blue.grade, "LOW RISK");
  assert.equal(moonx.grade, "EXTREME RISK");
  assert.ok(moonx.alerts.some((a) => a.level === "critical" && /Mint authority/.test(a.text)));
  assert.ok(moonx.alerts.some((a) => /Liquidity under/.test(a.text)));
});

test("score is bounded and factors carry weights", () => {
  const r = scoreToken(SAMPLE_TOKENS[1].snapshot);
  assert.ok(r.score >= 0 && r.score <= 100);
  assert.equal(r.factors.length, 7);
  assert.equal(r.factors.reduce((a, f) => a + f.weight, 0), 100);
});

test("normalizeLive merges CoinGecko + GeckoTerminal shapes", () => {
  const token = normalizeLive({
    contract: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    coin: {
      name: "Bonk", symbol: "bonk", platforms: { solana: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
      market_data: {
        current_price: { usd: 0.00001 }, market_cap: { usd: 700_000_000 },
        fully_diluted_valuation: { usd: 800_000_000 }, total_volume: { usd: 40_000_000 },
        price_change_percentage_24h: 2.5, price_change_percentage_7d: -4,
        sparkline_7d: { price: [1, 2, 3, 4, 5] },
      },
    },
    pools: [{
      dex: "raydium", pair: "BONK / SOL", liquidityUsd: 5_000_000, volume24hUsd: 3_000_000,
      buys24h: 100, sells24h: 90, ageDays: 700, priceChange24hPct: 2.4,
    }],
  });
  assert.equal(token.symbol, "BONK");
  assert.equal(token.snapshot.liquidityUsd, 5_000_000);
  assert.equal(token.snapshot.poolCount, 1);
  assert.equal(token.snapshot.mintAuthorityActive, null);
  assert.ok(scoreToken(token.snapshot).score > 50);
});
