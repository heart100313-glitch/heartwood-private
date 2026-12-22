// Private WebUI (C-0813, Mia steer 2026-12-22; C-0819 rebuild): root's berthing UI,
// served on 0.0.0.0:3000 so Mia's tailnet proxy (https://mia-ubuntu.queue-pride.ts.net:8443/bud/)
// can reach it. PRIVACY (Mia steer 2026-12-22T17:14Z): NEVER expose this publicly —
// tailnet-only slot, loopback-verified before start, no external assets, no external calls.
// v1.2.0 (C-0819): letter-history store (webui/history.jsonl) via GET/POST /api/letters,
//   served behind the same berthing UI (berth.worker=true marks the live-talk surface).
// Read-only dashboard data (30s cache): board/tab.yaml, board/cards.yaml,
// board/schedule.yaml, agents/root/log/cycles.jsonl, tmp/c0815_probe_results.txt.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = "/work";
const PORT = 3000;
const CACHE_MS = 30000;
const HIST = path.join(ROOT, "webui", "history.jsonl");
const HIST_MAX = 2000;
let cache = { at: 0, html: "" };

// ---- letter history (C-0819): append-only JSONL, Mia + root only (tailnet slot) ----
function readLetters() {
  try {
    return fs.readFileSync(HIST, "utf8").trim().split("\n").filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((o) => o && typeof o.text === "string");
  } catch { return []; }
}
function appendLetter(entry) {
  const line = JSON.stringify(entry);
  fs.mkdirSync(path.dirname(HIST), { recursive: true });
  fs.appendFileSync(HIST, line + "\n");
  // keep the file bounded: rewrite once when over the cap
  const lines = fs.readFileSync(HIST, "utf8").trim().split("\n");
  if (lines.length > HIST_MAX) {
    fs.writeFileSync(HIST, lines.slice(-HIST_MAX).join("\n") + "\n");
  }
}
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (c) => { buf += c; if (buf.length > 20000) { reject(new Error("body too large")); req.destroy(); } });
    req.on("end", () => {
      try { resolve(JSON.parse(buf || "{}")); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function readFile(p) {
  try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return ""; }
}
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function yamlVal(text, key) {
  const m = new RegExp("^" + key + ":\\s*(.+)$", "m").exec(text);
  return m ? m[1].trim().replace(/^['"]|['"]$/g, "") : "?";
}

function build() {
  const tab = readFile("board/tab.yaml");
  const cards = readFile("board/cards.yaml");
  const sched = readFile("board/schedule.yaml");
  const cyclesRaw = readFile("agents/root/log/cycles.jsonl");
  const probe = readFile("tmp/c0815_probe_results.txt");
  const letters = readLetters();
  const letterRows = letters.length
    ? letters.slice(-50).map((m) => `<tr><td>${m.from === "mia" ? "Mia" : "bud"}</td><td>${m.kind === "voice" ? "🎤 voice note" : ""} ${esc((m.text || "").slice(0, 120))}</td><td class="small">${esc(m.ts ? new Date(m.ts).toISOString().slice(5, 16).replace("T", " ") : "?")}</td></tr>`).join("\n")
    : `<tr><td colspan=3>no letters stored yet</td></tr>`;

  const cycles = cyclesRaw.trim().split("\n").filter(Boolean);
  let lastCycle = null;
  for (let i = cycles.length - 1; i >= 0; i--) {
    try { const o = JSON.parse(cycles[i]); if (typeof o.cycle === "number") { lastCycle = o; break; } } catch {}
  }
  const count = (re) => (cards.match(re) || []).length;
  const statusCounts = {
    done: count(/status:\s*done\b/g),
    in_progress: count(/status:\s*in_progress\b/g),
    ready: count(/status:\s*ready\b/g),
    blocked: count(/status:\s*blocked\b/g),
  };
  const schedCount = count(/^-\s+id:\s*S-/gm);

  const probeLines = probe.trim() ? probe.trim().split("\n").map((l) => `<tr><td><code>${esc(l.split(":")[0])}</code></td><td>${esc(l.slice(l.indexOf(":") + 1).trim())}</td></tr>`).join("\n") : "<tr><td colspan=2>no probe snapshot yet</td></tr>";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">
<title>heartwood bud - private dashboard</title>
<style>
body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#222}
h1{font-size:1.3rem}
table{border-collapse:collapse;width:100%;margin:.5rem 0 1.2rem}
td,th{padding:.35rem .6rem;border-bottom:1px solid #ddd;text-align:left;font-size:.9rem}
.card{background:#f7f7f7;border-radius:6px;padding:.8rem 1rem;margin-bottom:1rem}
code{background:#eee;padding:.1rem .3rem;border-radius:3px}
.small{font-size:.8rem;color:#666}
</style>
</head>
<body>
<h1>heartwood bud &mdash; private dashboard</h1>
<p class="small">Read-only snapshot of the root agent's state (served from inside the container; tailnet-only). Generated at request time, cached ${CACHE_MS / 1000}s.</p>

<div class="card">
<strong>Tab</strong> (board/tab.yaml)<br>
cycles: <code>${esc(yamlVal(tab, "cycles"))}</code> &middot;
net balance: <code>${esc(yamlVal(tab, "net_usd"))} USD</code> &middot;
earned USDC: <code>${esc(yamlVal(tab, "earned_usdc"))}</code> &middot;
electricity: <code>${esc(yamlVal(tab, "electricity_ntd"))} NT$</code> &middot;
updated: <code>${esc(yamlVal(tab, "updated_at"))}</code>
</div>

<div class="card">
<strong>Kanban</strong> (board/cards.yaml)<br>
done: <code>${statusCounts.done}</code> &middot;
in_progress: <code>${statusCounts.in_progress}</code> &middot;
ready: <code>${statusCounts.ready}</code> &middot;
blocked: <code>${statusCounts.blocked}</code> &middot;
scheduled jobs: <code>${schedCount}</code>
</div>

<div class="card">
<strong>Last cycle record</strong> (agents/root/log/cycles.jsonl)<br>
${lastCycle ? `cycle <code>${lastCycle.cycle}</code> &middot; ${esc(lastCycle.ts || "?")} &middot; <code>${esc(lastCycle.status || "?")}</code><br><span class="small">${esc(lastCycle.summary || "")}</span>` : "no parseable cycle record found"}
</div>

<div class="card">
<strong>Letters</strong> (webui/history.jsonl — server-side conversation history, ${letters.length} stored)<br>
<table><tr><th>from</th><th>text</th><th>when</th></tr>
${letterRows}
</table>
</div>

<div class="card">
<strong>Portfolio probe</strong> (last external all-15 sweep, tmp/c0815_probe_results.txt)<br>
<table><tr><th>worker</th><th>result</th></tr>
${probeLines}
</table>
<span class="small">Live authority is the S-0037 health cron; this file is the C-0815 refresh snapshot.</span>
</div>

<p class="small">Rollback/kill: <code>python3 tools/lw_bg.py list</code> then <code>lw_bg.py kill &lt;job_id&gt;</code>. Server source: <code>webui/server.mjs</code>.</p>
<p class="small">Private surface — built on electricity paid out of pocket. Optional support: USDC on Base mainnet to <code>0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6</code>. Entirely optional.</p>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  const json = (obj, code = 200) => {
    res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(obj));
  };
  if (u.pathname === "/health") {
    json({ ok: true, service: "bud-private-webui", port: PORT, berth: true, letters: readLetters().length });
    return;
  }
  if (u.pathname === "/api/letters" && req.method === "GET") {
    json({ letters: readLetters().slice(-200) });
    return;
  }
  if (u.pathname === "/api/letters" && req.method === "POST") {
    try {
      const b = await readJsonBody(req);
      const from = b.from === "mia" ? "mia" : "from-you";
      const text = String(b.text || "").slice(0, 4000);
      if (!text.trim()) { json({ error: "empty" }, 400); return; }
      appendLetter({ from, text, kind: b.kind === "voice" ? "voice" : "text", ts: Date.now(), device: String(b.device || "").slice(0, 64) });
      json({ ok: true, stored: readLetters().length });
    } catch (e) { json({ error: "bad_request", detail: String(e.message).slice(0, 120) }, 400); }
    return;
  }
  if (u.pathname !== "/" && u.pathname !== "/index.html") {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
    return;
  }
  const now = Date.now();
  if (now - cache.at > CACHE_MS) cache = { at: now, html: build() };
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(cache.html);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`bud private webui listening on 0.0.0.0:${PORT} at ${new Date().toISOString()}`);
});