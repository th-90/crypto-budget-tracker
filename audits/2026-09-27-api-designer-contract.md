# API Contract Specification — Crypto Budget Tracker

**Date:** 2026-09-27 · **Agent:** api-designer · **Scope:** full API surface + not-yet-built budget/alerts/settings contracts
**Constraint:** the frontend at `frontend/react/` is already built and must not change.
**Status of backend:** greenfield. `backend/routes/api.php` contains 11 lines and 2 routes.

---

## Summary

Verified against the running app (`php artisan serve`) on 2026-09-28. Commands and outputs are quoted inline.

| # | Sev | Finding | Location |
|---|-----|---------|----------|
| 1 | **Blocker** | Auth is not wired. `auth:sanctum` names a guard that does not exist (no sanctum package, no `api` guard), and `User` has no `HasApiTokens`. Every authenticated endpoint returns **500 with a full stack trace**, not 401. | `backend/routes/api.php:9`, `backend/app/Models/User.php:13`, `backend/config/auth.php:40-43`, `backend/storage/logs/laravel.log:479` |
| 2 | **Critical** | `APP_DEBUG=true` in the active `.env`. Every error — 401, 404, 405, 500 — returns the exception class, absolute file path, and stack trace to the browser. | `backend/.env:5`; verified by curl below |
| 3 | **Critical** | CORS is `Access-Control-Allow-Origin: *`. `config/cors.php` was never published, so `config('cors')` is `[]` and the CORS service falls back to a wildcard. Contradicts the stated rule "CORS: restrictive config, no wildcard". | verified by curl; `vendor/.../Http/Middleware/HandleCors.php:53`; rule at `project-docs/SESSION_NOTES.md:79` |
| 4 | **Critical** | **No rate limiting exists on any route.** `withMiddleware()` is empty, so Laravel's `api` group gets no `throttle:` at all. | `backend/bootstrap/app.php:14-16`; 8 consecutive requests produced zero `X-RateLimit-*` headers |
| 5 | **High** | Unhandled errors do not use the `error` envelope, so `response.data.error.message` is `undefined` and every toast falls back to its hardcoded string. 401 and 429 are no exceptions. | `ThrottleRequests.php:245`, `AuthenticationException.php:39`, verified 404/405/500 bodies below |
| 6 | **High** | `address_regex` is shipped to the browser from the DB and **the frontend never reads it.** Remove it — zero frontend cost, removes a DB-controlled regex from the trust boundary. | `WalletsPage.tsx:37` is the only occurrence in the whole frontend |
| 7 | **High** | `logo_url` is rendered as `<img src={…}>` straight from a DB column with no host allowlist. A bad row makes the browser request an arbitrary host, including `http://169.254.169.254/…`. | `DashboardPage.tsx:206-207`, `WalletsPage.tsx:258-259`; column at `ARCHITECTURE.md:124` |
| 8 | **Medium** | The planned `UNIQUE(user_id, chain_id, address)` cannot work once addresses are encrypted at rest — `Crypt::encrypt()` is non-deterministic, so duplicates never collide in the index. | `AGENTS.md:92` vs `ARCHITECTURE.md:156` |
| 9 | **Medium** | Any 429 or 500 on `GET /auth/me` silently logs the user out (`catch { logout() }`). This dictates the rate-limit bucket for that route. | `AuthContext.tsx:52-54` |
| 10 | **Medium** | The magic link mints a session token on a `GET` with the token in the query string — it lands in browser history, server access logs, and any `Referer` on a subsequent navigation. | `AuthContext.tsx:107` |
| 11 | **Medium** | Horizon's job dashboard and the Swagger UI are both unauthenticated and return 200. Horizon exposes failed-job stack traces and job payloads. | verified: `GET /horizon` → 200, `GET /api/documentation` → 200 |
| 12 | **Low** | `GET /health` is outside the `data` envelope and returns the raw Redis exception text. | `HealthController.php:33,43`; verified |
| 13 | **Info** | The Vite `/api` proxy is dead config; the app calls the API cross-origin, so CORS + preflight are on the critical path of every single request. | `vite.config.ts:22-27` vs `api.ts:4` |

### Verification transcript

```
$ curl -s -i -H "Accept: application/json" http://127.0.0.1:8000/api/user
HTTP/1.0 500 Internal Server Error
Content-Type: application/json
Access-Control-Allow-Origin: *
{
    "message": "Auth guard [sanctum] is not defined.",
    "exception": "InvalidArgumentException",
    "file": ".../vendor/laravel/framework/src/Illuminate/Auth/AuthManager.php",
    "line": 86,
    "trace": [ { "file": "...", "line": 70, ... } ]
}

$ curl -s -H "Accept: application/json" http://127.0.0.1:8000/api/wallets
{ "message": "The route api/wallets could not be found.",
  "exception": "Symfony\\Component\\HttpKernel\\Exception\\NotFoundHttpException", ... }

$ curl -s -X PATCH -H "Accept: application/json" http://127.0.0.1:8000/api/health
{ "message": "The PATCH method is not supported for route api/health. Supported methods: GET, HEAD.", ... }

$ for i in $(seq 1 8); do curl -s -D - http://127.0.0.1:8000/api/health | grep -i ratelimit; done
req1: NO ratelimit headers   ... (through req8)

$ curl -s -i -X OPTIONS http://127.0.0.1:8000/api/health -H "Origin: http://localhost:5173" \
       -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: authorization,content-type"
HTTP/1.0 204 No Content
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: POST
Access-Control-Allow-Headers: authorization,content-type
Access-Control-Max-Age: 0

$ curl -s http://127.0.0.1:8000/api/health
{"status":"unhealthy","checks":{"database":{...},"redis":{"healthy":false,
 "message":"Connection refused [tcp:\/\/127.0.0.1:6379]"}},"timestamp":"..."}
```

`backend/storage/logs/laravel.log:479`:
`[2026-09-28 09:25:04] local.ERROR: Auth guard [sanctum] is not defined. {"exception":"[object] (InvalidArgumentException(code: 0): Auth guard [sanctum] is not defined. at .../AuthManager.php:86)`

---

# PART A — The contract

Everything in Part A is implementable with **zero frontend changes**. Deviations from the brief are marked ⚠️ and justified inline.

## A.1 Global conventions

| Concern | Decision |
|---|---|
| Base URL | `http://localhost:8000/api` (`api.ts:4`, from `VITE_API_URL` or that literal fallback) |
| Path style | Plural nouns, no verbs — except the two non-CRUD actions `POST /wallets/{id}/sync` and `POST /auth/logout`, which are commands on a singleton. Verbs are permitted only where the action is not a state transition of the resource. |
| Case | `snake_case` JSON keys, matching every existing TS interface |
| Success envelope | `{"data": …}` — **never** wrapped twice, never bare |
| Error envelope | `{"success": false, "error": {…}}` — see A.3 |
| Empty success | `204 No Content`, no body (only `DELETE /wallets/{id}`) |
| Auth header | `Authorization: Bearer <access_token>` (`api.ts:17`) |
| Content type | `application/json` both ways. The client always sends `Accept: application/json` (`api.ts:7`) |
| Cookies | Never. `withCredentials: false` (`api.ts:9`) |
| Versioning | **Unversioned, additive-only.** See A.8 |
| Timestamps | ISO-8601 UTC with `Z` — `DashboardPage.tsx:144` feeds `last_updated` to `new Date()`; `formatRelativeTime` (`cn.ts:42`) parses with `new Date()` |
| Money | USD only. `balance_usd`, `price_usd`, `total_usd`, `change_24h` are **JSON numbers** in USD. Never strings, never minor units |
| `chain` field | The chain **id slug** (`"ethereum"`), never the display name. `WalletsPage.tsx:146,208,210` and `DashboardPage.tsx:162,217` all use it as a lookup key and CSS class |
| `id` field | JSON **string** (UUID). `AuthContext.tsx:6` and `WalletsPage.tsx:12` type it `string`, and wallet ids are interpolated into URLs at `WalletsPage.tsx:57,61` |

### The `chain` / `chain_id` naming collision

The DB column is `chain_id` (`ARCHITECTURE.md:148`). The frontend sends and reads `chain`. **The API Resource must alias it.** Concretely: accept `chain` in the request body, emit `chain` in the response, leave the column named `chain_id`. The same applies to `TokenBalance.chain`.

## A.2 Authentication mechanism

**Passport Personal Access Tokens, opaque JWT, 24h TTL, no refresh.**

```
POST /auth/login → { data: { access_token: "<JWT>", user: {...} } }
```

- `access_token` is used verbatim as the bearer token (`AuthContext.tsx:70,73,75`).
- TTL is already configured at 24h in `AppServiceProvider::register()` (`AppServiceProvider.php:19-27`) — correctly in `register()`, not `boot()`, per the Passport trap in `SESSION_NOTES.md:67`.
- `POST /auth/logout` revokes the presented token; Passport already has the `oauth_access_tokens` table (migration `2026_09_27_150001_create_oauth_access_tokens_table.php`).

⚠️ **Deviation from `SESSION_NOTES.md:77` ("24h access tokens, 24h refresh tokens").** A refresh flow is **not implementable without a frontend change**: there is no refresh call in `AuthContext.tsx` and no refresh interceptor in `api.ts:25-45`. On expiry the client gets a 401 and the existing interceptor redirects to login (`api.ts:29-41`). Recommend the buildable subset — **24h access token, no refresh** — and that `SESSION_NOTES.md:77` be amended. This is the security-safer of the two options: a token the client cannot silently extend has a hard ceiling.

**Wiring required (Finding 1):**
1. `User` uses `Laravel\Passport\HasApiTokens` (`User.php:13`).
2. `config/auth.php` gains an `'api' => ['driver' => 'passport', 'provider' => 'users']` guard and `defaults.guard` stays `web` for the web routes only.
3. `routes/api.php:9` changes `auth:sanctum` → `auth:api`, or is deleted (it is superseded by `GET /auth/me`).

