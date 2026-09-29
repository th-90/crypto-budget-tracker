import { Plus, Wallet, Trash2, Loader2, AlertTriangle, Copy, ExternalLink, Check, X } from 'lucide-react'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../features/auth/api'
import { toast } from 'sonner'
import { cn, truncateAddress } from '../../../shared/utils/cn'
import { TokenLogo } from '../../../shared/components/TokenLogo'
import { Modal } from '../../../shared/components/Modal'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'

interface TokenBalance {
  chain: string
  contract_address: string | null
  symbol: string
  name: string
  balance: number
  balance_usd: number
  price_usd: number
  logo_url: string | null
}

interface WalletData {
  id: string
  chain: string
  chain_id: string
  chain_name: string | null
  address: string
  label: string | null
  is_active: boolean
  last_synced_at: string | null
  sync_error: string | null
  balances: TokenBalance[]
}

/** Shape returned by GET /api/chains. See ChainController::index. */
interface ChainConfig {
  id: string
  name: string
  symbol: string
  address_format: string
  address_regex: string
  explorer_url_template: string | null
  utxo_based: boolean
  supports_tokens: boolean
}

async function fetchWallets(): Promise<WalletData[]> {
  const response = await api.get('/wallets')
  return response.data.data
}

async function fetchChains(): Promise<ChainConfig[]> {
  const response = await api.get('/chains')
  return response.data.data
}

// chain_id, not chain: the backend validates `chain_id` with exists:chains,id
// (WalletController::store). Sending `chain` 422s with "chain_id is required".
async function addWallet(data: { chain_id: string; address: string; label?: string }): Promise<WalletData> {
  const response = await api.post('/wallets', data)
  return response.data.data
}

async function deleteWallet(id: string): Promise<void> {
  await api.delete(`/wallets/${id}`)
}

/** 202: the job is queued, not finished. The caller polls GET /wallets. */
async function syncWallet(id: string): Promise<void> {
  await api.post(`/wallets/${id}/sync`)
}

const walletSchema = z.object({
  chain_id: z.string().min(1, 'Select a chain'),
  address: z.string().min(1, 'Address is required'),
  label: z.string().max(64, 'Label is too long').optional(),
})

type WalletForm = z.infer<typeof walletSchema>

const CHAIN_ICONS: Record<string, string> = {
  ethereum: '🔷',
  bnb: '🟡',
  base: '🔵',
  solana: '🟣',
  bitcoin: '🟠',
  xrp: '⚫',
  sui: '🟢',
  hyperliquid: '🟥',
  injective: '⬛',
  bittensor: '🔶',
  cardano: '🔺',
}

const chainIcon = (id: string) => CHAIN_ICONS[id] || '🔗'

/**
 * Test an address against a chain's stored pattern.
 *
 * address_regex arrives as a BARE PCRE (no delimiters), so it cannot be fed to
 * RegExp directly — same trap as the PHP side, see create_chains_table. A chain
 * with an unusable pattern is treated as "cannot check" rather than "invalid",
 * so a bad pattern never blocks a legitimate address.
 */
function addressMatchesChain(address: string, chain?: ChainConfig): boolean | null {
  if (!chain || !address.trim()) return null
  try {
    return new RegExp(chain.address_regex).test(address.trim())
  } catch {
    return null
  }
}

/** Only ever build an explorer link when the template is an https URL. */
function explorerUrl(template: string | null, address: string): string | null {
  if (!template || !template.startsWith('https://')) return null
  return template.replace('{address}', encodeURIComponent(address))
}

