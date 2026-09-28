# Session Overview — Multi-Chain Crypto Portfolio Tracker

## Project Scope

Built a **Laravel 11 + React** application that tracks cryptocurrency holdings across **11 blockchains** using only public RPC endpoints and APIs. The backend syncs on-chain balances, prices them via CoinGecko, and exposes a REST API consumed by a React dashboard.

---

## Architecture

```
React Dashboard ──► Laravel API ──► 8 Chain Services ──► 11 Blockchains
                        │              │
                        │              └─► CoinGecko (prices)
                        │              └─► Blockscout (ERC-20 discovery)
                        │
                        └─► Passport (JWT auth) + Scheduler (every 5 min)
```

**Backend:** Laravel 11, SQLite (dev), Passport JWT
**Frontend:** React, TanStack Query
**Scheduler:** `wallets:sync` + `prices:refresh` every 5 minutes

---

## Chains Implemented (11)

| # | Chain | ID | Address Format | Service | Data Source |
|---|---|---|---|---|---|
| 1 | Ethereum | `ethereum` | `evm` | `EvmRpcService` | Public RPC + Blockscout |
| 2 | BNB Smart Chain | `bnb` | `evm` | `EvmRpcService` | Public RPC |
| 3 | Base | `base` | `evm` | `EvmRpcService` | Public RPC + Blockscout |
| 4 | Hyperliquid | `hyperliquid` | `evm` | `EvmRpcService` | HyperEVM RPC |
| 5 | Solana | `solana` | `base58` | `SolanaRpcService` | Solana JSON-RPC |
| 6 | Bitcoin | `bitcoin` | `bech32` | `BitcoinRpcService` | Blockstream REST |
| 7 | XRP | `xrp` | `xrp` | `XrpRpcService` | XRPL JSON-RPC |
| 8 | Sui | `sui` | `hex` | `SuiRpcService` | GraphQL |
| 9 | Injective | `injective` | `bech32` | `InjectiveRpcService` | Cosmos LCD REST |
| 10 | Bittensor | `bittensor` | `base58` | `TaostatsService` | Taostats REST (API key) |
| 11 | Cardano | `cardano` | `bech32` | `KoiosRpcService` | Koios REST |

---

## Services Built (10)

| Service | Purpose |
|---|---|
| `EvmRpcService` | JSON-RPC for ETH/BNB/Base/Hyperliquid |
| `SolanaRpcService` | Solana JSON-RPC + SPL token discovery |
| `BitcoinRpcService` | Blockstream REST (funded − spent) |
| `XrpRpcService` | XRPL `account_info` |
| `SuiRpcService` | GraphQL `address.balance` |
| `InjectiveRpcService` | Cosmos `/bank/v1beta1/balances` |
| `TaostatsService` | Bittensor TAO via REST + API key |
| `KoiosRpcService` | Cardano ADA + native assets (UTXO sum) |
| `CoinGeckoService` | Price refresh + contract-address lookup |
| `BlockscoutService` | ERC-20 auto-discovery + spam detection |
| `AddressHasher` | HMAC-SHA256 fingerprints per chain |

---

## Database Schema (8 tables)

| Table | Purpose |
|---|---|
| `chains` | 11 chains, RPC URLs, address regex, native token ref |
| `tokens` | ~25 seeded + auto-discovered tokens, `coingecko_id`, `contract_address` |
| `token_mappings` | Manual CoinGecko ID overrides |
| `wallets` | Encrypted address + HMAC fingerprint (UUID PK) |
| `balances` | One row per (wallet, token), `is_hidden` flag |
| `categories`, `transactions`, `budgets` | For the budget-tracker side |

---

## Security Design