## A.3 The error envelope

### The shape

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The given data was invalid.",
    "details": { "address": ["The address is not a valid Ethereum address."] },
    "request_id": "01JQ8X4M2K7P3N9R"
  }
}
```

| Field | Type | Rule |
|---|---|---|
| `success` | `false` | Literal. Present so a client can branch without checking for `error`. Unused by the current frontend; kept because `ARCHITECTURE.md:509` already establishes it. |
| `error.code` | `SCREAMING_SNAKE` | Stable, machine-readable, exhaustive table in A.4. Never localised, never reworded. |
| `error.message` | string | **Always non-empty, single-sentence, toast-safe.** No HTML, no array, no stack, no SQL, no exception class, no internal id. |
| `error.details` | object | Always present, `{}` when empty. Per-code contents in A.4. Field-level validation detail goes **here**, never in `message`. |
| `error.request_id` | string | Client-safe correlation id. Echo it in support reports. Safe to show. |

### Why this satisfies the frontend — both reads, precisely

There are **two** distinct error reads in the frontend, plus a third that is not a server concern.

**Read 1 — `response.data.error.code === 'UNAUTHENTICATED'`** (`api.ts:29`)

The envelope nests the code at `error.code`, so this resolves. Requires 401 responses to carry `code: "UNAUTHENTICATED"`. Laravel's default is `{"message": "Unauthenticated."}` (`AuthenticationException.php:39`) — no `error` key, so **today this check can never be true.** See Finding 5.

**Read 2 — `axiosError.response?.data?.error?.message`** (`LoginPage.tsx:49`, `LoginPage.tsx:66`, `RegisterPage.tsx:48`)

The envelope nests the message at `error.message`, so this resolves. This is the read that actually drives user-visible text, and it is why `error.message` must be a curated sentence rather than a Laravel default: `RegisterPage.tsx:48` renders it verbatim in a toast, so Laravel's stock `"The email has already been taken. (and 1 more error)"` would be shown to the user as-is.

**Read 3 — `toast.error(error.message)`** (`WalletsPage.tsx:106,117,128`; `DashboardPage.tsx:73`)

⚠️ **This read is not a server contract, and no server response can satisfy it.**

`error` here is the `AxiosError` object, not the response body. The response interceptor in `api.ts:25-45` inspects `response` and then returns `Promise.reject(error)` — **the same, unmodified object** (`api.ts:43`). Nothing anywhere in the frontend assigns to `error.message`; grep for it returns only the four call sites above. The toast therefore renders axios's own synthesized string, and the server body is consulted at exactly one place: the `UNAUTHENTICATED` check at `api.ts:29`.

The practical consequence: a failed wallet add toasts a generic HTTP-status string, not the validation message the server carefully composed. **The spec in this document is still zero-change**, but if you want the message to reach that toast there is one irreducible one-line frontend edit, in the interceptor at `api.ts:42`, before the `return Promise.reject(error)` on line 43:

```ts
error.message = (error.response?.data as any)?.error?.message || error.message
```

That changes no endpoint, no shape, and no status code. I am flagging it rather than pretending the contract can cover it. It is a product-quality decision, not a security one.

**404 + 403 note:** the interceptor also treats `403` with `code: "UNAUTHENTICATED"` as a logout trigger (`api.ts:29`). I specify `401`/`UNAUTHENTICATED` for auth failures and `403`/`FORBIDDEN` for authorisation failures, so a genuine 403 never logs anyone out. The 403 branch in `api.ts:29` simply never fires — that is the correct outcome, not a defect.

### A.4 Error code table

Every code below is exhaustive for the whole API. A 5xx `error.message` is **always** the generic string — never the exception message, whatever `APP_DEBUG` is set to.

| HTTP | `code` | `error.message` (exact) | `details` |
|---|---|---|---|
| 400 | `BAD_REQUEST` | `The request could not be understood.` | `{}` |
| 401 | `UNAUTHENTICATED` | `Your session has expired. Please sign in again.` | `{}` |
| 403 | `FORBIDDEN` | `You do not have permission to do that.` | `{}` |
| 404 | `NOT_FOUND` | `The requested resource was not found.` | `{"resource":"wallet"}` |
| 405 | `METHOD_NOT_ALLOWED` | `That action is not supported on this resource.` | `{"allowed":["GET"]}` |
| 409 | `WALLET_ALREADY_EXISTS` | `That wallet is already in your list.` | `{"field":"address"}` |
| 422 | `VALIDATION_ERROR` | `The given data was invalid.` | `{"address":["…"],"chain":["…"]}` |
| 422 | `INVALID_ADDRESS` | `That does not appear to be a valid {chain} address.` | `{"field":"address","chain":"ethereum"}` |
| 422 | `CONTRACT_ADDRESS_REJECTED` | `That is a contract address. Only personal wallets can be tracked.` | `{"field":"address"}` |
| 422 | `WALLET_LIMIT_REACHED` | `You can track at most {limit} wallets.` | `{"limit":50,"current":50}` |
| 422 | `INSUFFICIENT_PRIVILEGE` | `This action is not available on your plan.` | `{}` |
| 429 | `RATE_LIMIT_EXCEEDED` | `Too many requests. Please try again in {retry_after} seconds.` | `{"retry_after":30,"limit":3,"window":60}` |
| 500 | `INTERNAL_ERROR` | `Something went wrong on our end. Please try again.` | `{"request_id":"…"}` |
| 503 | `SERVICE_UNAVAILABLE` | `The service is temporarily unavailable. Please try again shortly.` | `{"request_id":"…"}` |

**Two codes above are worth defending:**

- `CONTRACT_ADDRESS_REJECTED` — `AGENTS.md:95` mandates rejecting contract addresses ("code size > 0 — only EOA wallets"). It needs its own code, not a generic validation message, because the remedy is different: the user pasted a token contract, not a typo.
- `RATE_LIMIT_EXCEEDED` — the `{retry_after}` placeholder is substituted server-side. A toast that says "try again shortly" without a number gives the user nothing to act on, and TanStack Query retries on its own schedule (`WalletsPage.tsx:88-130` sets no `retry` option, so it defaults to 3 attempts with exponential backoff) — a client that keeps retrying through a rate limit is how a limit gets reached in the first place.

### A.5 Laravel 422 mapping (the decision you asked for)

**Laravel's default 422 body is not the envelope and must be rewritten:**

```json
{ "message": "The address field is required. (and 1 more error)",
  "errors": { "address": ["The address field is required."] } }
