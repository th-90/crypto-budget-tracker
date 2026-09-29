# Crypto Budget Tracker — Project Conventions

## Security-first rule (TOPS EVERYTHING)
Cyber security is priority #1 — above functionality, UX, performance, and timeline. Before/writing or while building, review: authentication, authorization, input validation, output encoding, data exposure (PII), rate limiting, SQL injection, XSS, CSRF, IDOR, mass assignment, file uploads, sensitive data/tokens, error-message leakage, third-party keys. If a vulnerability is found in already-established code, stop and flag it for review/fix before proceeding. Never trade security for speed — cut a feature first. Full policy: `ROADMAP.md`.

---

## Dual-platform rule (IMPORTANT)
There are two frontend apps in this repo (planned):

- `frontend/ionic-react/` — mobile app (Ionic + React, dev server :8100) — **Phase 2**
- `frontend/react/` — web app (React + Vite, dev server :5173)

When the user requests an edit to one version, **ask whether it should apply to both apps or only the app they mentioned** before making the change. Only guess "both" when the user explicitly says so or the request is clearly cross-cutting (e.g., an API/backend change). When applying to the other app, keep the two implementations visually and behaviorally in sync.

---

## Specialist agents (`.opencode/agent/`)
Switch to one of these when a task needs a particular lens rather than the default generalist. Each is `mode: all`, so it can be selected directly from the agent switcher **or** invoked as a subagent (`@name`) to get a second opinion mid-task. Their `description` is what drives auto-selection, so they can also be picked without being named.

The team is organised into nine departments. This table is the routing index; the org chart, the standard cross-team flows, and the handoff protocol are in [`/home/admin/AGY/.opencode/TEAM.md`](/home/admin/AGY/.opencode/TEAM.md), and the handoff format is in [`HANDOFF_TEMPLATE.md`](/home/admin/AGY/.opencode/HANDOFF_TEMPLATE.md). When work crosses a department boundary, write a handoff — do not leave it in conversation. The same rule applies to a session boundary: the `HANDOFF-<date>.md` in this folder is what lets the next session resume without reconstructing state.

| Agent | Lens | Edits | Reach for it when |
|---|---|---|---|
| `assistant` | Front door; owns the task and routes it | yes | Your default. Start here, and when a request spans disciplines or you do not know which specialist owns it |
| `product-analyst` | Scope and requirements | ask | "I want to build", "should we add", vague requirements, acceptance criteria, deciding what to build first |
| `senior-dev` | Design and judgement | yes | "how should we build this", refactors, approach choices, judging whether a change is too big or too small |
| `api-designer` | Contracts | yes | Endpoints, REST/GraphQL shape, error formats, versioning, pagination, idempotency, breaking changes |
| `frontend-engineer` | UI, state, a11y | yes | Components, state management, form and validation UX, accessibility, responsive layout, render cost |
| `blockchain-engineer` | Chain and token correctness | yes | Chains, wallets, tokens, balances, decimals, RPC calls, address validation, block scanning, multi-chain, price feeds, sync |
| `backend-engineer` | Server-side logic | yes | Endpoints, controllers, authorization and ownership, input validation, transactions, background jobs and queues, rate limiting, error-message leakage, server-side bugs |
| `data-engineer` | Schema and integrity | yes | Schema design, migrations, indexes, constraints, backfills, data cleanup, slow queries |
| `devops-engineer` | Delivery and infrastructure | yes | CI/CD, Docker, deploys, environments, secret management, observability, rollback, release safety |
| `debugger` | Root cause | yes | Something is broken, failing, or behaving unexpectedly. Reproduces first, never shotgun-fixes |
| `qa-tester` | Adversarial testing | yes | Writing/reviewing tests, edge cases, coverage gaps. Proves tests can fail; hunts vacuous assertions |
| `accessibility-specialist` | WCAG conformance | yes | Accessibility audits, screen reader support, keyboard navigation, focus management, ARIA correctness, contrast, form labelling |
| `security-expert` | Threat modelling | ask | Auth, authorisation, IDOR, input validation, secrets, PII, rate limits, injection. Stop-and-flag |
| `code-reviewer` | Diff review | **deny** | Reviewing a change. Read-only by design so the review stays independent of the author |
| `perf-engineer` | Cost measurement | yes | Slow pages, N+1, indexes, bundle size, render cost. Measures before and after |
| `docs-writer` | Truthful documentation | yes | READMEs, API docs, ADRs, runbooks, changelogs, and docs that have drifted from the code |
| `ux-designer` | Visual design, design systems | yes | Design tokens, component library specs, brand consistency, user flow critique, accessibility aesthetics |
| `mobile-engineer` | Native mobile, Capacitor | yes | iOS/Android native, push notifications, deep links, offline-first, App Store/Play Console, secure storage |
| `ml-engineer` | ML/LLM, RAG, prompts | yes | Model selection, RAG, prompt engineering, eval, fine-tuning, guardrails, cost optimization, semantic search |

Reviewers are intentionally read-only (`code-reviewer` denied, `security-expert` and `product-analyst` ask) — an auditor that silently patches what it reviews has destroyed the independent signal it exists to provide. To act on a finding, switch back to the default agent.

**They are project-agnostic.** No agent hardcodes a framework, a port, or a path from this app. Each carries method and judgement, and is told to read the project's own `AGENTS.md`, README, and code before assuming anything. Project facts belong in this file and in `SKILLS.md`, never inside an agent. That is what lets the same team work on a different stack tomorrow.

They inherit the model from your global `opencode.json`; none pin a model, so changing it there changes it for all of them. To use this team on every project, symlink the directory into your global config:

```bash
mkdir -p ~/.config/opencode/agent
ln -s /home/admin/AGY/.opencode/agent/* ~/.config/opencode/agent/
```

