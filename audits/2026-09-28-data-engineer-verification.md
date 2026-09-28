# Data Engineer — Migration Verification Run

**Agent:** `data-engineer` · **Date:** 2026-09-28 · **Scope:** verify the 8 schema migrations from `2026-09-27-data-engineer-schema.md` actually run
**Backend:** Laravel 11.56.1 · **Dev DB:** SQLite · **Target DB:** PostgreSQL 16.15 (verified live this run)
**Predecessor doc:** `audits/2026-09-27-data-engineer-schema.md`

This run was verification, not redesign. The encrypted-address design from the
previous run was left intact. **Three real defects were found and fixed**, and the
one claim the previous run had to mark UNVERIFIED (PostgreSQL boolean defaults) is
now closed against a live server.

---

## How the dev database was protected

The live `backend/database/database.sqlite` was **never opened for writing.**

1. Checksummed before any work, then copied with `cp -p` to a timestamped backup:

   ```
   $ md5sum database.sqlite
   f8cf60edbd62c55c6cac8bd7ee5216a9  database.sqlite
   $ cp -p database.sqlite "database.sqlite.bak-$(date +%Y%m%d-%H%M%S)"
   $ md5sum database.sqlite database.sqlite.bak-20260928-125734
   f8cf60edbd62c55c6cac8bd7ee5216a9  database.sqlite
   f8cf60edbd62c55c6cac8bd7ee5216a9  database.sqlite.bak-20260928-125734
   ```

   Backup: `backend/database/database.sqlite.bak-20260928-125734` (192512 bytes, byte-identical).

2. **Every `migrate`, `migrate:rollback` and `db:seed` ran against a copy**, redirected
   with the `DB_DATABASE` environment variable (the repo has no config cache —
   `bootstrap/cache/` holds only `packages.php` and `services.php`, so the override
   is honoured):

   ```
   DB_DATABASE=/tmp/opencode/verify2/<name>.sqlite php artisan migrate --force
   ```

3. **`migrate:fresh` was never run, anywhere.** It is the one command that would have
   destroyed the dev data, and it was unnecessary: the 8 migrations are all
   `Schema::create`, so the additive path is the honest one to test.

4. Post-run proof the live file is untouched — same checksum, same 13 recorded
   migrations, same 17 tables, same row counts:

   ```
   $ md5sum database.sqlite
   f8cf60edbd62c55c6cac8bd7ee5216a9  database.sqlite
   $ sqlite3 database.sqlite "SELECT count(*) FROM migrations;"   -> 13
   $ sqlite3 database.sqlite "SELECT count(*) FROM sqlite_master WHERE type='table';" -> 17
   users=1  activity_log=0  oauth_clients=2
   ```

**Destructive statements I did run, stated in full:**

| Statement | Target | Rows affected | Recoverable |
|---|---|---|---|
| `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` | throwaway container `schema_verify_pg` | 10 tables, all created by me minutes earlier | Yes — reproducible via `php artisan migrate`. No project data. |
| `TRUNCATE wallets CASCADE` | same throwaway container | 20,000 synthetic rows I generated for query-plan testing | Yes — they are generated fixtures |

Neither touched `backend/database/database.sqlite`. The verification container was
removed with `docker rm -f schema_verify_pg` at the end.

---

## Summary

| # | Sev | Finding | Status | Location |
|---|-----|---------|--------|----------|
| 1 | **HIGH** | Logging a wallet **500s on PostgreSQL**. `activity_log.subject_id` is `bigint`; `wallets.id` is `uuid`. Reproduced live. Works silently on SQLite. | **Confirmed, not fixed** (not my file) | `2026_09_27_150000_create_activity_log_table.php:15` |
| 2 | **HIGH** | **Bitcoin HMAC fingerprint collision.** `address_format='bech32'` but the regex accepts base58 P2PKH/P2SH. Two different addresses produce one fingerprint. | **Confirmed; documented in-code** (fix is in the hasher, not the schema) | `2026_09_28_000100_create_chains_table.php:48`, `ChainSeeder.php:132` |
| 3 | **HIGH** | `preg_match($chain->address_regex, …)` **rejects every address** — the stored pattern has no delimiters. | **Confirmed; documented in-code** | `2026_09_28_000100_create_chains_table.php:65` |
| 4 | **HIGH** | `chains` had `unique(symbol)`, which is **factually unsatisfiable** — Ethereum and Base are both `ETH`. `db:seed` died. | **FIXED** | `2026_09_28_000100_create_chains_table.php:120` |
| 5 | **HIGH** | `ChainSeeder` bound a **PHP array to a JSON column**. `Array to string conversion`; the seeder could never have succeeded. | **FIXED** | `ChainSeeder.php:225` |
| 6 | **MED** | `DatabaseSeeder` was **not idempotent** — a second `db:seed` died on `users_email_unique`. | **FIXED** | `DatabaseSeeder.php:27` |
| 7 | **MED** | `wallets_stale_index` is **never chosen by the planner**. 20k-row table, measured. It is pure write cost. | **Confirmed; reported honestly** | `2026_09_28_000400_create_wallets_table.php:173` |
| 8 | **MED** | `varchar(64)` on `address_hmac` is **enforced on PG, ignored on SQLite**. Verified both directions. | **Confirmed; documented in-code** | `2026_09_28_000400_create_wallets_table.php:110` |
| 9 | **MED** | PostgreSQL returns decimals **zero-padded to the column scale**. The value is exact, but a string comparison or an echo-back assumption will be wrong. New finding — the previous run missed it. | **Confirmed** | `2026_09_28_000500_create_balances_table.php:47` |
| 10 | **MED** | `migrate:rollback` on a **fresh** database drops **everything** — all 21 migrations share one batch. | **Confirmed; documented** | operational |
| 11 | **MED** | `2026_09_27_150000_create_health_tables.php` has **no `down()` method at all**, so rollback leaves its table behind and the next `migrate` fails. | **Confirmed, not fixed** (pre-existing, not my file) | `2026_09_27_150000_create_health_tables.php:35` |
| 12 | **LOW** | The API should stop exposing `chains.address_regex` to the browser. Column and seed stay. | Recommendation | see §7 |