```

There is no `error` key, so `LoginPage.tsx:49` and `RegisterPage.tsx:48` render `undefined` and fall through to their hardcoded fallbacks. And `errors` as a sibling of `message` gives a client two error channels with two shapes.

**Mapping — implemented once, in `bootstrap/app.php`, in `withExceptions()`:**

```
ValidationException        → 422  code VALIDATION_ERROR
  error.message  = "The given data was invalid."      (static; never Laravel's assembled sentence)
  error.details  = the contents of $e->errors()       (verbatim field → messages map)

AuthenticationException    → 401  code UNAUTHENTICATED
AccessDeniedHttpException  → 403  code FORBIDDEN
NotFoundHttpException      → 404  code NOT_FOUND
ModelNotFoundException     → 404  code NOT_FOUND      (route-model-binding miss)
ThrottleRequestsException  → 429  code RATE_LIMIT_EXCEEDED
HttpException (4xx/5xx)    → passthrough status, code from the table
Throwable                  → 500  code INTERNAL_ERROR   (message hardcoded; $e never read)
```

Three rules make this hold:

1. **`error.message` is never derived from `ValidationException::$message`.** Laravel assembles it from the rule list, producing `"The address field is required. (and 1 more error)"` — a machine sentence shown verbatim in a toast. Field detail goes in `details` only.
2. **`error.details` reuses `$e->errors()` verbatim.** It is already the exact `Record<string, string[]>` shape the contract needs, so no transformation and no information is lost. The `field` → `reason` shape in `ARCHITECTURE.md:514` is not used; a single-reason object cannot represent a two-field failure.
3. **A 500 handler must not read `$e->getMessage()`.** With `APP_DEBUG=true` (`.env:5`) Laravel's own handler emits the exception class, the absolute file path, and the trace — verified above. The normaliser replaces that with the static string and logs `$e` server-side.

Plus, in the same `withExceptions()` block:

```php
$exceptions->shouldRenderJsonWhen(
    fn ($request) => $request->is('api/*') || $request->expectsJson()
);
```

Without it, a 500 with no `Accept: application/json` returns **HTML** (confirmed: `Content-Type: text/html` on `GET /api/user` without the accept header), and the client cannot read anything. `api.php:7` always sends the header, so this is defence in depth against probes and curl.

**Result: after this block, every non-2xx response on `api/*` has an `error` object, including 401, 429, 404 route-miss, and 405.** Verified today: none of them do.

## A.6 Endpoint tables

`Req` = request body. Every `422` in the "Errors" column additionally includes the generic `VALIDATION_ERROR`.

### Auth

| Method | Path | Auth | Rate limit | Req | Success | Response | Errors |
|---|---|---|---|---|---|---|---|
| POST | `/auth/register` | no | `auth-strict` 3/min by IP + 5/day by IP | `{email, password, password_confirmation, name}` | **201** | `{data:{access_token, user}}` | 422 `VALIDATION_ERROR`; 429 |
| POST | `/auth/login` | no | `auth-strict` 3/min by `email\|ip` + 20/min by IP | `{email, password}` | **200** | `{data:{access_token, user}}` | 401 `UNAUTHENTICATED`; 422; 429 |
| POST | `/auth/logout` | **yes** | `api` 60/min by user | none | **204** | *(no body)* | 401 |
| GET | `/auth/me` | **yes** | `api` 60/min by user ⚠️ | none | **200** | `{data:user}` | 401 |
| POST | `/auth/magic-link` | no | `magic-link` 3/min by `email\|ip` + 5/hour by email | `{email}` | **202** | `{data:{message}}` | 422; 429 |
| GET | `/auth/verify-magic-link?token=` | no | `magic-verify` 10/min by IP | query `token` (required, 32–255 chars) | **200** | `{data:{access_token, user}}` | 401 `UNAUTHENTICATED` (`details:{"reason":"expired_or_used"}`); 422; 429 |

**Request rules:**

- `register`: `email` required, `email:rfc,dns,unique:users,email`, max 255. `password` required, min 12, `confirmed`, `Password::min(12)->letters()->mixedCase()->numbers()`. `name` required, string, 2–100. `password_confirmation` is **required** — `RegisterPage.tsx:15-19` always sends it.
  - ⚠️ The `unique:users,email` rule returns 422 and therefore **confirms whether an email is registered.** That is user enumeration on a crypto tracker, where the registered set is itself sensitive. I recommend accepting it for MVP and flagging it: the alternative (fake-success on duplicate) leaves a user believing they signed up when they did not. The 3/min IP cap limits enumeration to 3 probes/min. Revisit if the user base becomes sensitive. **This is the one place in the spec where I am knowingly choosing the lower-security option, and it is a product call, not mine to make silently.**
- `login`: `email` required, `email`. `password` required, string, max 255. **`remember` is accepted and ignored** — `LoginPage.tsx:14,36,161` sends it and nothing reads it, so reject it silently rather than 422.
- **Both `login` failures return the identical body.** Unknown email and wrong password → the same 401, the same `code: "UNAUTHENTICATED"`, the same `error.message` ("Invalid email or password."), and identical timing. `LoginPage.tsx:49` displays this string, so any difference between the two cases is directly visible enumeration. `error.details` must be `{}` — never `{"reason":"no_such_user"}`.
- `magic-link`: **202 with an identical body whether or not the address exists.** `LoginPage.tsx:63` toasts a hardcoded success and ignores the body, so a non-committal response costs nothing: `{"data":{"message":"If that email address is registered, a sign-in link is on its way."}}`. The 5/hour-by-email cap exists because this endpoint otherwise lets anyone mail-bomb a victim: `LoginPage.tsx:188-203` renders the button unconditionally, so 3/min is 4,320 emails/day.
- `verify-magic-link`: single-use, 15-minute TTL, `used_at` stamped on redemption (`ARCHITECTURE.md:97-98`). Redemption on a second attempt → 401, same envelope. See Finding 10 for the GET-with-token problem.

**Response shape — `user` (identical on all four authenticated responses):**

```json
{ "data": {
  "id": "9f1c…-…",                    // string UUID
  "email": "user@example.com",
  "name": "Ada",                      // nullable — magic-link users may have none
  "email_verified_at": "2026-09-27T10:00:00Z",  // nullable
  "created_at": "2026-09-01T08:12:33Z"
}}
```

Field-for-field identical to `AuthContext.tsx:4-10`. No extra fields, because `refreshUser` writes this straight into `localStorage` (`AuthContext.tsx:51`) and it is the user object every screen renders (`SettingsPage.tsx:76-78`).

### Chains

| Method | Path | Auth | Rate limit | Req | Success | Response | Errors |
|---|---|---|---|---|---|---|---|
| GET | `/chains` | no | `guest` 10/min by IP | none | **200** | `{data:[chain]}` | 429 |

```json
{ "data": [
  { "id": "ethereum", "name": "Ethereum", "symbol": "ETH" }
]}
```

⚠️ **This drops `address_regex` and `native_token_id` from your stated contract.** See A.7 — this is a deliberate security decision and it is free.

- `id` is the slug: `ethereum`, `bnb`, `base`, `solana`, `bitcoin`, `xrp`, `sui` — exactly the seven keys of `CHAIN_ICONS` (`WalletsPage.tsx:73-81`).
- Only `is_active = true` rows, ordered by `sort_order` (`ARCHITECTURE.md:113`) then `id`.
- `rpc_urls` is reference data that must never reach a browser. Not in the response, and not in any error.

### Wallets

| Method | Path | Auth | Rate limit | Req | Success | Response | Errors |
|---|---|---|---|---|---|---|---|
| GET | `/wallets` | **yes** | `api` 60/min by user | none | **200** | `{data:[wallet]}` | 401; 429 |
| POST | `/wallets` | **yes** | `api` 60/min + `wallet-write` 10/min by user | `{chain, address, label?}` | **201** | `{data:wallet}` | 401; 409; 422 (`VALIDATION_ERROR`, `INVALID_ADDRESS`, `CONTRACT_ADDRESS_REJECTED`, `WALLET_LIMIT_REACHED`); 429; 503 |
| DELETE | `/wallets/{id}` | **yes** | `api` 60/min + `wallet-write` 20/min by user | path `id` (UUID) | **204** | *(no body)* | 401; 404; 429 |
| POST | `/wallets/{id}/sync` | **yes** | `api` 60/min + `wallet-sync` 5/min by user | path `id` (UUID) | **200** | `{data:wallet}` | 401; 404; 429; 503 |

**Request rules for `POST /wallets`:**

| Field | Rules |
|---|---|
| `chain` | required, string, `exists:chains,id,is_active,1` — a 422 listing valid ids would leak the chain list, so return `VALIDATION_ERROR` with `{"chain":["Select a valid chain."]}` |
| `address` | required, string, **max 120** (rejects the 255-char column ceiling abuse; no supported address exceeds 90). Trimmed, then per-chain normalised, then matched against `chains.address_regex` with a **safe** engine, then EIP-55 checksum for EVM chains |
| `label` | optional, nullable string, max 100. Must match the column (`ARCHITECTURE.md:150`) |

`WalletsPage.tsx:66-68` sends `label` as `undefined` when the field is blank, which `JSON.stringify` drops — so absent and `null` must both be accepted.

**Per-chain normalisation** (before hashing and before the response is written):

- EVM (`ethereum`, `bnb`, `base`, `sui`): lowercase. The EIP-55 checksum is **validated** case-sensitively, then the stored and returned value is lowercased.
- Solana, XRP: preserve case — base58 is case-sensitive, lowercasing destroys the address.
- Bitcoin: lowercase **only** the Bech32 HRP (`bc1…`, `tb1…`); preserve the data part.

**Response shape — `wallet` (8 fields, no more):**

```json
{ "data": {
  "id": "3f8a…-…",
  "chain": "ethereum",
  "address": "0x1f9840a85d5af5bf1d1762f925bdaddc4201f984",
  "label": "Main",
  "is_active": true,
  "last_synced_at": "2026-09-27T09:00:00Z",
  "sync_error": null,
  "balances": [ /* TokenBalance, max 25, sorted by balance_usd desc */ ]
}}
```

Field-for-field identical to `WalletsPage.tsx:11-20`.

- **`sync_error` is an opaque code, never a message.** Allowed values: `RPC_UNAVAILABLE`, `RPC_TIMEOUT`, `ADDRESS_NOT_FOUND`, `PRICE_UNAVAILABLE`, `CHAIN_UNSUPPORTED`, `UNKNOWN`. Anything else → `null`. **The frontend never reads its contents** — `WalletsPage.tsx:279-283` only tests truthiness to show a "Sync failed" badge — so this costs the UI nothing and closes a real leak: a raw RPC exception carries the failover URL, and those URLs carry Helius/QuickNode API keys (`ARCHITECTURE.md:334`, and `SESSION_NOTES.md:45` "Never hardcode RPC URLs").
- `address` is returned in **plaintext**, decrypted per-request. It is the user's own data and the UI renders and copies it (`WalletsPage.tsx:212,227`). Decrypted values are never logged (`AGENTS.md:93`).
- `balances` is eager-loaded with its `token` relation in one query. Nesting `balances` here is required by `WalletsPage.tsx:19,251`; **it is also the N+1 trap** — 50 wallets × 200 token rows is 10,000 rows in one response. Hence the 25 cap.

**`DELETE /wallets/{id}`** returns **204 with no body**. `WalletsPage.tsx:56-58` awaits and discards. Cascade deletes balances and snapshots (`ARCHITECTURE.md:162,176`).

**`POST /wallets/{id}/sync`** returns **200 with the refreshed wallet**, matching your stated contract. Deliberate, and the reasoning is the frontend's:

- `AGENTS.md:142` and `ARCHITECTURE.md:381-382` put user-triggered syncs on the `high` queue as a job, which implies a **202 + `{id, status:"queued"}`**. That response is technically invisible to the built UI — `WalletsPage.tsx:60-63` types the return as `WalletData` but `onSuccess` at lines 122-126 **ignores its argument** — so both options are "no frontend change".
- I recommend **inline, returning the wallet**, because the alternative is a UX regression that cannot be fixed without a frontend change: TanStack Query invalidates and refetches immediately (`WalletsPage.tsx:124`), so a 202 means the refetch returns the *old* balances and the user is told "Wallet synced" while seeing unchanged numbers. The inline path returns the fresh numbers in the same response.
- **Cost, stated plainly:** this holds an HTTP request open across an RPC round trip plus a price fetch. Budget **15 seconds server-side**, then return 503 `SERVICE_UNAVAILABLE`. The `wallet-sync` 5/min cap is the primary control; the 15s budget is the backstop.
- **Partial failure is a 200, not an error.** If the RPC fails but the wallet row was updated, return **200 with the wallet and `sync_error` set**. The resource *was* updated, and the UI already renders exactly this state — red "Sync failed" badge at `WalletsPage.tsx:279-283`. Returning 5xx instead would fire the success-path toast on a failure and hide the badge.

### Portfolio

| Method | Path | Auth | Rate limit | Req | Success | Response | Errors |
|---|---|---|---|---|---|---|---|
| GET | `/portfolio` | **yes** | `api` 60/min + `portfolio` 40/min by user | none | **200** | `{data:portfolio}` | 401; 429 |

```json
{ "data": {
  "total_usd": 24831.44,
  "change_24h": -412.09,
  "change_24h_pct": -1.63,
  "chains": {
    "ethereum": {
      "total_usd": 15900.12,
      "tokens": [ /* TokenBalance, max 50, sorted by balance_usd desc */ ]
    }
  },
  "last_updated": "2026-09-27T09:04:00Z"
}}
```

Field-for-field identical to `DashboardPage.tsx:7-13`.

**Type rules that are not optional.** Laravel casts `NUMERIC` columns to **strings** by default, and every one of these fields is consumed as a number:

| Field | Consumed at | Failure if it arrives as a string |
|---|---|---|
| `change_24h_pct` | `DashboardPage.tsx:127` `.toFixed(2)` | `TypeError: toFixed is not a function` — the dashboard crashes |
| `change_24h` | `DashboardPage.tsx:121` `>= 0`, `:127` | Coerced comparison; renders, but wrong |
| `total_usd`, `chainData.total_usd` | `DashboardPage.tsx:167,176` arithmetic | `(x / "24831.44")` → `NaN`, rendered as `NaN%` and a broken bar width |
| `balance_usd` | `WalletsPage.tsx:253,269` | `.filter(b => b.balance_usd > 0)` silently drops every balance |
| `price_usd` | `DashboardPage.tsx:225` | Wrong format |

The API Resource must cast each to `float` explicitly. Never rely on the cast reaching JSON.

- `chains` is an **object keyed by chain id**, `{}` when the user has no wallets — `DashboardPage.tsx:136` calls `Object.keys()` on it, so `null` throws.
- `total_usd` is `0.0`, never `null`, when empty — `DashboardPage.tsx:167` divides by it.
- `change_24h` / `change_24h_pct` are `0.0` when there is no 24h baseline.
- `last_updated` reflects the **price cache** age, not the response time (`AGENTS.md:127-129` — the value is only as fresh as the cache). A stale price is data, not an error.
- `balance` is a **human decimal string** ("1.23456789"), not raw wei. `DashboardPage.tsx:222` does `Number(token.balance)` and formats it for display. The raw `NUMERIC(78,0)` amount at `ARCHITECTURE.md:164` is divided by `10^decimals` server-side and never leaves the server — 78 significant digits in a JSON number would lose precision anyway.

### TokenBalance (nested in both `wallet.balances` and `portfolio.chains.*.tokens`)

```json
{ "chain": "ethereum",
  "contract_address": null,
  "symbol": "ETH",
  "name": "Ethereum",
  "balance": "1.23456789",
  "balance_usd": 4231.55,
  "price_usd": 3427.19,
  "logo_url": "https://assets.coingecko.com/…/ethereum.png" }