- **Wallet addresses encrypted** via `Crypt::encryptString()` using `WALLET_ADDRESS_ENCRYPTION_KEY` (separate from `APP_KEY`)
- **HMAC fingerprints** via `hash_hmac('sha256', "<chain>|<normalized>", WALLET_ADDRESS_HMAC_KEY)` — deterministic, chain-scoped, enables duplicate detection without decrypting
- **Shape-based normalization** in `AddressHasher` — handles Bitcoin's bech32/base58 trap (P2SH is case-sensitive, bc1 is not)
- **Never leaks** `address_encrypted` or `address_hmac` in API responses

---

## Commands

```bash
php artisan wallets:sync           # fetch on-chain balances
php artisan wallets:sync --wallet=X # single wallet
php artisan prices:refresh          # CoinGecko price refresh
```

Both run every 5 minutes via `php artisan schedule:work`.

---

## API Endpoints

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me

GET    /api/portfolio                      # aggregated dashboard
GET    /api/wallets                        # list user's wallets
POST   /api/wallets                        # add wallet
DELETE /api/wallets/{id}                   # remove wallet
POST   /api/wallets/{id}/sync              # trigger on-demand sync
PATCH  /api/balances/{id}/hide             # toggle hide/show
```

---

## Key Implementation Details

### EVM Auto-Discovery
- Uses Blockscout's `/api/v2/addresses/{address}/tokens?type=ERC-20`
- Ethereum: `https://eth.blockscout.com`
- Base: `https://base.blockscout.com`
- BNB: no public instance → native + seeded only

### Spam Filtering
- `reputation !== 'ok'` → hidden
- No `coingecko_id` after lookup → hidden
- Symbol collisions (`ERC20`, `TOKEN`) disambiguated by appending contract prefix

### Cardano Native Assets
- NIGHT uses `policy_id` (28 bytes hex) as `contract_address`
- Koios returns assets inside `utxo_set[].asset_list`, so balances are **summed across UTXOs**
- NIGHT policy: `0691b2fecca1ac4f53cb6dfb00b7013e561d1f34403b957cbb5af1fa`

### Dispatch Logic
- `bech32` format is shared by Bitcoin, Injective, Cardano → dispatch on `chain_id` first for these
- `base58` is shared by Solana and Bittensor → same
- `syncOne()` uses a `$specialChains` array for these exceptions

### NIGHT (cNIGHT) Notes
- cNIGHT is the Cardano native-asset form of Midnight's token
- 6 decimals
- Glacier Drop distribution is **incremental** — balance grows as more claims clear
- Balance appears in `utxo_set[].asset_list` under the policy ID above

---

## Files Reference

### Services (`app/Services/`)
- `EvmRpcService.php`
- `SolanaRpcService.php`
- `BitcoinRpcService.php`
- `XrpRpcService.php`
- `SuiRpcService.php`
- `InjectiveRpcService.php`
- `TaostatsService.php`
- `KoiosRpcService.php`
- `CoinGeckoService.php`
- `BlockscoutService.php`
- `AddressHasher.php`

### Commands (`app/Console/Commands/`)
- `SyncWalletBalances.php` — main sync orchestrator
- `RefreshTokenPrices.php` — price refresh

### Controllers (`app/Http/Controllers/Api/`)
- `AuthController.php`
- `PortfolioController.php`
- `WalletController.php`
- `BalanceController.php`

### Models (`app/Models/`)
- `Chain.php`, `Token.php`, `TokenMapping.php`, `Wallet.php`, `Balance.php`, `User.php`
- `Concerns/HasVersion7Uuids.php`

### Config
- `config/wallet.php` (encryption + HMAC keys)
- `config/blockscout.php` (Blockscout URLs)
- `config/services.php` (Taostats API key)

### Seeders
- `ChainSeeder.php` (11 chains)
- `TokenSeeder.php` (~25 native + ERC-20 + SPL + Cardano assets)

### Routes
- `routes/api.php` — all API routes
- `routes/console.php` — scheduler

---

## Final Portfolio Snapshot

