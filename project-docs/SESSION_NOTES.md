# Crypto Budget Tracker — Session Working Notes

Operational context for the Crypto Budget Tracker project. `ROADMAP.md` holds the plan; this file holds the operating procedures and traps.

## ✅ VERIFIED STACK FACTS (2026-09-27 — planned)

- **Backend:** Laravel 11 (API only), PHP 8.3, PostgreSQL 16, Redis 7
- **Frontend (Web):** React 18 + TypeScript, Vite, TanStack Query, Zustand, Tailwind CSS
- **Frontend (Mobile):** Ionic React + Capacitor (same codebase as web where possible) — Phase 2
- **Queue:** Laravel Horizon + Redis
- **Scheduler:** Laravel Scheduler (cron)
- **Deployment:** Docker Compose on VPS (self-hosted)

---

## 🛡️ AUDIT STATUS

*No audits performed yet — greenfield project.*

---

## 📐 WORKING RULES (11)

1. **Security is priority #1** — never trade it for speed; flag old-code vulns.
2. **Step-by-step, ONE step at a time.**
3. **Ask for full files if content is missing — no guessing.**
4. **Phase check-ins** — confirm before moving to next phase.
5. **Idea evaluation (clarify → evaluate → roadmap)** — see AGENTS.md.
6. `php artisan make:*` for backend file generation.
7. **Shell quirks:** `unlink` / `rmdir` / `/bin/rm -rf` used where plain `rm` fails.
8. **Context management:** milestone summaries + footer on every message.
9. **Fresh-chat continuity:** include current file structure.
10. **Snippet-mode for edits; full files only for new files.**
11. **Tinker:** no `use` statements, one-line multi-command, check NOT NULL columns.

---

## ⚠️ STICKY NOTES — DO NOT FORGET

**Do NOT:**
- Store private keys, seed phrases, or any wallet credentials — address-only input only
- Expose CoinGecko API key in frontend — server-side only
- Skip address validation per chain — invalid addresses waste RPC calls
- Use `APP_DEBUG=true` in any demo/prod build
- Hardcode RPC URLs — use failover arrays in `chains` table
- Trust client-supplied token prices — always fetch from cached CoinGecko data
- Commit `.env` or any secrets to git

**Watch for:**
- CoinGecko rate limits (10-30 calls/min free tier) — cache aggressively, batch requests
- Public RPC endpoint failures — implement failover and circuit breaker
- Token mapping gaps — show "Unknown" with balance only, flag for manual mapping
- Bitcoin UTXO aggregation performance — cache results, background job only
- Solana SPL token metadata missing — Helius enhanced APIs, fallback to known list
- PostgreSQL JSONB query performance — indexes on jsonb_path_ops if needed
- Magic link email deliverability — use transactional email (Resend/SendGrid), monitor bounces

---

## 🔑 KEY LEARNINGS (from Ard W Aqar — apply here)

- **Raw `SQLSTATE[...]` is the PDO driver's exception string;** Laravel forwards it verbatim when `APP_DEBUG=true`; React displays whatever the API returns — three-layer pass-through, the rejecting layer is the database.
- **Validation order determines the message source:** with `max:`/`between:` rules Laravel rejects first and its human-readable message wins.
- **`numeric` ≠ range-bounded;** `numeric|min:1` says nothing about an upper bound.
- **Schema constraints dictate rules:** read the migration first (e.g. TINYINT → `integer|min:0|max:127`; `DECIMAL(2,1)` → max 9.9).
- **Finding K is systemic, not isolated:** apply range bounds to ALL numeric inputs from day one.
- **Passport TTLs are captured at grant registration** — must be set in `AppServiceProvider::register()` (NOT boot). Login tokens go through the **PersonalAccessGrant → set `personalAccessTokensExpireIn()`**.
- **CORS:** publish `config/cors.php` early; restrict to SPA dev origins + Capacitor; credentials off.
- **Web axiosClient needs 401 interceptor** from day one (mobile has one; web didn't in Ard W Aqar).
- **Encrypt wallet addresses at rest** using Laravel's `Crypt::encrypt()` (AES-256) — they are PII-adjacent.
- **Never use query-builder `update()` for `password`/`email_verified_at`** — go through the model instance so casts apply.

---

## 🛡️ SECURITY BASELINE (apply from Phase 0)

- [ ] Passport TTLs: 24h access tokens, 24h refresh tokens
- [ ] Rate limiting: 60/min authenticated, 10/min guest, 3/min auth endpoints
- [ ] CORS: restrictive config, no wildcard
- [ ] Wallet addresses encrypted at rest
- [ ] CoinGecko API key server-side only
- [ ] HTTPS enforced via reverse proxy (Caddy/Traefik)
- [ ] No private keys ever — address-only input
- [ ] Input validation on ALL endpoints (Form Requests)
- [ ] Output encoding / API Resources for all responses
- [ ] Error messages: generic in production, detailed only in debug

---

## 📁 FILES TOUCHED IN THIS SESSION

*None yet — project not started.*

---

## 📎 RE-UPLOAD PRIORITY

*Not applicable yet.*

---

## 📁 FILES TOUCHED IN THE PREVIOUS RECORDED SESSION

*Not applicable — greenfield project.*

---

## 📌 PINNED (release-gated, not urgent)

*Nothing yet — will be added as project progresses.*

---

## CRITICAL DECISIONS NEEDED BEFORE PHASE 0

| # | Decision | Options | Recommendation |
|---|----------|---------|----------------|
| 1 | Database | MySQL vs PostgreSQL | **PostgreSQL** — better JSONB for snapshots/token mappings |
| 2 | Deployment | Docker Compose vs Laravel Forge | **Docker Compose** — more portable, self-hosted friendly |
| 3 | Auth | Magic links only vs password + magic links | **Password + magic links** — more familiar, better UX |
| 4 | Solana RPC | Helius free tier vs public RPC | **Helius** — better rate limits, token metadata API |
| 5 | Price caching | Per-asset TTL vs global cron | **Global cron every 5 min** — simpler, predictable |
| 6 | Mobile repo | Same repo (Ionic) vs separate | **Same repo** — shared code, less maintenance |
| 7 | Push notifications | Web Push API vs email-only for MVP | **Email-only for MVP** — no Apple/Google dev accounts needed yet |
| 8 | Export format | CSV only vs CSV + JSON/Excel | **CSV only for MVP** — simplest |

---

## QUICK CHECKLIST BEFORE CALLING PHASE 0 DONE

- [ ] Laravel project initialized with all packages
- [ ] PostgreSQL + Redis + Horizon configured
- [ ] Passport installed, keys generated, TTLs set to 24h
- [ ] Magic link flow working (register → email → verify → login)
- [ ] Docker Compose builds and runs (app, horizon, scheduler, nginx, db, redis)
- [ ] GitHub Actions: test → lint → build → deploy staging
- [ ] React + Vite + TS initialized with all deps
- [ ] Tailwind configured, TypeScript strict mode on
- [ ] API client with 401 interceptor, auth context, providers
- [ ] Basic layout: sidebar, header, protected routes
- [ ] Login/Register/MagicLink pages functional
- [ ] Health check endpoint returns 200
- [ ] Staging environment deploys on push to main
- [ ] Secrets in GitHub Environments (not repo)