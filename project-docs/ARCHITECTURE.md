# Crypto Budget Tracker - Technical Architecture

## Stack
- **Backend**: Laravel 11 (API only), PHP 8.3, PostgreSQL 16, Redis 7
- **Frontend**: React 18 + TypeScript, Vite, TanStack Query, Zustand, Tailwind CSS
- **Queue**: Laravel Horizon + Redis
- **Scheduler**: Laravel Scheduler (cron)
- **Deployment**: Docker Compose on VPS (self-hosted)

---

## 1. Laravel Project Structure (Domain-Driven)

```
app/
├── Domain/
│   ├── Auth/
│   │   ├── Actions/           # Register, Login, MagicLink, VerifyEmail
│   │   ├── Events/            # Registered, Login, MagicLinkSent
│   │   ├── Models/            # User, PersonalAccessToken
│   │   └── Requests/
│   ├── Wallet/
│   │   ├── Adapters/          # ChainAdapterInterface + implementations
│   │   │   ├── EthereumAdapter.php
│   │   │   ├── BnbChainAdapter.php
│   │   │   ├── BaseAdapter.php
│   │   │   ├── SolanaAdapter.php
│   │   │   ├── BitcoinAdapter.php
│   │   │   ├── XrpAdapter.php
│   │   │   └── SuiAdapter.php
│   │   ├── Actions/           # AddWallet, RemoveWallet, SyncWallet, ValidateAddress
│   │   ├── Events/            # WalletAdded, WalletSynced, SyncFailed
│   │   ├── Models/            # Wallet, Chain, Token, TokenMapping
│   │   ├── Jobs/              # SyncWalletJob, SyncAllWalletsJob
│   │   └── Services/          # WalletSyncService, AddressValidator
│   ├── Portfolio/
│   │   ├── Actions/           # GetPortfolio, GetHistory, GetSnapshot
│   │   ├── Models/            # Balance, BalanceSnapshot, PortfolioSnapshot
│   │   ├── Jobs/              # CreateDailySnapshotJob
│   │   └── Services/          # PortfolioCalculator, ValuationService
│   ├── Price/
│   │   ├── Actions/           # GetPrices, SyncPrices
│   │   ├── Models/            # Price
│   │   ├── Jobs/              # SyncPricesJob
│   │   └── Services/          # CoinGeckoClient, PriceCache, TokenMapper
│   ├── Budget/
│   │   ├── Actions/           # CRUD for transactions, categories, budgets
│   │   ├── Models/            # Transaction, Category, Budget, BudgetLimit
│   │   ├── Events/            # TransactionCreated, BudgetExceeded
│   │   └── Services/          # BudgetCalculator, ReportGenerator
│   └── Alert/
│       ├── Actions/           # CRUD alerts, CheckAlerts
│       ├── Models/            # Alert (price, budget, portfolio)
│       ├── Jobs/              # CheckAlertsJob
│       └── Services/          # AlertEvaluator, NotificationService
├── Http/
│   ├── Controllers/Api/       # Thin controllers calling Actions
│   ├── Requests/              # Form requests
│   ├── Resources/             # API Resources (transformers)
│   └── Middleware/            # RateLimit, EnsureWalletOwnership
├── Console/
│   └── Commands/              # Artisan commands for maintenance
└── Providers/
    └── DomainServiceProvider.php  # Binds interfaces to implementations
```

---

## 2. Database Schema (PostgreSQL)

