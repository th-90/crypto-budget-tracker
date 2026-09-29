<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Chain;
use Illuminate\Http\JsonResponse;

/**
 * GET /api/chains
 *
 * Reference data for the "add wallet" form. This table holds no PII and no
 * user data (see create_chains_table), but the response is an EXPLICIT
 * WHITELIST rather than $chain->toArray():
 *
 *   - rpc_urls is infrastructure detail the browser has no use for.
 *   - coingecko_platform_id and native_token_id are internal join keys.
 *   - A whitelist means a future column cannot leak by default. The model has
 *     no $hidden array, so toArray() would expose every column added later.
 */
class ChainController extends Controller
{
    /**
     * List the chains a user can actually add a wallet for.
     *
     * Only is_active = true rows: a soft-retired chain must not be offered in
     * the form. (chains is soft-retire rather than delete because wallets hold
     * a real FK to it — see create_chains_table.)
     *
     * Ordered for display: sort_order is the curated order, name breaks ties
     * so the list is deterministic.
     */
    public function index(): JsonResponse
    {
        $chains = Chain::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get([
                'id',
                'name',
                'symbol',
                'address_format',
                'address_regex',
                'explorer_url_template',
                'utxo_based',
                'supports_tokens',
                'native_token_id',
            ])
            ->map(fn (Chain $chain) => [
                'id'                    => $chain->id,
                'name'                  => $chain->name,
                'symbol'                => $chain->symbol,
                'address_format'        => $chain->address_format,
                // BARE PCRE, no delimiters, anchored (^...$). The client builds
                // a RegExp from it to validate a pasted address before sending.
                // All seeded patterns are linear-time — no nested quantifiers,
                // so no catastrophic backtracking in the browser either.
                'address_regex'         => $chain->address_regex,
                'explorer_url_template' => $chain->explorer_url_template,
                'utxo_based'            => $chain->utxo_based,
                'supports_tokens'       => $chain->supports_tokens,
            ]);

        return response()->json(['data' => $chains]);
    }
}