```

- `contract_address` is `null` for the native token — `WalletsPage.tsx:256` and `DashboardPage.tsx:203` both key on `${chain}-${contract_address || 'native'}`.
- `logo_url` is `null` when absent — both call sites fall back to a symbol badge (`WalletsPage.tsx:260-265`).
- ⚠️ **`logo_url` must be an allowlisted `https://` URL or `null`.** See Finding 7. Allowlist `assets.coingecko.com` and the project's own CDN; reject everything else at serialisation time, not at write time, so existing rows are covered too.

## A.7 `address_regex` — assessment and decision

**Decision: do not ship it. Remove it from the `GET /chains` response.**

**The DB controlling a regex the browser executes.** `chains.address_regex` is a free-text column (`ARCHITECTURE.md:110`, `VARCHAR(255) NOT NULL`) and the response puts it in the client's hands. A pattern like `(a+)+$` or `(a|a?)+$` is catastrophic backtracking: 30 characters of `a` followed by `b` pins a browser tab's main thread for minutes. Anything a wallet-sync endpoint does not validate, the browser does — and the browser is where you have the least control and the worst telemetry.

**The mitigating facts, stated honestly:**

- The column is **not user-writable through the API.** There is no write path to `chains` in `ARCHITECTURE.md:463-506` or `ROADMAP.md:55-57`; it is seeded and edited by an operator. So this is **not** a remote attack today.
- It is **not read by the client.** `grep -rn "address_regex" frontend/react/src` returns exactly one hit: the interface declaration at `WalletsPage.tsx:37`. No component, hook, or util reads it. The chain dropdown at `WalletsPage.tsx:146` uses only `c.id`, `c.name`, `c.symbol`.

**So the control is a safety belt for a car with no passengers.** The belt is free to remove, and removing it removes a whole class of future bug: the day someone wires client-side validation to that field, the ReDoS is already live.

**Why removing it is genuinely zero-cost.** `WalletsPage.tsx:37` is a TypeScript interface — a compile-time declaration. `fetchChains` returns `response.data.data` from axios, which is `any` at runtime (`WalletsPage.tsx:48`). Nothing validates the response against the interface, and `tsc` cannot see a server response. Deleting the field from the response leaves the interface slightly untrue and breaks no build, no lint, and no test. The comment should be left in place or removed deliberately — it is documentation debt either way, not a break.

**This is not the same as server-side validation.** The regex stays in the database and stays authoritative. It is enforced on `POST /wallets` and nowhere else. `ROADMAP.md:114` ("Validation: Client-side regex per chain") and `ARCHITECTURE.md:447-459` both plan hardcoded client regexes in `shared/utils/chainConfig.ts` — a compile-time constant in the bundle, which is the right shape for client-side validation: auditable, reviewable, and not mutable at runtime. **Ship those constants, not the DB column.**

**If you keep it anyway, these constraints are mandatory:**

1. Length cap 255 (already the column) **and** a hard `strlen` check before compile, or the pattern itself is a vector.
2. **Safe matching only** — PCRE with a hard backtrack limit (`pcre.backtrack_limit`), or a curated allowlist of the seven supported patterns. Never pass an operator-supplied pattern to `preg_match` unguarded.
3. Compile-once, memoised; never per keystroke.
4. `chains` is **operator-only**: no API write path, no user-facing edit, DB write access restricted, and every change audit-logged via `spatie/laravel-activitylog` (already installed, `composer.json`).
5. Rate-limit `GET /chains` to 10/min so the payload cannot be used as an amplifier.

## A.8 IDOR scoping

**Recommendation: scoped route model binding + an explicit ownership check. Not a global scope.**

```php
Route::middleware(['auth:api', 'throttle:api'])->scopeBindings()->group(function () {
    Route::get('/wallets',              [WalletController::class, 'index']);
    Route::post('/wallets',             [WalletController::class, 'store']);
    Route::get('/wallets/{wallet}',     [WalletController::class, 'show']);
    Route::delete('/wallets/{wallet}',  [WalletController::class, 'destroy']);
    Route::post('/wallets/{wallet}/sync',[WalletController::class, 'sync']);
    Route::get('/portfolio',            [PortfolioController::class, 'show']);
});
```

**Why not a global scope.** `booted() { static::addGlobalScope('user', …) }` binds the model to the *authenticated* user — a concept that does not exist inside a Horizon worker. `ARCHITECTURE.md:362-396` has `SyncWalletJob` and `SyncAllWalletsJob` iterating **all** users' wallets. Those jobs would need `withoutGlobalScopes()`, and a scope that must be explicitly removed to do its ordinary job is a scope that will be forgotten in one place where it is load-bearing. Scoped binding plus a policy keeps the rule visible at the route, where it is reviewable, and leaves jobs unencumbered.

**The per-object check.** The bound model is authorised through a policy on every action, not just resolved by primary key:

```php
$this->authorize('view', $wallet);   // and update / delete / sync
```

`ARCHITECTURE.md:60` already plans `app/Http/Middleware/EnsureWalletOwnership.php` — use it as a belt to the policy's braces, but the policy is the control.

**Every user-scoped read, with its mechanism:**

| Endpoint | Mechanism |
|---|---|
| `GET /wallets` | `Wallet::where('user_id', $request->user()->id)` — the `user_id` predicate is in the query, not a post-filter |
| `POST /wallets` | `user_id` is set from `$request->user()->id` only; **never** read from the request body |
| `DELETE /wallets/{id}` | scoped binding + `authorize('delete', …)` |
| `POST /wallets/{id}/sync` | scoped binding + `authorize('update', …)` |
| `GET /portfolio` | `PortfolioCalculator::calculateUserPortfolio($request->user()->id)` (`ARCHITECTURE.md:372` already takes the user id — enforce that the argument comes from the token, never from input) |
| `GET /balances` (nested) | reached only through an authorised parent wallet; never a top-level route with a `wallet_id` parameter |

**Failure response for a wallet that is not the caller's: `404 NOT_FOUND`, not `403 FORBIDDEN`.**

Returning 403 answers the attacker's question — "does this ID exist?" — and confirms both the existence of another user's wallet and that your ID space is dense enough to be worth walking. Returning 404 makes "not yours" and "not real" indistinguishable, so enumeration learns nothing. This is the standard decision and it costs the frontend nothing: `WalletsPage.tsx:110-119` only invalidates its query on any 2xx and toasts the error message on any failure.

**Binding miss and ownership miss must produce the identical 404 body.** No `details.resource` value that distinguishes them, no timing gap worth measuring.

### Wallet ID: **UUID**

