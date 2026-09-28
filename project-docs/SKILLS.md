# SKILLS.md — Lessons learned, and how to spot them again

Written for the Crypto Budget Tracker project. Every entry is something that commonly goes wrong in this type of project, how it was noticed, and what the fix was. The point is not the war story — it is that **most of these fail silently**, so they need a specific habit to catch them.

Read this when a test passes suspiciously, when a config value seems to be ignored, or before running any command that writes a file.

---

## 1. A test that asserts against a shape that does not exist passes silently

**The single most expensive bug pattern, and it happens in two ways:**

1. **Wrong endpoint shape:** Asserting on `data.user.has_password` when the endpoint returns `data.listings` with a nested `host` object. `data_get()` returns the default (falsy), so the assertion passes against a body that never contained the key.

2. **Vacuous truth on empty data:** With no listings the endpoint 404s, so even a correctly-shaped assertion would pass against an empty body.

**How to catch it.** Assert on the serialised body, not on a dotted path:

```php
$this->assertStringNotContainsString('has_password', $response->getContent());
```

And assert your precondition first, so the test cannot go vacuous:

```php
$listingId = Listing::factory()->create()->id;
$response = $this->getJson("/api/users/{$user->id}/listings");
$this->assertNotEmpty($response->json('data'));   // else the rest proves nothing
```

**Related trap:** `??` reports a correctly-redacted `null` as *absent*. To test that a field is redacted rather than omitted, use `array_key_exists`:

```php
$this->assertArrayHasKey('linked_providers', $body['user']);
$this->assertNull($body['user']['linked_providers']);
```

`assertFalse($body['user']['linked_providers'] ?? null)` would pass on a *missing* key, which is the opposite of what it claims to check.

**Rule of thumb:** if a test can pass while the thing it names is absent, it is not testing that thing. Prove it by mutating the code and watching the test fail.

---

## 2. Mutation testing is how you find out whether a test means anything

A test that has never been seen to fail is a rumour. Break the code deliberately and check the test notices.

**Worked example:** I relaxed a key check from "is it a P-256 EC key" to "is it an EC key" and **all tests still passed**. The reason: my only "wrong key" fixture was RSA, and RSA already fails the EC test. So the fixture could not observe the curve check at all. A P-384 key *is* a valid EC key, so it would have sailed through and failed only when a real user tried to sign in.

**Fix:** generate the fixture that isolates the property you care about (`openssl ecparam -name secp384r1 -genkey -noout -out tests/Fixtures/ec_p384_key.pem`), then re-run the mutation. Now it fails.

**Rule:** when a check has more than one condition, the fixture must be wrong in *exactly one* of them. "Some invalid input" is not a fixture, it is a category.

**Be honest about what stays unobservable.** Some mutations cannot be caught and should be documented rather than papered over:
- Dropping `->unique()` from a relationship — a user cannot hold two rows for one provider, so no input reaches it
- Adding a field to a helper that isn't what builds the public object — the mutation touches dead code

Documented in `SESSION_NOTES.md`. Writing a test that cannot fail is worse than having no test, because it looks like coverage.

---

## 3. A test suite that reads the developer's `.env` is a different suite from CI's

`phpunit.xml` pinned `APP_ENV`, the database, the cache and the mailer — but not one social auth key. So the suite read the real `.env`.

**The symptom:** after configuring a real provider, **tests failed on my machine** while passing in CI, which has no credentials. A developer with a configured feature gets a different result from a clean checkout. That is a broken signal, and it only appeared because someone configured the feature for real.

```xml
<env name="SOCIAL_AUTH_ENABLED" value="false" force="true"/>
<env name="SOCIAL_AUTH_GOOGLE_CLIENT_SECRET" value="" force="true"/>
```

`force="true"` matters — without it, a real environment variable in the shell can still leak in. Laravel's dotenv is immutable, so these win over `.env`. Tests that need a provider set `config([...])` at runtime, which still wins over both.

**The general lesson: a suite that passes only because the developer's machine is clean is not a passing suite.** Configure the feature for real early; it is the only way to find this class of problem.

---

## 4. A "nothing is shipped" test can be circular

`test_no_social_credentials_are_configured_out_of_the_box` read `config('social_auth.providers.google')` to prove no credentials were configured. But `config()` was sourced from the developer's `.env`, so once the hermeticity fix landed, the test was only re-asserting the contents of `phpunit.xml`. It had become a tautology.

**The thing that actually ships is the file people copy and commit by accident:**

```php
$contents = file_get_contents(base_path('.env.example'));
preg_match('/^SOCIAL_AUTH_GOOGLE_CLIENT_SECRET=(.*)$/m', $contents, $m);
$this->assertSame('', trim($m[1], "\"'"), '.env.example must not ship a value');
```

