import { TrendingUp, Loader2, RefreshCw, AlertTriangle } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../../features/auth/api'
import { formatCurrency, formatCompactNumber, formatRelativeTime } from '../../../shared/utils/cn'
import { cn } from '../../../shared/utils/cn'

interface PortfolioData {
  total_usd: number
  change_24h: number
  change_24h_pct: number
  chains: Record<string, { total_usd: number; tokens: TokenBalance[] }>
  last_updated: string
}

interface TokenBalance {
  chain: string
  contract_address: string | null
  symbol: string
  name: string
  balance: string
  balance_usd: number
  price_usd: number
  logo_url: string | null
}

async function fetchPortfolio(): Promise<PortfolioData> {
  const response = await api.get('/portfolio')
  return response.data.data
}

export function DashboardPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['portfolio'],
    queryFn: fetchPortfolio,
    refetchInterval: 60000,
  })

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Dashboard</h1>
            <p className="text-muted-foreground">Your portfolio overview</p>
          </div>
          <div className="flex gap-2">
            <button className="p-2 rounded-lg border border-border hover:bg-accent" disabled>
              <Loader2 className="h-5 w-5 animate-spin" />
            </button>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-card rounded-xl border border-border p-6 animate-pulse">
              <div className="h-4 w-1/4 bg-muted rounded mb-4" />
              <div className="h-8 w-1/2 bg-muted rounded" />
            </div>
          ))}
        </div>
        <div className="bg-card rounded-xl border border-border p-6 animate-pulse">
          <div className="h-6 w-1/4 bg-muted rounded mb-4" />
          <div className="h-64 bg-muted rounded" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center py-12">
        <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
        <h2 className="text-xl font-semibold mb-2">Failed to load portfolio</h2>
        <p className="text-muted-foreground mb-4">{(error as Error).message}</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700"
        >
          Try Again
        </button>
      </div>
    )
  }

  const portfolio = data!
  const tokens = Object.values(portfolio.chains).flatMap(c => c.tokens)
  const topTokens = tokens
    .filter(t => t.balance_usd > 0)
    .sort((a, b) => b.balance_usd - a.balance_usd)
    .slice(0, 10)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">Your portfolio overview</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => refetch()}
            disabled={isLoading}
            className="px-4 py-2 rounded-lg border border-border bg-background hover:bg-accent flex items-center gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', isLoading && 'animate-spin')} />
            Refresh
          </button>
        </div>
      </div>

      {/* Portfolio Header */}
      <div className="bg-card rounded-xl border border-border p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <p className="text-sm text-muted-foreground">Total Portfolio Value</p>
            <p className="text-3xl font-bold tabular-nums">
              {formatCurrency(portfolio.total_usd)}
            </p>
          </div>
          <div className={cn(
            'flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium',
            portfolio.change_24h >= 0
              ? 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400'
              : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400'
          )}>
            <TrendingUp className={cn('h-4 w-4', portfolio.change_24h < 0 && 'rotate-180')} />
            <span className="tabular-nums">
              {portfolio.change_24h >= 0 ? '+' : ''}{formatCurrency(portfolio.change_24h)} ({portfolio.change_24h_pct >= 0 ? '+' : ''}{portfolio.change_24h_pct.toFixed(2)}%)
            </span>
            <span className="text-muted-foreground">24h</span>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-muted-foreground">Chains</p>
            <p className="text-2xl font-bold">{Object.keys(portfolio.chains).length}</p>
          </div>
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-muted-foreground">Tokens</p>
            <p className="text-2xl font-bold">{tokens.length}</p>
          </div>
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-muted-foreground">Last Updated</p>
            <p className="text-sm font-medium">{formatRelativeTime(portfolio.last_updated)}</p>
          </div>
          <div className="bg-muted/50 rounded-lg p-4">
            <p className="text-sm text-muted-foreground">24h Change</p>
            <p className={cn(
              'text-2xl font-bold tabular-nums',
              portfolio.change_24h >= 0 ? 'text-green-600' : 'text-red-600'
            )}>
              {portfolio.change_24h >= 0 ? '+' : ''}{formatCurrency(portfolio.change_24h)}
            </p>
          </div>
        </div>
      </div>

      {/* Chain Breakdown */}
      <div className="bg-card rounded-xl border border-border p-6">
        <h2 className="text-lg font-semibold mb-4">Chain Allocation</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Object.entries(portfolio.chains).map(([chain, chainData]) => (
            <div key={chain} className="bg-muted/50 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium capitalize">{chain}</span>
                <span className="text-sm text-muted-foreground">
                  {((chainData.total_usd / portfolio.total_usd) * 100).toFixed(1)}%
                </span>
              </div>
              <div className="text-2xl font-bold tabular-nums">
                {formatCurrency(chainData.total_usd)}
              </div>
              <div className="h-2 bg-muted rounded-full mt-3 overflow-hidden">
                <div
                  className="h-full bg-primary-600 rounded-full transition-all duration-500"
                  style={{ width: `${(chainData.total_usd / portfolio.total_usd) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top Tokens Table */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <h2 className="text-lg font-semibold">Top Holdings</h2>
          <span className="text-sm text-muted-foreground">{topTokens.length} tokens</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Token</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Balance</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Price</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Value</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">% of Portfolio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {topTokens.map((token) => (
                <tr key={`${token.chain}-${token.contract_address || 'native'}`} className="hover:bg-muted/50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {token.logo_url ? (
                        <img src={token.logo_url} alt="" className="h-6 w-6 rounded-full" />
                      ) : (
                        <div className="h-6 w-6 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center">
                          <span className="text-xs font-medium text-primary-700 dark:text-primary-300">
                            {token.symbol.slice(0, 2).toUpperCase()}
                          </span>
                        </div>
                      )}
                      <div>
                        <p className="font-medium">{token.symbol}</p>
                        <p className="text-xs text-muted-foreground capitalize">{token.chain}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sm">
                    {formatCompactNumber(Number(token.balance))}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-sm text-muted-foreground">
                    {formatCurrency(token.price_usd)}
                  </td>
                  <td className="px-4 py-3 text-right font-medium tabular-nums">
                    {formatCurrency(token.balance_usd)}
                  </td>
                  <td className="px-4 py-3 text-right text-sm text-muted-foreground">
                    {((token.balance_usd / portfolio.total_usd) * 100).toFixed(2)}%
                  </td>
                </tr>
              ))}
              {topTokens.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    No tokens found. Add a wallet to get started.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}