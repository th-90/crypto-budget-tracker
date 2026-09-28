import { Plus, Wallet, Trash2, Loader2, AlertTriangle, Copy } from 'lucide-react'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../features/auth/api'
import { toast } from 'sonner'
import { cn, truncateAddress } from '../../../shared/utils/cn'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'

interface WalletData {
  id: string
  chain: string
  address: string
  label: string | null
  is_active: boolean
  last_synced_at: string | null
  sync_error: string | null
  balances: TokenBalance[]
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

interface ChainConfig {
  id: string
  name: string
  symbol: string
  address_regex: string
  native_token_id: string
}

async function fetchWallets(): Promise<WalletData[]> {
  const response = await api.get('/wallets')
  return response.data.data
}

async function fetchChains(): Promise<ChainConfig[]> {
  const response = await api.get('/chains')
  return response.data.data
}

async function addWallet(data: { chain: string; address: string; label?: string }): Promise<WalletData> {
  const response = await api.post('/wallets', data)
  return response.data.data
}

async function deleteWallet(id: string): Promise<void> {
  await api.delete(`/wallets/${id}`)
}

async function syncWallet(id: string): Promise<WalletData> {
  const response = await api.post(`/wallets/${id}/sync`)
  return response.data.data
}

const walletSchema = z.object({
  chain: z.string().min(1, 'Select a chain'),
  address: z.string().min(1, 'Address is required'),
  label: z.string().optional(),
})

type WalletForm = z.infer<typeof walletSchema>

const CHAIN_ICONS: Record<string, string> = {
  ethereum: '🔷',
  bnb: '🟡',
  base: '🔵',
  solana: '🟣',
  bitcoin: '🟠',
  xrp: '🔵',
  sui: '🟢',
}

export function WalletsPage() {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [selectedChain, setSelectedChain] = useState('')

  const { data: wallets, isLoading: walletsLoading } = useQuery({
    queryKey: ['wallets'],
    queryFn: fetchWallets,
  })

  const { data: chains } = useQuery({
    queryKey: ['chains'],
    queryFn: fetchChains,
  })

  const addWalletMutation = useMutation({
    mutationFn: addWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] })
      toast.success('Wallet added successfully')
      setIsModalOpen(false)
    },
    onError: (error: Error) => {
      toast.error(error.message)
    },
  })

  const deleteWalletMutation = useMutation({
    mutationFn: deleteWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] })
      toast.success('Wallet removed')
    },
    onError: (error: Error) => {
      toast.error(error.message)
    },
  })

  const syncWalletMutation = useMutation({
    mutationFn: syncWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] })
      toast.success('Wallet synced')
    },
    onError: (error: Error) => {
      toast.error(error.message)
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WalletForm>({
    resolver: zodResolver(walletSchema),
  })

  const onSubmit = (data: WalletForm) => {
    addWalletMutation.mutate(data)
    reset()
  }

  const chainOptions = chains?.map(c => ({ value: c.id, label: `${CHAIN_ICONS[c.id] || '🔗'} ${c.name} (${c.symbol})` })) || []

  if (walletsLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Wallets</h1>
            <p className="text-muted-foreground">Manage your wallet addresses</p>
          </div>
          <button disabled className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground opacity-50">
            <Loader2 className="h-5 w-5 animate-spin" />
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-card rounded-xl border border-border p-6 animate-pulse">
              <div className="h-6 w-1/3 bg-muted rounded mb-4" />
              <div className="h-4 w-full bg-muted rounded mb-2" />
              <div className="h-4 w-2/3 bg-muted rounded" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Wallets</h1>
          <p className="text-muted-foreground">Manage your wallet addresses across chains</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          Add Wallet
        </button>
      </div>

      {wallets && wallets.length === 0 ? (
        <div className="bg-card rounded-xl border border-border p-12 text-center">
          <Wallet className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">No wallets yet</h3>
          <p className="text-muted-foreground mb-6">Add your first wallet address to start tracking your portfolio</p>
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2 mx-auto"
          >
            <Plus className="h-4 w-4" />
            Add Wallet
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {wallets?.map((wallet) => (
            <div key={wallet.id} className="bg-card rounded-xl border border-border p-6">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{CHAIN_ICONS[wallet.chain] || '🔗'}</span>
                  <div>
                    <p className="font-medium capitalize">{wallet.chain}</p>
                    <p className="text-sm text-muted-foreground font-mono">
                      {wallet.label ? `${wallet.label} • ` : ''}{truncateAddress(wallet.address)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => syncWalletMutation.mutate(wallet.id)}
                    disabled={syncWalletMutation.isPending}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors disabled:opacity-50"
                    title="Sync now"
                  >
                    {syncWalletMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(wallet.address)
                      toast.success('Address copied')
                    }}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
                    title="Copy address"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Remove this wallet? This cannot be undone.')) {
                        deleteWalletMutation.mutate(wallet.id)
                      }
                    }}
                    disabled={deleteWalletMutation.isPending}
                    className="p-2 rounded-lg border border-border hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 transition-colors disabled:opacity-50"
                    title="Remove wallet"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {wallet.balances && wallet.balances.length > 0 ? (
                  wallet.balances
                    .filter(b => b.balance_usd > 0)
                    .slice(0, 5)
                    .map((balance) => (
                      <div key={`${balance.chain}-${balance.contract_address || 'native'}`} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          {balance.logo_url ? (
                            <img src={balance.logo_url} alt="" className="h-5 w-5 rounded-full" />
                          ) : (
                            <div className="h-5 w-5 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center">
                              <span className="text-xs font-medium text-primary-700 dark:text-primary-300">
                                {balance.symbol.slice(0, 2).toUpperCase()}
                              </span>
                            </div>
                          )}
                          <span className="font-medium">{balance.symbol}</span>
                        </div>
                        <span className="font-mono tabular-nums">{balance.balance_usd.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    ))
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">No balances found</p>
                )}

                {wallet.last_synced_at && (
                  <div className="pt-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                    <span>Last synced: {new Date(wallet.last_synced_at).toLocaleString()}</span>
                    {wallet.sync_error && (
                      <span className="text-destructive flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Sync failed
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Wallet Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-card rounded-xl border border-border w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <h2 className="text-xl font-semibold">Add Wallet</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-lg hover:bg-accent transition-colors"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1.5">Chain</label>
                <select
                  {...register('chain')}
                  value={selectedChain}
                  onChange={(e) => { setSelectedChain(e.target.value); register('chain').onChange(e); }}
                  className={cn(
                    'w-full px-3 py-2 rounded-lg border bg-background',
                    errors.chain ? 'border-destructive focus-visible:ring-destructive' : 'border-border focus-visible:ring-primary'
                  )}
                >
                  <option value="">Select a chain</option>
                  {chainOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {errors.chain && <p className="mt-1 text-sm text-destructive">{errors.chain.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Address</label>
                <input
                  {...register('address')}
                  type="text"
                  placeholder="0x... or wallet address"
                  className={cn(
                    'w-full px-3 py-2 rounded-lg border bg-background font-mono',
                    errors.address ? 'border-destructive focus-visible:ring-destructive' : 'border-border focus-visible:ring-primary'
                  )}
                />
                {errors.address && <p className="mt-1 text-sm text-destructive">{errors.address.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">Label (optional)</label>
                <input
                  {...register('label')}
                  type="text"
                  placeholder="My Main Wallet"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => { setIsModalOpen(false); reset(); }}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : 'Add Wallet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}