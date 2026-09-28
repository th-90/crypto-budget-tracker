<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Injective balance client via the Cosmos SDK LCD REST API.
 *
 * Injective is a Cosmos SDK chain: addresses are bech32 ('inj1...'), the
 * native denom is 'inj' with 18 decimals, and the public LCD endpoint speaks
 * standard Cosmos REST:
 *
 *   GET /cosmos/bank/v1beta1/balances/{address}
 *
 * Response:
 *   {
 *     "balances": [
 *       { "denom": "inj", "amount": "100009184010000000000" }
 *     ],
 *     "pagination": { "next_key": null, "total": "1" }
 *   }
 *
 * This adapter only reads the native INJ denom. IBC/peggy tokens (denoms
 * like 'peggy0x...' or 'ibc/...') are ignored for the MVP — chains.supports_tokens
 * is false for Injective.
 *
 * All numeric amounts are decimal strings, converted to human units by
 * dividing by 10^18.
 */
class InjectiveRpcService
{
    /**
     * @param  array<int, string>  $baseUrls  LCD base URLs, ordered failover.
     */
    public function __construct(private array $baseUrls) {}

    /**
     * Returns the INJ balance as a decimal string (18 decimals max).
     */
    public function getBalance(string $address, string $denom = 'inj'): string
    {
        $data = $this->get("/cosmos/bank/v1beta1/balances/{$address}");

        $balances = $data['balances'] ?? [];

        foreach ($balances as $entry) {
            if (($entry['denom'] ?? null) === $denom) {
                return $this->scaleDown((string) $entry['amount'], 18);
            }
        }

        return '0';
    }

    /**
     * Same decimal helper used by the other sync services.
     * Injective native has 18 decimals.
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
     * GET with ordered failover across $baseUrls.
     */
    private function get(string $path): array
    {
        if (empty($this->baseUrls)) {
            throw new RuntimeException('InjectiveRpcService has no LCD URLs configured.');
        }

        $lastError = null;

        foreach ($this->baseUrls as $base) {
            try {
                $url = rtrim($base, '/') . $path;

                $response = Http::timeout(15)
                    ->acceptJson()
                    ->get($url);

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                $json = $response->json();
                if (!is_array($json)) {
                    $lastError = "Malformed response from {$url}";
                    continue;
                }

                // Cosmos LCD returns { "code": N, "message": "..." } on
                // errors, always with HTTP 200. Treat that as a failure.
                if (isset($json['code']) && $json['code'] !== 0) {
                    $lastError = "LCD error from {$url}: " . ($json['message'] ?? 'unknown');
                    continue;
                }

                return $json;
            } catch (\Throwable $e) {
                $lastError = "{$base}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All Injective LCD URLs failed. Last error: {$lastError}");
    }
}
