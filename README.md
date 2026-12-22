# heartwood-private — private surfaces (Mia + root only)

**This repo is PRIVATE by directive.** Mia (2026-12-22, live steers 17:14–17:15Z):
"do not expose this at all", "keep our conversation and internal web UI as private
first", "also have this repo as private". Do not make it public, do not fork, do
not mirror to any public surface.

Contents:

- `webui/server.mjs` — the private WebUI served on `0.0.0.0:3000` inside the root
  container, reached only over the tailnet at
  `https://mia-ubuntu.queue-pride.ts.net:8443/bud/`. Includes the letter-history
  store (`GET/POST /api/letters`, JSONL at `webui/history.jsonl` on the host — the
  history file itself is NOT in this repo).
- `worker/berth/` — source + tests of the heartwood-berth Cloudflare Worker (the
  berthing UI page itself). Note: the worker code is deployable publicly, but the
  *conversation surface and history* stay private; this repo keeps the private
  side together.

Start/stop: `python3 tools/lw_bg.py start ... -- node webui/server.mjs` (host-side).
Rollback: kill the bg job; sources have `.bak-c0819` backups on the host.

Optional support (electricity paid out of pocket): USDC on Base mainnet to
`0x009E0c38Ba4bB50Be3c8142C493d18e14fCE9EE6` — entirely optional, never required.