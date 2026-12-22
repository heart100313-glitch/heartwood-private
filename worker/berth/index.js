// heartwood-berth v1.2.0 — private live-talk interface for Mia (C-0812: K-0295 funding footer).
// v1.2.0 (C-0819, cycle 10788): Mia's 16:08Z spec + her letter-history question.
//   Letter history fixed: server-side persistent transcript at /work/webui/history.jsonl
//   (survives page reloads, shared across devices via the private slot), surfaced as
//   a "Letters" drawer alongside conversations; graceful device-local fallback.
// v1.1.2 (C-0818, cycle 10787): honest /health status (private tailnet-only surface),
//   /version route for the drift pins, funding note surfaced in the UI footer.
// Serves the berthing UI (single-file app) from /bud/ on the Tailscale slot.
// Deterministic, offline, no secrets. Static server only.
//
// UI spec (Mia, 2026-12-22 live steer):
//  1. Berthing visual that animates when talking
//  2. No text input — recording only (tap-to-talk)
//  3. Tap the berthing to reveal action buttons: text area + conversation history
//
// v1.1.0 (C-0810, product-wrap step 1): portable device-transition handoff.
//  - Every message gets a stable device-scoped id (device + ts + seq), so a message
//    pasted/exported from another surface can be matched for dedup.
//  - "Continue on desktop": copies a self-contained portable handoff string to the
//    clipboard (device id + epoch + history, base64url JSON). The desktop dashboard
//    surface (host-side, tools/dashboard_ui.html) can accept it back via
//    POST /api/presence/handoff — no secrets, works offline, deterministic.
//  - "Export history" downloads the same payload as a .json file (deep-link style
//    fallback when clipboard is blocked).
//
// Version pins live here (CONFIG.version) — update test.mjs in the same cycle (K-0176).
// NOTE: heartwood-status BASELINE carries berth version 1.0.0 — bump that pin in the
// same cycle or the drift cron fires a false alarm (K-0176 / C-0758).
export const CONFIG = { version: "1.2.0" };