```sql
-- Users & Auth
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    email_verified_at TIMESTAMP,
    password VARCHAR(255),  -- nullable for magic-link-only users
    name VARCHAR(255),
    timezone VARCHAR(50) DEFAULT 'UTC',
    currency VARCHAR(3) DEFAULT 'USD',
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE password_reset_tokens (
    email VARCHAR(255) PRIMARY KEY,
    token VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Magic links
CREATE TABLE magic_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    token VARCHAR(255) UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Chains (reference data)
CREATE TABLE chains (
    id VARCHAR(20) PRIMARY KEY,  -- 'ethereum', 'bnb', 'base', 'solana', 'bitcoin', 'xrp', 'sui'
    name VARCHAR(50) NOT NULL,
    symbol VARCHAR(10) NOT NULL,
    rpc_urls TEXT[] NOT NULL,  -- array of failover endpoints
    explorer_url VARCHAR(255),
    native_token_id VARCHAR(50),  -- CoinGecko ID for native token
    address_regex VARCHAR(255) NOT NULL,  -- validation regex
    decimals INT DEFAULT 18,
    is_active BOOLEAN DEFAULT true,
    sort_order INT DEFAULT 0
);

-- Tokens (per chain)
CREATE TABLE tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chain_id VARCHAR(20) REFERENCES chains(id),
    contract_address VARCHAR(255),  -- NULL for native token
    symbol VARCHAR(20) NOT NULL,
    name VARCHAR(100),
    decimals INT DEFAULT 18,
    logo_url VARCHAR(500),
    coingecko_id VARCHAR(100),  -- direct mapping if known
    is_verified BOOLEAN DEFAULT false,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(chain_id, contract_address)
);

-- Token mappings (chain + contract -> CoinGecko ID)
CREATE TABLE token_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chain_id VARCHAR(20) REFERENCES chains(id),
    contract_address VARCHAR(255) NOT NULL,
    coingecko_id VARCHAR(100) NOT NULL,
    source VARCHAR(50),  -- 'coingecko', 'manual', 'community'
    confidence DECIMAL(3,2) DEFAULT 1.0,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(chain_id, contract_address)
);

-- User wallets
CREATE TABLE wallets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    chain_id VARCHAR(20) REFERENCES chains(id),
    address VARCHAR(255) NOT NULL,
    label VARCHAR(100),
    is_active BOOLEAN DEFAULT true,
    last_synced_at TIMESTAMP,
    sync_error TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, chain_id, address)
);

-- Current balances (denormalized for fast portfolio reads)
CREATE TABLE balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES wallets(id) ON DELETE CASCADE,
    token_id UUID REFERENCES tokens(id),
    amount NUMERIC(78, 0) NOT NULL DEFAULT 0,  -- raw amount (wei, lamports, satoshis)
    amount_usd NUMERIC(18, 2) DEFAULT 0,
    price_usd NUMERIC(18, 8),
    fetched_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(wallet_id, token_id)
);

-- Historical balance snapshots (daily)
CREATE TABLE balance_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id UUID REFERENCES wallets(id) ON DELETE CASCADE,
    token_id UUID REFERENCES tokens(id),
    amount NUMERIC(78, 0) NOT NULL,
    amount_usd NUMERIC(18, 2),
    price_usd NUMERIC(18, 8),
    snapshot_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(wallet_id, token_id, snapshot_date)
);

-- Portfolio snapshots (aggregated per user per day)
CREATE TABLE portfolio_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    total_usd NUMERIC(18, 2) NOT NULL,
    chain_breakdown JSONB NOT NULL,  -- { "ethereum": 1234.56, "solana": 789.01 }
    token_breakdown JSONB NOT NULL,  -- top 20 tokens by value
    snapshot_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, snapshot_date)
);

-- Cached prices
CREATE TABLE prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    coingecko_id VARCHAR(100) NOT NULL,
    symbol VARCHAR(20),
    price_usd NUMERIC(18, 8) NOT NULL,
    market_cap BIGINT,
    volume_24h BIGINT,
    change_24h NUMERIC(10, 4),
    fetched_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(coingecko_id, fetched_at)
);

-- Budget: Categories
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
    color VARCHAR(7),  -- hex color
    icon VARCHAR(50),
    is_system BOOLEAN DEFAULT false,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, name, type)
);

-- Budget: Transactions
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    amount NUMERIC(18, 2) NOT NULL,
    type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
    description TEXT,
    transaction_date DATE NOT NULL,
    is_recurring BOOLEAN DEFAULT false,
    recurring_rule JSONB,  -- rrule string or custom JSON
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Budget: Monthly budgets
CREATE TABLE budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
    amount NUMERIC(18, 2) NOT NULL,
    month DATE NOT NULL,  -- first day of month
    period VARCHAR(20) DEFAULT 'monthly',  -- monthly, quarterly, yearly
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, category_id, month)
);

-- Alerts
CREATE TABLE alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(30) NOT NULL CHECK (type IN ('price_above', 'price_below', 'portfolio_above', 'portfolio_below', 'budget_exceeded', 'budget_warning')),
    target_type VARCHAR(20),  -- 'token', 'portfolio', 'category'
    target_id VARCHAR(100),   -- coingecko_id, 'portfolio', or category_id
    threshold NUMERIC(18, 8) NOT NULL,
    condition VARCHAR(20) DEFAULT 'gte',  -- gte, lte, gt, lt
    is_active BOOLEAN DEFAULT true,
    last_triggered_at TIMESTAMP,
    notification_channels JSONB DEFAULT '["email"]',  -- email, push, webhook
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Alert notifications log
CREATE TABLE alert_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    alert_id UUID REFERENCES alerts(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    channel VARCHAR(20) NOT NULL,
    payload JSONB NOT NULL,
    sent_at TIMESTAMP DEFAULT NOW(),
    status VARCHAR(20) DEFAULT 'sent'  -- sent, failed
);

-- Indexes
CREATE INDEX idx_balances_wallet ON balances(wallet_id);
CREATE INDEX idx_balances_fetched ON balances(fetched_at);
CREATE INDEX idx_snapshots_wallet_date ON balance_snapshots(wallet_id, snapshot_date);
CREATE INDEX idx_portfolio_user_date ON portfolio_snapshots(user_id, snapshot_date);
CREATE INDEX idx_prices_coingecko_fetched ON prices(coingecko_id, fetched_at DESC);
CREATE INDEX idx_transactions_user_date ON transactions(user_id, transaction_date);
CREATE INDEX idx_alerts_user_active ON alerts(user_id, is_active);
```

