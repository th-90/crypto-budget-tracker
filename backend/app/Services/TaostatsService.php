<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Bittensor (TAO) balance client via the Taostats REST API.
 *
 * Taostats is the official Bittensor explorer. Its API returns account
 * balances as plain JSON — no SCALE codec, no Substrate RPC, no API key
 * dance beyond the Authorization header.
 *
 * Endpoint:
 *   GET /account/latest/v1?address={ss58}
 *
 * Response (trimmed):
 *   {
 *     "data": [
 *       {
 *         "address": {"ss58": "5HNbf..."},
 *         "balance_free":  "2000818570",
 *         "balance_staked": "0",
 *         "balance_total": "2000818570",
 *         "network": "finney"
 *       }
 *     ]
 *   }
 *
 * All balance fields are RAO as decimal strings. 1 TAO = 1_000_000_000 RAO
 * (9 decimals). We use balance_total (free + staked + reserved) since it
 * reflects the whole position, not just the liquid part.
 */
class TaostatsService
{
    public function __construct(
        private string $baseUrl,
        private string $apiKey,
    ) {}

    /**
     * Returns the wallet's total TAO balance as a decimal string
     * (9 decimals max).
     */
    public function getBalance(string $ss58Address): string
    {
        if ($this->apiKey === '') {
            throw new RuntimeException('Taostats API key is missing. Set TAOSTATS_API_KEY in .env.');
        }

        $url = rtrim($this->baseUrl, '/')
            . '/account/latest/v1?address=' . urlencode($ss58Address);

        $response = Http::timeout(20)
            ->acceptJson()
            ->withHeaders([
                // Taostats takes the raw key, NO "Bearer " prefix.
                'Authorization' => $this->apiKey,
            ])
            ->get($url);

        if ($response->status() === 401) {
            throw new RuntimeException('Taostats rejected the API key (401). Check TAOSTATS_API_KEY.');
        }

        if ($response->status() === 429) {
            throw new RuntimeException('Taostats rate limit hit (429). The scheduler will retry in 5 minutes.');
        }

        if ($response->failed()) {
            throw new RuntimeException(
                "Taostats request failed: HTTP {$response->status()} from {$url}"
            );
        }

        $json = $response->json();
        $row  = $json['data'][0] ?? null;

        // Address not tracked yet — Taostats hasn't seen it. Return zero
        // rather than throwing; the wallet may just be new.
        if (!$row) {
            return '0';
        }

        // balance_total = free + staked + reserved. Decimal string.
        $rao = (string) ($row['balance_total'] ?? '0');

        return $this->scaleDown($rao, 9);
    }

    /**
     * Same decimal helper used by the other sync services.
     * 1 TAO = 1_000_000_000 RAO => 9 decimals.
     */
    private function scaleDown(string $raw, int $decimals): string
    {
        if ($decimals === 0) {
            return $raw;
        }

        $raw = ltrim($raw, '0');
        if ($raw === '') {
            return '0';
        }

        if (strlen($raw) <= $decimals) {
            $raw = str_pad($raw, $decimals + 1, '0', STR_PAD_LEFT);
        }

        $int  = substr($raw, 0, -$decimals);
        $frac = rtrim(substr($raw, -$decimals), '0');

        return $frac === '' ? $int : "{$int}.{$frac}";
    }
}
