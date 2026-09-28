<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Bitcoin balance client using Blockstream's Esplora REST API.
 *
 * Blockstream does NOT expose JSON-RPC — it's a REST service, one URL per
 * resource. The relevant endpoint here is:
 *
 *   GET /address/{address}
 *
 * which returns cumulative funded/spent totals (in satoshis) for the address
 * across confirmed history, plus a separate mempool bucket for unconfirmed
 * activity. The current balance is:
 *
 *   confirmed: chain_stats.funded_txo_sum - chain_stats.spent_txo_sum
 *   unconfirmed: mempool_stats.funded_txo_sum - mempool_stats.spent_txo_sum
 *
 * Sum both to include pending deposits/withdrawals in the reported balance.
 *
 * No tokens: Bitcoin has no fungible-token model in this project's MVP.
 *
 * Sats have 8 decimals: 1 BTC = 100_000_000 sats.
 */
class BitcoinRpcService
{
    /**
     * @param  array<int, string>  $baseUrls  Ordered failover list (base URLs, no path).
     */
    public function __construct(private array $baseUrls) {}

    /**
     * Returns the current BTC balance as a decimal string (8 decimals max).
     * Never throws on unknown address — Blockstream returns zero balances.
     */
    public function getBalance(string $address): string
    {
        $data = $this->get("/address/{$address}");

        $chainFunded   = (int) ($data['chain_stats']['funded_txo_sum']   ?? 0);
        $chainSpent    = (int) ($data['chain_stats']['spent_txo_sum']    ?? 0);
        $mempoolFunded = (int) ($data['mempool_stats']['funded_txo_sum'] ?? 0);
        $mempoolSpent  = (int) ($data['mempool_stats']['spent_txo_sum']  ?? 0);

        $sats = $chainFunded - $chainSpent + $mempoolFunded - $mempoolSpent;

        // Can go negative if the mempool is receiving inbound (funded only);
        // guard against that for safety.
        if ($sats < 0) {
            $sats = 0;
        }

        return $this->scaleDown((string) $sats, 8);
    }

    /**
     * Same as the shared helper in the sync commands: divide by 10^decimals.
     * Kept here too so this service is self-contained.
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

    /**
     * GET with ordered failover.
     */
    private function get(string $path): array
    {
        if (empty($this->baseUrls)) {
            throw new RuntimeException('BitcoinRpcService has no base URLs configured.');
        }

        $lastError = null;

        foreach ($this->baseUrls as $base) {
            try {
                $url = rtrim($base, '/') . $path;

                $response = Http::timeout(15)
                    ->acceptJson()
                    ->get($url);

                // Blockstream returns 400 for malformed addresses and
                // 404 for "never seen" addresses. Treat 404 as zero balance.
                if ($response->status() === 404) {
                    return [];
                }

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                return $response->json() ?? [];
            } catch (\Throwable $e) {
                $lastError = "{$base}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All Bitcoin API URLs failed. Last error: {$lastError}");
    }
}