export function WalletsPage() {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [syncingWalletId, setSyncingWalletId] = useState<string | null>(null)
  const [isPolling, setIsPolling] = useState(false)

  const { data: wallets, isLoading: walletsLoading } = useQuery({
    queryKey: ['wallets'],
    queryFn: fetchWallets,
    // While a queued sync is being worked through, keep pulling until the new
    // balances land. Bounded by the timeout in the sync mutation's onSuccess.
    refetchInterval: isPolling ? 3000 : false,
  })

  const { data: chains, isLoading: chainsLoading } = useQuery({
    queryKey: ['chains'],
    queryFn: fetchChains,
    staleTime: 1000 * 60 * 60, // reference data; changes only on a redeploy
  })

  const addWalletMutation = useMutation({
    mutationFn: addWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wallets'] })
      queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      toast.success('Wallet added. Syncing balances now.')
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
      queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      toast.success('Wallet removed')
    },
    onError: (error: Error) => {
      toast.error(error.message)
    },
  })

  const syncWalletMutation = useMutation({
    mutationFn: syncWallet,
    onSuccess: () => {
      setSyncingWalletId(null)
      setIsPolling(true)
      // Poll for a bounded window, then stop so a slow or failing chain cannot
      // leave this tab hitting the API forever.
      setTimeout(() => setIsPolling(false), 30_000)
      // Refresh the wallet list promptly; the balances follow via polling.
      queryClient.invalidateQueries({ queryKey: ['wallets'] })
      toast.success('Sync queued')
    },
    onError: (error: Error) => {
      setSyncingWalletId(null)
      toast.error(error.message)
    },
  })

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<WalletForm>({
    resolver: zodResolver(walletSchema),
    defaultValues: { chain_id: '', address: '', label: '' },
  })

  // watch() is the single source of truth for the select. The previous version
  // held a separate selectedChain state AND RHF state and manually forwarded
  // onChange, so the two could disagree.
  const selectedChainId = watch('chain_id')
  const addressValue = watch('address')
  const selectedChain = chains?.find((c) => c.id === selectedChainId)
  const addressCheck = addressMatchesChain(addressValue, selectedChain)
  // Only offer the explorer link once there is an address to look up —
  // otherwise it deep-links to a blank search.
  const explorerLink = addressValue.trim()
    ? explorerUrl(selectedChain?.explorer_url_template ?? null, addressValue)
    : null

  const onSubmit = (data: WalletForm) => {
    // The backend validates the address against the same pattern, so this is a
    // courtesy check that saves a round trip and gives a per-field message
    // instead of a toast. It never replaces server-side validation.
    if (addressMatchesChain(data.address, selectedChain) === false) {
      setError('address', {
        type: 'validate',
        message: `That does not look like a ${selectedChain?.name ?? 'valid'} address.`,
      })
      return
    }
    addWalletMutation.mutate({
      chain_id: data.chain_id,
      address: data.address.trim(),
      label: data.label?.trim() || undefined,
    })
  }

  const openModal = () => {
    reset()
    clearErrors()
    setIsModalOpen(true)
  }

  const closeModal = () => {
    setIsModalOpen(false)
    reset()
    clearErrors()
  }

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
          onClick={openModal}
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
            onClick={openModal}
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
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-3xl shrink-0">{chainIcon(wallet.chain)}</span>
                  <div className="min-w-0">
                    {/* chain_name is the display name; chain is the slug the
                        icon map keys off. Falling back to the slug beats
                        rendering an empty line. */}
                    <p className="font-medium">{wallet.chain_name || wallet.chain}</p>
                    <p className="text-sm text-muted-foreground font-mono truncate">
                      {wallet.label ? `${wallet.label} • ` : ''}{truncateAddress(wallet.address)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => {
                      setSyncingWalletId(wallet.id)
                      syncWalletMutation.mutate(wallet.id)
                    }}
                    disabled={syncingWalletId === wallet.id}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors disabled:opacity-50"
                    title="Sync now"
                  >
                    {syncingWalletId === wallet.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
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
                  wallet.balances.slice(0, 5).map((balance) => (
                    <div key={`${balance.chain}-${balance.contract_address || 'native'}`} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <TokenLogo symbol={balance.symbol} logoUrl={balance.logo_url} />
                        <span className="font-medium">{balance.symbol}</span>
                      </div>
                      <span className="font-mono tabular-nums">{balance.balance_usd.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    {wallet.last_synced_at ? 'No balances found' : 'Not synced yet'}
                  </p>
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

      {/* Add Wallet Modal. The shared Modal supplies role="dialog", the focus
          trap, Escape handling and scroll lock — the inline version had none. */}
      <Modal isOpen={isModalOpen} onClose={closeModal} title="Add Wallet" size="md">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="chain_id" className="block text-sm font-medium mb-1.5">
              Chain
            </label>
            <select
              id="chain_id"
              {...register('chain_id')}
              className={cn(
                'w-full px-3 py-2 rounded-lg border bg-background',
                errors.chain_id ? 'border-destructive focus-visible:ring-destructive' : 'border-border focus-visible:ring-primary'
              )}
            >
              <option value="">
                {chainsLoading ? 'Loading chains…' : chainOptions(chains).length === 0 ? 'No chains available' : 'Select a chain'}
              </option>
              {chainOptions(chains).map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            {errors.chain_id && <p className="mt-1 text-sm text-destructive">{errors.chain_id.message}</p>}
          </div>

          <div>
            <label htmlFor="address" className="block text-sm font-medium mb-1.5">
              Address
            </label>
            <input
              id="address"
              {...register('address')}
              type="text"
              spellCheck={false}
              autoComplete="off"
              placeholder="0x... or wallet address"
              aria-invalid={addressCheck === false || errors.address ? 'true' : undefined}
              aria-describedby="address-hint"
              className={cn(
                'w-full px-3 py-2 rounded-lg border bg-background font-mono',
                errors.address || addressCheck === false ? 'border-destructive focus-visible:ring-destructive' : 'border-border focus-visible:ring-primary'
              )}
            />
            {/* Live format feedback: the backend enforces the same pattern,
                so this only saves a round trip and points at the field.
                Exactly one of these branches renders — the ids must stay
                unique or aria-describedby points at the wrong node. */}
            {addressCheck !== null && !errors.address ? (
              <p
                id="address-hint"
                className={cn(
                  'mt-1 text-sm flex items-center gap-1',
                  addressCheck ? 'text-muted-foreground' : 'text-destructive'
                )}
              >
                {addressCheck ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                {addressCheck
                  ? `Looks like a valid ${selectedChain?.name} address`
                  : `Doesn't look like a ${selectedChain?.name} address`}
              </p>
            ) : (
              !errors.address && (
                <p id="address-hint" className="mt-1 text-sm text-muted-foreground">
                  {selectedChain?.utxo_based
                    ? 'Send only to an address you control. This chain is UTXO-based — a typo is unrecoverable.'
                    : 'Send only to an address you control. Double-check before saving.'}
                </p>
              )
            )}
            {errors.address && <p className="mt-1 text-sm text-destructive">{errors.address.message}</p>}
            {explorerLink && (
              <a
                href={explorerLink}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1 text-sm text-primary-600 hover:underline flex items-center gap-1"
              >
                <ExternalLink className="h-3 w-3" />
                Find my address on the {selectedChain?.name} explorer
              </a>
            )}
          </div>

          <div>
            <label htmlFor="label" className="block text-sm font-medium mb-1.5">Label (optional)</label>
            <input
              id="label"
              {...register('label')}
              type="text"
              placeholder="My Main Wallet"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background"
            />
            {errors.label && <p className="mt-1 text-sm text-destructive">{errors.label.message}</p>}
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={closeModal}
              className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || addWalletMutation.isPending || chainsLoading}
              className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50"
            >
              {isSubmitting || addWalletMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mx-auto" /> : 'Add Wallet'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

/** Chain rows -> <option> descriptors. Emoji + name + ticker, all three. */
function chainOptions(chains: ChainConfig[] | undefined) {
  return (chains ?? []).map((c) => ({
    value: c.id,
    label: `${chainIcon(c.id)} ${c.name} (${c.symbol})`,
  }))
}
