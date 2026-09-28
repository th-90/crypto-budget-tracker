<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Sui balance client using the GraphQL endpoint.
 *
 * Sui deprecated JSON-RPC on public fullnodes (July 2026). The GraphQL API
 * is the official replacement. Unlike the other chains, Sui needs:
 *
 *   POST /graphql
 *   { "query": "query($address: SuiAddress!) { address(address: $address) {
 *       balance(coinType: \"0x2::sui::SUI\") { totalBalance } } }",
 *     "variables": { "address": "0x..." } }
 *
 * Response:
 *   { "data": { "address": { "balance": { "totalBalance": "36145862" } } } }
 *
 * Or on error:
 *   { "errors": [ { "message": "..." } ] }
 *
 * The balance is in MIST (1 SUI = 1_000_000_000 MIST), so we scale by 9
 * decimals.
 *
 * Only the native SUI coin is fetched here. Non-native Sui coins (Move
 * objects) would each need their own GraphQL query, which is out of scope
 * for the MVP.
 */
class SuiRpcService
{
    /**
     * @param  array<int, string>  $rpcUrls  Ordered failover list. Each entry
     *                                       is a GraphQL endpoint URL.
     */
    public function __construct(private array $rpcUrls) {}

    /**
     * Returns the SUI balance as a decimal string (9 decimals max).
     */
    public function getBalance(string $address): string
    {
        $query = 'query($address: SuiAddress!) {
            address(address: $address) {
                balance(coinType: "0x2::sui::SUI") {
                    totalBalance
                }
            }
        }';

        $result = $this->call($query, ['address' => $address]);

        // No balance object (address exists but holds no SUI) → zero.
        $totalBalance = $result['data']['address']['balance']['totalBalance'] ?? '0';

        return $this->scaleDown((string) $totalBalance, 9);
    }

    /**
     * Same decimal helper used by the other sync services.
     * 1 SUI = 1_000_000_000 MIST => 9 decimals.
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
     * POST a GraphQL query with ordered failover across $rpcUrls.
     *
     * GraphQL always returns HTTP 200, even for logical errors. The failure
     * signal is the presence of an `errors` array in the body. So we do NOT
     * call ->failed() here.
     */
    private function call(string $query, array $variables): array
    {
        if (empty($this->rpcUrls)) {
            throw new RuntimeException('SuiRpcService has no GraphQL endpoints configured.');
        }

        $lastError = null;

        foreach ($this->rpcUrls as $url) {
            try {
                $response = Http::timeout(15)
                    ->acceptJson()
                    ->post($url, [
                        'query'     => $query,
                        'variables' => $variables,
                    ]);

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                $json = $response->json();
                if (!is_array($json)) {
                    $lastError = "Malformed response from {$url}: " . substr($response->body(), 0, 200);
                    continue;
                }

                // GraphQL-level error (query invalid, endpoint rejected, etc.)
                if (!empty($json['errors'])) {
                    $lastError = "GraphQL error from {$url}: " . json_encode($json['errors']);
                    continue;
                }

                // A valid response without `data` is still an error.
                if (!isset($json['data'])) {
                    $lastError = "No data in response from {$url}: " . substr($response->body(), 0, 200);
                    continue;
                }

                return $json;
            } catch (\Throwable $e) {
                $lastError = "{$url}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All Sui GraphQL endpoints failed. Last error: {$lastError}");
    }
}
