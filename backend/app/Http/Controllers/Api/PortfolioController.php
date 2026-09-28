<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Balance;
use App\Models\Wallet;
use Illuminate\Http\Request;

/**
 * GET /api/portfolio
 *
 * Aggregates the authenticated user's balances into the shape
 * the React dashboard renders (DashboardPage.tsx).
 *
 * Filters out:
 *   - zero-quantity rows
 *   - rows with is_hidden = true (spam airdrops, user-hidden tokens)
 *
 * The same (chain, contract) held in multiple wallets is summed into a
 * single entry so the table shows one row per token, not per wallet.
 */
class PortfolioController extends Controller
{
    public function index(Request $request)
    {
        $walletIds = $request->user()
            ->wallets()
            ->where('is_active', true)
            ->pluck('id');

        // No wallets yet → return the empty shape so the UI renders
        // the "Add a wallet to get started" state without special-casing.
        if ($walletIds->isEmpty()) {
            return response()->json([
                'data' => [
                    'total_usd'      => 0,
                    'change_24h'     => 0,
                    'change_24h_pct' => 0,
                    'chains'         => (object) [],
                    'last_updated'   => now()->toIso8601String(),
                ],
            ]);
        }

        $balances = Balance::with(['wallet.chain', 'token'])
            ->whereIn('wallet_id', $walletIds)
            ->where('is_hidden', false)
            ->get();

        $chains     = [];
        $totalUsd   = 0.0;
        $lastUpdate = null;

        foreach ($balances as $b) {
            // Skip zero rows (see create_balances_table: kept for history).
            if ((float) $b->quantity <= 0) {
                continue;
            }

            if (!$b->wallet || !$b->token || !$b->wallet->chain) {
                continue;
            }

            $chainId = $b->wallet->chain_id;
            $tokenKey = $b->token->contract_address ?? 'native';

            if (!isset($chains[$chainId])) {
                $chains[$chainId] = [
                    'total_usd' => 0.0,
                    'tokens'    => [],
                ];
            }

            $value = (float) $b->value_usd;
            $price = (float) $b->price_usd;
            $qty   = (float) $b->quantity;

            $chains[$chainId]['total_usd'] += $value;
            $totalUsd += $value;

            // Aggregate the same (chain, contract) across wallets.
            if (!isset($chains[$chainId]['tokens'][$tokenKey])) {
                $chains[$chainId]['tokens'][$tokenKey] = [
                    'chain'            => $chainId,
                    'contract_address' => $b->token->contract_address,
                    'symbol'           => $b->token->symbol,
                    'name'             => $b->token->name,
                    'balance'          => 0.0,
                    'balance_usd'      => 0.0,
                    'price_usd'        => $price,
                    'logo_url'         => $b->token->logo_url,
                ];
            }

            $chains[$chainId]['tokens'][$tokenKey]['balance']     += $qty;
            $chains[$chainId]['tokens'][$tokenKey]['balance_usd'] += $value;

            if ($b->fetched_at && (!$lastUpdate || $b->fetched_at > $lastUpdate)) {
                $lastUpdate = $b->fetched_at;
            }
        }

        // Normalise tokens arrays (keyed by contract → list) and total_usd.
        $outChains = [];
        foreach ($chains as $chainId => $chunk) {
            $outChains[$chainId] = [
                'total_usd' => round($chunk['total_usd'], 2),
                'tokens'    => array_values($chunk['tokens']),
            ];
        }

        return response()->json([
            'data' => [
                'total_usd'      => round($totalUsd, 2),
                'change_24h'     => 0,
                'change_24h_pct' => 0,
                'chains'         => (object) $outChains,
                'last_updated'   => ($lastUpdate ?? now())->toIso8601String(),
            ],
        ]);
    }
}