---

## 1. Priority 1 — the migrations run

### The two claims in the wallets comment are both correct

`2026_09_28_000400_create_wallets_table.php:98-102` claims *"Laravel 11.56.1 has no
`Blueprint::uuid7()`"* and tells the model to use `HasVersion7Uuids`. **Confirmed,
both halves, and I did not need to correct the comment:**

```
$ php artisan --version
Laravel Framework 11.56.1

$ ls -la vendor/laravel/framework/src/Illuminate/Database/Eloquent/Concerns/HasVersion7Uuids.php
-rw-rw-r-- 1 admin admin 315 Aug 25 17:29 .../HasVersion7Uuids.php

$ grep -n "HasVersion7Uuids" vendor/laravel/framework/src/
vendor/.../Eloquent/Concerns/HasVersion7Uuids.php:7:trait HasVersion7Uuids

$ grep -n "public function uuid" vendor/laravel/framework/src/.../Schema/Blueprint.php
1355:    public function uuid($column = 'uuid')
1358:    return $this->addColumn('uuid', $column);
```

`Blueprint` has `uuid()` and **no `uuid7()`**. `HasVersion7Uuids` exists and is a
real trait (`HasVersion7Uuids.php:16-19` returns `Str::uuid7()`). The previous
run's claim was right.

Bonus confirmation for finding #7 of the predecessor doc: `grep "public function check"`
on `Blueprint.php` returns nothing — **Laravel 11.56.1 genuinely has no
`Blueprint::check()`**, so the `enum()`-as-CHECK strategy was forced, not chosen lazily.

### Forward migrate — first run, clean, exit 0

```
$ DB_DATABASE=/tmp/opencode/verify2/run1.sqlite php artisan migrate --force
  INFO  Running migrations.
  2026_09_28_000100_create_chains_table ......................... 16.29ms DONE
  2026_09_28_000200_create_tokens_table ......................... 23.24ms DONE
  2026_09_28_000300_create_token_mappings_table ................. 24.60ms DONE
  2026_09_28_000400_create_wallets_table ........................ 17.07ms DONE
  2026_09_28_000500_create_balances_table ....................... 14.28ms DONE
  2026_09_28_000600_create_categories_table ..................... 13.64ms DONE
  2026_09_28_000700_create_transactions_table ................... 14.07ms DONE
  2026_09_28_000800_create_budgets_table ........................ 17.37ms DONE
### EXIT CODE: 0 ###
```

### Every index is actually created — including the two raw partial uniques

`$table->unique(...)` and `$table->index(...)` produce indexes, and so do the two
`DB::statement()` partial unique indexes. All 24 confirmed, `WHERE` clause intact:

```
$ sqlite3 run1.sqlite "SELECT sql FROM sqlite_master WHERE type='index' AND name IN (...);"
CREATE UNIQUE INDEX tokens_chain_native_unique
  ON tokens (chain_id) WHERE contract_address IS NULL
CREATE UNIQUE INDEX token_mappings_chain_native_unique
  ON token_mappings (chain_id) WHERE contract_address IS NULL

$ sqlite3 run1.sqlite "SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='wallets';"
CREATE UNIQUE INDEX "wallets_user_chain_address_unique" on "wallets" ("user_id","chain_id","address_hmac")
CREATE INDEX "wallets_chain_active_index" on "wallets" ("chain_id","is_active")
CREATE INDEX "wallets_stale_index" on "wallets" ("is_active","last_synced_at")
```

Column order is exactly as designed, not shuffled by the driver:

```
$ sqlite3 run1.sqlite "PRAGMA index_info('wallets_user_chain_address_unique');"
0|1|user_id
1|2|chain_id
2|4|address_hmac
```

`php artisan db:table wallets` agrees:

```
  Index ......................................................................
  sqlite_autoindex_wallets_1 id ...................................... primary
  wallets_chain_active_index chain_id, is_active .................... compound
  wallets_stale_index is_active, last_synced_at ..................... compound
  wallets_user_chain_address_unique user_id, chain_id, address_hmac  compound, unique

  Foreign Key .......................................... On Update / On Delete
  chain_id references id on chains ...................... no action / restrict
  user_id references id on users ......................... no action / cascade
```

### `down()` reverses cleanly, and the cycle repeats

`migrate` → `rollback` → `migrate`, on a copy of the dev DB (so the 13 pre-existing
migrations are batch 1 and only my 8 roll back):

```
$ php artisan migrate --force            -> 8 DONE, exit 0
$ sqlite3 rollback.sqlite "... IN ('chains','tokens',...)"  -> 8 crypto tables
$ php artisan migrate:rollback --force
  2026_09_28_000800_create_budgets_table ......................... 8.03ms DONE
  ... (reverse order) ...
  2026_09_28_000100_create_chains_table .......................... 3.05ms DONE
### EXIT: 0 ###
$ sqlite3 rollback.sqlite "... IN ('chains','tokens',...)"  -> (empty = all 8 dropped)
$ php artisan migrate --force            -> 8 DONE, exit 0
$ sqlite3 rollback.sqlite "SELECT count(*) ... type='index'"   -> 24 indexes on the 8 crypto tables
```

