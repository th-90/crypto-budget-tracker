<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * ERC-20 token discovery via Blockscout's v2 API.
 *
 * Blockscout has a public instance per EVM chain:
 *
 *   Ethereum : https://eth.blockscout.com
 *   Base     : https://base.blockscout.com
 *   BNB Chain: https://bsc.blockscout.com
 *
 * The endpoint we use:
 *   GET /api/v2/addresses/{address}/tokens?type=ERC-20
 *
 * Response (trimmed):
 *   {
 *     "items": [
 *       {
 *         "token": {
 *           "address_hash": "0x...",
 *           "symbol": "USDC",
 *           "name": "USD Coin",
 *           "decimals": "6",
 *           "exchange_rate": "0.999787",
 *           "icon_url": "https://...",
 *           "reputation": "ok"
 *         },
 *         "value": "12345678"
 *       }
 *     ],
 *     "next_page_params": null
 *   }
 *
 * The `value` is a raw wei string; the caller scales it by `decimals`.
 * Tokens with reputation != "ok" (spam/scam airdrops) are returned with
 * their reputation so the sync command can auto-hide them instead of
 * silently dropping them.
 *
 * No API key required. Public instances allow roughly 5 req/s.
 */
class BlockscoutService
{
    /**
     * @param  string  $baseUrl  e.g. 'https://eth.blockscout.com'
     */
    public function __construct(private string $baseUrl)
    {
    }

    /**
     * Returns every ERC-20 token balance for the address, in the shape:
     *
     *   [
     *     [
     *       'contract_address' => '0x...',
     *       'symbol'           => 'USDC',
     *       'name'             => 'USD Coin',
     *       'decimals'         => 6,
     *       'balance'          => '12345678',   // raw wei string
     *       'icon_url'         => 'https://...' or null,
     *       'exchange_rate'    => '0.999787' or null,
     *       'reputation'       => 'ok' or 'spam' or other,
     *     ],
     *     ...
     *   ]
     *
     * The caller decides what to do with non-'ok' reputations: this service
     * returns them so the sync can store them as hidden rows rather than
     * silently dropping them.
     */
    public function getErc20Balances(string $address): array
    {
        $url = rtrim($this->baseUrl, '/') . "/api/v2/addresses/{$address}/tokens?type=ERC-20";

        $response = Http::timeout(20)
            ->acceptJson()
            ->get($url);

        if ($response->failed()) {
            throw new RuntimeException(
                "Blockscout request failed: HTTP {$response->status()} from {$url}"
            );
        }

        $json = $response->json();
        $items = $json['items'] ?? [];

        $out = [];

        foreach ($items as $item) {
            $token = $item['token'] ?? null;
            if (!$token)
                continue;

            $contract = $token['address_hash'] ?? null;
            $symbol = $token['symbol'] ?? null;
            $decimals = $token['decimals'] ?? '18';
            $value = $item['value'] ?? '0';
            $reputation = $token['reputation'] ?? 'ok';

            if (!$contract || !$symbol)
                continue;
            if ($value === '0' || $value === '')
                continue;

            $out[] = [
                'contract_address' => strtolower($contract),
                'symbol' => $symbol,
                'name' => $token['name'] ?? $symbol,
                'decimals' => (int) $decimals,
                'balance' => (string) $value,
                'icon_url' => $token['icon_url'] ?? null,
                'exchange_rate' => $token['exchange_rate'] ?? null,
                'reputation' => $reputation,
            ];
        }

        return $out;
    }
}