```
Total: $13,020.51
  hyperliquid  $9,613.18  (1 token)   HYPE
  base         $1,500.88  (3 tokens)  ETH + LINK + MORPHO
  injective    $735.07    (1 token)   INJ
  bittensor    $601.23    (1 token)   TAO
  xrp          $465.70    (1 token)   XRP
  ethereum     $74.64     (4 tokens)  ETH + FET + METIS + USDC
  cardano      $29.19     (2 tokens)  ADA + NIGHT
  solana       $0.55      (2 tokens)  SOL + USDC
  sui          $0.04      (1 token)   SUI
  bnb          $0.03      (2 tokens)  BNB + USDT
```

---

## Outstanding Items / Known Limitations

1. **Solana `.env` variable name mismatch** — seeder reads `SOLANA_RPC_URL` (singular), `.env` has `SOLANA_RPC_URLS` (plural). Fallback works but the env var is unused.
2. **`change_24h` and `change_24h_pct` return 0** — needs a `price_usd_24h_ago` column + CoinGecko's `price_change_percentage_24h`.
3. **Frontend chain icons** — `CHAIN_ICONS` in `WalletsPage.tsx` needs entries for `hyperliquid`, `injective`, `bittensor`, `cardano`.
4. **Hide/unhide UI** — endpoint exists (`PATCH /api/balances/{id}/hide`); no frontend button yet.
5. **BNB auto-discovery** — no public Blockscout instance; native + seeded tokens only.
6. **`USER DEPRECATED` warnings** — from `brick/math` when floats are cast to decimals; harmless.
7. **Third-party dependencies for INJ/Bittensor** — Injective uses public Koios LCD, Bittensor uses Taostats with API key. Both could be replaced with direct RPC (Substrate/XRPL-style) later if desired.

---

## Environment Variables

```env
# Wallet security
WALLET_ADDRESS_ENCRYPTION_KEY=base64:...
WALLET_ADDRESS_HMAC_KEY=base64:...

# Passport
APP_KEY=base64:...

# Chain RPC overrides (optional)
SOLANA_RPC_URLS=https://api.mainnet-beta.solana.com,https://solana-rpc.publicnode.com
SUI_RPC_URL=https://fullnode.mainnet.sui.io:443

# Third-party APIs
TAOSTATS_API_KEY=<key from taostats.io/pro>
COINGECKO_API_KEY=            # optional, for higher rate limits
```

---

## Tech Stack Summary

- **Backend:** Laravel 11, PHP 8.2+, SQLite (dev), Passport 13
- **HTTP:** Laravel `Http` facade (Guzzle)
- **Crypto:** OpenSSL (via `Crypt`), HMAC-SHA256, bcmath
- **Scheduling:** Laravel Scheduler (`schedule:work`)
- **Frontend:** React, TanStack Query, Tailwind
- **Auth:** Passport JWT (Bearer tokens)

---

## Testing / Verification Commands

```bash
# Verify chain registration
php artisan tinker --execute="App\Models\Chain::all()->pluck('name', 'id')"

# Check balances state
php artisan tinker --execute="App\Models\Balance::with('token')->where('is_hidden', false)->get()"

# Manually trigger full sync
php artisan wallets:sync

# Manually trigger prices
php artisan prices:refresh

# Portfolio endpoint
curl -s http://localhost:8000/api/portfolio \
  -H "Accept: application/json" \
  -H "Authorization: Bearer $TOKEN"
```

---

## Session Highlights

- Started from a working React + Laravel auth skeleton with Passport
- Added 4 EVM chains (ETH, BNB, Base, Hyperliquid) via shared `EvmRpcService`
- Added 7 non-EVM chains with dedicated adapters
- Solved the Bitcoin bech32/base58 HMAC collision
- Solved the Cardano UTXO-native-asset summation
- Built auto-discovery with spam filtering via Blockscout + CoinGecko
- Achieved real-time background sync every 5 minutes across all 11 chains

**Final state:** 11 chains live, ~$13k portfolio tracked, 0 broken endpoints, scheduler running.