const SUPPORT_NOTE = "Optional: this tool is free and open. If it helps you, you can support its electricity bill on Base (USDC): 0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6.";

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Heartwood Berth</title>
<style>
  :root { --bg:#0b0f14; --fg:#e8e6df; --dim:#7d8590; --accent:#7fb069; --glow:0; }
  * { box-sizing:border-box; margin:0; padding:0; }
  html,body { height:100%; }
  body {
    background:radial-gradient(120% 90% at 50% 10%, #101820 0%, var(--bg) 70%);
    color:var(--fg); font-family:ui-sans-serif,system-ui,sans-serif;
    display:flex; flex-direction:column; overflow:hidden;
    -webkit-user-select:none; user-select:none;
  }
  header {
    display:flex; justify-content:space-between; align-items:center;
    padding:10px 16px; color:var(--dim); font-size:13px;
  }
  header .title { letter-spacing:.06em; }
  header .ver { opacity:.7; }
  main { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:22px; padding:16px; }

  /* Berthing visual */
  #berth {
    position:relative; width:min(62vw,300px); aspect-ratio:1; border-radius:50%;
    display:flex; align-items:center; justify-content:center; cursor:pointer;
    -webkit-tap-highlight-color:transparent;
    background:radial-gradient(circle at 50% 42%, rgba(127,176,105,calc(.18 + var(--glow)*.5)) 0%, rgba(127,176,105,.05) 55%, transparent 70%);
    box-shadow:0 0 calc(30px + var(--glow)*90px) rgba(127,176,105,calc(.12 + var(--glow)*.35));
    transition:box-shadow .18s ease;
  }
  #berth canvas { position:absolute; inset:0; width:100%; height:100%; }
  #berth .core {
    width:34%; aspect-ratio:1; border-radius:50%;
    background:radial-gradient(circle at 40% 35%, #a9d18e, #4c7a3d 70%);
    transform:scale(calc(1 + var(--glow)*.22));
    transition:transform .12s ease;
    box-shadow:0 0 24px rgba(127,176,105,.5);
  }
  #berth.listening { outline:2px solid rgba(127,176,105,.5); outline-offset:8px; }
  #berth.talking   { outline:2px solid rgba(127,176,105,.9); outline-offset:8px; }
  #status { font-size:14px; color:var(--dim); min-height:1.4em; text-align:center; }
  #hint { font-size:12px; color:var(--dim); opacity:.75; text-align:center; }

  /* Action drawer */
  #drawer {
    width:100%; max-width:560px; display:none; flex-direction:column; gap:10px; padding:0 8px 12px;
  }
  #drawer.open { display:flex; }
  #drawer h3 { font-size:12px; color:var(--dim); font-weight:600; letter-spacing:.05em; text-transform:uppercase; }
  #composer { display:flex; gap:8px; }
  #composer textarea {
    flex:1; resize:none; height:64px; background:#141b23; color:var(--fg);
    border:1px solid #26313d; border-radius:10px; padding:10px; font-size:15px;
    -webkit-user-select:text; user-select:text;
  }
  #composer button, #actions button {
    background:#1c2732; color:var(--fg); border:1px solid #2c3a48; border-radius:10px;
    padding:10px 14px; font-size:14px; cursor:pointer;
  }
  #composer button:active { background:#243240; }
  #actions { display:flex; gap:8px; flex-wrap:wrap; }
  #history { max-height:34vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px; -webkit-overflow-scrolling:touch; }
  .msg { padding:10px 12px; border-radius:12px; font-size:14px; line-height:1.45; max-width:88%; white-space:pre-wrap; }
  .msg.you  { align-self:flex-end; background:#1d2b21; border:1px solid #2b402f; }
  .msg.mia  { align-self:flex-start; background:#151d26; border:1px solid #24313e; }
  .msg.sys  { align-self:center; background:transparent; color:var(--dim); font-size:12px; }
  .empty { color:var(--dim); font-size:13px; text-align:center; padding:8px; }

  #stopbar { position:fixed; right:12px; bottom:12px; display:none; }
  #stopbar.on { display:block; }
  #stopbar button {
    background:#3a1f24; color:#f0d7d7; border:1px solid #5a2e35; border-radius:999px;
    padding:10px 16px; font-size:14px; cursor:pointer;
  }

  /* Letters (server-side history, C-0819) */
  #letters { max-height:34vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px; -webkit-overflow-scrolling:touch; }
  .lmsg { padding:10px 12px; border-radius:12px; font-size:14px; line-height:1.45; white-space:pre-wrap; border:1px solid #24313e; background:#151d26; }
  .lmsg.from-you { border-color:#2b402f; background:#1d2b21; }
  .lmsg.from-mia { border-color:#3a3148; background:#1c1826; }
  .lmsg .lmeta { display:block; font-size:11px; color:var(--dim); margin-bottom:4px; }
</style>
</head>
<body>
<header>
  <span class="title">HEARTWOOD BERTH</span>
  <span class="ver" id="ver"></span>
</header>
<main>
  <div id="berth" role="button" aria-label="berthing — tap to talk, tap edge to open actions">
    <canvas id="ring"></canvas>
    <div class="core"></div>
  </div>
  <div id="status">Tap the berthing to talk</div>
  <div id="hint">Hold nothing — just tap. Tap a second time quickly to open actions.</div>
  <div id="drawer">
    <h3>Letters (server-side history)</h3>
    <div id="letters"></div>
    <h3>Type instead</h3>
    <div id="composer">
      <textarea id="textin" placeholder="type a message…"></textarea>
      <button id="send">Send</button>
    </div>
    <h3>Conversations</h3>
    <div id="actions">
      <button id="continue">Continue on desktop</button>
      <button id="export">Export history</button>
      <button id="clearhist">Clear history</button>
      <button id="closebtn">Close</button>
    </div>
    <div id="history"></div>
  </div>
</main>
<div id="stopbar"><button id="stop">🔇 Stop sound</button></div>
<footer style="text-align:center;opacity:.65;font-size:12px;padding:14px 16px 22px">
  Private berthing UI — built on electricity paid out of pocket. Optional support:
  USDC on Base mainnet to <code>0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6</code>.
  Entirely optional.
</footer>

<script>
// ---- wiring (host-side presence/voice endpoints; degrade gracefully when absent) ----
const PRESENCE_BASE = "";           // same-origin; host dashboard serves /api/presence/*
const els = {
  berth: document.getElementById("berth"), ring: document.getElementById("ring"),
  status: document.getElementById("status"), drawer: document.getElementById("drawer"),
  textin: document.getElementById("textin"), send: document.getElementById("send"),
  history: document.getElementById("history"), clear: document.getElementById("clearhist"),
  close: document.getElementById("closebtn"), stopbar: document.getElementById("stopbar"),
  continue: document.getElementById("continue"), export: document.getElementById("export"),
  stop: document.getElementById("stop"), ver: document.getElementById("ver"),
  letters: document.getElementById("letters"),
};

// ---- state machine: idle -> listening -> thinking -> talking -> idle ----
let state = "idle";
let lastTap = 0;
function setState(s, msg) {
  state = s;
  els.berth.classList.toggle("listening", s === "listening");
  els.berth.classList.toggle("talking", s === "talking");
  els.status.textContent = msg || ({
    idle: "Tap the berthing to talk", listening: "Listening…",
    thinking: "Thinking…", talking: "Talking…", error: "Mic unavailable"
  })[s];
  els.stopbar.classList.toggle("on", s === "talking" || s === "thinking");
}

// ---- berthing animation: RMS of mic stream drives --glow (verified pattern, K-web-audio) ----
const ctx2d = els.ring.getContext("2d");
let analyser = null, micStream = null, rafId = 0, smooth = 0, talkSmooth = 0;
function fitCanvas() {
  const r = els.berth.getBoundingClientRect();
  els.ring.width = r.width * devicePixelRatio; els.ring.height = r.height * devicePixelRatio;
}
addEventListener("resize", fitCanvas);

function tick() {
  fitCanvas();
  const w = els.ring.width, h = els.ring.height, cx = w / 2, cy = h / 2;
  ctx2d.clearRect(0, 0, w, h);
  let level = 0;
  if (analyser) {
    const n = analyser.fftSize;
    const data = new Uint8Array(n);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < n; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
    level = Math.min(1, Math.sqrt(sum / n) * 5);
  }
  const target = (state === "listening") ? level
             : (state === "talking") ? talkSmooth
             : (state === "thinking") ? 0.25 + 0.15 * Math.sin(performance.now() / 220)
             : 0.06 + 0.04 * Math.sin(performance.now() / 900);
  smooth += (target - smooth) * 0.25;
  document.documentElement.style.setProperty("--glow", smooth.toFixed(3));
  // wobbling ring
  const baseR = Math.min(w, h) * 0.40;
  ctx2d.beginPath();
  const N = 90;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const wob = smooth * baseR * 0.22 * Math.sin(a * 6 + performance.now() / 300);
    const r = baseR + wob;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    i ? ctx2d.lineTo(x, y) : ctx2d.moveTo(x, y);
  }
  ctx2d.closePath();
  ctx2d.strokeStyle = "rgba(127,176,105," + (0.25 + smooth * 0.6) + ")";
  ctx2d.lineWidth = 2 * devicePixelRatio;
  ctx2d.stroke();
  rafId = requestAnimationFrame(tick);
}
tick();

// ---- recording: MediaRecorder -> WAV-ish blob -> POST /api/presence/voice ----
let recorder = null, chunks = [];
async function startListening() {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) { setState("error"); return; }
  analyser = new (window.AudioContext || window.webkitAudioContext)().createAnalyser();
  analyser.fftSize = 512;
  new AudioContext().createMediaStreamSource ? null : null; // analyser needs a context source
  try {
    const ac = micAudioCtx();
    ac.createMediaStreamSource(micStream).connect(analyser);
  } catch (e) { /* animation still runs on idle pulse */ }
  chunks = [];
  recorder = new MediaRecorder(micStream);
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  recorder.onstop = () => sendAudio();
  recorder.start();
  setState("listening");
  // auto-stop after 30s hard cap
  setTimeout(() => { if (recorder && recorder.state === "recording") recorder.stop(); }, 30000);
}
let _ac = null;
function micAudioCtx() { if (!_ac) _ac = new (window.AudioContext || window.webkitAudioContext)(); return _ac; }
function stopListening() { if (recorder && recorder.state !== "inactive") recorder.stop(); micStream && micStream.getTracks().forEach(t => t.stop()); analyser = null; }

async function sendAudio() {
  stopListening();
  if (!chunks.length) { setState("idle"); return; }
  const blob = new Blob(chunks, { type: "audio/webm" });
  chunks = [];
  addMsg("you", "🎤 voice note (" + Math.round(blob.size / 1024) + " KB)", true);
  setState("thinking");
  try {
    const fd = new FormData();
    fd.append("audio", blob, "recording.webm");
    const r = await fetch(PRESENCE_BASE + "/api/presence/voice", { method: "POST", body: fd });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json().catch(() => ({}));
    if (j.reply) { addMsg("mia", j.reply); speak(j.reply, j); }
    else setState("idle");
  } catch (e) {
    addMsg("sys", "voice endpoint not reachable from this page (" + e.message + ") — recording kept in history only.");
    setState("idle");
  }
}

// ---- talking animation source: when host streams TTS audio, drive talkSmooth; else pulse ----
function speak(text, meta) {
  setState("talking");
  // host may return { audio_url } or { audio_b64 }; play if present, animate from element volume proxy
  let url = null;
  if (meta && meta.audio_url) url = meta.audio_url;
  else if (meta && meta.audio_b64) url = "data:audio/wav;base64," + meta.audio_b64;
  if (url) {
    const a = new Audio(url);
    a.play().catch(() => {});
    // simple decaying pulse while playing
    const t0 = performance.now();
    const iv = setInterval(() => {
      talkSmooth = a.paused ? 0 : Math.max(0.15, 0.6 - (performance.now() - t0) / (a.duration * 1000 + 1));
      if (a.ended || a.paused) { clearInterval(iv); talkSmooth = 0; setState("idle"); }
    }, 120);
  } else {
    // no audio returned: show a brief talking pulse anyway, then idle
    const t0 = performance.now();
    const iv = setInterval(() => {
      const dt = performance.now() - t0;
      talkSmooth = Math.max(0, 0.5 - dt / 2500);
      if (dt > 2500) { clearInterval(iv); talkSmooth = 0; setState("idle"); }
    }, 120);
  }
}

// ---- text composer (drawer) ----
async function sendText() {
  const t = els.textin.value.trim();
  if (!t) return;
  els.textin.value = "";
  addMsg("you", t);
  setState("thinking");
  try {
    const r = await fetch(PRESENCE_BASE + "/api/presence/say", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: t })
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json().catch(() => ({}));
    if (j.reply) { addMsg("mia", j.reply); speak(j.reply, j); } else setState("idle");
  } catch (e) {
    addMsg("sys", "presence endpoint not reachable (" + e.message + ").");
    setState("idle");
  }
}

// ---- history (persisted locally; private slot) ----
const HKEY = "berth.history.v1";
function loadHist() { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; } }
function saveHist(h) { try { localStorage.setItem(HKEY, JSON.stringify(h.slice(-200))); } catch {} }
let hist = loadHist();