Back to the original 17 tables exactly, and the 13 pre-existing migration records
were untouched (`SELECT id, migration, batch FROM migrations` → 13 rows, all batch 1).
**All 8 migrations are reversible.**

### Constraints fire, not merely exist — 13/13 on SQLite

| # | Assertion | Result |
|---|---|---|
| 1 | first wallet insert | OK |
| 2 | duplicate `(user, chain, hmac)` | REJECTED — `UNIQUE constraint failed: wallets.user…` |
| 3 | same hmac, **different user** | allowed |
| 4 | same hmac, **different chain** | allowed |
| 5 | first native token (`contract_address` NULL) | OK |
| 6 | 2nd native token | REJECTED — `UNIQUE constraint failed: tokens.chain_id` |
| 7 | duplicate `(chain, contract_address)` | REJECTED |
| 8 | bad `address_format` | REJECTED — `CHECK constraint failed: address_format` |
| 9 | delete a referenced chain | BLOCKED — `FOREIGN KEY constraint failed` |
| 10 | duplicate `(user_id, name)` category | REJECTED |
| 11 | duplicate `(user, category, year, month)` budget | REJECTED |
| 12 | bad `transactions.type` | REJECTED — `CHECK constraint failed: type` |
| 13 | delete a referenced category | BLOCKED |

GDPR cascade, measured on SQLite (FK enforcement on, `PRAGMA foreign_keys` → `1`):

```
before: {"wallets":2,"balances":1,"budgets":1,"txns":1,"cats":1,"chains":2,"tokens":2}
after : {"wallets":0,"balances":0,"budgets":0,"txns":0,"cats":0,"chains":2,"tokens":2}
wallets surviving for OTHER user 9002: 1
```

User data goes, shared reference data stays. Correct.

---

## 2. PostgreSQL 16.15 verified live — this closes the previous run's open risk

The predecessor doc listed exactly one item it could not test:

> `boolean default '0'` is unverified against a live PostgreSQL… This is the one
> item on this list that could stop a deploy.