- **The house decision is already UUID.** `ARCHITECTURE.md:74` (`users.id UUID`) and `ARCHITECTURE.md:146` (`wallets.id UUID`). Matching it costs nothing, and the `users.id UUID` → `wallets.user_id UUID REFERENCES` relationship (`ARCHITECTURE.md:147`) depends on it.
- **An enumerable ID makes IDOR cheaper to attempt.** With sequential integers, one valid token plus 60 requests/min walks 3,600 candidate wallets per hour for free, and the only thing resisting is the ownership check. A UUID makes the search space 2¹²² — enumeration is not merely discouraged, it is infeasible, so the ownership check never faces a live attack at all.
- **But do not oversell this.** A UUID does **not** prevent IDOR. It raises the cost of a *random* guess; it does nothing against an attacker who already holds another user's wallet UUID (from a shared link, a log, a screenshot). **The ownership check is the control. The UUID is a speed bump that keeps the control from being probed.** If you remember one thing from this section, remember that: a UUID plus a missing ownership check is still an IDOR, and a numeric ID plus a correct ownership check is merely noisy.
- Serialise as a JSON **string** (UUIDs do this naturally) — `WalletsPage.tsx:12` types it `string` and interpolates it into a URL at lines 57 and 61.
- **Optional refinement:** UUIDv7 gives index locality (random v4 keys scatter B-tree inserts). PG16 has no native `uuidv7()`, so it would be generated application-side via `Str::uuid7()`. `ARCHITECTURE.md:74` specifies `gen_random_uuid()` (v4), which is fine — this is a performance nicety, not a security requirement. Do not change it for security reasons.

### Mass assignment

`Wallet` and every other model get an explicit `$fillable` whitelist. `user_id` is **never** fillable — it is assigned from the authenticated user after `create()`. `AGENTS.md:4` lists mass assignment as a required check.

## A.9 Rate limits

### Named limiters (defined in `AppServiceProvider::boot()`)

| Limiter | Limit | Key | Applies to |
|---|---|---|---|
| `api` | 60/min | `user:{id}`, else `ip` | every authenticated route |
| `guest` | 10/min | IP | unauthenticated non-auth routes |
| `auth-strict` | 3/min | `sha256(email)\|ip` **and** a second 20/min by IP | `login`, `register` |
| `magic-link` | 3/min + **5/hour by email** | `sha256(email)\|ip`, and `email` alone | `magic-link` |
| `magic-verify` | 10/min | IP | `verify-magic-link` |
| `wallet-write` | 10/min | user | `POST /wallets` |
| `wallet-delete` | 20/min | user | `DELETE /wallets/{id}` |
| `wallet-sync` | 5/min | user | `POST /wallets/{id}/sync` |
| `portfolio` | 40/min | user | `GET /portfolio` |

### Route → limiter mapping

| Route | Limiters |
|---|---|
| `POST /auth/login` | `auth-strict` |
| `POST /auth/register` | `auth-strict` |
| `POST /auth/magic-link` | `magic-link` |
| `GET /auth/verify-magic-link` | `magic-verify` |
| `POST /auth/logout` | `api` |
| `GET /auth/me` | `api` |
| `GET /chains` | `guest` |
| `GET /wallets`, `DELETE /wallets/{id}` | `api` + `wallet-delete` |
| `POST /wallets` | `api` + `wallet-write` |
| `POST /wallets/{id}/sync` | `api` + `wallet-sync` |
| `GET /portfolio` | `api` + `portfolio` |
| budget / alerts / settings | `api` |
| `GET /health` | none — unauthenticated probes must not consume anyone's budget |

**Why `auth-strict` needs two keys.** Keying on `email|ip` alone means an attacker with rotating IPs gets unlimited attempts per account. Keying on IP alone means one bad actor locks out a whole NAT'd office. Both, layered: 3/min per `(email, ip)` stops per-account brute force, 20/min per IP stops spraying many accounts from one host. This is the standard construction and it is the reason the limiter is keyed on **identity** rather than IP alone.

⚠️ **`GET /auth/me` is in the `api` bucket, deliberately not `auth-strict`.** `AuthContext.tsx:46-55` wraps `/auth/me` in `catch { logout() }` — **any** error signs the user out, silently. A 429 there would log people out every time a page load raced a rate limit, and a 500 during a deploy would log out the entire user base. `/auth/me` is one call per page load, so the 3/min auth cap buys nothing here and risks everything. See Finding 9.

### Headroom for the 60s portfolio poll

`DashboardPage.tsx:35` sets `refetchInterval: 60000` — one `GET /portfolio` per minute, per open tab. The manual Refresh button (`DashboardPage.tsx:100`) adds one on demand, and TanStack Query's default `refetchOnWindowFocus: true` adds one per tab switch.

| Scenario | Requests/min | vs `portfolio` 40/min | vs `api` 60/min |
|---|---|---|---|
| 1 tab, idle | 1 | 40× | 60× |
| 1 tab, switching focus | ~3 | 13× | 20× |
| **5 tabs, active switching (worst realistic)** | ~15 | **2.7×** | 4× |
| 10 tabs, pathological | ~30 | 1.3× | 2× |

**The 60/min `api` ceiling is not the binding constraint — the per-route `portfolio` cap is.** 40/min is chosen so the 5-tab worst case keeps ~2.7× headroom. Note that focus refetch, not the poll, is what consumes the budget; the poll itself is 1/min. If headroom proves thin in practice, raise `portfolio` before touching `api`, because `api` is shared across every route.

**`Retry-After` behaviour.** Laravel's `ThrottleRequests` middleware already sets `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`, and `X-RateLimit-Reset` (`ThrottleRequests.php:298-304`); `Retry-After` is emitted **only when the limit is exhausted** and is in **delta-seconds**, while `X-RateLimit-Reset` is a unix timestamp. The contract adds:

- The 429 **body** is the standard envelope with `code: "RATE_LIMIT_EXCEEDED"`, and `details.retry_after` **mirrors the header**. A client that only parses JSON still gets the number.
- `details` also carries `limit` and `window` so the client can show "3 attempts per minute" instead of just "too fast".
- **Laravel's default 429 body is `{"message": "Too Many Attempts."}`** (`ThrottleRequests.php:245`) — no `error` key, so the client sees `undefined` and shows nothing useful. Covered by the A.5 normaliser.
- `X-RateLimit-Reset` must be added to the CORS `exposed_headers` (A.10), or the browser hides it from JS.

**Client behaviour to expect:** TanStack Query retries 3× with exponential backoff by default (no `retry` override at `WalletsPage.tsx:88-130` or `DashboardPage.tsx:32-36`). A retried 429 therefore re-consumes the budget. Not fixable from the server; worth knowing.

## A.10 CORS

**Publish `config/cors.php` and lock the origins down.** The current wildcard is Finding 3.

```php
'paths' => ['api/*'],
'allowed_methods' => ['GET','POST','PATCH','DELETE','OPTIONS'],
'allowed_origins' => ['http://localhost:5173', 'capacitor://localhost', 'https://<prod-domain>'],
'allowed_headers' => ['Authorization','Content-Type','Accept','X-Requested-With'],
'exposed_headers' => ['Retry-After','X-RateLimit-Limit','X-RateLimit-Remaining','X-RateLimit-Reset'],
'supports_credentials' => false,
```

`supports_credentials: false` matches `withCredentials: false` (`api.ts:9`), and must stay false — a credentialed wildcard is the classic CORS mistake.

**Cross-origin is the real deployment shape, not the proxy.** `vite.config.ts:22-27` proxies `/api` → `:8000`, but `api.ts:4` resolves `VITE_API_URL` and falls back to the absolute `http://localhost:8000/api`, and there is no `frontend/react/.env` — so the app calls `:8000` directly from `:5173` and **the proxy never runs**. Every request is cross-origin, and because `api.ts:6-7` sets `Content-Type` on GETs, every request is preflighted. CORS is therefore on the critical path of 100% of traffic, not an edge case. (Verified: preflight returns 204 with `Access-Control-Allow-Headers: authorization,content-type`.) When CORS is tightened, an origin not in the allowlist gets a browser-level failure with **no response body** — the toast shows the axios network string, not `error.message`. That is another reason Finding 4 (the interceptor) is worth its one line.

## A.11 Pagination and caps

**Do not paginate `GET /wallets` now.** `WalletsPage.tsx:41-44` types the response as `WalletData[]` and returns the array directly. Wrapping it in `{items, meta}` breaks the build, the page, and the mobile app that does not exist yet. Retrofitting pagination onto a live endpoint is a breaking change; doing it now, before release, is free — but the constraint says the frontend does not change, so the honest answer is **not now**.

**Cap instead. A cap is not pagination** — it does not change the response shape, so it costs nothing.

| Cap | Value | Failure mode |
|---|---|---|
| Wallets per user | **50** | 422 `WALLET_LIMIT_REACHED` on `POST /wallets` |
| Balances per wallet (in `GET /wallets`) | **25**, `balance_usd` desc | silently truncated |
| Tokens per chain (in `GET /portfolio`) | **50**, `balance_usd` desc | silently truncated |
| Chains per user (distinct) | **7** | inherent to the chain list |

The 25 and 50 caps are invisible to the UI: `WalletsPage.tsx:254` already does `.slice(0, 5)` and `DashboardPage.tsx:89` already does `.slice(0, 10)`. The server stops sending rows nobody renders. Without them, one spam-token-heavy wallet makes `GET /wallets` a multi-megabyte response.

**Why 50 wallets is generous enough:** 7 chains × 7 addresses covers essentially every real user, and `wallets` has a `UNIQUE(user_id, chain_id, address)` constraint (`ARCHITECTURE.md:156`) so duplicates cannot inflate it.

**The forward-compatible escape hatch — adopt it now, it costs one query parameter:**

```
GET /wallets?paginated=1&per_page=25&cursor={opaque}
→ { data: { items: [wallet], meta: { next_cursor, has_more, total } } }
```