Verified by mutation: putting a fake `GOCSPX-...` in made it fail. **Point "nothing is configured" tests at the artefact that ships, not at runtime state.**

---

## 5. Documentation that contradicts the code is worse than no documentation

`.env.example` advertised a config as accepting "a path to the .p8 file". The code has never supported that — no file reads anywhere in the service. Somebody would have followed the comment, got a broken config, and had no reason to distrust the docs.

**Rule: before trusting a doc claim about this repo, verify it against the code.** `grep` for the function it names. Correct the doc; don't add surface area to match it.

---

## 6. With no version control, every overwrite is unrecoverable

There is no usable Git repository here. During mutation testing I overwrote a test file with a scratch file and destroyed 36 tests.

**Recovery came from `.phpunit.result.cache`**, which retains every test name. The file is a **flat** map of `"Class::test_name" => seconds` under `times` (and `defects` for failing ones):

```bash
php -r '
$c = json_decode(file_get_contents(".phpunit.result.cache"), true);
$names = [];
foreach (["times", "defects"] as $k) {
    foreach (array_keys($c[$k] ?? []) as $t) { $names[substr($t, strrpos($t, "::") + 2)] = true; }
}
$names = array_keys($names); sort($names); echo implode(PHP_EOL, $names);'
```

Three ways to get that wrong, all of which still *run* and return plausible-looking output:
- assuming it is nested `class => [test => status]`, so iterating the inner **values** yields statuses like `.001` and `1` instead of names;
- omitting `array_keys`, which is the same mistake;
- using `strrpos(...) + 1` instead of `+ 2`, which leaves a leading `:` on every name.

**Verify a recovery command on a machine where you still have the file** before trusting it in an emergency. The check is that the count matches the number of tests you know existed.

**Habits for this repo:**
- `cp file /tmp/backup.bak` **before** any command that rewrites a file you care about, including mutation testing.
- Inspect a backup's contents before restoring it. `/tmp/*.bak` files and `*.php.bak` (not gitignored) are all over this machine, and one of them was a *stale* `UserResource` that would have silently un-did a security fix. Verify with `diff` against what you believe the current state is.
- Run formatters **only on files you touched**. `./vendor/bin/pint` on a whole directory reformatted 15 legacy migrations — harmless here, but pure noise you then have to explain.
- Prefer a targeted `sed`/`python` edit over a full-file rewrite, so a mistake has the smallest possible blast radius.

---

## 7. Model assignment, never query-builder `update()`, on hashed columns

```php
// WRONG — bypasses the 'hashed' cast, stores a plaintext password
DB::table('users')->where('id', $id)->update(['password' => Hash::make($pw)]);

// RIGHT — the cast runs
$user->forceFill(['password' => $pw])->save();
```

`Hash::make()` in the right place produces a usable hash too, which is exactly the trap: it looks correct, is testable, and is wrong in production where the cast is what protects you.

The same instinct that produced this bug produced a genuinely dangerous one: a query against `oauth_access_tokens` whose `where` clause I had forgotten to finish would have revoked **every** token in the system, including `superadmin`. **Always scope a bulk update or delete. If you cannot show the `where` clause, do not run it.**

---

## 8. A revoked-token anomaly is a bug until proven otherwise

A live test user had **two Passport tokens, both revoked**, one minute apart. That is the shape of "something is revoking sessions behind our back" — a serious bug if real.

It was not. I enumerated every revocation site in the codebase:

```bash
grep -rn "revoked" app/ routes/
```

Three total: set-password and password-reset revoke *all* tokens, logout revokes *the caller's*. Neither bulk path had run — `password_set_at` was still NULL and there had been no reset. So it was two sign-in/sign-out cycles while testing.

**Do not wave off an anomaly, and do not report it as a bug either. Enumerate the mechanisms, then state which one the evidence supports.** The timeline also confirmed the intended behaviour: a token live at 08:38:10 was revoked by set-password at 08:38:33, exactly as designed.

---

## 9. Check which live data belongs to whom before touching it

While cleaning up I revoked all Passport tokens and reported "0 active tokens" as a tidy state. The user later had a legitimate `superadmin@awa.com` session, and my next sweep would have logged them out.

**Before any bulk change to live data: identify the owner and the age of each row.** `superadmin@awa.com` / `name=web` / `created 07:38` was theirs; anything I created was mine. When a count is unexpectedly non-zero, investigate before "cleaning" it.

Related: when a real Google test account was created, it was a real identity in the live database — not seeded data, so a seeder sweep would never catch it. It is now named in the P6 cleanup list in `ROADMAP.md`.

---

## 10. Lint and build both passed on code that would crash at runtime

After adding a component, I used `<Link>` without importing it. `npm run build` reported success. It would have thrown `Link is not defined` the moment a user visited the page.