---

## 3. Chain Adapter Pattern

```php
// app/Domain/Wallet/Adapters/ChainAdapterInterface.php
interface ChainAdapterInterface
{
    public function getChainId(): string;
    
    public function getBalances(string $address): array;  // returns [TokenBalance, ...]
    
    public function getNativeBalance(string $address): string;  // raw amount
    
    public function getTokenBalances(string $address, array $contractAddresses): array;
    
    public function validateAddress(string $address): bool;
    
    public function getTokenInfo(string $contractAddress): ?TokenInfo;
}

// TokenBalance DTO
class TokenBalance
{
    public function __construct(
        public string $contractAddress,  // null for native
        public string $symbol,
        public string $name,
        public int $decimals,
        public string $rawAmount,  // wei, lamports, satoshis
        public ?string $logoUrl = null
    ) {}
}
```

### Implementation Notes per Chain

| Chain | RPC Method | Token Standard | Notes |
|-------|------------|----------------|-------|
| Ethereum | `eth_call` (ERC-20 balanceOf) | ERC-20 | Use multicall for batch |
| BNB Chain | Same as Ethereum | BEP-20 | Same RPC pattern |
| Base | Same as Ethereum | ERC-20 | Same RPC pattern |
| Solana | `getTokenAccountsByOwner` | SPL | Use Helius/QuickNode for token metadata |
| Bitcoin | Blockstream.info `/address/{addr}/utxo` | Native only | Sum UTXOs, convert satoshis |
| XRP | `account_lines` + `account_info` | Native + issued | Native only for MVP |
| Sui | `suix_getAllBalances` | Coin | Coin type = package::module::Type |

---

## 4. CoinGecko Integration

```php
// app/Domain/Price/Services/CoinGeckoClient.php
class CoinGeckoClient
{
    public function getPrices(array $ids, string $vsCurrency = 'usd'): array;
    public function getTokenList(): array;  // /coins/list with platform
    public function search(string $query): array;
}

// Caching strategy: Redis with 5-min TTL
// Key: "prices:{vs_currency}:{sorted_ids_hash}"
// Batch up to 250 IDs per request (CoinGecko limit)
```

### Token Mapping Strategy
1. **Seed from CoinGecko `/coins/list?include_platform=true`** - maps platform (chain) + contract -> coingecko_id
2. **Manual overrides table** (`token_mappings`) for missing/incorrect mappings
3. **Fallback**: If no mapping, show balance without USD value, flag for manual mapping

---

## 5. Background Jobs (Laravel Horizon)

