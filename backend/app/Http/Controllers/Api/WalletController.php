<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Chain;
use App\Models\Wallet;
use App\Services\AddressHasher;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;

class WalletController extends Controller
{
    public function __construct(private AddressHasher $hasher) {}

    /**
     * GET /api/wallets
     *
     * Returns the user's active wallets with the plaintext address
     * (decrypted) and chain display name. address_hmac and
     * address_encrypted are NEVER returned.
     */
    public function index(Request $request)
    {
        $wallets = $request->user()
            ->wallets()
            ->with('chain')
            ->where('is_active', true)
            ->orderBy('chain_id')
            ->orderBy('created_at')
            ->get()
            ->map(fn (Wallet $w) => [
                'id'             => $w->id,
                'chain_id'       => $w->chain_id,
                'chain_name'     => $w->chain?->name,
                'address'        => $w->plainAddress(),
                'label'          => $w->label,
                'is_active'      => $w->is_active,
                'last_synced_at' => $w->last_synced_at?->toIso8601String(),
                'sync_error'     => $w->sync_error,
            ]);

        return response()->json(['data' => $wallets]);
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
     * Kicks a single-wallet sync synchronously so the frontend gets fresh
     * data on demand. In production you'd dispatch a job instead.
     */
    public function sync(Request $request, Wallet $wallet)
    {
        abort_if($wallet->user_id !== $request->user()->id, 403);

        \Artisan::call('wallets:sync', ['--wallet' => $wallet->id]);
        \Artisan::call('prices:refresh');

        return response()->json(['message' => 'Sync complete']);
    }
}