```bash
npm run lint 2>&1 | grep -iE "ComponentName|error"
```

**A green build is not a correct program.** Check that every JSX component used is imported; do not treat exit 0 as done. Also note `npx eslint <file>` fails outright in this repo (ESLint 10 wants `eslint.config.*`, which does not exist) — use `npm run lint` and filter.

---

## 11. Keep the server the single source of truth for what a client may show

The social buttons render from `GET /api/auth/social/providers`. A client-side flag would be a second thing to keep in sync, and would offer a button that cannot work in production if it drifted.

The same principle in the other direction: the **redirect URI** lived in config, but one first pass hardcoded `/auth/social/{provider}/callback` while the config said `/api/auth/social/{provider}/callback`. Google's redirect match is exact, so this would have failed in production only. One source of truth for any value that has to match something external.

---

## 12. `config:cache` is the most common cause of "I set it and nothing changed"

It bit us live during setup and it is invisible. A diagnostic command now warns when it finds a cached config, and the `.env` block points at `config:clear`.

**Worth generalising into any preflight/diagnostic command you write: detect and report the environmental traps**, because the person running the command is mid-troubleshooting and a stale cache is the likeliest thing.

---

## 13. Patterns worth reusing

**A preflight command that answers "would this actually work?"** — `php artisan social:check`. It exits non-zero so it can gate a deploy, never writes to the database so it is safe against production mid-incident, and **never prints a secret**: identifiers are echoed (spotting the wrong *id* is the point) while credentials are only ever "set" or "missing". Two mutations — allow-listing `client_secret` as an identifier — prove that boundary has teeth.

**Structure beats discipline for security.** `social_accounts` has **no `access_token`, `refresh_token` or `id_token` column at all.** "We never persist provider tokens" is not a code path someone has to remember; it is a column that does not exist. Whenever a security property matters, prefer a design where violating it is *unrepresentable*.

**Redact by shape, not by care.** When inspecting config, print presence and length, never the value:

```php
printf("%-18s %s\n", $key, $v === '' ? 'empty' : "SET (len ".strlen($v).")");
```

That shape check is what proved the live `.env` held no real secrets after setup.

**Key brand marks by slug, never hardcode.** `ProviderIcon` maps `slug → mark` and returns `null` for anything unmapped, so a newly enabled provider renders a plain button rather than someone else's logo.

---

## 14. Crypto-specific traps

**CoinGecko rate limits:** Free tier is 10-30 calls/minute. Cache aggressively (5-min TTL), batch up to 250 IDs per request, fallback to stale cache on failure. Monitor `SyncPricesJob` failures.

**RPC failover:** Public RPCs fail. Configure multiple URLs per chain in `chains.rpc_urls` array. Implement circuit breaker — if one fails 3x, skip to next for 5 min.

**Token mapping gaps:** Not every token has a CoinGecko ID. Show balance with "Unknown" label, USD value = 0, flag in UI for manual mapping. Seed from CoinGecko `/coins/list?include_platform=true` + community token lists.

**Bitcoin UTXO aggregation:** Blockstream.info `/address/{addr}/utxo` returns all UTXOs. Sum values, convert satoshis → BTC (divide by 100,000,000). Cache 10 min; background job only.

**Solana SPL tokens:** `getTokenAccountsByOwner` returns mint addresses. Need Helius API or cached metadata for symbol/decimals. Map mint → CoinGecko ID via `token_mappings`.

**Address validation per chain:** Regex is not enough for Ethereum (checksum). Use `ethereum-checksum-address` or equivalent. Reject contract addresses (code size > 0) — only EOA wallets.

**Wallet address encryption:** Encrypt at rest with `Crypt::encrypt()` (AES-256). Decrypt only when making RPC calls. Never log decrypted addresses.

**Price freshness:** Portfolio value is only as fresh as the price cache. Show "last updated" timestamp. Staleness > 5 min = warning badge.

---

## Quick checklist before calling backend work done

- [ ] Every test has been **seen to fail** at least once (mutate the code, watch it break).
- [ ] Assertions target a shape that **actually exists**; body-level where practical.
- [ ] Vacuous paths closed: no-listing 404s, empty collections, `??` vs `array_key_exists`.
- [ ] New fixtures are wrong in **exactly one** way from the thing they test.
- [ ] `phpunit.xml` pins every new env var with `force="true"`.
- [ ] Bulk `update`/`delete` statements have a scoped `where` — read it out loud.
- [ ] No doc comment claims behaviour the code does not have.
- [ ] Full suite run **after** the last change, not before.
- [ ] Live state checked for collateral damage, and anything created for testing is named in the P6 cleanup list.
- [ ] Wallet addresses encrypted at rest.
- [ ] CoinGecko API key not in frontend.
- [ ] RPC failover configured per chain.
- [ ] Rate limiting on all public endpoints.