```php
// Queue: high (user-triggered), default (scheduled), low (maintenance)

// Every 5 minutes: Sync prices for all tracked tokens
SyncPricesJob::dispatch()->onQueue('default');

// Every 5 minutes: Sync all active wallets (chunked)
SyncAllWalletsJob::dispatch()->onQueue('default');

// Daily at 00:05 UTC: Create portfolio snapshots
CreateDailySnapshotJob::dispatch()->onQueue('low');

// Every 15 minutes: Check alerts
CheckAlertsJob::dispatch()->onQueue('default');

// User-triggered: Sync single wallet
SyncWalletJob::dispatch($walletId)->onQueue('high');
```

### Wallet Sync Flow
```
SyncWalletJob
  → WalletSyncService::sync($wallet)
      → ChainAdapter::getBalances($address)
      → For each token: resolve CoinGecko ID via TokenMapper
      → Fetch prices (batch) from PriceCache
      → Calculate USD values
      → Upsert balances table
      → Fire WalletSynced event
      → PortfolioCalculator::recalculate($user)
```

---

## 6. React Frontend Architecture

```
src/
├── app/
│   ├── providers/           # QueryClient, AuthProvider, ThemeProvider
│   ├── router/              # React Router v6 routes
│   └── layout/              # RootLayout, Sidebar, Header
├── features/
│   ├── auth/
│   │   ├── components/      # LoginForm, RegisterForm, MagicLinkForm
│   │   ├── hooks/           # useAuth, useMagicLink
│   │   └── api.ts
│   ├── wallet/
│   │   ├── components/      # WalletList, WalletCard, AddWalletModal, ChainSelect
│   │   ├── hooks/           # useWallets, useWalletSync, useAddressValidation
│   │   └── api.ts
│   ├── portfolio/
│   │   ├── components/      # PortfolioHeader, ChainBreakdown, TokenTable, PortfolioChart
│   │   ├── hooks/           # usePortfolio, usePortfolioHistory
│   │   └── api.ts
│   ├── budget/
│   │   ├── components/      # TransactionList, TransactionForm, CategoryManager, BudgetProgress
│   │   ├── hooks/           # useTransactions, useCategories, useBudgets, useBudgetSummary
│   │   └── api.ts
│   ├── prices/
│   │   ├── hooks/           # usePrices, usePriceHistory
│   │   └── api.ts
│   └── alerts/
│       ├── components/      # AlertList, AlertForm
│       ├── hooks/           # useAlerts
│       └── api.ts
├── shared/
│   ├── components/          # Button, Input, Modal, Table, Chart, Toaster
│   ├── hooks/               # useDebounce, useLocalStorage, useMediaQuery
│   ├── utils/               # formatCurrency, formatNumber, chainConfig, validation
│   ├── types/               # TypeScript interfaces matching API resources
│   └── constants/           # chains, currencies, timezones
├── stores/                  # Zustand stores (ui, filters, settings)
└── styles/                  # globals.css, tailwind.css
```

### State Management
- **TanStack Query**: Server state (wallets, portfolio, prices, transactions, alerts)
- **Zustand**: Client state (sidebar open, theme, filters, modal state)
- **React Hook Form + Zod**: Form validation

### Wallet Address Validation (Client-side)
```typescript
// shared/utils/chainConfig.ts
export const CHAIN_CONFIG: Record<string, ChainConfig> = {
  ethereum: { regex: /^0x[a-fA-F0-9]{40}$/, name: 'Ethereum', symbol: 'ETH' },
  bnb: { regex: /^0x[a-fA-F0-9]{40}$/, name: 'BNB Chain', symbol: 'BNB' },
  base: { regex: /^0x[a-fA-F0-9]{40}$/, name: 'Base', symbol: 'ETH' },
  solana: { regex: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, name: 'Solana', symbol: 'SOL' },
  bitcoin: { regex: /^(bc1|[13])[a-zA-HJ-NP-Z0-9]{25,39}$/, name: 'Bitcoin', symbol: 'BTC' },
  xrp: { regex: /^r[0-9a-zA-Z]{24,34}$/, name: 'XRP', symbol: 'XRP' },
  sui: { regex: /^0x[a-fA-F0-9]{64}$/, name: 'Sui', symbol: 'SUI' },
};
```

---

## 7. API Contract Summary

### Auth
- `POST /api/auth/register` - Register
- `POST /api/auth/login` - Login (returns access_token)
- `POST /api/auth/logout` - Revoke token
- `POST /api/auth/magic-link` - Send magic link
- `GET /api/auth/verify-magic-link?token=` - Verify & login

