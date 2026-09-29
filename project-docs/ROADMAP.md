# Crypto Budget Tracker — Full Roadmap Overview

**Last updated:** 2026-09-27 — **Initial creation** from questionnaire and specification.

> Master roadmap (source of truth). Derived from the questionnaire at `project-ideas/crypto-budget-tracker-questionnaire.md` and the phased specification at `project-ideas/crypto-budget-tracker-spec.md`. Working rules/traps: `SESSION_NOTES.md`.

---

## 🛡️ TOP RULE — Security First

> **"When building any part of the project, number one to look for is cyber security, this goes above everything else. If there is any vulnerability in already established code, flag it to be reviewed and changed."**

**Priority order:** 1 Cyber Security → 2 Functionality → 3 UX → 4 Performance → 5 Timeline.
**Every step:** evaluate security before writing; review auth/authz, input validation, output encoding, data exposure (PII), rate limiting, SQLi, XSS, CSRF, IDOR, mass assignment, file uploads, sensitive data, error-message leakage, third-party keys; flag any vuln in old code and stop; never trade security for speed; defense in depth.

---

## 📊 Project Status (2026-09-29)

> ⚠️ **This table and every `⏳` below it are stale.** They were written
> 2026-09-27 and describe a pre-Phase-0 greenfield project. The actual state is
> recorded in `USER_SESSION.md` and summarised in COMPLETED below. Treat the
> P0–P5 task tables as un-maintained intent, not as status.

| Aspect | Detail |
|--------|--------|
| **Backend** | Laravel 11 (API only), Passport, Horizon, SQLite (dev) / Postgres 16 (docker) |
| **Frontend (Web)** | React 19 + Vite + TanStack Query + Tailwind, `frontend/react/` |
| **Frontend (Mobile)** | Ionic React + Capacitor — **not started, directory does not exist** |
| **Database** | 8 domain tables migrated; `categories` / `transactions` / `budgets` have **no model, controller or route** |
| **Working endpoints** | `auth/*`, `portfolio`, `wallets/*`, `chains` (10 routes) |
| **Dead frontend** | `/settings/*`, `/budget/*`, `/alerts/*` call ~25 routes that do not exist |
| **Build** | `npm run build` red — 2 pre-existing TS errors in unused settings components |
| **Current work** | Add-wallet flow (done, below). Next: UI/UX design pass, per user decision. |

---

## ✅ COMPLETED

### 2026-09-29 — Add-wallet flow (P0, blocking: nothing else in the UI works without it)

| # | Task | Status |
|---|------|--------|
| 1 | `GET /api/chains` endpoint (`ChainController`) — the empty chain dropdown was a **404, not a UI bug** | ✅ |
| 2 | `WalletController::index` returns `chain` + per-wallet `balances[]`, fixing "No balances found" forever | ✅ |
| 3 | Fix `chain` vs `chain_id` payload mismatch that would have 422'd every add | ✅ |
| 4 | Single-source-of-truth chain `<select>` (was dual RHF + local state) | ✅ |
| 5 | Live per-chain address validation from `chains.address_regex` | ✅ |
| 6 | `CHAIN_ICONS` completed 7 → 11 chains (USER_SESSION item 3) | ✅ |
| 7 | On-demand sync moved off the request path → `SyncWalletJob`, 202 + polling | ✅ |
| 8 | `throttle:12,1` on the sync route (it previously had no limit at all) | ✅ |

**Security decisions taken here (security > functionality, per the top rule):**
- `ChainController` returns an **explicit whitelist**, not `$chain->toArray()`.
  Verified: `toArray()` exposes `rpc_urls`, which is infrastructure detail.
- The global `prices:refresh` was dropped from the on-demand sync. One user
  clicking a button was refreshing every token in the install.
- The job payload was verified to carry **only the wallet UUID** — the
  plaintext address never enters the `jobs` table.

### Carried in from previous sessions

- 11 chains live behind 8 chain services, 5-min scheduled sync, CoinGecko pricing.
- Auth fixed: register/login/signup were broken by a Sanctum-vs-Passport
  `createToken()` mismatch. Tokens are **opaque Passport PATs, not JWTs**.
- Portfolio dashboard showing live balances and live CoinGecko prices.

---