Default (parameter absent) keeps the current bare array. This is **additive and opt-in**: the current frontend never sends `paginated`, so it keeps the array and breaks not at all. When the cap is outgrown, the mobile app opts in. **Define the stable sort order now, before anyone paginates:** `ORDER BY created_at ASC, id ASC` — `id` as the tiebreaker makes the cursor total-ordered and prevents a row being skipped or repeated across pages.

**Never paginate** `GET /chains` (seven rows) or `GET /portfolio` (one aggregate object).

## A.12 Idempotency

| Operation | Idempotent? | Contract |
|---|---|---|
| `POST /auth/login` | no (mints a new token each time) | Retrying after a timeout leaves an orphaned live token. Acceptable at 24h TTL; the orphan dies with the session. |
| `POST /auth/register` | **effectively yes** | Duplicate retry hits the `unique` rule → 422. |
| `POST /auth/magic-link` | no | Retrying sends a second email and rotates the token, invalidating the first link the user may have already opened. **Rotate-invalidate is correct** (single-use security) but means a double-click costs the user a round trip. |
| `POST /wallets` | **yes** | `(user_id, chain_id, address_hash)` unique → the retry returns **409 `WALLET_ALREADY_EXISTS`**, not a duplicate row. A lost 201 cannot double-add. |
| `DELETE /wallets/{id}` | **yes** | Second delete → 404. |
| `POST /wallets/{id}/sync` | **yes** | Re-sync recomputes from the chain; no side effects beyond a newer `last_synced_at`. |

**`POST /wallets` is the one endpoint a client will retry**, and the encrypted-address problem (Finding 8) is what makes that guarantee unachievable as currently planned. Fix it with a deterministic hash column:

```
wallets.address       TEXT   -- Crypt::encrypt(), non-deterministic
wallets.address_hash  CHAR(64)  -- hash_hmac('sha256', normalized_address, APP_KEY)
UNIQUE (user_id, chain_id, address_hash)
```

`hash_hmac` keyed on `APP_KEY` rather than a bare `hash`: a bare SHA-256 of a Bitcoin address is trivially reversible by rainbow table, and an attacker with read access to the table plus a leaked `APP_KEY` can confirm every address. The duplicate check then needs no decryption and no table scan.

**No `Idempotency-Key` header is required for the MVP** — the natural keys above cover every retryable case. Reserve it for budget transactions if those ever become financial.

---

# PART B — Contracts for the not-yet-built features

**These three pages make zero API calls.** Verified:

```
$ grep -rn "api\.\(get\|post\|put\|patch\|delete\)" frontend/react/src
  (13 hits — all in AuthContext.tsx, WalletsPage.tsx, DashboardPage.tsx; zero in budget/, alerts/, settings/)
```

`BudgetPage.tsx:6-79` renders hardcoded empty states; `AlertsPage.tsx:69` submits a `toast.success('Alert created (demo)')` stub; `SettingsPage.tsx:24-29` "saves" via `await new Promise(r => setTimeout(r, 1000))` and never reads a field.

So the shapes below are **designed from the UI's implicit field needs, not extracted from existing calls** — flagged at each heading. They are greenfield: I have latitude to design them properly, and no client will break if these change before they are built.

## B.1 Budget (`/budget`)

`BudgetPage.tsx:6` declares exactly three tabs — `transactions`, `categories`, `budgets` — and lines 83-126 need four summary figures: Income, Expenses, Net, and a month label. That is the entire requirement surface.

| Method | Path | Auth | Limit | Req | Success | Errors |
|---|---|---|---|---|---|---|
| GET | `/budget/summary` | yes | `api` | `?month=YYYY-MM` (optional, defaults to current) | 200 | 401; 422 |
| GET | `/budget/transactions` | yes | `api` | `?month=&page=&per_page=&category_id=&type=&sort=` | 200 | 401; 422 |
| POST | `/budget/transactions` | yes | `api` + `budget-write` 30/min | see below | **201** | 401; 422; 429 |
| GET | `/budget/transactions/{id}` | yes | `api` | — | 200 | 401; 404 |
| PATCH | `/budget/transactions/{id}` | yes | `api` + `budget-write` 30/min | partial body | 200 | 401; 404; 422 |
| DELETE | `/budget/transactions/{id}` | yes | `api` + `budget-write` 30/min | — | 204 | 401; 404 |
| GET | `/budget/categories` | yes | `api` | — | 200 | 401 |
| POST | `/budget/categories` | yes | `api` + `budget-write` 30/min | `{name, type, color?}` | **201** | 401; 409; 422 |
| PATCH/DELETE | `/budget/categories/{id}` | yes | `api` + `budget-write` 30/min | — | 200 / 204 | 401; 404; 409 |
| GET | `/budget/limits` | yes | `api` | `?month=YYYY-MM` | 200 | 401; 422 |
| PUT | `/budget/limits/{category_id}` | yes | `api` + `budget-write` 30/min | `{amount, month}` | 200 | 401; 404; 422 |

```json
// GET /budget/summary?month=2026-09
{ "data": {
  "month": "2026-09",
  "income": 5200.00,
  "expenses": 3184.19,
  "net": 2015.81,
  "by_category": [ { "category_id": "…", "name": "Dining", "type": "expense",
                     "spent": 412.55, "limit": 600.00, "pct_used": 68.8 } ],
  "by_type": { "income": 5200.00, "expense": 3184.19 }
} }
```

`income` / `expenses` / `net` are **JSON numbers in USD**, formatted client-side by `formatCurrency` (`BudgetPage.tsx:90,101,112`). `pct_used` is `spent / limit * 100`, `0.0` when `limit` is 0 — never `null`, never `Infinity`.

```json
// POST /budget/transactions
{ "amount": 42.50,          // required, numeric, min 0.01, max 9_999_999_999.99
  "type": "expense",        // required, in:income,expense
  "category_id": "…",       // required uuid, exists + belongs to user
  "description": "Lunch",   // nullable string, max 500
  "transaction_date": "2026-09-27" }   // required, date, not > today, not < 2000-01-01
```

```json
// response
{ "data": { "id": "…", "amount": 42.50, "type": "expense", "category_id": "…",
            "category": { "id": "…", "name": "Dining", "type": "expense", "color": "#FF6B6B" },
            "description": "Lunch", "transaction_date": "2026-09-27",
            "created_at": "2026-09-27T10:00:00Z" } }
```

**Range bounds, from day one.** `AGENTS.md`-adjacent lesson in `SESSION_NOTES.md:64-66` is explicit: `numeric` is not range-bounded, and the pattern is systemic. `amount` gets `numeric|min:0.01|max:9999999999.99` and the column is `NUMERIC(18,2)` (`ARCHITECTURE.md:231`) — read the migration and match it. `transaction_date` is bounded at both ends. `type` is an enum checked against the `CHECK` constraint at `ARCHITECTURE.md:232`.

**`GET /budget/transactions` is the one paginated endpoint in the API** (ARCHITECTURE.md:488 already says "Paginated, filterable"): `{ data: { items, meta: { current_page, per_page, last_page, total } } }`, `per_page` default 25, max 100, stable sort `transaction_date DESC, id DESC`.

**Ownership:** every route is `scopeBindings()` + policy on `transaction`/`category`. A `category_id` from another user is a **404**, never a 422 or a 403 — a 422 would confirm the id exists.

**Two notes for whoever builds the frontend:**
- `AlertsPage.tsx:128-130` hardcodes `dining | transport | shopping`. The category select must be populated from `GET /budget/categories`; until it is, that list is a lie.
- `ARCHITECTURE.md:223` is `UNIQUE(user_id, name, type)` → a duplicate category is **409**, not 422.

## B.2 Alerts (`/alerts`)

`AlertsPage.tsx:7` declares three types — `price`, `portfolio`, `budget` — and the modal (lines 83-139) shows exactly which fields each needs.

| Method | Path | Auth | Limit | Success | Errors |
|---|---|---|---|---|---|
| GET | `/alerts` | yes | `api` | 200 | 401 |
| POST | `/alerts` | yes | `api` + `alert-write` 20/min | **201** | 401; 422; 429 |
| GET | `/alerts/{id}` | yes | `api` | 200 | 401; 404 |
| PATCH | `/alerts/{id}` | yes | `api` + `alert-write` 20/min | 200 | 401; 404; 422 |
| DELETE | `/alerts/{id}` | yes | `api` + `alert-write` 20/min | 204 | 401; 404 |
| POST | `/alerts/{id}/test` | yes | `api` + `alert-test` 5/min | 200 | 401; 404; 429 |

**One endpoint, three shapes, discriminated by `type`** — matching the dropdown at `AlertsPage.tsx:76-80` and the `CHECK` constraint at `ARCHITECTURE.md:259`.

| `type` | Required | Optional |
|---|---|---|
| `price_above` / `price_below` | `target_id` (CoinGecko id, 1-100 chars), `threshold` | — |
| `portfolio_above` / `portfolio_below` | `threshold` | — |
| `budget_exceeded` / `budget_warning` | `target_id` (category UUID), `threshold` (percent, `numeric|min:1|max:100`) | — |
| all | `notification_channels` | `is_active` (default true) |

`threshold`: `numeric|min:0.00000001|max:99999999.99999999`, bounded to the `NUMERIC(18,8)` column (`ARCHITECTURE.md:262`). `notification_channels`: array, `in:email,push`, `max:2`, **at least one** — an alert that can never notify is a silent failure the user will discover by missing a price move. `push` is disabled in the UI (`AlertsPage.tsx:149-150`); accept and store it, but do not deliver.

```json
{ "data": { "id": "…", "type": "price_above", "target_type": "token",
            "target_id": "ethereum", "threshold": 4000.00, "condition": "gte",
            "is_active": true, "notification_channels": ["email"],
            "last_triggered_at": null, "created_at": "2026-09-27T10:00:00Z" } }
```