### Wallets
- `GET /api/wallets` - List user wallets
- `POST /api/wallets` - Add wallet (validates address format)
- `GET /api/wallets/{id}` - Wallet details + balances
- `POST /api/wallets/{id}/sync` - Trigger manual sync
- `DELETE /api/wallets/{id}` - Remove wallet

### Portfolio
- `GET /api/portfolio` - Aggregated portfolio (all chains)
- `GET /api/portfolio/history?days=30` - Historical snapshots

### Prices
- `GET /api/prices?ids=bitcoin,ethereum` - Current prices
- `GET /api/prices/{id}/history?days=7` - Price history

### Budget
- `GET /api/budget/transactions` - Paginated, filterable
- `POST /api/budget/transactions` - Create
- `PUT /api/budget/transactions/{id}` - Update
- `DELETE /api/budget/transactions/{id}` - Delete
- `GET /api/budget/categories` - List categories
- `POST /api/budget/categories` - Create category
- `GET /api/budget/summary?month=2024-01` - Monthly summary
- `GET /api/budget/budgets` - Budget limits
- `POST /api/budget/budgets` - Set budget

### Alerts
- `GET /api/alerts` - List alerts
- `POST /api/alerts` - Create alert
- `PUT /api/alerts/{id}` - Update
- `DELETE /api/alerts/{id}` - Delete

### Reference
- `GET /api/chains` - Supported chains with validation regex

### Error Response Shape
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid wallet address",
    "details": { "field": "address", "reason": "Invalid Ethereum address format" }
  }
}
```

---

## 8. Security

- **Wallet addresses**: Encrypted at rest using Laravel's `Crypt::encrypt()` (AES-256)
- **API tokens**: Laravel Passport (OAuth2), 24h TTL, refresh tokens
- **Rate limiting**: 60 req/min authenticated, 10 req/min unauthenticated
- **CORS**: Restricted to frontend domain
- **CSRF**: Sanctum CSRF for web routes, API uses token auth
- **Secrets**: `.env` only, never committed; Docker secrets in production
- **HTTPS**: Enforced via reverse proxy (Caddy/Traefik)

---

## 9. Deployment (Docker Compose)

```yaml
services:
  app:
    build: .
    environment:
      - APP_ENV=production
      - DB_HOST=db
      - REDIS_HOST=redis
    depends_on: [db, redis]
  
  horizon:
    build: .
    command: php artisan horizon
    depends_on: [redis, db]
  
  scheduler:
    build: .
    command: php artisan schedule:work
    depends_on: [db, redis]
  
  nginx:
    image: nginx:alpine
    ports: ["80:80", "443:443"]
    volumes: [./nginx.conf:/etc/nginx/nginx.conf]
    depends_on: [app]
  
  db:
    image: postgres:16
    volumes: [pgdata:/var/lib/postgresql/data]
    environment: [POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD]
  
  redis:
    image: redis:7-alpine
    volumes: [redisdata:/data]

volumes:
  pgdata:
  redisdata:
```

---

## 10. Phase 1 Implementation Order

| Week | Focus | Key Tasks |
|------|-------|-----------|
| 1 | Foundation | Laravel + React setup, Docker, CI/CD, Auth (Passport + magic links) |
| 2 | Chains & Wallets | Chain models, Ethereum adapter, wallet CRUD, address validation |
| 3 | Price Sync | CoinGecko client, Redis cache, token mapping seed, price sync job |
| 4 | Wallet Sync | Wallet sync job, balance storage, portfolio calculation, manual sync button |
| 5 | Portfolio UI | Dashboard, chain breakdown, token table, portfolio chart (Recharts) |
| 6 | Budget MVP | Transactions, categories, monthly view, summary, basic reports |
| 7 | Polish | Alerts (email), settings, error handling, tests, deploy |

---

## 11. Open Technical Decisions

- [ ] **Portfolio chart library**: Recharts vs Chart.js vs Tremor
- [ ] **Email driver**: SMTP (Mailgun/SES) vs self-hosted
- [ ] **Push notifications**: Web Push API (Phase 2) or email-only for MVP
- [ ] **Historical price data**: CoinGecko `/coins/{id}/market_chart` vs store our own
- [ ] **Multi-currency display**: Store USD only, convert on frontend? Or store multiple?