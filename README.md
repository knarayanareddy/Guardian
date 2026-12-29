# 🛡️ Guardian

**Guardian** is a "self-driving wallet" for Solana that is policy-bound, cryptographically auditable, and autonomously protective. It continuously monitors your portfolio, evaluates risks (drawdowns, rug-pulls, fees), and executes protective plans under a strict deterministic safety engine.

---

## 🚀 Core Pillars

- **🛡️ Policy-Bound**: Every action is gated by a deterministic TypeScript engine. No LLM "hallucinations" can bypass your spent limits or risk thresholds.
- **🔍 Cryptographically Auditable**: Every execution generates a SHA-256 JSON receipt, anchored on-chain via SPL Memo transactions.
- **🖥️ Unified Command Center**: A high-fidelity Next.js dashboard for real-time governance, Wiki browsing, and SigNoz observability.
- **📖 Living Wiki**: All agent runs, receipts, and incidents are rendered into a human-readable Markdown Wiki for transparent oversight.
- **🤖 Autonomous (Daemon)**: An always-on loop with intelligent exponential backoffs, operational state tracking, and incident halting logic.

---

## 🛠️ Architecture: The Guardian Pipeline

Every cycle follows a non-negotiable safety pipeline:

```mermaid
graph TD
    classDef brain fill:#1e1b4b,stroke:#3b82f6,stroke-width:2px,color:#fff
    classDef shield fill:#111827,stroke:#ef4444,stroke-width:2px,color:#fff
    classDef chain fill:#000,stroke:#3b82f6,stroke-width:2px,color:#fff
    classDef output fill:#111,stroke:#3b82f6,stroke-dasharray: 5 5,color:#fff

    subgraph Intelligence ["BRAIN (LLM)"]
        A[Market Snapshot]:::brain --> B[AI Planning Activity]:::brain
    end

    subgraph Security ["SHIELD (GUARDIAN)"]
        B --> C{Policy Gate}:::shield
        C -- Denied --> D[Halt/Alert]:::shield
        C -- Approved --> E[Risk Scoring]:::shield
        E --> F[Human Approval Gate]:::shield
    end

    subgraph Ledger ["CHAIN (SOLANA)"]
        F -- Approved --> G[Execution]:::chain
        G --> H[On-Chain Receipt Anchor]:::chain
    end

    subgraph Audit ["REPORTING"]
        H --> I[Markdown Wiki Narrative]:::output
        I --> J[Unified Dashboard]:::output
    end

    J -.-> A
```

---

## ⚡ Quick Start

### 1. Installation
```bash
git clone https://github.com/knarayanareddy/Guardian.git
cd Guardian
npm ci
```

Requires Node.js 22.12 or newer. The repository uses npm only; both the root
project and `dashboard/` have their own lockfiles.

### 2. Configuration
Copy the `.env.example` to `.env` and fill in your keys:
```bash
cp .env.example .env
```
Key variables (see `.env.example` for the full list):
- `LLM_BASE_URL`: OpenAI-compatible endpoint. Defaults to Ollama at `http://localhost:11434/v1`; for OpenAI use `https://api.openai.com/v1`.
- `LLM_MODEL`: Model name. Defaults to `qwen2.5:7b-instruct`.
- `LLM_API_KEY` (or `OPENAI_API_KEY`): Provider key. Local Ollama accepts `ollama`.
- `SOLANA_RPC_URL`: Devnet recommended.
- `SOLANA_NETWORK`: `devnet` by default. Non-devnet networks require `GUARDIAN_ALLOW_NON_DEVNET=true`.
- `AGENT_KEYPAIR_PATH`: Path to your Solana JSON keypair.
- `APPROVAL_MODE`: `always` | `policyOnly` | `never`.

Committed files under `data/` and `wiki/` are seeded showcase samples. Runtime
writes go to the same folders and can be ignored with the existing `.gitignore`
rules.

### 3. Policy safety

