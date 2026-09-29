<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SyncWalletJob;
use App\Models\Balance;
use App\Models\Chain;
use App\Models\Wallet;
use App\Services\AddressHasher;
use App\Services\SyncErrorSanitiser;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;

class WalletController extends Controller
{
    public function __construct(
        private AddressHasher $hasher,
        private SyncErrorSanitiser $sanitiser,
    ) {}

    /**
     * GET /api/wallets
     *
     * Returns the user's active wallets with the plaintext address
     * (decrypted), chain display name, and their non-zero balances.
     * address_hmac and address_encrypted are NEVER returned.
     *
     * `chain` is returned alongside `chain_id` because the frontend keys its
     * chain-icon map off the chain slug and reads it as `wallet.chain`.
     *
     * sync_error is re-sanitised on the way out even though
     * SyncWalletBalances already sanitises it on the way in. That is not
     * belt-and-braces for new rows — it is the only fix for rows written
     * before the sanitiser existed, which still hold a raw adapter message
     * (and, for the EVM chains, an inlined Blockscout response body). A write
     * boundary alone cannot reach history, and re-sanitising on read costs one
     * call per wallet and destroys nothing.
     */
    public function index(Request $request)
    {
        $wallets = $request->user()
            ->wallets()
            ->with(['chain', 'balances.token'])
            ->where('is_active', true)
            ->orderBy('chain_id')
            ->orderBy('created_at')
            ->get()
            ->map(fn (Wallet $w) => [
                'id'             => $w->id,
                'chain'          => $w->chain_id,
                'chain_id'       => $w->chain_id,
                'chain_name'     => $w->chain?->name,
                'address'        => $w->plainAddress(),
                'label'          => $w->label,
                'is_active'      => $w->is_active,
                'last_synced_at' => $w->last_synced_at?->toIso8601String(),
                'sync_error'     => $w->sync_error
                    ? $this->sanitiser->sanitise($w->sync_error)
                    : null,
                'balances'       => $this->visibleBalances($w),
            ]);

        return response()->json(['data' => $wallets]);
    }

    /**
     * The balance rows worth showing on a wallet card: non-zero and not
     * hidden. Zero rows are kept for history (see create_balances_table) and
     * hidden rows are spam airdrops or user-hidden tokens — neither belongs on
     * the card, and sending them would just render empty rows.
     *
     * Same visibility rule as PortfolioController::index so the two screens
     * can never disagree about what the user holds.
     */
    private function visibleBalances(Wallet $wallet)
    {
        return $wallet->balances
            ->filter(fn (Balance $b) => ! $b->is_hidden && (float) $b->quantity > 0)
            ->map(fn (Balance $b) => [
                'chain'            => $wallet->chain_id,
                'contract_address' => $b->token?->contract_address,
                'symbol'           => $b->token?->symbol ?? '???',
                'name'             => $b->token?->name,
                'balance'          => (float) $b->quantity,
                'balance_usd'      => (float) $b->value_usd,
                'price_usd'        => (float) $b->price_usd,
                'logo_url'         => $b->token?->logo_url,
            ])
            ->sortByDesc('balance_usd')
            ->values();
    }

    /**
     * POST /api/wallets
     */
    public function store(Request $request)
    {
        $data = $request->validate([
            'chain_id' => ['required', 'string', 'exists:chains,id'],
            'address'  => ['required', 'string', 'max:200'],
            'label'    => ['nullable', 'string', 'max:64'],
        ]);

        $chain = Chain::findOrFail($data['chain_id']);

        if (!$chain->is_active) {
            return response()->json([
                'message' => "Chain {$chain->name} is not active.",
            ], 422);
        }

        if (!$this->hasher->validate($chain, $data['address'])) {
            return response()->json([
                'message' => "Invalid address format for {$chain->name}.",
            ], 422);
        }

        $hmac = $this->hasher->fingerprint($chain, $data['address']);

        // Duplicate check: HMAC is deterministic, ciphertext is not.
        $exists = $request->user()->wallets()
            ->where('chain_id', $chain->id)
            ->where('address_hmac', $hmac)
            ->exists();

        if ($exists) {
            return response()->json([
                'message' => 'You are already tracking this wallet.',
            ], 422);
        }

        $wallet = $request->user()->wallets()->create([
            'chain_id'          => $chain->id,
            'address_encrypted' => Crypt::encryptString($data['address']),
            'address_hmac'      => $hmac,
            'label'             => $data['label'] ?? null,
            'is_active'         => true,
        ]);

        return response()->json([
            'data' => [
                'id'         => $wallet->id,
                'chain_id'   => $wallet->chain_id,
                'chain_name' => $chain->name,
                'address'    => $data['address'],
                'label'      => $wallet->label,
                'is_active'  => true,
            ],
        ], 201);
    }

    /**
     * DELETE /api/wallets/{wallet}
     *
     * Hard delete (no soft delete — see create_wallets_table). Balances
     * cascade via the wallets FK.
     */
    public function destroy(Request $request, Wallet $wallet)
    {
        abort_if($wallet->user_id !== $request->user()->id, 403);

        $wallet->delete();

        return response()->json(['message' => 'Wallet removed']);
    }

    /**
     * POST /api/wallets/{wallet}/sync
     *
     * Queues a sync for ONE wallet and returns 202 immediately.
     *
     * This used to run Artisan::call('wallets:sync') plus a GLOBAL
     * prices:refresh inline in the HTTP request. That was an availability
     * hazard, not just a slow endpoint: wallets:sync fans out over every
     * active token for the chain (51 seeded tokens on base at the time of
     * writing) with up to 3 failover RPC URLs at a 15s timeout each, and
     * prices:refresh refreshed every token in the install for one user's
     * click. One repeated request could pin a PHP-FPM worker for minutes.
     * It was also unthrottled, because no route in this file carried one.
     *
     * The price refresh is deliberately NOT chained here. It is not this
     * wallet's concern, and the scheduler already runs prices:refresh every
     * five minutes for the whole install.
     */
    public function sync(Request $request, Wallet $wallet)
    {
        abort_if($wallet->user_id !== $request->user()->id, 403);

        SyncWalletJob::dispatch($wallet);

        return response()->json([
            'message'   => 'Sync queued',
            'wallet_id' => $wallet->id,
        ], 202);
    }
}