`ARCHITECTURE.md:261` has `target_id VARCHAR(100)` holding *either* a CoinGecko id *or* a category UUID — **a type smell in the planned schema.** Two different identifier spaces in one string column means the API cannot tell you which it is without `target_type`, and the DB cannot enforce a foreign key on the category branch. If the schema is not yet migrated, split it into `target_coingecko_id` and `target_category_id` with a `CHECK` tying exactly one to `target_type`. That is a `data-engineer` change, flagged here because it determines the request shape.

`POST /alerts/{id}/test` evaluates the alert against the current cached price and returns the result **without sending mail** — the "does this actually work" button, and the cheapest way for a user to trust the feature.

## B.3 Settings (`/settings`)

`SettingsPage.tsx` has five tabs. **Not all of them are server state**, and building an endpoint for the ones that are not would be waste.

| Tab | Server state? | Endpoints |
|---|---|---|
| Profile (name, timezone, currency) | **yes** | `GET /settings/profile`, `PATCH /settings/profile` |
| Security (password, sessions, delete) | **yes** | `POST /settings/password`, `GET /settings/sessions`, `DELETE /settings/sessions/{id}`, `DELETE /settings/account` |
| Notifications (5 toggles) | **yes** | `GET /settings/notifications`, `PATCH /settings/notifications` |
| Appearance (theme, density) | **no** | **none** — `ThemeProvider.tsx:22` already persists to `localStorage`; density has no storage at all |
| Wallets | no | none — links to `/wallets` (`SettingsPage.tsx:240`) |

**Email is deliberately not editable.** `SettingsPage.tsx:97-99` disables the field with "Email cannot be changed." That is the right call — email change without re-verification is an account-takeover primitive — so `PATCH /settings/profile` **rejects** an `email` key outright rather than silently ignoring it, and there is no email-change endpoint.

| Method | Path | Limit | Req | Success |
|---|---|---|---|---|
| GET | `/settings/profile` | `api` | — | 200 `{data:{name,email,timezone,currency,email_verified_at,created_at}}` |
| PATCH | `/settings/profile` | `api` | `{name?, timezone?, currency?}` | 200 |
| POST | `/settings/password` | `auth-strict` 3/min | `{current_password, password, password_confirmation}` | 204 |
| GET | `/settings/sessions` | `api` | — | 200 |
| DELETE | `/settings/sessions/{id}` | `api` | — | 204 |
| PATCH | `/settings/notifications` | `api` | 5 booleans | 200 |
| DELETE | `/settings/account` | `api` | `{password}` | 204 |

`timezone` ∈ the eight values in `SettingsPage.tsx:104-112`; `currency` ∈ the four in `SettingsPage.tsx:117-121`. Validate against those exact enums — they are already the UI's contract, and `ARCHITECTURE.md:79-80` already has the columns.

⚠️ **`currency` is display-only.** Every stored value is USD (`ARCHITECTURE.md:161,166` are `*_usd`; `ARCHITECTURE.md:11` leaves multi-currency an open question). Changing it must **never** alter any `*_usd` value or re-denominate any response. State it in the field description or the first person to build this will convert `total_usd` client-side and double-convert.

`PATCH /settings/profile` accepts a **whitelist** of exactly `name`, `timezone`, `currency`. `email`, `password`, `id`, and `user_id` are rejected with 422 `VALIDATION_ERROR` — not ignored. A silently-ignored field is how mass-assignment bugs survive a code review.

**Security tab, in priority order — security first:**

1. **`POST /settings/password`** must require `current_password` and, on success, **revoke every other token** for that user. A password change that leaves old sessions alive is a reset that does not actually lock anyone out. Passport supports this via `$user->tokens->where('id', '!=', $currentTokenId)->each->revoke()`. Rate-limited at 3/min so it cannot be used to brute a password.
2. **`GET /settings/sessions`** returns each live token's `id`, `name`, `created_at`, `last_used_at`, and `is_current`. **`DELETE /settings/sessions/{id}`** revokes one. The UI already promises this feature at `SettingsPage.tsx:153-159`; "Active Sessions" is also the visible half of the token-revocation requirement at `AGENTS.md:148`. If a session's token id is not the caller's, return 404.
3. **`DELETE /settings/account`** requires `password` in the body — a destructive, irreversible action must never be triggerable by a replayed request or a CSRF-ish confusion. Cascade-delete every dependent row per the `ON DELETE CASCADE` constraints (`ARCHITECTURE.md:147,162,176,188,215,228,244,257`). Revoke all tokens, purge the rate-limit keys, and send a confirmation email **before** deleting (so a mistyped address does not become a dead end).

⚠️ **A "Delete Account" button that silently does nothing is worse than no button.** `SettingsPage.tsx:258` renders one with no handler, next to a "Permanently delete your account and all data" claim (`SettingsPage.tsx:256`). A user who clicks it and sees nothing will believe the data is still there, or worse, believe it is gone. Until `DELETE /settings/account` is live, that button must be disabled with an explanatory label. **This is a security-relevant UX defect, not a cosmetic one**, and it is the strongest argument for building the account-deletion endpoint early even though the page is a placeholder.

**`GET /settings/profile` is redundant with `GET /auth/me`.** Reuse the same `user` resource rather than inventing a second shape, or the two will drift. `SettingsPage.tsx:76-78` already renders from `useAuth().user`, so `GET /settings/profile` exists only as a convenience alias.

---

# PART C — Detail on each Summary finding

Ordered worst-first, matching the table.

## C.1 (Blocker) Auth is not wired

`routes/api.php:9` declares `Route::middleware('auth:sanctum')->get('/user', …)`. `laravel/sanctum` is not in `composer.json` and not in `vendor/laravel/` (verified by listing both). `config/auth.php:40-43` defines one guard, `web`/session. So the guard string resolves to nothing and the request dies before reaching the closure:

```
$ curl -s -i http://127.0.0.1:8000/api/user
HTTP/1.0 500 Internal Server Error
{ "message": "Auth guard [sanctum] is not defined.", "exception": "InvalidArgumentException", … }
```

`User.php:10-13` also lacks `Laravel\Passport\HasApiTokens`, so `$user->createToken()` does not exist either. Passport itself is fully installed and its keys are present (`storage/oauth-private.key`, `storage/oauth-public.key`, personal-access-client migration `2026_09_27_150705_…`).

**Impact:** every route in the spec's auth column is unimplementable today, and the failure mode is a **500**, not a 401 — so the client's logout interceptor never fires and the user sits on a spinner. Fix A.2, steps 1-3.

## C.2 (Critical) `APP_DEBUG=true` leaks internals

`backend/.env:5` sets `APP_DEBUG=true`. Every error response carries `message`, `exception`, `file` (absolute path), `line`, and `trace` — verified for 404, 405, and 500 above. `docker-compose.yml` correctly sets `APP_DEBUG: "false"` for the containerised app, so this is a local-dev-and-any-other-host leak.

Three things are needed, and all three:
1. `APP_DEBUG=false` everywhere except a developer's own machine. `SESSION_NOTES.md:44` already lists this as a do-not.
2. The A.5 normaliser, which replaces 5xx bodies with a static string **regardless of `APP_DEBUG`**, so a forgotten `.env` cannot reopen the hole.
3. Never log decrypted addresses (`AGENTS.md:93`).

## C.3 (Critical) CORS wildcard

`config/cors.php` is absent — `ls config/` returns 11 files, none of them `cors.php`. `HandleCors.php:53` reads `config('cors', [])`, so the CORS service is configured with an empty option set, and the response goes out `Access-Control-Allow-Origin: *` (verified on both the preflight and the actual request). That contradicts `SESSION_NOTES.md:79` and `ARCHITECTURE.md:526`.

On its own it is low-severity — this is a bearer-token API with `withCredentials: false`, so a wildcard origin cannot read another user's data without a token. It is listed as Critical because it is a silent, invisible default that survives into production unless someone actively fixes it, and because with A.10's origin allowlist in place, forgetting one Capacitor origin breaks the mobile app at runtime with a network error that has no response body to display. Publish the config as part of this work.

## C.4 (Critical) No rate limiting

`bootstrap/app.php:14-16` is `->withMiddleware(function (Middleware $middleware) { // })`. Laravel only adds `throttle:{apiLimiter}` to the `api` group when `$apiLimiter` is set (`Middleware.php:496`), and it is never set here. Verified: eight consecutive requests, zero `X-RateLimit-*` headers.

Consequences: unlimited login attempts (credential stuffing), unlimited magic-link requests (inbox flooding), unlimited `POST /wallets` (each one making an outbound RPC call per `AGENTS.md:95` — your own app used as a weapon against third-party RPC providers), unlimited `POST /wallets/{id}/sync`. Implement A.9.

## C.5 (High) Errors do not use the envelope

Verified: 404, 405, 500 all return `{message, exception, file, line, trace}` with no `error` key. The 401 default is `{"message": "Unauthenticated."}` (`AuthenticationException.php:39`) and the 429 default is `{"message": "Too Many Attempts."}` (`ThrottleRequests.php:245`) — also no `error` key.

So today, **all four** of the client's server-body error reads (`LoginPage.tsx:49,66`, `RegisterPage.tsx:48`, `api.ts:29`) can only ever resolve to `undefined`, and every toast shows its hardcoded fallback. This is the single highest-value fix in this document: one `withExceptions()` block converts the entire API's error surface into the contract the frontend was already written against. See A.5.

## C.6 (High) `address_regex` shipped to the browser

Full analysis in A.7. Summary: it is DB-controlled, the browser would execute it, and the frontend never reads it. Remove it. The server keeps the regex as the sole authority on `POST /wallets`; the client gets the hardcoded constants that `ARCHITECTURE.md:447-459` and `ROADMAP.md:114` already plan.

## C.7 (High) `logo_url` is an unvalidated `<img src>`