### Reviewing with them

You can just talk to the main agent and let it route, but the agents you point at directly are the ones you actually get. `@mention` an agent to run it as a subagent and get its report back; switch to it from the agent switcher for a deep two-way pass on one area.

`assistant` is the intended front door: it holds the whole request, splits it, routes the parts that need a specialist, and does the implementation itself. It also reports which specialists it used, so a delegated review is never silently collapsed into its own opinion.

Every agent is pinned to `temperature: 0.1` — the model in use is a small local Qwen, which defaults to 0.55, far too high for analysis work.

Audits are written to `audits/YYYY-MM-DD-<agent>-<scope>.md`, not answered in chat, so a review is a file you can read in one pass. Every claim in one must carry a `file:line` citation or the exact command and its output, and an agent that cannot cite something does not report it. See `audits/README.md` for the convention and how to read a report critically.

**Judge these audits by what you can verify, not by how confident they sound.** On a small model the agents enumerate well and judge poorly: treat their output as a triage list, and treat "found nothing" as unproven rather than as clearance. `security-expert` and `code-reviewer` in particular must not be trusted to certify that something is safe.

---

## Roadmap
- `ROADMAP.md` at the repo root is the master roadmap (priorities P0–P5). It is the source of truth for what work exists and when it should be done.
- `SESSION_NOTES.md` at the repo root holds operational working rules (11), sticky notes/traps, key learnings, and the last-recorded session's file list.
- `SKILLS.md` at the repo root is a **lessons-learned log**: every trap hit while building this app, how it was detected, and the fix. Read it before writing tests or running any command that rewrites a file. Most of the failures it documents pass silently — a test asserting against a response shape that does not exist, a suite that reads the developer's real `.env`, an unscoped bulk `delete()` — so they need the specific habit it describes to be caught at all. When you hit something new, append it there rather than only in SESSION_NOTES.

---

## Idea intake workflow (IMPORTANT)
When the user proposes a new idea/feature, **do not jump straight to implementation.** First help them flesh it out and decide where it belongs:

1. Read the idea, then ask **follow-up questions** to pin down scope: storage/services approach, platform coverage, data/model impact, edge cases, UX expectations, moderation/compliance considerations, interaction with existing roadmap tasks. Recommend a default where you have one.
2. **Evaluate** whether it's worth pursuing and if it can be done now or later.
3. **Slot it** into a roadmap priority (P0–P5) by placing a task row in `ROADMAP.md` (insert `#.5` numbers for existing related tasks, plus the priority rationale and split it into a concrete task breakdown).
4. Then wait for the user to answer before implementing. Implement only after they confirm the placement/spec.

Reference example of this exact workflow: the "Property Photo Uploads" roadmap addition (Q&A table, recommendation, task breakdown, P3 slotting, open questions).

---

## Environment
- Backend: Laravel (php artisan serve) on :8000, API base `http://127.0.0.1:8000/api` (web) / `http://192.168.1.122:8000/api` (ionic).
- Ionic mobile: Vite dev server on :8100.
- Web reference: Vite dev server on :5173.

---

## Crypto-specific conventions

### Wallet addresses
- **Never store private keys, seed phrases, or any credentials** — address-only input
- Encrypt wallet addresses at rest using Laravel's `Crypt::encrypt()` (AES-256)
- Decrypt only when making RPC calls; never log decrypted addresses
- Validate address format per chain (regex + Ethereum checksum validation)
- Reject contract addresses (code size > 0) — only EOA wallets

### CoinGecko integration
- API key server-side only — never in frontend
- Cache prices in Redis with 5-min TTL
- Batch up to 250 IDs per request (CoinGecko limit)
- Fallback to stale cache on rate limit / failure
- Monitor `SyncPricesJob` failures and alert

### RPC endpoints
- Configure multiple failover URLs per chain in `chains.rpc_urls` array
- Implement circuit breaker: if one fails 3x, skip to next for 5 min
- Never hardcode RPC URLs in code

### Token mapping
- Seed from CoinGecko `/coins/list?include_platform=true` + community token lists
- Maintain `token_mappings` table for manual overrides
- Show "Unknown" with balance only when no mapping exists
- Flag unknown tokens in UI for manual mapping

### Bitcoin
- Use Blockstream.info `/address/{addr}/utxo` for UTXO aggregation
- Sum values, convert satoshis → BTC (divide by 100,000,000)
- Cache 10 min; background job only
- No token support (native BTC only for MVP)

### Solana
- Use Helius/QuickNode for `getTokenAccountsByOwner` + token metadata
- Map mint address → CoinGecko ID via `token_mappings`
- SPL tokens only; no NFTs for MVP

### Price freshness
- Portfolio value is only as fresh as the price cache
- Show "last updated" timestamp on portfolio
- Staleness > 5 min = warning badge in UI

### Rate limiting
- 60 req/min authenticated, 10 req/min unauthenticated
- 3/min on auth endpoints (login, register, magic link, password reset)
- Public portfolio/price endpoints: 300/min (scrape protection)

### Background jobs (Horizon)
- Queue: `high` (user-triggered), `default` (scheduled), `low` (maintenance)
- Every 5 min: `SyncPricesJob` → `default`
- Every 5 min: `SyncAllWalletsJob` (chunked) → `default`
- Daily 00:05 UTC: `CreateDailySnapshotJob` → `low`
- Every 15 min: `CheckAlertsJob` → `default`
- User-triggered: `SyncWalletJob` → `high`

### Testing
- Pest for backend (mock HTTP for RPC/CoinGecko)
- Vitest + React Testing Library for frontend hooks/components
- Playwright for E2E critical paths
- Mutation test critical security paths (auth, encryption, token revocation)