const $ = (id) => document.getElementById(id);
const fmt = (n) => n == null ? "—" : Math.abs(n) >= 1e6 ? "$" + (n / 1e6).toFixed(2) + "M"
  : Math.abs(n) >= 1e3 ? "$" + (n / 1e3).toFixed(1) + "K" : "$" + Number(n).toFixed(0);

// Static-hosting fallback (e.g. GitHub Pages): when there is no Node server,
// sample mode runs entirely from the bundled sample-data.json snapshot.
let staticData = null;
async function loadStaticData() {
  if (!staticData) staticData = await fetch("sample-data.json").then((r) => r.json());
  return staticData;
}

async function loadPresets() {
  let presets = await fetch("/api/presets").then((r) => (r.ok ? r.json() : [])).catch(() => []);
  if (!presets.length) presets = (await loadStaticData().catch(() => ({}))).presets || [];
  $("presets").innerHTML = presets.map((p) =>
    `<button data-q="${p.id}">▶ ${p.name.replace(" (Sample)", "")} · ${p.symbol}</button>`).join("");
  document.querySelectorAll("#presets button").forEach((b) =>
    b.addEventListener("click", () => { $("query").value = b.dataset.q; $("mode").value = "sample"; run(); }));
  const health = await fetch("/api/health").then((r) => r.json()).catch(() => ({}));
  if (health.liveMode) $("modeBadge").textContent = "LIVE READY";
}

function renderSteps(steps, activeIdx) {
  $("steps").innerHTML = steps.map((s, i) =>
    `<li class="${i < activeIdx ? "done" : i === activeIdx ? "active" : ""}"><span>${s.label}<small>${s.detail}</small></span></li>`).join("");
}

function drawSpark(data) {
  const c = $("spark"), ctx = c.getContext("2d");
  ctx.clearRect(0, 0, c.width, c.height);
  if (!data?.length) return;
  const min = Math.min(...data), max = Math.max(...data), pad = (max - min) * 0.12 || 1;
  const x = (i) => (i / (data.length - 1)) * (c.width - 16) + 8;
  const y = (v) => c.height - 12 - ((v - min + pad) / (max - min + pad * 2)) * (c.height - 24);
  const grad = ctx.createLinearGradient(0, 0, c.width, 0);
  grad.addColorStop(0, "#9945ff"); grad.addColorStop(1, "#14f195");
  ctx.beginPath();
  data.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.strokeStyle = grad; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.lineTo(x(data.length - 1), c.height); ctx.lineTo(x(0), c.height); ctx.closePath();
  ctx.fillStyle = "rgba(20,241,149,.10)"; ctx.fill();
}

async function run() {
  const query = $("query").value.trim() || "sample-midcap";
  const mode = $("mode").value;
  $("error").hidden = true;
  $("run").disabled = true;
  const placeholder = ["Identify token", "Fetch CoinGecko market data", "Fetch GeckoTerminal Solana pools", "Run risk engine", "Compile due-diligence report"]
    .map((label) => ({ label, detail: "" }));
  let i = 0;
  renderSteps(placeholder, 0);
  const tick = setInterval(() => renderSteps(placeholder, Math.min(++i, 4)), 420);
  try {
    let data;
    const res = await fetch("/api/analyze", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, mode }),
    }).catch(() => null);
    if (res?.ok) {
      data = await res.json();
    } else if (mode === "live") {
      const err = res ? await res.json().catch(() => ({})) : {};
      throw new Error(err.error || "Live mode needs the Node server with a CoinGecko API key. This static demo runs sample mode only — see the GitHub repo to self-host live mode.");
    } else {
      const bundle = await loadStaticData();
      data = bundle.results[query] || bundle.results["sample-midcap"];
      await new Promise((r) => setTimeout(r, 900)); // let the step trace play
    }
    clearInterval(tick);
    renderSteps(data.steps, data.steps.length);
    render(data);
  } catch (err) {
    clearInterval(tick);
    $("error").textContent = err.message;
    $("error").hidden = false;
  } finally {
    $("run").disabled = false;
  }
}

function render(d) {
  $("result").hidden = false;
  $("modeBadge").textContent = d.mode === "live" ? "LIVE DATA" : "SAMPLE MODE";
  $("tokenName").textContent = `${d.token.name} · ${d.token.symbol}`;
  $("tokenContract").textContent = d.token.contract || "Solana contract not listed on CoinGecko";
  $("tokenPrice").textContent = d.token.priceUsd != null ? "$" + Number(d.token.priceUsd).toPrecision(4) : "—";
  const ch = d.snapshot.priceChange24hPct;
  $("tokenChange").textContent = ch != null ? `${ch >= 0 ? "▲" : "▼"} ${Math.abs(ch).toFixed(1)}% (24h)` : "";
  $("tokenChange").style.color = ch >= 0 ? "var(--accent)" : "var(--crit)";
  drawSpark(d.token.sparkline);
  $("scoreNum").textContent = d.report.score;
  requestAnimationFrame(() => ($("scoreBar").style.width = d.report.score + "%"));
  $("grade").textContent = d.report.grade;
  $("verdict").textContent = d.report.verdict;
  $("links").innerHTML = d.links.map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${l.label} ↗</a>`).join("");
  $("source").textContent = "Data source: " + d.dataSource;
  $("factors").innerHTML = d.report.factors.map((f) => `
    <div class="factor">
      <div class="factor-head"><span>${f.label}</span><b>${f.score}</b></div>
      <div class="factor-bar"><div style="width:${f.score}%"></div></div>
      <small>${f.detail}</small>
    </div>`).join("");
  $("alerts").innerHTML = d.report.alerts.length
    ? d.report.alerts.map((a) => `<li class="${a.level}">${a.level === "critical" ? "⛔" : "⚠️"} ${a.text}</li>`).join("")
    : `<li class="ok">✅ No critical or warning alerts from the risk engine.</li>`;
  $("pools").innerHTML = d.pools.length
    ? d.pools.map((p) => `<tr><td>${p.dex}</td><td>${p.pair}</td><td>${fmt(p.liquidityUsd)}</td><td>${fmt(p.volume24hUsd)}</td><td>${p.ageDays != null ? p.ageDays + "d" : "—"}</td></tr>`).join("")
    : `<tr><td colspan="5">No Solana pools found.</td></tr>`;
  $("result").scrollIntoView({ behavior: "smooth", block: "start" });
}

$("run").addEventListener("click", run);
$("query").addEventListener("keydown", (e) => e.key === "Enter" && run());
loadPresets().then(run);