## 📱 P0 — Phase 0: Project Setup (Week 1)

| # | Task | Status |
|---|------|--------|
| 1 | Laravel project init (`laravel new crypto-tracker --api`) | ⏳ |
| 2 | Configure PostgreSQL, Redis, Horizon | ⏳ |
| 3 | Install packages: Passport, Horizon, spatie/laravel-health, spatie/laravel-activitylog, darkaonline/l5-swagger, php-http/guzzle7-adapter | ⏳ |
| 4 | Docker setup: `Dockerfile`, `docker-compose.yml`, `nginx.conf` | ⏳ |
| 5 | CI/CD: GitHub Actions (test, lint, build, deploy) | ⏳ |
| 6 | Run Passport migrations & keys: `php artisan passport:install` | ⏳ |
| 7 | Configure magic link routes & notifications | ⏳ |
| 8 | React + Vite + TS frontend init | ⏳ |
| 9 | Install frontend deps: TanStack Query, Zustand, react-hook-form, zod, Tailwind, axios, date-fns, recharts, lucide-react, sonner, react-router-dom | ⏳ |
| 10 | Configure Tailwind, TypeScript strict mode | ⏳ |
| 11 | Set up API client (axios with interceptors) | ⏳ |
| 12 | Auth context + providers (QueryClient, Auth, Theme) | ⏳ |
| 13 | Basic layout: Sidebar, Header, Protected routes | ⏳ |
| 14 | Login/Register/MagicLink pages | ⏳ |
| 15 | GitHub repo + branch protection | ⏳ |
| 16 | Staging environment (auto-deploy on push to main) | ⏳ |
| 17 | Production environment (manual deploy) | ⏳ |
| 18 | Secrets management (GitHub Environments + Docker secrets) | ⏳ |
| 19 | Health check endpoint: `GET /api/health` | ⏳ |

---

## 📱 P1 — Phase 1: Ethereum Wallet + Portfolio (Weeks 2-3)

### Backend - Chain Infrastructure
| # | Task | Status |
|---|------|--------|
| 1 | Migration: `chains` table + seed (Ethereum only) | ⏳ |
| 2 | Migration: `tokens` table + seed (ETH, USDC, USDT, major ERC-20s) | ⏳ |
| 3 | Migration: `token_mappings` table + seed from CoinGecko | ⏳ |
| 4 | Migration: `wallets` table | ⏳ |
| 5 | Migration: `balances` table | ⏳ |
| 6 | Models: `Chain`, `Token`, `TokenMapping`, `Wallet`, `Balance` | ⏳ |
| 7 | Interface: `ChainAdapterInterface` + `TokenBalance` DTO | ⏳ |
| 8 | Adapter: `EthereumAdapter` (JSON-RPC via Guzzle) | ⏳ |
| 9 | `getNativeBalance()` - `eth_getBalance` | ⏳ |
| 10 | `getTokenBalances()` - `eth_call` batch via multicall3 | ⏳ |
| 11 | `validateAddress()` - regex + checksum | ⏳ |
| 12 | `getTokenInfo()` - `eth_call` for symbol, decimals, name | ⏳ |
| 13 | Service: `WalletSyncService` - orchestrates adapter + price fetch + DB upsert | ⏳ |
| 14 | Job: `SyncWalletJob` (queue: high) | ⏳ |
| 15 | Job: `SyncAllWalletsJob` (queue: default, chunks by 50) | ⏳ |
| 16 | Scheduler: Every 5 min → `SyncAllWalletsJob` | ⏳ |
| 17 | Event: `WalletSynced` → `PortfolioCalculator::recalculate()` | ⏳ |

### Backend - CoinGecko Integration
| # | Task | Status |
|---|------|--------|
| 18 | Service: `CoinGeckoClient` (Guzzle + retry + rate limit handling) | ⏳ |
| 19 | Service: `PriceCache` (Redis, 5-min TTL, batch keys) | ⏳ |
| 20 | Service: `TokenMapper` (chain + contract → coingecko_id) | ⏳ |
| 21 | Seed from `/coins/list?include_platform=true` | ⏳ |
| 22 | Fallback to `token_mappings` table | ⏳ |
| 23 | Job: `SyncPricesJob` - fetches prices for all tracked tokens | ⏳ |
| 24 | Scheduler: Every 5 min → `SyncPricesJob` | ⏳ |
| 25 | Model: `Price` (cached prices table) | ⏳ |