Allowlists are deny-by-default: a transfer or swap requires a non-empty
`allowedDestinations` / `allowedMints` list, or the explicit `allowAnyDestination`
/ `allowAnyMint` boolean in `data/policy.json`. Execution is limited to devnet
unless `GUARDIAN_ALLOW_NON_DEVNET=true`; non-devnet RPC hosts are rejected too.
Approvals are bound to the plan, policy hash, and expiry, and are consumed once.
For local dashboard policy edits, set `GUARDIAN_DASHBOARD_TOKEN` and send it as
the bearer token; the dashboard sends it automatically when configured.

---

## 🖥️ Unified Command Center

The Guardian Dashboard is a high-fidelity Next.js application that provides a single pane of glass for your swarm.

### 1. Launch the Dashboard
```bash
cd dashboard
npm ci
npm run build
npm run dev -- -p 3001   # or: npm run start -- -p 3001 after building
```
Access at `http://localhost:3001`. The dashboard is bound to localhost by default.

### 2. Showcase Mode (Simulator)
No SOL or wallet keypair? Use the seeder to populate the dashboard with realistic demonstration data. In showcase mode the dashboard serves stats and wiki data without reading a wallet keypair:
```bash
# Enable Showcase Mode in .env
echo "GUARDIAN_SHOWCASE_MODE=true" >> .env

# Run the seeder from the repository root
npx ts-node scripts/seed-showcase.ts
```

---

## 🎮 CLI Reference

### `guardian wallet`
Displays your current SOL balance and portfolio value.
```bash
npx ts-node src/index.ts wallet
```

### `guardian run [--dry-run]`
Performs a single execution cycle. Use `--dry-run` to simulate without touching the chain.
```bash
npx ts-node src/index.ts run --dry-run
```

### `guardian daemon [--interval <secs>]`
Starts the autonomous always-on mode. Tracks consecutive failures and automatically halts if external factors (RPC dropout, API quota) make the agent unstable.
```bash
npx ts-node src/index.ts daemon --interval 60
```

### `guardian verify --receipt <hash>`
Cryptographically verifies a local receipt against the on-chain anchor and the signature record.
```bash
npx ts-node src/index.ts verify --receipt 1234abcd...
```

### `guardian receipt list`
Shows all historical execution receipts and their status.

---

## 🛡️ Safety & Security

1. **Devnet by Default**: Non-devnet networks are refused unless `GUARDIAN_ALLOW_NON_DEVNET=true` is set explicitly.
2. **Deterministic Gating**: Even with the best LLM, common agent failure modes (uncontrolled spending) are prevented by the hard-coded `policy.engine.ts`.
3. **No Private Key Retention**: Private keys are never logged, sent to the LLM, or stored in receipts.
4. **Failure Backoffs**: The daemon detects `429` Rate Limits and backs off exponentially to prevent RPC bans.

---

## 📂 Audit Log (Wiki)
Check the `wiki/` folder for a historical record of everything the agent has done:
- `wiki/runs/`: Run rollup indices (created at runtime).
- `wiki/receipts/`: Human-readable receipt summaries.
- `wiki/incidents/`: Post-mortem reports for daemon halts (created at runtime).

---

## 🧪 Testing and CI

```bash
npm run typecheck
npm test          # Vitest
npm run build
npm run check     # typecheck + test + build
```

GitHub Actions (`.github/workflows/ci.yml`) runs on pushes and pull requests. It
uses SHA-pinned actions and runs `npm ci`, typecheck, tests and build for the root
project, plus a separate dashboard job that runs `npm ci`, typecheck and `next build`.
Dependabot checks the root and dashboard npm manifests plus GitHub Actions weekly.

Dependency note: the root LLM/OpenTelemetry/Zod packages are on current majors.
`npm audit` still reports high findings from the old `solana-agent-kit` v2
transitive tree (its nested AI agents, LangChain, SPL token and anchor packages);
those need a separate replacement of the agent trade/transfer/price methods.

---

## 📄 License

MIT — see [LICENSE](LICENSE).

---
*Built with ❤️ for a safer autonomous Solana.*
