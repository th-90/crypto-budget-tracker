<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Cardano balance client via the Koios public REST API.
 *
 * Koios is a community-run Cardano API layer. No API key required on the
 * public tier (5,000 requests/day, 100 req/10s). The endpoint we use:
 *
 *   POST /address_info
 *   body: { "_addresses": ["addr1..."] }
 *
 * Response (trimmed):
 *   [
 *     {
 *       "address": "addr1...",
 *       "balance": "15570000",             <- ADA in lovelace (6 decimals)
 *       "asset_list": [
 *         {
 *           "policy_id": "0691b2fe...4e49474854",
 *           "asset_name": "4e49474854",
 *           "quantity":  "936800000"       <- NIGHT in raw units (6 decimals)
 *         }
 *       ]
 *     }
 *   ]
 *
 * Cardano native assets (like NIGHT/cNIGHT) are identified by their
 * policy_id, which we store in tokens.contract_address for this chain.
 *
 * ADA is identified by the pseudo-denom 'lovelace' — the balance field
 * directly on the address_info row.
 */
class KoiosRpcService
{
    /**
     * @param  array<int, string>  $baseUrls  Koios API base URLs, ordered failover.
     */
    public function __construct(private array $baseUrls)
    {
    }

    /**
     * Returns the balance for a Cardano address and identifier.
     *
     * $identifier can be:
     *   - 'lovelace'  -> returns ADA as a decimal string (6 decimals)
     *   - <policy_id> -> returns the native asset quantity (divided by its
     *                    caller-known decimals; we use 6 by convention here)
     */
    public function getBalance(string $address, string $identifier = 'lovelace'): string
    {
        $data = $this->post('/address_info', ['_addresses' => [$address]]);

        $row = $data[0] ?? null;
        if (!$row) {
            return '0';
        }

        if ($identifier === 'lovelace') {
            // ADA: on the top-level balance field, in lovelace (6 decimals).
            $lovelace = (string) ($row['balance'] ?? '0');
            return $this->scaleDown($lovelace, 6);
        }

        // Native asset: policy_id lives inside each UTXO's asset_list, so
        // we must SUM the quantity across all UTXOs that hold the asset.
        // (Koios does not expose a top-level asset_list on address_info.)
        $totalRaw = '0';

        foreach ($row['utxo_set'] ?? [] as $utxo) {
            foreach ($utxo['asset_list'] ?? [] as $asset) {
                if (($asset['policy_id'] ?? null) === $identifier) {
                    $qty = (string) ($asset['quantity'] ?? '0');
                    $totalRaw = bcadd($totalRaw, $qty, 0);
                }
            }
        }

        if ($totalRaw === '0') {
            return '0';
        }

        // Assume 6 decimals — the same as NIGHT and most Cardano native
        // assets. If a future asset uses different precision, its token
        // row should carry the real decimals and this should be parameterised.
        return $this->scaleDown($totalRaw, 6);
    }

    /**
     * Same decimal helper used by the other sync services.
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

        $int = substr($raw, 0, -$decimals);
        $frac = rtrim(substr($raw, -$decimals), '0');

        return $frac === '' ? $int : "{$int}.{$frac}";
    }

    /**
     * POST with ordered failover across $baseUrls.
     */
    private function post(string $path, array $body): array
    {
        if (empty($this->baseUrls)) {
            throw new RuntimeException('KoiosRpcService has no Koios URLs configured.');
        }

        $lastError = null;

        foreach ($this->baseUrls as $base) {
            try {
                $url = rtrim($base, '/') . $path;

                $response = Http::timeout(20)
                    ->acceptJson()
                    ->withHeaders(['Content-Type' => 'application/json'])
                    ->post($url, $body);

                if ($response->status() === 429) {
                    $lastError = "Koios rate limit (429) at {$url}";
                    continue;
                }

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                $json = $response->json();
                if (!is_array($json)) {
                    $lastError = "Malformed response from {$url}";
                    continue;
                }

                return $json;
            } catch (\Throwable $e) {
                $lastError = "{$base}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All Koios URLs failed. Last error: {$lastError}");
    }
}
