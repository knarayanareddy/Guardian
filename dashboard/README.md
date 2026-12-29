# Guardian Dashboard

Next.js command center for Guardian. It reads policy, spend ledger, runs, and wiki data from the sibling `../data` and `../wiki` directories.

## Run locally

```bash
npm ci
npm run dev -- -p 3001
```

Open http://localhost:3001.

Production build check:

```bash
npm run typecheck
npm run build
npm run start -- -p 3001
```

## Environment

| Variable | Purpose |
|---|---|
| `GUARDIAN_SHOWCASE_MODE=true` | Use simulated portfolio values without reading `../agent-keypair.json` or calling RPC. |
| `SOLANA_RPC_URL` | Solana RPC endpoint used by `/api/stats` (defaults to devnet). |
| `GUARDIAN_DASHBOARD_TOKEN` | Optional bearer token required for `POST /api/policy`. When unset, same-origin and request-marker checks still apply. |

## API routes

- `GET /api/stats` — public key, balance, spend totals, network. Never returns secret key bytes.
- `GET /api/policy` — current policy JSON. `POST /api/policy` validates the policy schema, writes atomically, and requires the `x-guardian-request: dashboard` header (plus bearer token if configured).
- `GET /api/activity` — recent ledger and run entries.
- `GET /api/wiki/list`, `GET /api/wiki/content?path=...` — wiki files restricted to `../wiki` with symlink and traversal checks.

The Observability view embeds `http://localhost:8080` when the optional SigNoz compose stack in `../observability/signoz` is running.