There was no PG server here, so I brought one up in an **isolated container** (not
the project's compose stack), ran everything against it, and deleted it afterwards.

```
$ docker run -d --name schema_verify_pg -e POSTGRES_PASSWORD=verify_only \
    -e POSTGRES_DB=crypto_verify -p 55432:5432 postgres:16-alpine
$ docker exec schema_verify_pg psql -U postgres -d crypto_verify -c "select version();"
 PostgreSQL 16.15 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 5.2.0, 64-bit
```

All 21 migrations, clean, exit 0:

```
$ DB_CONNECTION=pgsql DB_HOST=127.0.0.1 DB_PORT=55432 … php artisan migrate --force
  2026_09_28_000100_create_chains_table ......................... 50.45ms DONE
  2026_09_28_000200_create_tokens_table ......................... 80.98ms DONE
  2026_09_28_000300_create_token_mappings_table ................. 68.31ms DONE
  2026_09_28_000400_create_wallets_table ........................ 56.73ms DONE
  2026_09_28_000500_create_balances_table ....................... 48.45ms DONE
  2026_09_28_000600_create_categories_table ..................... 32.83ms DONE
  2026_09_28_000700_create_transactions_table ................... 37.05ms DONE
  2026_09_28_000800_create_budgets_table ........................ 55.72ms DONE
### EXIT: 0 ###
```

**`boolean default '0'` works.** `\d chains` shows the real types, and the boolean
defaults landed as native booleans, not strings:

```
 id                | character varying(32)          | not null |
 utxo_based       | boolean                        | not null | false
 supports_tokens  | boolean                        | not null | true
 is_active        | boolean                        | not null | true
 sort_order       | smallint                       | not null | '0'::smallint
 native_token_id  | bigint                         |          |
Check constraints:
  "chains_address_format_check" CHECK (address_format::text = ANY (ARRAY['evm'::character varying, 'hex', 'base58', 'bech32', 'xrp']))
```

`enum()` is `varchar(255)` + a named CHECK on PG — exactly as the predecessor doc
predicted. The deploy-stopper is **ruled out**.

9/9 behavioural assertions also pass on PG, with PG-native error codes:

| # | Assertion | PostgreSQL 16.15 |
|---|---|---|
| 1 | first wallet | OK |
| 2 | duplicate `(user, chain, hmac)` | `SQLSTATE[23505] Unique violation` |
| 3 | **65-char `address_hmac`** | `SQLSTATE[22001] value too long` |
| 4 | bad `address_format` | `SQLSTATE[23514] Check violation` |
| 5 | 2nd native token | `SQLSTATE[23505]` |
| 6 | delete referenced chain | `SQLSTATE[23503] Foreign key violation` |
| 7 | **non-UUID wallet id** | `SQLSTATE[22P02] Invalid text representation` |
| 8 | user delete cascade | wallets for that user → 0 |
| 9 | reference data after cascade | chains=7 tokens=17 intact |

`php artisan db:seed --force` also runs clean on PG (ChainSeeder 13ms, TokenSeeder 71ms).

---

## 3. Findings in detail

### #1 HIGH — `activity_log` cannot log a wallet. Confirmed on live PostgreSQL.

`wallets.id` is `uuid`; `activity_log.subject_id` and `causer_id` are `bigint`.

```
$ docker exec … psql -c "\d activity_log"
 subject_id   | bigint   |          |         |
 causer_id    | bigint   |          |         |
```

Writing a wallet to the activity log, on PostgreSQL 16.15:

```
wallets.id = 01920000-0000-7000-8000-0000000000d1 (a UUID)
RESULT: *** ACTIVITY LOG WRITE FAILS ***
  SQLSTATE[22P02]: Invalid text representation: 7 ERROR:  invalid input syntax
  for type bigint: "01920000-0000-7000-8000-0000000000d1"
```

The same insert on SQLite: **accepted, no error, no warning.** It even round-trips
the UUID string intact (SQLite's `integer` column has INTEGER affinity but keeps a
non-numeric string as text). So this is *not* silent corruption on SQLite — it is
**dev-works / prod-500s**, which is arguably worse, because no local test can catch it.

**Fix (new migration, never in place — `subject_id`/`causer_id` are already run):**

```php
Schema::table('activity_log', function (Blueprint $t) {
    $t->uuid('subject_id')->nullable()->change();   // PG: ALTER COLUMN TYPE
    $t->uuid('causer_id')->nullable()->change();    // SQLite: 12-step table rebuild
});
```

Both drivers support `->change()`; on SQLite it is a table rebuild, so allow for a
lock on a large table. Not in my batch — it touches a table another engineer may own.
Whose lane is open question #1 in the predecessor doc; this run confirms it is real.

### #2 HIGH — Bitcoin fingerprint collision (reproduced)

`chains.address_format = 'bech32'` instructs the hasher to `strtolower()`. But the
seeded Bitcoin regex also accepts **P2PKH (`1…`) and P2SH (`3…`), which are base58
and case-sensitive.** Lowercasing them is wrong, and it produces a real collision:

```
bitcoin address_format = bech32
bitcoin address_regex  = ^([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{11,71})$

1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa  regex=pass   hmac=8ea88da4e5bd8b71
1a1zp1ep5qgefi2dmptfl5slmv7divfna  regex=REJECT hmac=7ab5033a00105d4a
3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy  regex=pass   hmac=fccead8771b98349
3j98t1wpEZ73CNmQviecrnyiWrnqRhWNLy  regex=pass   hmac=fccead8771b98349
   *** COLLISION with 3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy -- two DIFFERENT inputs, same fingerprint ***
```

Consequence: the duplicate-wallet rule silently fails for two thirds of valid
Bitcoin addresses, and the deduplication guarantee the unique index is supposed to
provide is weaker than documented.

**The fix is in the hasher, not the schema** — normalise on the address *shape*:

```php
$normalised = str_starts_with(strtolower(trim($a)), 'bc1')
    ? strtolower(trim($a))   // bech32: case-insensitive
    : trim($a);              // P2PKH/P2SH: base58, case-SIGNIFICATIVE
```

I deliberately did **not** add a new `address_format` enum value: widening an enum is
a new migration plus a column redefinition (predecessor doc §6), a far bigger change
than the hasher fix it would enable. And I did not narrow the regex to `bc1` only —
that would reject most real Bitcoin addresses. Instead I put the warning and the
reproduction **in the code where the hasher author will read it**
(`2026_09_28_000100_create_chains_table.php:48-62`, `ChainSeeder.php:132-152`).

### #3 HIGH — `address_regex` has no delimiters; `preg_match()` will reject everything

The column stores a **bare pattern**. PCRE requires delimiters. My first probe
passed the raw column value straight to `preg_match()` and got, for all 7 chains:

```
WARNING  preg_match(): No ending delimiter '^' found
```

…returning `0` (no match) every time. An engineer writing
`preg_match($chain->address_regex, $address)` would therefore reject **every
address on every chain**, with only a PHP warning to hint at it. Correct usage:

```php
preg_match('~' . $chain->address_regex . '~', $address)
```

All seven seeded patterns are linear-time (no nested quantifiers), so wrapping them
adds no ReDoS risk. Documented at `2026_09_28_000100_create_chains_table.php:65-73`.

### #4 HIGH — FIXED: `unique(symbol)` on `chains` was factually unsatisfiable

`db:seed` failed on a fresh database. Isolating `ChainSeeder` produced:

```
$ php artisan db:seed --class=ChainSeeder --force
Array to string conversion (Connection: sqlite, SQL: insert into "chains" …)
```

That masked a second, deeper failure. `ChainSeeder` had `base` with
`'symbol' => 'ETH'` while `ethereum` also has `ETH`, and `chains` carried
`unique(symbol)`. **Base settles in ETH; that is a fact, not a typo.** Arbitrum,
Optimism and Polygon repeat it, so the constraint was wrong at the domain level and
would keep failing as the roadmap adds L2s.

Nothing depends on symbol uniqueness — it is a display attribute only. The frontend
renders it into a `<select>` label and never looks a chain up by it
(`WalletsPage.tsx:146`), and the API contract shows it as a display string
(`2026-09-27-api-designer-contract.md:287`). The natural key `id` is the identifier;
`coingecko_platform_id` is the external join key and keeps its unique index.

**Removed.** `2026_09_28_000100_create_chains_table.php:120-132` now documents why.

> **On editing a "already-run" migration:** these 8 had never been applied to the
> live dev DB or any shared environment — only to throwaway copies I made this
> session. So amending them is legitimate, and the rollback→re-migrate cycles above
> re-prove they are still reversible. Once these land on a real environment, they
> become immutable and any further change needs a new migration.

### #5 HIGH — FIXED: `ChainSeeder` bound a PHP array to a JSON column

Root cause of the "Array to string conversion" above. The query builder applies **no
casts** — only Eloquent's `array` cast does that — so `rpc_urls` (a PHP array) was
bound directly to a JSON column. Fixed with an explicit encode at
`ChainSeeder.php:225`:

```php
$values['rpc_urls'] = json_encode($chain['rpc_urls'], JSON_THROW_ON_ERROR);
```

`JSON_THROW_ON_ERROR` is deliberate: a silent `false` would insert the literal
string `false` into the column.

### #6 MED — FIXED: `DatabaseSeeder` was not idempotent

```
$ php artisan db:seed --force
SQLSTATE[23000]: Integrity constraint violation: 19 UNIQUE constraint failed: users.email
  at database/seeders/DatabaseSeeder.php:18
```

The dev DB already has `test@example.com`, so the stock
`User::factory()->create()` died immediately. Replaced with `User::firstOrCreate()`
keyed on the unique email (`DatabaseSeeder.php:27-30`). **No delete, truncate or
wipe** — a re-run is a no-op, not a reset. Verified by running it twice:

```
$ php artisan db:seed --force   (1st)  -> ChainSeeder DONE, TokenSeeder DONE, exit 0
$ php artisan db:seed --force   (2nd)  -> ChainSeeder DONE, TokenSeeder DONE, exit 0
chains=7 tokens=17 users=1        (unchanged after the 2nd run)
```

### #7 MED — `wallets_stale_index` is never used. Reporting this rather than claiming it.

I loaded 20,040 wallets across 501 users into PostgreSQL and ran `EXPLAIN ANALYZE`
on every query the design doc claims each index serves:

| Query | Index actually used |
|---|---|
| `WHERE user_id = 137` (GET /wallets) | **`wallets_user_chain_address_unique`** — `Index Scan`, 40 rows |
| duplicate check, all 3 columns | **`wallets_user_chain_address_unique`** — `Index Scan` |
| `WHERE chain_id='solana' AND is_active` | **`wallets_chain_active_index`** — `Bitmap Index Scan` |
| `WHERE user_id=? AND occurred_at BETWEEN` | **`transactions_user_occurred_index`** — `Index Scan` |
| `WHERE user_id=? AND period_year=? AND period_month=?` | **`budgets_user_period_index`** — `Index Scan` |
| `WHERE category_id=1` | **`transactions_category_id_index`** — `Index Scan` |
| **`WHERE is_active=true AND last_synced_at < now()-5min`** | **Seq Scan — index NOT used** |

```
EXPLAIN (ANALYZE, COSTS OFF) SELECT id FROM wallets
  WHERE is_active=true AND last_synced_at < now() - interval '5 minutes';
 Seq Scan on wallets (actual rows=14035 loops=1)
   Filter: (is_active AND (last_synced_at < (now() - '00:05:00'::interval)))
   Rows Removed by Filter: 6005
```

**My predecessor's claim that the leading `user_id` serves `GET /wallets` is proven
correct** — the composite unique index is used, which is why there is no separate
`wallets.user_id` index.

But `wallets_stale_index` is **not** used. The query matches ~70% of rows
(80% active × ~85% stale), and a B-tree index on a 70%-selective predicate is not
selective enough for the planner to prefer it. The seq scan is the *correct* plan.
The `OR last_synced_at IS NULL` branch makes a partial index no better.

This index is currently **write cost with no read benefit** at realistic
selectivity. Options, in order of preference:

1. **Leave it and stop claiming a benefit.** The sweep is a 5-minute periodic scan;
   at 20k rows that is a few milliseconds. Honestly documented, it is harmless.
2. **Drop it** in a new migration if the sweep volume grows.
3. Do **not** "fix" it by reordering — the ordering is already correct
   (equality then range); reordering cannot make a 70%-selective predicate selective.

I did not change it: removing a correctness-neutral index is a call for whoever owns
the sync job, and the honest statement is "unused today", not "delete it".

### #8 MED — `varchar(64)` enforced on PG, ignored on SQLite. Both verified.

```
pgsql : insert 65-char address_hmac -> SQLSTATE[22001] "value too long for type
         character varying(64)"
sqlite: insert 65-char address_hmac -> ACCEPTED and STORED (65 chars)
         column emitted as bare `varchar`, no length
```

Dev accepts what production rejects. Documented at
`2026_09_28_000400_create_wallets_table.php:110-118`. The other `varchar(N)`
columns in this schema (`chain_id` 32, `contract_address` 128, `label` 64) carry
the same divergence.

### #9 MED — PostgreSQL zero-pads decimals. New finding; the previous run missed it.

`php /tmp/opencode/verify2/precision.php`, same four values into
`numeric(65,30)` on PG and bare `numeric` on SQLite:

```
--- pgsql   (numeric(65,30)) ---
  in : 123456789012345678.123456789012345678  out: 123456789012345678.123456789012345678000000000000   EXACT
  in : 0.000000000000000001                   out: 0.000000000000000001000000000000                    EXACT
  in : 1000000000000.123456789012             out: 1000000000000.123456789012000000000000000000        EXACT
  in : 0.1                                    out: 0.100000000000000000000000000000                    EXACT
     (all: same value, zero-padded to the column scale)

--- sqlite  (numeric) ---
  in : 123456789012345678.123456789012345678  out: 123456789012345680          *** CORRUPTED ***
  in : 0.000000000000000001                   out: 1.0E-18                    *** CORRUPTED ***
  in : 1000000000000.123456789012             out: 1000000000000.1             *** CORRUPTED ***
  in : 0.1                                    out: 0.1                        (exact by luck)
```

Two distinct facts, and the second is new:

1. **SQLite is not a fidelity-valid store for these columns** — 3 of 4 values are
   destroyed, and `1.0E-18` is not even a parseable decimal. Confirms the
   predecessor's finding #4. Treat SQLite as a structural test environment only.
2. **PostgreSQL is numerically exact, but the string it returns is zero-padded to
   the column scale.** My first probe used `===` and reported this as LOSSY; that
   was my comparison being wrong, and I am recording the correction rather than
   quietly dropping it. The value is right; the *representation* differs from what
   was written.

   **Consequence for the API resource:** `balances.quantity` must be emitted as a
   raw decimal string, and that string will be `…000000000000` on a value the user
   typed as `…123456789012345678`. Any code that echoes the input back, diffs two
   quantities as strings, or asserts `output === input` will fail. Format in the
   presentation layer, not by comparing stored strings. Never `float`-cast it.

### #10 MED — `migrate:rollback` on a fresh database drops everything

On the throwaway PG database all 21 migrations landed in **batch 1**, so
`migrate:rollback` reversed all 21, not just my 8:

```
$ php artisan migrate:rollback --force
  2026_09_27_150002_create_oauth_refresh_tokens_table ........... 31.49ms DONE
  …
  0001_01_01_000000_create_users_table .......................... 6.84ms DONE
### EXIT: 0 ###
```

On the dev DB copy the 13 pre-existing migrations are batch 1 and mine are batch 2,
so `rollback` correctly took only the 8. The behaviour is standard Laravel, but the
consequence for a team is real: **after a fresh `migrate`, `migrate:rollback` is a
full teardown, not a single-step undo.** Use `migrate:rollback --step=1` with care,
and never run it on an environment you have not just checked the batch table for.

### #11 MED — a pre-existing migration has no `down()`

`backend/database/migrations/2026_09_27_150000_create_health_tables.php` — the Spatie
health package's table — has **no `down()` method**; the anonymous class ends at
line 35, right after `up()`. So `migrate:rollback` removes the migration record but
leaves the table behind, and the next `migrate` dies:

```
$ php artisan migrate --force
  2026_09_27_150000_create_health_tables ........................ 12.03ms FAIL
  SQLSTATE[42P07]: Duplicate table: 7 ERROR:  relation "health_check_result_history_items" already exists
```

This is **not my migration** and not in my batch, so I have not edited it — it is the
package's own file and another engineer may own it. The fix is a `down()` that drops
`health_check_result_history_items`. I also had to `DROP SCHEMA public CASCADE`
(stated in the protection table above) to get PG back to a runnable state, which is
itself a demonstration of how badly a missing `down()` degrades an environment.

### #12 LOW — stop exposing `address_regex` over the API

The api-designer recommended dropping `address_regex` from the response: the
frontend declares it at `WalletsPage.tsx:37` but never reads it (confirmed — one
grep hit, the declaration), and shipping a DB-controlled regex to the browser is a
small risk for no benefit. **The column and the seed stay** — the column also drives
server-side validation, and it is cheap. This is a contract decision, not a schema
one. Recording it so the API author knows the column is intentionally retained.

---

## 4. Priority 2 — seeders and the frontend chain ids

### All 7 ids match the frontend exactly

`CHAIN_ICONS` at `WalletsPage.tsx:73-81` keys on `ethereum, bnb, base, solana,
bitcoin, xrp, sui`. Programmatic cross-check against the seeded table:

```
$ php artisan tinker --execute='… compare DB::table("chains")->pluck("id") to the map keys …'
db ids    : base, bitcoin, bnb, ethereum, solana, sui, xrp
frontend  : base, bitcoin, bnb, ethereum, solana, sui, xrp
MATCH - all 7 icon-map keys exist in the chains table
count: db=7 frontend=7
```

Seeded rows, with `native_token_id` backfilled by `TokenSeeder`:

```
ethereum  ETH   evm      native_token_id=1  utxo=0 tokens=1  ^0x[a-fA-F0-9]{40}$
bnb       BNB   evm      native_token_id=2  utxo=0 tokens=1  ^0x[a-fA-F0-9]{40}$
base      ETH   evm      native_token_id=3  utxo=0 tokens=1  ^0x[a-fA-F0-9]{40}$
solana    SOL   base58   native_token_id=4  utxo=0 tokens=1  ^[1-9A-HJ-NP-Za-km-z]{32,44}$
bitcoin   BTC   bech32   native_token_id=5  utxo=1 tokens=0  ^([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{11,71})$
xrp       XRP   xrp      native_token_id=6  utxo=0 tokens=0  ^r[1-9A-HJ-NP-Za-km-z]{24,34}$
sui       SUI   hex      native_token_id=7  utxo=0 tokens=1  ^0x[a-fA-F0-9]{64}$
chains=7 tokens=17 users=1
```

Note `ethereum` and `base` both at `ETH` — the collision that finding #4 resolved.

### The regexes, executed against known-good and known-bad vectors

Read back **from the database**, not from the seeder source, so this tests what is
actually stored. 28 vectors:

```
ethereum  ^0x[a-fA-F0-9]{40}$                                     all 6 vectors ok
bnb       ^0x[a-fA-F0-9]{40}$                                     all 2 vectors ok
base      ^0x[a-fA-F0-9]{40}$                                     all 2 vectors ok
solana    ^[1-9A-HJ-NP-Za-km-z]{32,44}$                           all 5 vectors ok
bitcoin   ^([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[…]{11,71})$       all 6 vectors ok
xrp       ^r[1-9A-HJ-NP-Za-km-z]{24,34}$                           all 4 vectors ok
sui       ^0x[a-fA-F0-9]{64}$                                     all 4 vectors ok
=== RESULT: 29 passed, 0 failed ===
```

Two honest notes from getting there:

- **My first probe was wrong, not the regexes.** I passed bare patterns to
  `preg_match()` and got 17 "failures" — that is finding #3 above, discovered by
  tripping over it myself. The second run wrapped them in `~…~`.
- **My hand-typed vectors produced 5 apparent failures; 4 were malformed inputs.**
  Diagnosed by measuring rather than guessing: a "valid" ETH address was 41 hex
  chars not 40, and a "valid" Sui address was 70 hex not 64. The regexes were right.
  The one genuine behaviour change is the remaining case, and it is a *limitation*,
  not a bug: a 32-char `r…` XRP string and a well-formed-shape bech32 string are
  **accepted** because a regex cannot validate a checksum. That is the documented
  caveat, now demonstrated rather than asserted.

One deliberate strictness: **uppercase bech32 (`BC1…`) is rejected.** Bitcoin Core
itself accepts it. Rejecting it is the safer choice here, because the hasher
lowercases `bc1…` (see #2) and accepting two spellings of one address invites
exactly the collision above.

---

## 5. Final schema reference

All types as they actually materialise. **SQLite** from `sqlite_master.sql`,
**PostgreSQL** from `\d`.

| Table | Column | SQLite | PostgreSQL 16.15 |
|---|---|---|---|
| `chains` | `id` PK | `varchar` | `varchar(32)` |
| | `address_format` | `varchar` + CHECK | `varchar(255)` + CHECK |
| | `address_regex` | `text` | `text` |
| | `rpc_urls` | **`text`** | `json` |
| | `utxo_based`/`supports_tokens`/`is_active` | `tinyint(1)` | `boolean` |
| | `sort_order` | `integer` | `smallint` |
| | `native_token_id` | `integer` | `bigint` |
| | `created_at`/`updated_at` | `datetime` | `timestamp(0) without time zone` |
| `tokens` | `id` PK | `integer` autoincrement | `bigserial` |
| | `decimals` | `integer` | `smallint` |
| `wallets` | `id` PK | **`varchar`** | **`uuid`** |
| | `address_hmac` | **`varchar` (length ignored)** | **`varchar(64)`** |
| | `last_synced_at`, `sync_error_at` | `datetime` | `timestamp(0)` |
| `balances` | `quantity` | **`numeric` (args dropped)** | **`numeric(65,30)`** |
| | `price_usd`, `value_usd` | **`numeric`** | `numeric(36,18)` |
| | `wallet_id` | `varchar` | `uuid` |
| `transactions` | `type` | `varchar` + CHECK | `varchar(255)` + CHECK |
| | `amount`, `amount_usd` | `numeric` | `numeric(20,8)` |
| | `deleted_at` | `datetime` | `timestamp(0)` |
| `budgets` | `period_year` | `integer` | `smallint` |
| | `period_month` | `integer` | `smallint` |

**Indexes — all 24 confirmed present on both drivers:**

| Table | Index | Used? (EXPLAIN, 20k rows) |
|---|---|---|
| `chains` | `chains_symbol_unique` | **REMOVED — see #4** |
| `chains` | `chains_coingecko_platform_id_unique` | join key |
| `tokens` | `tokens_chain_symbol_unique` | — |
| `tokens` | `tokens_chain_contract_unique` | — |
| `tokens` | `tokens_chain_native_unique` (partial) | — |
| `tokens` | `tokens_coingecko_id_index` | — |
| `token_mappings` | `token_mappings_chain_contract_unique` | — |
| `token_mappings` | `token_mappings_chain_native_unique` (partial) | — |
| `token_mappings` | `token_mappings_coingecko_id_index`, `…_created_by_index` | — |
| `wallets` | `wallets_user_chain_address_unique` | **YES** — `Index Scan` on `user_id` and on all 3 cols |
| `wallets` | `wallets_chain_active_index` | **YES** — `Bitmap Index Scan` |
| `wallets` | `wallets_stale_index` | **NO** — see #7 |
| `balances` | `balances_wallet_token_unique`, `balances_token_id_index` | — |
| `categories` | `categories_user_name_unique`, `categories_user_active_sort_index` | — |
| `transactions` | `transactions_user_occurred_index` | **YES** — `Index Scan` |
| `transactions` | `transactions_category_id_index` | **YES** — `Index Scan` |
| `budgets` | `budgets_user_category_period_unique`, `budgets_user_period_index`, `budgets_category_id_index` | **YES** — `Index Scan` |

**No `jsonb`, no GIN, no partial indexes via `Blueprint`, no `timestampTz`, no
`unsigned` semantics relied upon.** The only raw SQL is the two partial unique
indexes, and both statements are byte-for-byte valid on both drivers (verified:
`CREATE UNIQUE INDEX … WHERE …` is present in `sqlite_master` with the `WHERE`
clause intact, and created without error on PG).

---

## 6. What I could NOT verify

Stated plainly rather than implied.

1. **The `TokenSeeder` contract addresses are still unverified** (predecessor
   finding #8). No network access to an issuer registry from this environment. A
   wrong address yields a wrong price and a wrong balance with no error anywhere.
   The native tokens (ETH 18, BNB 18, SOL 9, BTC 8, XRP 6, SUI 9 decimals) are firm.
2. **I did not test the application layer** — models, resources, controllers,
   `backend/app/**` and `backend/routes/**` are owned by another engineer and were
   not read or modified. Every requirement in §7 is therefore an *expectation about
   code I have not seen*, not a verified property of code that exists.
3. **No Eloquent model was written**, so `HasVersion7Uuids`, the `$hidden` array
   and the decimal casts are recommendations. I deliberately used
   `php artisan tinker --execute` one-liners throughout
   (`project-docs/SESSION_NOTES.md:34`) rather than creating model files.
4. **Query plans were measured against synthetic data** I generated (501 users ×
   40 wallets, 53k transactions, 2k budgets). The shape is realistic; the
   distribution is not real traffic. A different distribution could change which
   indexes the planner picks — particularly finding #7.
5. **The RPC circuit-breaker state table and `prices`/`portfolio_snapshots` remain
   unwritten** (predecessor open questions #2, #4). Deliberate, not an oversight.
6. **`docker-compose.yml` was not exercised.** I ran a bare `postgres:16-alpine`
   container, not the project's stack, so compose-level wiring (env vars, health
   checks, the `DB_DATABASE` the app actually uses) is unverified.
7. **A local `git` oddity, for the record:** my `DatabaseSeeder.php` edit appears
   already present in commit `2349cb3` ("chore: initial commit"), so
   `git diff` shows no change for that file. The working-tree content is correct
   and was verified by running it. Worth a look by whoever owns the repo — it
   suggests something committed while this session was in progress.

---

## 7. What the application must now do

Integration requirements. **These are not schema defects, and none of them is
verified** — I have not read `backend/app/**`.

| # | Requirement | If missed |
|---|---|---|
| 1 | `Wallet::$hidden = ['address_hmac', 'address_encrypted']` | The HMAC fingerprint ships to the client on every `/wallets` response |
| 2 | `Wallet` uses `HasVersion7Uuids` | Every insert fails — `id` is `NOT NULL` with no default |
| 3 | `Wallet` casts `address_encrypted => 'encrypted'`; the resource decrypts | The frontend clipboard copies ciphertext |
| 4 | `AddressHasher` using `WALLET_ADDRESS_HMAC_KEY` — **normalise Bitcoin on address shape, not on `address_format`** | Finding #2: real fingerprint collisions on 2/3 of Bitcoin addresses |
| 5 | `preg_match('~'.$regex.'~', $address)` — **wrap the pattern in delimiters** | Finding #3: every address on every chain is rejected |
| 6 | `Chain` casts `rpc_urls => 'array'`; `Token`/`Balance` casts for decimals | PHP returns raw strings |
| 7 | **The resource emits `balances.quantity` as a raw decimal string, never a float** — and does NOT assume it echoes the input, because PG zero-pads to column scale | Finding #9: 30 decimals lost at the resource layer; the frontend already declares `balance: string` |
| 8 | `Wallet` has no soft delete; `categories`/`budgets` have none either | A soft-deleted wallet keeps occupying the unique slot |
| 9 | **Do not widen `activity_log`'s `subject_id` in place** | Finding #1: 500 on every logged wallet, invisible in dev |
| 10 | API omits `address_regex` from the chain response | Finding #12: ships a DB-controlled regex to the browser for no benefit |

**API resource aliases** — schema column names do not match frontend field names:

```
wallets.chain_id     -> chain
balances.quantity    -> balance
balances.value_usd   -> balance_usd
balances.price_usd   -> price_usd
```

---

## 8. Files changed this run

| File | Change |
|---|---|
| `database/migrations/2026_09_28_000100_create_chains_table.php` | **Removed `unique(symbol)`** (#4). Added in-code warnings for the Bitcoin normalisation trap (#2) and the `preg_match` delimiter trap (#3). |
| `database/migrations/2026_09_28_000400_create_wallets_table.php` | Added the `varchar(64)` PG-vs-SQLite enforcement warning (#8). No behavioural change. |
| `database/seeders/ChainSeeder.php` | **`json_encode` on `rpc_urls`** (#5). Added the Bitcoin normalisation warning (#2). |
| `database/seeders/DatabaseSeeder.php` | **`User::factory()->create()` → `User::firstOrCreate()`** (#6). |

The other 7 migrations and `TokenSeeder` are unchanged — they were correct.

I did not touch `backend/app/**`, `backend/routes/**` or `frontend/**`. Confirmed:

```
$ git diff --stat -- backend/database
 .../2026_09_28_000100_create_chains_table.php      | 17 +++++++++++++++
 .../2026_09_28_000400_create_wallets_table.php     | 10 +++++++++
 database/seeders/ChainSeeder.php                   | 24 +++++++++++++++++++++-
 3 files changed, 50 insertions(+), 1 deletion(-)
```

(Frontend modifications visible in `git status` belong to the parallel engineer,
not to this run.)

---

## 9. Reversibility statement

- **All 8 migrations are reversible.** `down()` is a single `Schema::dropIfExists`
  each; the two raw partial unique indexes are dropped with their tables. Proven by
  `migrate` → `migrate:rollback` → `migrate` on SQLite, returning to the exact
  original 17-table state with all 24 indexes restored, exit 0 at every step.
- **No migration is edited after being applied to a shared environment.** The three
  amendments in §8 were made while these 8 had only ever run on throwaway copies
  created during this session. Once they land on a real environment they become
  immutable and any further change requires a new migration.
- **One pre-existing migration is not reversible** — `2026_09_27_150000_create_health_tables.php`
  has no `down()` at all (#11). Not mine; flagged with the fix.
- **No backfill was needed or written.** All 8 migrations are pure
  `Schema::create` on new tables, so there was no existing data to transform and no
  restartable/chunked backfill to design. If a future migration needs one, the
  rules are: idempotent, chunked, resumable after a partial run, and shipped
  separately from the feature that needs it.
