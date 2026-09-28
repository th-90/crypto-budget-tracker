<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * XRP Ledger balance client.
 *
 * XRPL is neither EVM nor Bitcoin-REST. It speaks its own JSON-RPC-over-HTTP
 * dialect:
 *
 *   POST /  {"method": "account_info", "params": [{ "account": "r...", "ledger_index": "validated" }]}
 *   ->    {"result": {"account_data": {"Balance": "312551206"}, "status": "success"}}
 *
 * The Balance field is in DROPS (1 XRP = 1_000_000 drops), returned as a
 * decimal string because it exceeds 32-bit int range.
 *
 * Unfunded accounts (never received any XRP) return:
 *   {"result": {"error": "actNotFound", "status": "error"}}
 *
 * That is NOT a failure — it means zero balance. This service treats it
 * the same as a funded account with Balance=0.
 *
 * No token support in this project's MVP (chains.supports_tokens = false).
 */
class XrpRpcService
{
    /**
     * @param  array<int, string>  $rpcUrls  Ordered failover list.
     */
    public function __construct(private array $rpcUrls) {}

    /**
     * Returns the XRP balance as a decimal string (6 decimals max).
     */
    public function getBalance(string $address): string
    {
        $result = $this->call('account_info', [
            'account'      => $address,
            'ledger_index' => 'validated',
        ]);

        // Unfunded account — not an error, just zero.
        if (($result['error'] ?? null) === 'actNotFound') {
            return '0';
        }

        $drops = $result['account_data']['Balance'] ?? '0';

        return $this->scaleDown((string) $drops, 6);
    }

    /**
     * Same decimal helper used by the other sync services.
     * 1 XRP = 1_000_000 drops => 6 decimals.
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
     * POST with ordered failover.
     *
     * XRPL returns 200 OK even on logical errors, with the error inside
     * the `result` object. So we don't call ->failed() here — we return
     * the result and let the caller decide what to do with it.
     */
    private function call(string $method, array $params): array
    {
        if (empty($this->rpcUrls)) {
            throw new RuntimeException('XrpRpcService has no RPC URLs configured.');
        }

        $lastError = null;

        foreach ($this->rpcUrls as $url) {
            try {
                $response = Http::timeout(15)
                    ->acceptJson()
                    ->post($url, [
                        'method' => $method,
                        'params' => [$params],
                    ]);

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                $json = $response->json();
                if (!is_array($json) || !isset($json['result'])) {
                    $lastError = "Malformed response from {$url}: " . substr($response->body(), 0, 200);
                    continue;
                }

                return $json['result'];
            } catch (\Throwable $e) {
                $lastError = "{$url}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All XRP RPC URLs failed. Last error: {$lastError}");
    }
}