`DashboardPage.tsx:206-207` and `WalletsPage.tsx:258-259` render `<img src={token.logo_url} />` from a value the API supplies, which comes from `tokens.logo_url VARCHAR(500)` (`ARCHITECTURE.md:124`), populated by the CoinGecko seed (`ARCHITECTURE.md:358`) and overridable via `token_mappings` (`ARCHITECTURE.md:137`).

An `<img src>` cannot execute script, but it does make the browser issue a request to **any** URL the row contains — including `http://169.254.169.254/latest/meta-data/` on a cloud deployment, or an internal hostname, which turns a bad DB row into a browser-side port and path scanner. It also silently leaks the user's IP and page-visit timing to whatever host is named, and it is a tracking pixel vector. `alt=""` means no accessibility benefit either.

**Contract:** `logo_url` is `null` unless it matches `^https://(assets\.coingecko\.com|cdn\.<your-domain>)/…`, enforced **at serialisation** so existing rows are covered without a migration. Anything else → `null`, and the UI's existing symbol-badge fallback takes over (`WalletsPage.tsx:260-265`).

## C.8 (Medium) Encrypted addresses break the unique constraint

`AGENTS.md:92` requires `Crypt::encrypt()` (AES-256) at rest. `ARCHITECTURE.md:156` requires `UNIQUE(user_id, chain_id, address)` on that same column. `Crypt::encrypt()` uses a random IV, so **the same address encrypts to a different ciphertext every time** — the index never sees a duplicate, and a user can add the same wallet 200 times.

That is a data-integrity bug, an unbounded resource-consumption bug (each row triggers RPC syncs on `SyncAllWalletsJob`, `ARCHITECTURE.md:372`), and it silently defeats the 409 that makes `POST /wallets` idempotent (A.12). Fix with the `address_hash` column described in A.12. **This is a `data-engineer` decision** — flagged rather than assumed.

## C.9 (Medium) `/auth/me` failures log the user out

`AuthContext.tsx:46-55`:

```ts
try { … } catch { logout() }
```

No status check, no distinction between 401 and 500 or 429. So a rate limit, a deploy blip, or a dropped connection signs the user out and redirects to login. Handled: `/auth/me` is in the 60/min `api` bucket, never `auth-strict` (A.9). A 401 from an expired token is the *only* intended path to `logout()`.

## C.10 (Medium) Magic-link token in a GET query string

`AuthContext.tsx:107` — `api.get(\`/auth/verify-magic-link?token=${magicToken}\`)`. The token is in the URL, so it enters browser history, server access logs, and any `Referer` header on a subsequent navigation. The contract keeps this exact path, because the frontend is built. Mitigations that cost nothing:

- Single-use, 15-minute TTL, `used_at` stamped on redemption (`ARCHITECTURE.md:97-98`).
- `Referrer-Policy: no-referrer` on the response — one header, and it closes the largest leak path.
- Never log the query string for this route.
- 10/min per IP limits token guessing.

⚠️ **There is also no landing page.** `verifyMagicLink` is defined at `AuthContext.tsx:106-114` and **never called by any component** — `Routes.tsx:45-47` has `/verify-email`, `/forgot-password`, and `/reset-password` as literal `<div>` placeholders. The magic-link flow the brief specifies has no UI to land in. Contract is ready (A.6); the page is not. Separately, a token in a GET URL plus a browser *back* button can re-trigger redemption — single-use is what makes that safe.

## C.11 (Medium) Horizon and Swagger are open

`GET /horizon` → 200. `GET /api/documentation` → 200 (both verified, unauthenticated). Horizon exposes queue contents, failed jobs, and their full stack traces; it has no `viewHorizon` gate because `AppServiceProvider::boot()` is empty (`AppServiceProvider.php:33-36`). Neither is in the frontend's needs. Gate both behind an ability check restricted to an admin email, or bind them to a separate port that is not published (`docker-compose.yml` publishes `80:80` for nginx, and `9000:9000` for the app).

## C.12 (Low) `/health` is off-contract

`HealthController.php:20-24` returns `{status, checks, timestamp}` with no `data` wrapper, and lines 33 and 43 interpolate `$e->getMessage()` — so the response contains `Connection refused [tcp://127.0.0.1:6379]`, disclosing internal host and port. It is not a frontend endpoint (nothing calls it). Recommend: keep it unwrapped as an ops convention, drop the raw exception messages for generic per-check text, and keep the full detail in the log. If consistency with the `{data}` envelope matters more, wrap it — but never leak the message.

## C.13 (Info) The Vite proxy is dead config

`vite.config.ts:22-27` proxies `/api` → `http://localhost:8000`, but `api.ts:4` uses `VITE_API_URL || 'http://localhost:8000/api'` and there is no `frontend/react/.env` (`ls -a` confirms). `backend/.env` sets `VITE_API_URL`, but Vite only reads env from the **frontend** root, so it is inert. The app therefore calls `:8000` absolutely, cross-origin, and the proxy never runs. Not a bug today — it works, because CORS is a wildcard (C.3) — but it means **CORS is load-bearing for 100% of traffic**, and the moment CORS is tightened, a missing origin is an immediate hard failure. Fix the CORS allowlist before anything else touches deployment.

---

# PART D — Handoff

## D.1 Where each rule lives

| Rule | File |
|---|---|
| Error envelope, 422 mapping, `shouldRenderJsonWhen` | `bootstrap/app.php` → `withExceptions()` |
| Auth guard | `config/auth.php` → `'api' => passport`; `User` → `HasApiTokens` |
| Passport TTLs | `AppServiceProvider::register()` — **already correct**, `AppServiceProvider.php:19-27` |
| Rate limiter definitions | `AppServiceProvider::boot()` |
| Scoped binding + route table | `routes/api.php` |
| Ownership | `App\Policies\WalletPolicy` + `app/Http/Middleware/EnsureWalletOwnership.php` (planned at `ARCHITECTURE.md:60`) |
| Address normalisation + validation | `app/Domain/Wallet/Services/AddressValidator` |
| Duplicate detection | `wallets.address_hash` (C.8 — needs a `data-engineer`) |
| `logo_url` allowlist | the `TokenBalance` API Resource |
| CORS | publish `config/cors.php` |

## D.2 Test matrix — every case is a claim in this document

The project's own lesson applies: `AGENTS.md:148` calls for mutation testing on auth, encryption, and token revocation. A test that cannot fail proves nothing.

**Envelope:** one test per HTTP status — 400, 401, 403, 404, 405, 409, 422, 429, 500, 503 — asserting `success === false`, `error.code` matches the A.4 table, and `error.message` is a non-empty string. **Assert that no response body anywhere contains `exception`, `file`, `line`, or `trace`**, with `APP_DEBUG=true` deliberately set in the test env — the normaliser must hold even then.

**IDOR — the tests that matter:**
1. User A creates a wallet; user B `GET`/`DELETE`/`POST .../sync` it → **404**, and the body is byte-identical to a random non-existent UUID's 404. Assert equality, not just the status.
2. `GET /portfolio` for user B never contains user A's address, in any nesting, at any depth.
3. `POST /wallets` with `user_id` in the body is ignored, not honoured.
4. `GET /budget/transactions/{id}` and `/alerts/{id}` for another user → 404.
5. **Mutation test:** delete the policy check from `destroy` and confirm a test goes red. A passing test with no policy is a vacuous test.

**Rate limits:** burst each limiter and assert 429 **and** that the body is the envelope **and** that `Retry-After` and `details.retry_after` agree. Assert that exceeding `/auth/me`'s limit does not log a user out (a 429 there must not be a `logout()`).

**Auth:** login with a wrong password and a non-existent email return **byte-identical** 401 bodies. Register-then-magic-link, double-redeem the magic link, assert the second fails. Change a password, assert every other token is revoked.

**Data shapes:** assert `typeof total_usd === 'number'`, `typeof change_24h_pct === 'number'` and non-null, `chains` is a non-null object, `Array.isArray(response.data.data)` for `GET /wallets` and `GET /chains`, and `typeof wallet.id === 'string'`. These are the assertions that catch the Laravel-string-cast trap in A.6.

**`logo_url`:** a row with `logo_url = "http://169.254.169.254/latest/meta-data/"` must serialise as `null`.

## D.3 Please challenge these

I am asking for review, not sign-off — the project's own guidance says reviewer output should be treated as a triage list, not clearance.

- **`@security-expert`** — the IDOR design (A.8), the `address_regex` removal (A.7), `logo_url` (C.7), the encryption/unique-constraint collision (C.8), and the magic-link flow (C.10). Specifically: is 404-on-not-yours correct for every route, and is there an ownership path I missed? Note the global-scope-versus-policy argument in A.8 rests on the job design at `ARCHITECTURE.md:362-396` — if that is changing, revisit.
- **`@data-engineer`** — C.8's `address_hash` column, and the `target_id VARCHAR(100)` type smell in `alerts` (B.2) that decides the alerts request shape.
- **`@senior-dev`** — the inline-vs-queued `POST /wallets/{id}/sync` decision (A.6). I chose inline to serve a frontend that cannot be changed; if the queue design wins, the frontend needs a poll, and that is a real cost I would rather surface than bury.

## D.4 Open questions for the owner

1. **`error.message` toasts (C.1 / Read 3).** One line at `api.ts:42` makes wallet errors show the server's message. Optional, zero contract impact. Ship it or accept the generic toast?
2. **Register-time email enumeration (A.6).** I recommend accepting the leak behind the 3/min cap. Overrule me if the user base is sensitive.
3. **`currency` is display-only (B.3).** Confirm before anyone builds a client-side conversion on top of `*_usd`.
4. **Delete Account (B.3).** `SettingsPage.tsx:258` currently does nothing. Disable it with a label, or pull the endpoint forward ahead of the rest of `/settings`?
5. **`SESSION_NOTES.md:77`'s refresh tokens** are not implementable without a frontend change. Amend the note, or schedule one?
