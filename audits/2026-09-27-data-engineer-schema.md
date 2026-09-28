# Data Engineer — Schema Design & Migrations

**Agent:** `data-engineer` · **Date:** 2026-09-27 · **Scope:** crypto portfolio tracker, Phase 1 + Phase 3 schema
**Backend:** Laravel 11.56.1, PHP 8.5.11 · **Dev DB:** SQLite · **Target DB:** PostgreSQL 16 (`docker-compose.yml:92`)

I own `backend/database/migrations/` and `backend/database/seeders/`. I did not touch controllers, routes, models, or frontend code.

---

## Summary

Eleven findings, worst first. Nothing here blocks the frontend; items 1–5 are integration requirements for the engineer writing the models.

| # | Sev | Finding | Location |
|---|-----|---------|----------|
| 1 | **HIGH** | `wallets.id` is a UUID, but `activity_log.subject_id` is `integer`. Logging a wallet **works silently on SQLite and hard-fails on PostgreSQL** (`invalid input syntax for type bigint`). Needs a follow-up migration. | `2026_09_28_000400_create_wallets_table.php:102` vs `2026_09_27_150000_create_activity_log_table.php:15` |
| 2 | **HIGH** | `address_hmac` **must** be in `Wallet::$hidden`. The column is selectable; a model serialised without it ships the fingerprint to the client. | `2026_09_28_000400_create_wallets_table.php:109` |
| 3 | **HIGH** | `Wallet` **must** use `HasVersion7Uuids`. The PK is `NOT NULL` with no default; Laravel 11.56.1 has no `Blueprint::uuid7()` and neither PG16 nor SQLite generates one server-side. | `2026_09_28_000400_create_wallets_table.php:102` |
| 4 | **HIGH** | SQLite **silently destroys** token quantity. `numeric(65,30)` becomes `INTEGER`/`REAL`; the fractional part is dropped. SQLite is not a fidelity-valid store for `balances`. | `2026_09_28_000500_create_balances_table.php:47` |
| 5 | **MED** | The API resource must emit `balances.quantity` as a **string**, never via a float cast. The frontend already declares `balance: string`; a float cast in the resource silently discards the 30 decimals the column exists to hold. | `WalletsPage.tsx:27`, `DashboardPage.tsx:20` |
| 6 | **MED** | The duplicate-wallet rule **only works if address normalisation is right**, and nothing in the schema can enforce it. Skip it and `0xAbC…` + `0xabc…` become two wallets. | `2026_09_28_000400_create_wallets_table.php:151` |
| 7 | **MED** | No DB-level `CHECK` for range bounds (`decimals` 0–30, `amount >= 0`, `period_month` 1–12, `sort_order >= 0`). Laravel 11.56.1 has no `Blueprint::check()` and SQLite cannot `ALTER TABLE ADD CONSTRAINT`. | all 8 migrations |
| 8 | **MED** | Seeded ERC-20/SPL contract addresses are **unverified** — no network access here. A wrong address yields a wrong price with no error. | `TokenSeeder.php:44-58` |
| 9 | **MED** | `chains.rpc_urls` becomes a **credential store** the moment a Helius/Alchemy key goes in the URL — reachable by any IDOR read bug. | `2026_09_28_000100_create_chains_table.php:72` |
| 10 | **LOW** | `varchar(N)` lengths are **not enforced on SQLite** (`address_hmac` is `varchar`, not `varchar(64)`). Dev accepts what prod rejects. | captured DDL, see §5 |
| 11 | **INFO** | `prices` and `portfolio_snapshots` (ROADMAP #25/#29) are **not** in this batch. Not requested; flagged so nobody assumes they exist. | — |

---

## Files written

| File | Purpose |
|---|---|
| `database/migrations/2026_09_28_000100_create_chains_table.php` | `chains` + indexes |
| `database/migrations/2026_09_28_000200_create_tokens_table.php` | `tokens` + partial unique index |
| `database/migrations/2026_09_28_000300_create_token_mappings_table.php` | `token_mappings` + partial unique index |
| `database/migrations/2026_09_28_000400_create_wallets_table.php` | `wallets` + the HMAC duplicate rule |
| `database/migrations/2026_09_28_000500_create_balances_table.php` | `balances` |
| `database/migrations/2026_09_28_000600_create_categories_table.php` | `categories` |
| `database/migrations/2026_09_28_000700_create_transactions_table.php` | `transactions` |
| `database/migrations/2026_09_28_000800_create_budgets_table.php` | `budgets` |
| `database/seeders/ChainSeeder.php` | **new** — the 7 chains the frontend expects |
| `database/seeders/TokenSeeder.php` | **new** — native tokens + majors, backfills `native_token_id` |
| `database/seeders/DatabaseSeeder.php` | **modified** — 2 added lines calling the above |

Generated with `php artisan make:migration` (SESSION_NOTES working rule 6). The generator stamped eight files into two buckets (`094327`/`094328`), which sorts `balances` and `budgets` *before* `chains`; I renamed them to explicit `000100…000800` dependency order. All are anonymous-class migrations, so renaming is safe.

**All 8 migrations are additive** — 13 migrations had already run and none of mine touch an existing table:
```
sqlite3 /tmp/opencode/db_copy.sqlite "SELECT migration FROM migrations ORDER BY id;"
→ 0001_01_01_000000_create_users_table … 2026_09_27_150705_add_personal_access_client_to_oauth_clients_table
```
*(run against a **copy**; the live SQLite DB was never opened for writing)*

---

## 1. The encrypted-address problem

The requirement: addresses encrypted at rest with `Crypt::encrypt()`, API returns **decrypted** addresses. Those two are only compatible because the ciphertext is non-deterministic, so neither the uniqueness rule nor the lookup can sit on it. `wallets` therefore stores two address columns.

| Column | Type | Written by | Read by | Never |
|---|---|---|---|---|
| `address_encrypted` | `text NOT NULL` | `Crypt::encrypt($address)` | RPC adapter only | logged (AGENTS.md:93) |
| `address_hmac` | `varchar(64) NOT NULL` | `hash_hmac('sha256', …)` | unique index + duplicate lookup | displayed, returned by the API |

**Exact computation** (model/service layer, not the schema):

```php
$normalised = match ($chain->address_format) {
    'evm', 'hex', 'bech32' => strtolower(trim($address)),   // case-insensitive
    'base58', 'xrp'         => trim($address),               // case-SIGNIFICANT
};

address_encrypted = Crypt::encrypt($original);                        // as typed
address_hmac       = hash_hmac('sha256', $chain->id.'|'.$normalised, config('wallet.hmac_key'));
```

Three decisions inside that:

**Why the column is `address_hmac` and not `address_hash`.** The name is a safety mechanism. An engineer reaching for `hash('sha256', $address)` produces an unkeyed, trivially reversible digest: given any *candidate* address — a known exchange hot wallet, a donation address — an attacker with a database read hashes it and learns whether that address is tracked. The name makes that mistake visible.

**Why the chain id is in the HMAC message.** Domain separation. A fingerprint observed for `ethereum` says nothing about what the user holds on `solana`, so leaking one row leaks one chain.

**Where the key lives.** A **dedicated** key, `WALLET_ADDRESS_HMAC_KEY` (32 random bytes, base64), in `.env` / `docker-compose.yml` environment / GitHub Environment secrets, surfaced as `config('wallet.hmac_key')`. It is **not** `APP_KEY`: reusing one secret for AES-CBC and HMAC is the classic Krawczyk misuse, where a padding-oracle or chosen-ciphertext side channel on the encryption becomes an HMAC forgery. The migration does not create it — a secret must never land in a committable file. Generate with `php -r 'echo base64_encode(random_bytes(32));'`.

**The uniqueness rule**, `2026_09_28_000400_create_wallets_table.php:151`:

```php
$table->unique(['user_id', 'chain_id', 'address_hmac'], 'wallets_user_chain_address_unique');
```

Column order — all three are equality, so the order is decided by what else the index must serve:

- `user_id` **first** so the index doubles as a prefix for the hottest query in the app, `GET /wallets` (`WHERE user_id = ?`). This is why there is no separate `wallets.user_id` index.
- `chain_id` second — the rule is per-chain, and it leaves rows in chain order, which is how the wallet list is sorted (`WalletsPage.tsx:204`).
- `address_hmac` last — `varchar(64)`, fixed width, so the index stays compact.

Verified behaviour: a second `(user A, ethereum, 0xAAA)` is rejected, while the same address for a **different user** and the same address on a **different chain** are both allowed.

### The trade-off I am accepting

The fingerprint leaks **equality**: two rows sharing an `address_hmac` are the same `(user, chain, address)`. That is precisely what the unique index needs and precisely what it costs.

- An attacker with a **database dump but not the key** learns which wallets are duplicates, and nothing more. Recovering the address from a keyed 256-bit hash is not brute-forceable over a 160-bit address space.
- An attacker with **both the key and the dump** could already read `address_encrypted`, so the fingerprint grants no capability they lacked.

This is inherent to "encrypted but searchable" — deterministic encryption (AES-SIV, or an HMAC used as a cipher) leaks exactly the same equality. The only alternative, a random per-row salt, destroys the uniqueness rule outright. If the equality leak is ever judged unacceptable, the fix is a **rotatable** deployment key plus a chunked, idempotent re-hash backfill — not a different column design.

---

## 2. Full schema reference

### `chains` — `000100`
Natural PK. `id` **is** the frontend's key: `CHAIN_ICONS` is a hardcoded map and `c.id` is used as both the `<select>` value and the icon lookup (`WalletsPage.tsx:73-81`, `:146`, `:208`).

| Column | Type | Note |
|---|---|---|
| `id` | `varchar(32)` **PK** | `ethereum`,`bnb`,`base`,`solana`,`bitcoin`,`xrp`,`sui` |
| `name` | `varchar(64)` | display |
| `symbol` | `varchar(16)` | `ETH`,`BNB`,`SOL`,`BTC`,`XRP`,`SUI` |
| `address_format` | `enum(evm,hex,base58,bech32,xrp)` | drives the adapter **and** the HMAC normalisation |
| `address_regex` | `text` | PCRE, anchored. Format filter only |
| `coingecko_platform_id` | `varchar(64)` null | unique; join key for `include_platform=true` |
| `explorer_url_template` | `varchar(255)` null | `{address}` placeholder |
| `rpc_urls` | `json` **NOT NULL** | **ordered** failover array; element 0 preferred |
| `utxo_based` | `bool` def `false` | Bitcoin |
| `supports_tokens` | `bool` def `true` | false for bitcoin, xrp |
| `is_active` | `bool` def `true` | soft retirement; the real "delete" |
| `sort_order` | `smallint` def `0` | |
| `native_token_id` | `bigint` null | **no FK** — see below |
| `created_at`/`updated_at` | `timestamp` | UTC |

**Indexes:** `unique(symbol)`, `unique(coingecko_platform_id)`. **Nothing else, deliberately.** At 7 rows read whole by `GET /chains`, an index on `is_active`/`sort_order` is pure write cost and no planner would choose it.

**Why `native_token_id` has no FK.** It would be circular (`tokens.chain_id → chains.id` and `chains.native_token_id → tokens.id`), and SQLite cannot add a foreign key to an existing table, so it could only be declared by hand-writing `CREATE TABLE` for two dialects. The integrity that actually matters **is** enforced — `tokens.chain_id` has a real FK.

**Circuit breaker.** `chains.rpc_urls` is the ordered candidate list, but a breaker is per-endpoint mutable state and cannot live in a JSON array: no driver lets you update one array element atomically, so concurrent workers clobber each other, and JSON indexes are not portable (`jsonb` + GIN is PostgreSQL-only — SESSION_NOTES:55 anticipates exactly this). The breaker therefore needs a state table keyed on `(chain_id, url)`, to be added when the adapter lands. **I have not written it** — inventing a speculative table risks colliding with the adapter author. The schema here is designed so that table is purely additive.

### `tokens` — `000200`
| Column | Type | Note |
|---|---|---|
| `id` | `bigserial` PK | |
| `chain_id` | `varchar(32)` → `chains.id` **RESTRICT** | |
| `symbol` | `varchar(32)` | |
| `name` | `varchar(128)` | |
| `contract_address` | `varchar(128)` **null** | **plaintext**; NULL = native |
| `decimals` | `smallint` | 0–30, app-enforced |
| `coingecko_id` | `varchar(64)` null | |
| `logo_url` | `varchar(512)` null | |
| `is_active` | `bool` def `true` | |

Contract addresses are public chain data, so they are **plaintext** — they must stay queryable for the duplicate rule and are returned by the API (`WalletsPage.tsx:24`). Encrypting them would break both. Only wallet addresses are PII.

There is **no `is_native` column**: `contract_address IS NULL` *is* the fact, the frontend already treats NULL as native (`WalletsPage.tsx:256`), and a second copy is a second thing that can drift.

**Indexes:** `unique(chain_id, symbol)`, `unique(chain_id, contract_address)`, `index(coingecko_id)`, plus a **partial unique index** `tokens_chain_native_unique ON tokens (chain_id) WHERE contract_address IS NULL`.

That last one is not decoration. NULLs are distinct in a unique index on both drivers, so `unique(chain_id, contract_address)` cannot stop a second native token. Verified:
```
sqlite> CREATE TABLE t(chain_id, contract_address);
sqlite> CREATE UNIQUE INDEX t_cc ON t (chain_id, contract_address);
sqlite> INSERT INTO t VALUES ('ethereum', NULL);   -- twice
sqlite> SELECT count(*) FROM t;   →  2
sqlite> CREATE UNIQUE INDEX t_native ON t (chain_id) WHERE contract_address IS NULL;
sqlite> INSERT INTO t VALUES ('ethereum', NULL);
→ Runtime error: UNIQUE constraint failed: t.chain_id
```
The statement is byte-for-byte valid on **both** drivers, so it is portable — it is only unreachable through `Blueprint`.

### `token_mappings` — `000300`
`unique(chain_id, contract_address)`, partial unique on native, `index(coingecko_id)`, `index(created_by)`.
`chain_id` → **CASCADE** (an override for a deleted chain is meaningless). `created_by` → **SET NULL** — losing the row because a user closed their account would destroy shared reference data, which outlives the person. `source` is `enum(manual, coingecko, tokenlist)`.

### `wallets` — `000400`
| Column | Type | Note |
|---|---|---|
| `id` | `uuid` **PK** | `HasVersion7Uuids` on the model |
| `user_id` | `bigint` → `users.id` **CASCADE** | GDPR |
| `chain_id` | `varchar(32)` → `chains.id` **RESTRICT** | |
| `address_encrypted` | `text` | |
| `address_hmac` | `varchar(64)` | lookup only |
| `label` | `varchar(64)` null | |
| `is_active` | `bool` def `true` | |
| `last_synced_at` | `timestamp` null | |
| `sync_error` | `text` null | |
| `sync_error_at` | `timestamp` null | ages the error out without parsing it |

**Indexes, with the order justified:**

- `unique(user_id, chain_id, address_hmac)` — see §1.
- `index(chain_id, is_active)` — `SyncAllWalletsJob` (ROADMAP #15/#16) walks wallets grouped by chain, so `chain_id` must lead; `is_active` second because a range predicate is only useful after every leading equality narrows the scan.
- `index(is_active, last_synced_at)` — the 5-minute staleness sweep, `WHERE is_active = 1 AND (last_synced_at IS NULL OR last_synced_at < ?)`. Same equality-then-range ordering. No partial index: not expressible via `Blueprint`, and the `OR` branch would defeat one anyway.

**No `address_display` column.** The list response must carry the plaintext anyway (the clipboard button reads `wallet.address` at `WalletsPage.tsx:227`), so a truncated cache would be a redundant second copy of the same data.

**Hard delete, no soft delete.** A soft-deleted row would still occupy the unique slot, so the user could never re-add an address they deleted by accident — and `deleted_at` cannot be added to the index to fix it, because NULLs are distinct. Nothing recoverable is lost: the user holds the address, and every other column is re-derivable by a re-sync. The UI already says so: *"Remove this wallet? This cannot be undone."* (`WalletsPage.tsx:237`).

### `balances` — `000500`
`unique(wallet_id, token_id)`, `index(token_id)`. `wallet_id` → **CASCADE**; `token_id` → **RESTRICT**.

| Column | Type | Note |
|---|---|---|
| `quantity` | `decimal(65,30)` def `0` | 35 integer + 30 fractional digits |
| `price_usd` | `decimal(36,18)` def `0` | |
| `value_usd` | `decimal(36,18)` def `0` | stored, not computed |
| `fetched_at` | `timestamp` | drives the >5 min staleness warning |

`value_usd` is stored rather than derived so the row is internally consistent — a client recomputing `quantity × price_usd` gets back the same figure. A generated column would be better but does not port to SQLite.

Rows are **upserted, never deleted on sync**: a token that drops to zero keeps its row, preserving `fetched_at` history. The UI filters zero rows out (`WalletsPage.tsx:253`).

### `categories` / `transactions` / `budgets` — `000600` / `000700` / `000800`

`categories`: `unique(user_id, name)`, `index(user_id, is_active, sort_order)`. **No soft delete** — a category with transactions cannot be deleted at all (the FK RESTRICTs it, loudly), and one with no transactions has nothing to recover. A soft-deleted row would only block re-creation.

`transactions`: `enum(type, income|expense)`, `decimal(20,8) amount`, `decimal(20,8) amount_usd` null, `timestamp occurred_at`, `softDeletes()`. `index(user_id, occurred_at)` + `index(category_id)`. `category_id` → **RESTRICT**: a monthly summary grouped by category must never silently lose a row.

`budgets`: `period_year` + `period_month` as **explicit integers, not a date or a `'YYYY-MM'` string** — that keeps the uniqueness rule a plain composite and means no driver has to parse a date to compare it. `unique(user_id, category_id, period_year, period_month)` + `index(user_id, period_year, period_month)` + `index(category_id)`. **No soft delete**, for the same reason as categories.

`amount_usd` stores the rate used **when the row was written**. Without it, last quarter's report is silently revalued at today's rate.

### Timestamps: UTC, `timestamp`, not `timestamptz`

Deliberate. `timestampTz` maps to `timestamp with time zone` on PostgreSQL but to a plain `datetime` on SQLite (`SQLiteGrammar`), so the two environments would have **different temporal semantics** — a class of bug that passes locally and fails in production. One convention (UTC everywhere, which Horizon and the scheduler already use) is worth more than tz normalisation. Captured DDL confirms both drivers emit `timestamp(0) without time zone`.

If you later want `timestamptz`, that is a table rebuild on both drivers, not a column tweak — plan it as its own migration, never in place.

### Soft deletes — one table, argued

| Table | Soft delete? | Why |
|---|---|---|
| `transactions` | **yes** | A financial record. An accidental delete of a month is unrecoverable, there is no audit trail yet, and P4 tax reporting (ROADMAP #117) needs the full history |
| `wallets` | no | Soft delete blocks the duplicate rule; nothing is lost (user holds the address) |
| `categories` | no | The FK already blocks deleting a category that has history |
| `budgets` | no | One mutable number, no dependent rows; a soft delete would block re-setting the same month |
| `balances` | no | Derived data, upserted |
| `chains`/`tokens` | no | `is_active` is the deprecation path; a live FK must block deletion anyway |

---

## 3. Wallet IDs: UUID, not auto-increment

**Recommendation: UUID v7 for `wallets.id`.** Bigint everywhere else.

The project context is the reason: an enumerable wallet ID makes IDOR attempts cheaper. `/wallets/{id}` with a sequential id means an attacker walks 1, 2, 3… and gets a 200/404 difference for every wallet in the system — an existence oracle that survives even a correctly-scoped query, because "found but not yours" and "not found" are distinguishable. With a v7 UUID, enumeration means guessing 122 bits of randomness.

Why v7 and not v4: v4's randomness causes B-tree page splits on a growing table. v7 leads with a millisecond timestamp, so inserts stay index-local while keeping the unguessable suffix.

**The cost I am accepting:** 36 bytes vs 8 on the PK and on `balances.wallet_id`. At realistic scale (a user tracks tens of wallets, not millions) this is a rounding error next to removing a whole class of bug. And enumerability is a *permanent* property of the data — start with bigint and you can never remove it without rewriting every foreign key.

**Why the other tables keep bigint.** No other resource in this schema needs IDOR protection:

- `balances.id` — never addressed directly; always nested under a wallet, and the parent is already a UUID.
- `chains`, `tokens` — shared reference data, no owner.
- `categories`, `transactions`, `budgets` — reached through an auth-scoped filter, never by a guessable raw id in a public route.

**The break this causes → finding #1.**

---

## 4. Money and quantity

**No float anywhere.** Every monetary column is `decimal`.

| Column | Precision | Reasoning |
|---|---|---|
| `balances.quantity` | `(65, 30)` | 35 integer + 30 fractional. Must hold 18-decimals tokens (SHIB = 1e18) and satoshis |
| `balances.price_usd` | `(36, 18)` | WBTC at `60000.123456789012345678` = 23 significant places |
| `balances.value_usd` | `(36, 18)` | same |
| `transactions.amount` | `(20, 8)` | fiat; 8 dp is generous |
| `transactions.amount_usd` | `(20, 8)` | |
| `budgets.amount` | `(20, 8)` | |

`tokens.decimals` is capped at **30**, and that is not arbitrary — it is the fractional width of `quantity`. A token with 31+ decimals is **not representable** and must be rejected rather than silently rounded. This is the schema-constrains-the-rule pattern from SESSION_NOTES:65 applied forward.

### Does an 18-decimal quantity survive a round trip?

**PostgreSQL 16: yes, exactly.** `numeric(65,30)` is exact base-10 storage — no binary approximation, no drift. Target DDL:
```sql
"quantity" decimal(65, 30) not null default '0'
```

**SQLite: no. It silently corrupts the value.** Laravel's SQLite grammar discards the precision arguments entirely — `SQLiteGrammar::typeDecimal` returns a bare `'numeric'` — and SQLite's `NUMERIC` affinity then converts the value to `INTEGER` or `REAL`:
```
sqlite> CREATE TABLE balances_probe (quantity numeric(65,30) not null, value_usd numeric(36,18) not null);
sqlite> INSERT INTO balances_probe VALUES ('123456789012345678.123456789012345678', '60000.123456789012345678');
sqlite> SELECT typeof(quantity), quantity, value_usd FROM balances_probe;
→  |integer|123456789012345680|60000.123456789012345
```
The fractional part is **dropped entirely**. The PHP side is lossy too, so a `float` cast would be wrong even where the DB is right:
```
input  : 0.000000000000000001        float : 1.00000000000000007154e-18   round-trips? NO
input  : 0.00000012                  float : 1.19999999999999989276e-7    round-trips? NO
input  : 123456789012345678.123456789012345678
                                       float : 1.23456789012345680000e+17  round-trips? NO
```

**Consequences, stated plainly:**

1. **SQLite is a development environment only.** Docker Compose provisions PostgreSQL 16 (`docker-compose.yml:92`) and that is the source of truth. Do not treat SQLite data as evidence about quantity behaviour.
2. The app must never do `float` arithmetic on these columns. Read/write as strings, and use `bcmath`/`Brick\Math` for arithmetic.
3. **The frontend contract already gets this right for quantity — and gets it wrong for USD.** Both pages declare `balance: string` (`WalletsPage.tsx:27`, `DashboardPage.tsx:20`) but `balance_usd: number` / `price_usd: number` (`WalletsPage.tsx:28-29`, `DashboardPage.tsx:21-22`). So:
   - The API must serialise `balances.quantity` as a **raw decimal string**. If the resource casts it to a PHP float before JSON encoding, 30 digits of precision are lost at the resource layer and the `decimal(65,30)` column buys nothing. This is the one place the contract can silently undo the schema.
   - `price_usd` / `value_usd` become IEEE doubles. Harmless in practice at real USD magnitudes (~1e4–1e7, far inside double's ~15-17 significant digits), but the column is more precise than the consumer. Display code must round consistently with what the DB stored, or row totals will visibly disagree with the grand total.

---

## 5. Portability: SQLite ↔ PostgreSQL

Both drivers generated from one run (44 statements PG / 30 SQLite — the gap is PostgreSQL emitting `alter table … add constraint` separately where SQLite inlines `create unique index`).

### Ports cleanly

| Feature | PostgreSQL | SQLite | Note |
|---|---|---|---|
| `enum()` | `varchar(255) check (col in (...))` | `varchar check (col in (...))` | real CHECK on both |
| `uuid` | `uuid` | `varchar` | SQLite has no UUID type; Laravel casts |
| `json` | `json` | `text` | **not** `jsonb`; no GIN index |
| `decimal(65,30)` | `numeric(65,30)` | `numeric` (params dropped) | see §4 |
| partial unique index | `… WHERE …` | `… WHERE …` | identical syntax |
| `restrictOnDelete` / `nullOnDelete` / `cascadeOnDelete` | identical | identical | SQLite enforces — `config/database.php:39` sets `foreign_key_constraints => true` |
| `timestamp` | `timestamp(0) without time zone` | `datetime` | UTC convention |

### Will NOT port cleanly — flagged

1. **`decimal` precision is discarded on SQLite** (§4). The single most consequential difference.
2. **`varchar(N)` lengths are not enforced on SQLite.** `address_hmac` is `varchar(64)` on PG and bare `varchar` on SQLite — a 65-character value is accepted in dev and rejected in production.
3. **`unsigned` is meaningless on PostgreSQL.** `decimals` and `period_month` are `smallint` there, `integer` on SQLite. Nothing enforces the range (finding #7).
4. **`jsonb` and GIN indexes are PostgreSQL-only** (SESSION_NOTES:55). Deliberately unused; revisit only with a documented SQLite no-op.
5. **`boolean default '0'` is unverified against a live PostgreSQL here** — no PG server in this environment. It is stock Laravel behaviour and PG accepts `'0'`/`'1'` as boolean input, but **confirm it on the first real `migrate`** against Postgres, not SQLite. This is the one item on this list that could stop a deploy, and it costs one command to rule out.
6. **No DB-level `CHECK` is portable for range bounds.** Laravel 11.56.1 has no `Blueprint::check()`, and even raw SQL fails:
   ```
   sqlite> ALTER TABLE t_enum ADD CONSTRAINT c_chk CHECK (length(type) > 2);
   → Error: in prepare, near "CONSTRAINT": syntax error
   ```
   `enum()` is the one portable way to get a CHECK, and I used it for every enumeration.

---

## 6. Enumerations and old rows

Three `enum` columns: `chains.address_format`, `token_mappings.source`, `transactions.type`.

Rows written by an **older** version can only ever hold a value from the **current** list, so no row can become invalid — the CHECK can never strand data. That safety is bought by the fact that adding a value later is **not** an in-place operation: PostgreSQL cannot `ALTER` a CHECK constraint, and SQLite cannot add one at all. Adding a value means a new migration that redefines the column, and the safe sequence is: add a new column → dual-write → backfill → switch reads → drop the old one in a later migration. **Never widen an enum in place.**

---

## 7. Verification

Everything below was executed. Commands and output are verbatim.

### `php -l` — all 11 files
```
$ cd backend && for f in database/migrations/2026_09_28_*.php \
    database/seeders/ChainSeeder.php database/seeders/TokenSeeder.php \
    database/seeders/DatabaseSeeder.php; do php -l "$f"; done

No syntax errors detected in database/migrations/2026_09_28_000100_create_chains_table.php
No syntax errors detected in database/migrations/2026_09_28_000200_create_tokens_table.php
No syntax errors detected in database/migrations/2026_09_28_000300_create_token_mappings_table.php
No syntax errors detected in database/migrations/2026_09_28_000400_create_wallets_table.php
No syntax errors detected in database/migrations/2026_09_28_000500_create_balances_table.php
No syntax errors detected in database/migrations/2026_09_28_000600_create_categories_table.php
No syntax errors detected in database/migrations/2026_09_28_000700_create_transactions_table.php
No syntax errors detected in database/migrations/2026_09_28_000800_create_budgets_table.php
No syntax errors detected in database/seeders/ChainSeeder.php
No syntax errors detected in database/seeders/TokenSeeder.php
No syntax errors detected in database/seeders/DatabaseSeeder.php
```

### Migrations actually run — `up()` then `down()` on a throwaway SQLite DB
`php -l` only proves syntax. I booted Capsule against `/tmp/opencode/verify.sqlite` and ran the real `up()`/`down()` methods. **The project's `database/database.sqlite` was never written to.**
```
=== UP ===
  ok  2026_09_28_000100_create_chains_table
  ok  2026_09_28_000200_create_tokens_table
  ok  2026_09_28_000300_create_token_mappings_table
  ok  2026_09_28_000400_create_wallets_table
  ok  2026_09_28_000500_create_balances_table
  ok  2026_09_28_000600_create_categories_table
  ok  2026_09_28_000700_create_transactions_table
  ok  2026_09_28_000800_create_budgets_table
=== DOWN (reverse dependency order) ===
  ok  2026_09_28_000800_create_budgets_table
  … all 8 reversed …
$ sqlite3 /tmp/opencode/verify.sqlite "SELECT name FROM sqlite_master WHERE type='table'"
→ sqlite_sequence
```
All 8 tables created and cleanly dropped. **Every migration is reversible.**

### Constraint behaviour — 22/22 assertions pass
`php /tmp/opencode/verify_constraints.php` → `=== RESULT: 22 passed, 0 failed ===` (exit 0). Selected lines:
```
PASS  2nd insert of user A / ethereum / 0xAAA is rejected   <- UNIQUE constraint failed: wallets_user_chain_address_unique
PASS  the same NEW address is allowed for a DIFFERENT user
PASS  a NEW address is allowed for user A on a DIFFERENT chain
PASS  lowercased duplicate 0xbbb is rejected (normalisation is load-bearing)
PASS  a 2nd native (contract_address IS NULL) token on ethereum is rejected
PASS  an unknown source value is rejected by the enum CHECK    <- CHECK constraint failed: source
PASS  deleting a chain that wallets still reference is BLOCKED  <- FOREIGN KEY constraint failed
PASS  deleting a category that transactions reference is BLOCKED
PASS  a 2nd budget for the same user+category+month is rejected
PASS  no wallet/balance/transaction/budget/category rows survive user deletion
PASS  shared reference data (chains, tokens) untouched by a user deletion
```
The GDPR cascade, measured:
```
before: {"wallets":6,"balances":1,"tokens":3,"chains":2,"txns":1,"budgets":2,"catA":1}
after : {"wallets":0,"balances":0,"tokens":3,"chains":2,"txns":0,"budgets":0,"catA":0}
```

### Every FK has an index — 12/12
`php /tmp/opencode/audit_fk_indexes.php` → `=== 12 foreign keys, 0 without a leading-column index ===` (exit 0). **This check caught three real gaps in my own first draft** — `token_mappings.created_by`, `transactions.category_id` and `budgets.category_id` had no index. All three are FK targets of `SET NULL`/`RESTRICT`, so a parent delete would have seq-scanned the child table; `created_by` in particular fires on *every* account deletion. Fixed and re-verified.

### Address regexes — executed against known-good and known-bad vectors
`php /tmp/opencode/regex_probe2.php` + `regex_probe3.php`. All seven patterns compile and behave:

| Chain | Pattern | Vectors |
|---|---|---|
| ethereum / bnb / base | `^0x[a-fA-F0-9]{40}$` | 42-char EIP-55 ok, 41/40/43-char rejected |
| solana | `^[1-9A-HJ-NP-Za-km-z]{32,44}$` | 4 real mint addresses ok; 45 chars, `0`/`O`/`I`/`l` rejected |
| bitcoin | `^([13][a-km-zA-HJ-NP-Z1-9]{25,34}\|bc1[ac-hj-np-z02-9]{11,71})$` | P2PKH, P2SH, bech32, bech32m, uppercase ok; `0x…` rejected |
| xrp | `^r[1-9A-HJ-NP-Za-km-z]{24,34}$` | real addresses ok; 36 chars, leading `s` rejected |
| sui | `^0x[a-fA-F0-9]{64}$` | 66-char ok, `0x2` rejected |

Two caveats: these are **format filters, not checksum validation**. EIP-55 checksums are validated separately (AGENTS.md:94); base58 addresses must additionally be decoded and length-checked (32 bytes Solana, 20 XRP/Sui) because a regex cannot do base58check. And all seven are anchored with no nested quantifiers, hence linear-time — **any future pattern added to this column needs a ReDoS review before it is stored**, since it is admin-editable data compiled by `preg_match`.

### PostgreSQL DDL captured without a server
`Connection::statement()` short-circuits under `pretend()` before touching PDO (`Connection.php:561`), so the PostgreSQL grammar ran for real:
```sql
create table "wallets" (
  "id" uuid not null, "user_id" bigint not null, "chain_id" varchar(32) not null,
  "address_encrypted" text not null, "address_hmac" varchar(64) not null, …);
alter table "wallets" add constraint "wallets_user_chain_address_unique"
  unique ("user_id", "chain_id", "address_hmac");
create table "balances" (… "quantity" decimal(65, 30) not null default '0',
  "price_usd" decimal(36, 18) not null default '0', …);
CREATE UNIQUE INDEX tokens_chain_native_unique ON tokens (chain_id) WHERE contract_address IS NULL;
```

---

## 8. What the application must now do

Latent production failures if the model layer does not follow this. These are **not** schema defects — they are integration requirements.

| # | Requirement | If missed |
|---|---|---|
| 1 | `Wallet::$hidden = ['address_hmac', 'address_encrypted']` | The HMAC fingerprint ships to the client on every `/wallets` response |
| 2 | `Wallet` uses `HasVersion7Uuids` | Every insert fails — `id` is `NOT NULL` with no default |
| 3 | `Wallet` casts `address_encrypted` => `'encrypted'`, and the API Resource decrypts it | The frontend clipboard copies ciphertext |
| 4 | `AddressHasher` service using `WALLET_ADDRESS_HMAC_KEY`, with the §1 normalisation | The duplicate rule silently fails open |
| 5 | `Chain` casts `rpc_urls` => `'array'`; `Token`/`Balance` casts for decimals | PHP returns raw strings |
| 6 | **The API resource must serialise `balances.quantity` as a raw decimal string**, never via a float cast | The `decimal(65,30)` precision is lost at the resource layer; the frontend already declares `balance: string` and expects this |
| 7 | `transactions.type`, `budgets`, `amount` validated at the boundary | Ranges unenforced (finding #7) |
| 8 | `activity_log` morphs must be switched to UUID (finding #1) | Works on SQLite, **500s on PostgreSQL** |

**API resource mapping** — the schema column names do not all match the frontend's field names. The API layer must alias: `wallets.chain_id → chain`, `balances.quantity → balance`, `balances.value_usd → balance_usd`, `balances.price_usd → price_usd`.

---

## 9. Open questions for the team

1. **`activity_log` + UUID wallets (finding #1).** Needs `subject_id`/`causer_id` widened to `char(36)`. SQLite does this by table rebuild and PostgreSQL by `ALTER COLUMN TYPE` — both are new migrations, never in-place edits to the already-run migration. Whose lane?
2. **RPC circuit-breaker state table.** Deliberately not written (§2). Needs `(chain_id, url, consecutive_failures, circuit_open_until, avg_latency_ms)`; AGENTS.md:106 specifies 3 failures → 5 minutes.
3. **`rpc_urls` and secrets (finding #9).** The moment a Helius key is added, `chains` becomes a credential store readable by any IDOR bug. Options: encrypt the column, or keep paid endpoints in env and let `rpc_urls` hold only public URLs.
4. **`price_usd` / `portfolio_snapshots`** (ROADMAP #25/#29) are not in this batch. The historical chart (P3 #109) needs `portfolio_snapshots`; the daily snapshot job (AGENTS.md:139) will fail without it.
5. **Contract addresses in `TokenSeeder` (finding #8)** need verification against issuer registries.
6. **`transactions` ↔ on-chain movement.** P4 tax reporting (ROADMAP #117) will want a nullable `token_id` + `token_quantity DECIMAL(65,30)`. That is purely additive — do not widen `amount` in place.

---

## 10. What I did not touch

Controllers, routes, models, frontend, `config/`, `docker-compose.yml`, and the live `database/database.sqlite`. No migration was run against the project's database.
