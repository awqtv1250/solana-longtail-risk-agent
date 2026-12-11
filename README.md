# Solana Long-Tail Risk Agent

An autonomous due-diligence agent for long-tail Solana tokens, built for the
**Superteam Earn Long Tail Hackathon — AI Agents track**.

Paste a Solana contract address (or a CoinGecko coin id) and the agent:

1. **Identifies** the token (Solana mint address vs. CoinGecko id),
2. **Fetches CoinGecko market data** — price, market cap, FDV, 24h volume,
   24h/7d price change, 7-day sparkline,
3. **Fetches GeckoTerminal Solana pool data** — per-DEX liquidity, pool age,
   24h buy/sell flow for Raydium / Orca / Meteora pools,
4. **Runs a 7-factor risk engine** — liquidity depth, trading activity,
   valuation & size, price stability, pool age, buy/sell balance, and
   authority/concentration hard flags,
5. **Compiles a report** — 0–100 safety score, risk grade, plain-English
   verdict, critical/warning alerts, pool table, and Solscan / GeckoTerminal /
   DexScreener / CoinGecko links.

Long-tail Solana tokens fail in predictable ways: $6k of liquidity, a pool
created yesterday, mint authority still active, one wallet holding 38% of
supply. This agent checks exactly those failure modes in seconds, before a
human apes in.

## Quick start

Zero dependencies. Node.js 22+ only.

```bash
npm start          # → http://localhost:3000
npm test           # risk-engine + data-normalization tests
```

**Sample mode (default, no key needed)** runs the complete agent flow on
three built-in snapshots — an established token, a fragile mid-cap, and a
fresh-launch rug-risk case — clearly labelled `SAMPLE MODE` in the UI.

**Live mode** calls the official CoinGecko API from the server:

```bash
COINGECKO_API_KEY=your_key npm start
# CoinGecko Pro plans: COINGECKO_API_PLAN=pro COINGECKO_API_KEY=your_key npm start
```

Then switch the UI dropdown to *Live (CoinGecko API)* and enter e.g. `bonk`
or any Solana mint address.

> 🔐 The API key is read from the environment on the server only. It is
> never sent to the browser, never written to disk, and `.env` is
> git-ignored. Do not commit a real key.

## How CoinGecko data is used

| Data | Endpoint (server-side) | Used for |
|---|---|---|
| Coin detail by id | `GET /api/v3/coins/{id}` (market_data, sparkline) | price, mcap, FDV, volume, 24h/7d change, sparkline |
| Coin detail by Solana contract | `GET /api/v3/coins/solana/contract/{address}` | resolve mint → CoinGecko listing |
| Solana DEX pools | GeckoTerminal `GET /api/v2/networks/solana/tokens/{address}/pools` | liquidity depth, pool age, buy/sell counts per DEX |

GeckoTerminal is CoinGecko's on-chain DEX data product, so both the
centralised market view and the Solana on-chain pool view come from the
CoinGecko data stack. No scraping is used anywhere.

Demo keys authenticate with the `x-cg-demo-api-key` header against
`api.coingecko.com`; Pro keys use `x-cg-pro-api-key` against
`pro-api.coingecko.com` (set `COINGECKO_API_PLAN=pro`).

## Solana integration

- Native Solana mint-address detection (base58, 32–44 chars) vs. CoinGecko ids
- GeckoTerminal **Solana network** pools: Raydium / Orca / Meteora liquidity,
  pool creation age, and 24h buy/sell transaction flow
- One-click links to Solscan, GeckoTerminal and DexScreener for the mint
- Risk factors tuned to Solana long-tail failure modes (thin Raydium pools,
  fresh pools, active mint/freeze authority, holder concentration)

## Architecture

```
server.mjs          zero-dependency Node http server + /api/analyze
src/risk.mjs        pure 7-factor risk engine (shared by sample & live)
src/coingecko.mjs   CoinGecko + GeckoTerminal clients (key stays server-side)
src/sample.mjs      built-in demo snapshots (labelled, illustrative)
public/             vanilla HTML/CSS/JS UI, canvas sparkline, agent step trace
test/               node --test suite for scoring + normalization
```

The risk engine is a pure function over a normalized snapshot, so sample
and live data are scored identically — the demo you see without a key is
the same code path judges see with one.

## Deploying the live demo

Any Node host works (no build step, no dependencies):

```bash
PORT=8080 COINGECKO_API_KEY=… node server.mjs
```

Set `COINGECKO_API_KEY` in the host's environment-variable settings —
never in code or in the repo.

## Honest limitations

- Authority (mint/freeze) and top-holder concentration need a Solana
  indexer; in live mode they are reported as *unavailable* and scored
  neutrally rather than guessed. Sample snapshots include them to show the
  full alert behaviour.
- Scores describe **market-structure risk**, not price direction.
  This is not financial advice.