### Backend - Portfolio
| # | Task | Status |
|---|------|--------|
| 26 | Service: `PortfolioCalculator` | ⏳ |
| 27 | `calculateUserPortfolio(userId)` → aggregated USD + per-chain | ⏳ |
| 28 | `calculateWalletPortfolio(walletId)` | ⏳ |
| 29 | Model: `PortfolioSnapshot` (daily) | ⏳ |
| 30 | Job: `CreateDailySnapshotJob` (daily at 00:05 UTC) | ⏳ |
| 31 | API Resources: `PortfolioResource`, `WalletResource`, `BalanceResource` | ⏳ |

### Frontend - Wallet Management
| # | Task | Status |
|---|------|--------|
| 32 | Components: `WalletList`, `WalletCard`, `AddWalletModal` | ⏳ |
| 33 | Hook: `useWallets()` - TanStack Query | ⏳ |
| 34 | Hook: `useAddWallet()` - mutation with address validation | ⏳ |
| 35 | Validation: Client-side regex per chain (shared utils) | ⏳ |
| 36 | Page: `/wallets` - list + add/remove | ⏳ |

### Frontend - Portfolio Dashboard
| # | Task | Status |
|---|------|--------|
| 37 | Hook: `usePortfolio()` - fetches aggregated portfolio | ⏳ |
| 38 | Components: `PortfolioHeader`, `ChainBreakdown`, `TokenTable`, `PortfolioChart` | ⏳ |
| 39 | Page: `/` (dashboard) - main view | ⏳ |
| 40 | Real-time: Poll portfolio every 60s (or SSE later) | ⏳ |

---

## 📱 P1 — Phase 2: Multi-Chain Support (Week 4)

### Backend - Additional Chain Adapters
| # | Task | Status |
|---|------|--------|
| 41 | BNB Chain Adapter - extends EthereumAdapter | ⏳ |
| 42 | Base Adapter - extends EthereumAdapter | ⏳ |
| 43 | Solana Adapter - Helius/QuickNode RPC | ⏳ |
| 44 | `getTokenAccountsByOwner` for SPL tokens | ⏳ |
| 45 | Token metadata via Helius API or cache | ⏳ |
| 46 | Bitcoin Adapter - Blockstream.info API | ⏳ |
| 47 | `GET /address/{addr}/utxo` → sum values | ⏳ |
| 48 | Convert satoshis → BTC | ⏳ |
| 49 | XRP Adapter - XRPL JSON-RPC | ⏳ |
| 50 | `account_info` for native XRP | ⏳ |
| 51 | Native only (no issued currencies for MVP) | ⏳ |
| 52 | Sui Adapter - Sui JSON-RPC | ⏳ |
| 53 | `suix_getAllBalances` for coin objects | ⏳ |
| 54 | Parse coin type → symbol mapping | ⏳ |

### Backend - Chain Configuration
| # | Task | Status |
|---|------|--------|
| 55 | Seed `chains` table with all 7 chains (RPC URLs, regex, native token IDs) | ⏳ |
| 56 | Seed `tokens` for native tokens + major tokens per chain | ⏳ |
| 57 | Update `TokenMapper` for multi-chain platform IDs | ⏳ |
| 58 | Update `WalletSyncService` to dispatch per-chain adapters | ⏳ |

### Frontend - Multi-Chain UI
| # | Task | Status |
|---|------|--------|
| 59 | Update `AddWalletModal` - chain selector with icons | ⏳ |
| 60 | Update validation to use chain-specific regex | ⏳ |
| 61 | Portfolio dashboard: chain breakdown cards | ⏳ |
| 62 | Token table: filter by chain | ⏳ |

---

## 📱 P1 — Phase 3: Budget Tracking (Weeks 5-6)