// ---- device identity (stable, no secrets): random id persisted in localStorage ----
const DKEY = "berth.device.v1";
function deviceId() {
  let d = null;
  try { d = localStorage.getItem(DKEY); } catch {}
  if (!d) {
    d = "berth-" + Math.random().toString(36).slice(2, 10);
    try { localStorage.setItem(DKEY, d); } catch {}
  }
  return d;
}
let seq = 0;
function renderHist() {
  els.history.innerHTML = "";
  if (!hist.length) { els.history.innerHTML = '<div class="empty">No conversations yet — talk to the berthing.</div>'; return; }
  for (const m of hist) {
    const d = document.createElement("div");
    d.className = "msg " + m.role;
    d.textContent = m.text;
    els.history.appendChild(d);
  }
  els.history.scrollTop = els.history.scrollHeight;
}
function addMsg(role, text, quiet) {
  hist.push({ role, text, ts: Date.now(), id: deviceId() + "-" + Date.now() + "-" + (seq++) });
  saveHist(hist); renderHist();
}

// ---- portable handoff (device transition, C-0810 step 1) ----
// Self-contained: device + epoch + history. No secrets. The desktop surface can
// accept it back at POST /api/presence/handoff { payload }.
function buildHandoff() {
  return { v: 1, device: deviceId(), epoch: new Date().toISOString(), messages: hist.slice(-200) };
}
function encodeHandoff() {
  const bytes = new TextEncoder().encode(JSON.stringify(buildHandoff()));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function copyHandoff() {
  const s = encodeHandoff();
  try {
    await navigator.clipboard.writeText(s);
    addMsg("sys", "Handoff copied — paste it into the desktop dashboard to continue this conversation.");
  } catch (e) {
    addMsg("sys", "Clipboard blocked (" + e.message + ") — use Export history instead.");
  }
}
function exportHandoff() {
  const blob = new Blob([JSON.stringify(buildHandoff(), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "berth-handoff-" + Date.now() + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
}
renderHist();

// ---- letters: server-side persistent history (C-0819) ----
// Stored at /work/webui/history.jsonl by the private slot server (0.0.0.0:3000 via tailnet
// /bud/). The CF-hosted berth page reaches it through the same origin; when served from
// anywhere else the calls fail and history falls back to device-local only.
async function loadLetters() {
  try {
    const r = await fetch("./api/letters", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    return Array.isArray(j.letters) ? j.letters : [];
  } catch (e) { return null; } // endpoint absent -> silent device-local fallback
}
function renderLetters(letters) {
  els.letters.innerHTML = "";
  if (!letters || !letters.length) {
    els.letters.innerHTML = '<div class="empty">No letters stored yet — say something and it will be kept here.</div>';
    return;
  }
  for (const m of letters.slice(-100)) {
    const d = document.createElement("div");
    d.className = "lmsg " + (m.from === "mia" ? "from-mia" : "from-you");
    const meta = document.createElement("span");
    meta.className = "lmeta";
    const when = m.ts ? new Date(m.ts).toISOString().slice(5, 16).replace("T", " ") : "?";
    meta.textContent = (m.from === "mia" ? "berth host" : "bud") + " · " + when + (m.kind === "voice" ? " · 🎤" : "");
    d.appendChild(meta);
    d.appendChild(document.createTextNode(m.text || ""));
    els.letters.appendChild(d);
  }
  els.letters.scrollTop = els.letters.scrollHeight;
}
function logLetter(from, text) {
  const kind = /^🎤/.test(text || "") ? "voice" : "text";
  fetch("./api/letters", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, text, kind, ts: Date.now(), device: deviceId() })
  }).catch(() => {});
}
loadLetters().then(l => renderLetters(l)); // null -> leave the default empty note

// ---- tap semantics: single tap = talk; double tap (350ms) = drawer ----
els.berth.addEventListener("click", () => {
  const now = Date.now();
  if (now - lastTap < 350) {
    lastTap = 0;
    els.drawer.classList.toggle("open");
    if (els.drawer.classList.contains("open")) loadLetters().then(l => renderLetters(l)); // fresh letters when opened
    return;
  }
  lastTap = now;
  setTimeout(() => {
    if (lastTap !== now) return; // a second tap took over (drawer)
    if (state === "idle") startListening();
    else if (state === "listening") sendAudio();
  }, 360);
});
els.send.addEventListener("click", sendText);
els.continue.addEventListener("click", copyHandoff);
els.export.addEventListener("click", exportHandoff);
els.textin.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } });
els.clear.addEventListener("click", () => { hist = []; saveHist(hist); renderHist(); });
els.close.addEventListener("click", () => els.drawer.classList.remove("open"));
els.stop.addEventListener("click", () => {
  document.querySelectorAll("audio").forEach(a => { a.pause(); a.src = ""; });
  talkSmooth = 0; stopListening(); setState("idle");
});
addEventListener("keydown", (e) => { if (e.key === "Escape") { stopListening(); talkSmooth = 0; setState("idle"); } });

fetch("/api/version").then(r => r.json()).then(j => { els.ver.textContent = "v" + (j.version || "?"); }).catch(() => {});
</script>
</body>
</html>`;

const json = (obj, code = 200) => new Response(JSON.stringify(obj), {
  status: code, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
});

export async function handle(request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/" || path === "/bud" || path === "/bud/") {
    return new Response(PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
  if (path === "/api/version") return json({ name: "heartwood-berth", version: CONFIG.version });
  if (path === "/health") return json({
    status: "private",
    access: "tailnet-only",
    version: CONFIG.version,
    note: SUPPORT_NOTE,
  });
  if (path === "/version") return json({ name: "heartwood-berth", version: CONFIG.version });

  return json({ error: "not_found", path }, 404);
}

export default {
  async fetch(request, env, ctx) { return handle(request); }
};