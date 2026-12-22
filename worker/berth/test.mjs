// Offline tests for heartwood-berth (no network; imports the handler directly).
import assert from "node:assert/strict";
import fs from "node:fs";
import mod, { CONFIG, handle } from "./index.js";

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log(`PASS ${name}`); }
  catch (e) { fail++; console.log(`FAIL ${name}: ${e.message}`); }
}

const req = (path, method = "GET") => new Request("https://berth.test" + path, { method });

await t("GET / serves berthing HTML", async () => {
  const r = await handle(req("/"));
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /HEARTWOOD BERTH/);
  assert.match(html, /api\/presence\/voice/);   // recording path wired
  assert.match(html, /api\/presence\/say/);     // text composer path wired
  assert.match(html, /getUserMedia/);           // mic capture
  assert.match(html, /0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6/); // K-0295 funding footer
});

await t("GET /bud/ alias works", async () => {
  const r = await handle(req("/bud/"));
  assert.equal(r.status, 200);
});

await t("GET /api/version reports CONFIG.version", async () => {
  const r = await handle(req("/api/version"));
  const j = await r.json();
  assert.equal(j.name, "heartwood-berth");
  assert.equal(j.version, CONFIG.version);
});

await t("GET /health reports private tailnet-only status + version + funding note", async () => {
  const r = await handle(req("/health"));
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.status, "private");
  assert.equal(j.access, "tailnet-only");
  assert.equal(j.version, CONFIG.version);
  assert.match(j.note, /0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6/);
});
await t("GET /version returns name + CONFIG.version (drift pin surface)", async () => {
  const r = await handle(req("/version"));
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.equal(j.name, "heartwood-berth");
  assert.equal(j.version, CONFIG.version);
});

await t("unknown path -> honest 404 JSON", async () => {
  const r = await handle(req("/nope"));
  assert.equal(r.status, 404);
  const j = await r.json();
  assert.equal(j.error, "not_found");
});

await t("no text-input-only mode: composer exists behind drawer (spec 2+3)", async () => {
  const html = await (await handle(req("/"))).text();
  assert.match(html, /id="drawer"/);
  assert.match(html, /id="textin"/);
  assert.match(html, /id="history"/);
});

// v1.1.0 (C-0810): device-transition handoff surfaces
await t("handoff buttons wired in page (C-0810)", async () => {
  const html = await (await handle(req("/"))).text();
  assert.match(html, /id="continue"/);
  assert.match(html, /id="export"/);
  assert.match(html, /buildHandoff/);
  assert.match(html, /encodeHandoff/);
  assert.match(html, /api\/presence\/handoff/); // documented desktop ingest endpoint
});

await t("version pin is 1.2.0 (K-0176 sync)", async () => {
  assert.equal(CONFIG.version, "1.2.0");
  const j = await (await handle(req("/api/version"))).json();
  assert.equal(j.version, "1.2.0");
});

await t("handoff encode/decode roundtrip is deterministic (offline eval)", async () => {
  // Replicate the page's encoder logic against a known payload, then decode.
  const payload = { v: 1, device: "berth-test0001", epoch: "2026-12-22T17:00:00.000Z",
                   messages: [{ role: "mia", text: "hello", ts: 1, id: "berth-test0001-1-0" }] };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
  const enc = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.ok(!enc.includes("+") && !enc.includes("/") && !enc.includes("="), "base64url only");
  const dec = JSON.parse(Buffer.from(enc.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  assert.deepEqual(dec, payload);
});

// v1.2.0 (C-0819): letter history (Mia: "didn't you have letter history?")
await t("letters drawer + server-history wiring present (C-0819)", async () => {
  const html = await (await handle(req("/"))).text();
  assert.match(html, /id="letters"/);
  assert.match(html, /api\/letters/);
  assert.match(html, /loadLetters/);
  assert.match(html, /logLetter/);
});

await t("page makes no external-origin requests (Mia steer 17:14Z: never expose)", async () => {
  const html = await (await handle(req("/"))).text();
  // strip comments, then assert every src/href and fetch target is same-origin or data:/blob:
  const body = html.replace(/<!--[\s\S]*?-->/g, "");
  const attrs = [...body.matchAll(/(?:src|href)\s*=\s*["']([^"']+)/g)].map(m => m[1]);
  const fetches = [...body.matchAll(/fetch\(\s*["']([^"']+)/g)].map(m => m[1]);
  const allowed = (u) => u.startsWith("./") || u.startsWith("/") || u.startsWith("data:") || u.startsWith("blob:");
  for (const u of [...attrs, ...fetches]) {
    assert.ok(allowed(u), "external-origin URL leaked into page: " + u);
  }
});

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);