### Backend - Budget Domain
| # | Task | Status |
|---|------|--------|
| 63 | Migrations: `categories`, `transactions`, `budgets` | ⏳ |
| 64 | Models: `Category`, `Transaction`, `Budget` | ⏳ |
| 65 | Actions: CRUD for all three | ⏳ |
| 66 | Service: `BudgetCalculator` | ⏳ |
| 67 | `getMonthlySummary(userId, month)` - income, expense, net, by category | ⏳ |
| 68 | `getBudgetVsActual(userId, month)` - budget limits vs spending | ⏳ |
| 69 | `getCashFlow(userId, months)` - trend data | ⏳ |
| 70 | API Resources: `TransactionResource`, `CategoryResource`, `BudgetResource` | ⏳ |
| 71 | Events: `TransactionCreated` → check budget alerts | ⏳ |

### Frontend - Budget UI
| # | Task | Status |
|---|------|--------|
| 72 | Page: `/budget` - monthly view with tabs (Transactions, Categories, Budgets) | ⏳ |
| 73 | Components: `TransactionList`, `TransactionForm`, `CategoryManager`, `BudgetProgress`, `BudgetSummary`, `CashFlowChart` | ⏳ |
| 74 | Hooks: `useTransactions`, `useCategories`, `useBudgets`, `useBudgetSummary` | ⏳ |

---

## 📱 P2 — Phase 4: Alerts & Notifications (Week 7)

### Backend
| # | Task | Status |
|---|------|--------|
| 75 | Migration: `alerts`, `alert_notifications` | ⏳ |
| 76 | Model: `Alert` (polymorphic target: token, portfolio, category) | ⏳ |
| 77 | Service: `AlertEvaluator` | ⏳ |
| 78 | Price alerts: compare current price vs threshold | ⏳ |
| 79 | Portfolio alerts: compare total vs threshold | ⏳ |
| 80 | Budget alerts: compare category spending vs budget | ⏳ |
| 81 | Job: `CheckAlertsJob` (every 15 min) | ⏳ |
| 82 | Service: `NotificationService` - email (Laravel Mail), queue notifications | ⏳ |
| 83 | API: CRUD alerts + test trigger | ⏳ |

### Frontend
| # | Task | Status |
|---|------|--------|
| 84 | Page: `/alerts` - list + create/edit modal | ⏳ |
| 85 | Form: Alert type selector → dynamic fields (token search, threshold, condition) | ⏳ |
| 86 | Notification: Toast when alert triggers (poll or SSE) | ⏳ |

---

## 📱 P2 — Phase 5: Polish & Deploy (Week 8)

### Testing
| # | Task | Status |
|---|------|--------|
| 87 | Backend: Pest tests for Actions, Services, Adapters (mock HTTP) | ⏳ |
| 88 | Frontend: Vitest + React Testing Library for hooks/components | ⏳ |
| 89 | E2E: Playwright critical paths (login, add wallet, add transaction) | ⏳ |

### Security & Performance
| # | Task | Status |
|---|------|--------|
| 90 | Encrypt wallet addresses at rest (`Crypt::encrypt()`) | ⏳ |
| 91 | Rate limiting middleware (60/min auth, 10/min guest) | ⏳ |
| 92 | API response caching headers (ETag, Cache-Control) | ⏳ |
| 93 | Database indexes verified (EXPLAIN ANALYZE) | ⏳ |
| 94 | Horizon dashboard configured + monitored | ⏳ |

### UX Polish
| # | Task | Status |
|---|------|--------|
| 95 | Loading skeletons for all data views | ⏳ |
| 96 | Empty states with illustrations | ⏳ |
| 97 | Error boundaries + friendly error messages | ⏳ |
| 98 | Keyboard navigation + ARIA labels | ⏳ |
| 99 | Dark mode (Tailwind `dark:`) | ⏳ |
| 100 | Mobile responsive (test < 640px) | ⏳ |

### Documentation
| # | Task | Status |
|---|------|--------|
| 101 | API docs (Swagger UI at `/api/documentation`) | ⏳ |
| 102 | README with setup, env vars, deploy instructions | ⏳ |
| 103 | ADR for key decisions (chain adapters, price caching, etc.) | ⏳ |

### Deploy
| # | Task | Status |
|---|------|--------|
| 104 | Production VPS provisioning (Docker, Caddy/Traefik, SSL) | ⏳ |
| 105 | Environment variables in GitHub Environments | ⏳ |
| 106 | Database backup strategy (daily pg_dump to S3) | ⏳ |
| 107 | Monitoring: Uptime Kuma + Laravel Pulse/Horizon | ⏳ |
| 108 | Log aggregation: Loki + Grafana or Papertrail | ⏳ |

---

## 🚀 P3 — Phase 1.1: Enhanced Multi-Chain (Post-MVP)

| # | Task | Status |
|---|------|--------|
| 109 | Historical portfolio chart (30d, 90d, 1y, all) | ⏳ |
| 110 | CSV/Excel export (portfolio, transactions, tax) | ⏳ |
| 111 | Token auto-discovery (fetch all tokens for address) | ⏳ |
| 112 | DeFi positions (staking, lending - Phase 2) | ⏳ |

---

## 🚀 P4 — Phase 2: Mobile & Advanced

| # | Task | Status |
|---|------|--------|
| 113 | Ionic Capacitor wrapper (iOS/Android) | ⏳ |
| 114 | Push notifications (Firebase/OneSignal) | ⏳ |
| 115 | Widget (iOS/Android) - portfolio value | ⏳ |
| 116 | Exchange API imports (Binance, Coinbase, Kraken) | ⏳ |
| 117 | Tax report generation (FIFO/LIFO, CSV for Koinly) | ⏳ |

---

## 🚀 P5 — Phase 3: Social & Sharing

| # | Task | Status |
|---|------|--------|
| 118 | Read-only share links (portfolio view only) | ⏳ |
| 119 | Family/household budgets | ⏳ |
| 120 | Public profile (optional) | ⏳ |

---

## 🔐 P6 — FINAL LAUNCH CLEANUP (last)

- Remove or disable all seeded/test accounts and credentials
- Rotate or remove every default seeded password, revoke active Passport tokens
- Verify that no default credentials remain
- This task is intentionally last, but it remains a **production launch blocker**

---

## 📊 PROGRESS METRICS

| Metric | Value |
|--------|-------|
| P0 tasks | 0/19 |
| Phase 1 tasks | 0/40 |
| Phase 2 tasks | 0/18 |
| Phase 3 tasks | 0/14 |
| Phase 4 tasks | 0/12 |
| Phase 5 tasks | 0/10 |
| Security items | 0 ✅ |

---

## 🎯 NEXT ACTION ON RESUME

1. **Confirm roadmap** — User reviews and approves this roadmap
2. **Begin Phase 0** — Initialize Laravel + React projects, Docker, CI/CD
3. **Set up auth** — Laravel Passport with magic links
4. **Build chain infrastructure** — Ethereum adapter, wallet CRUD, CoinGecko integration

---

## ⚠️ CRITICAL OPEN QUESTIONS (Must Resolve Before Phase 1 Start)

From the questionnaire/spec — these affect architecture:

| # | Question | Impact if "No" / Different Answer |
|---|----------|-----------------------------------|
| 1 | **Hype (Hyperliquid) and Bittensor: Do they have CoinGecko IDs and public RPCs?** | If no → defer to Phase 2; reduces Phase 1.1 scope by 2 chains |
| 2 | **Bitcoin: Is Blockstream.info API reliable enough for production?** | If no → need Electrum server (self-hosted) = +1 week infra |
| 3 | **XRP: How to map issued currencies to CoinGecko IDs reliably?** | If no good mapping → show XRP only; tokens = "Unknown" |
| 4 | **Solana: Use Helius (free tier) or public RPC?** | Helius = better rate limits; public = simpler but less reliable |
| 5 | **Price caching: Per-asset TTL (5 min) or global cron (every 5 min)?** | Per-asset = more complex; global = simpler but may serve stale data |
| 6 | **Mobile: Same repo (Ionic) or separate? Push notifications needed for MVP?** | Separate repo = more maintenance; push = needs Apple/Google dev accounts |
| 7 | **Database: MySQL or PostgreSQL?** | PostgreSQL better for JSON (snapshots, token mappings); MySQL = Ard W Aqar parity |
| 8 | **Deployment: Docker Compose on VPS or Laravel Forge?** | Forge = easier SSL/deploys; Docker = more portable |
| 9 | **Auth: Magic links only, or also password?** | Password + magic links = more code; magic links only = simpler but less familiar |
| 10 | **Export format: CSV only, or also JSON/Excel?** | CSV = simplest; Excel = requires library; JSON = for API consumers |