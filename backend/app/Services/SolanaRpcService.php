<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * JSON-RPC client for Solana.
 *
 * Solana uses the same JSON-RPC transport as EVM chains but a completely
 * different method namespace and data model:
 *
 *   - getBalance(address, commitment)         -> { value: <lamports as int> }
 *   - getTokenAccountsByOwner(owner, ...)     -> { value: [ { account: { data: ... } } ] }
 *   - getAccountInfo(mint)                    -> { value: { data: { parsed: { info: { decimals, symbol } } } } }
 *
 * Native balance is in LAMPORTS (1 SOL = 1_000_000_000 lamports).
 * SPL token balances come back in the token's own decimals, which we must
 * fetch per-mint because there is no single "list all tokens with metadata"
 * call that is cheap.
 *
 * Rate limits on the public endpoint are strict (roughly 2-3 req/sec). This
 * is fine for a single-wallet sync but not for bulk operations.
 */
class SolanaRpcService
{
    /**
     * @param  array<int, string>  $rpcUrls  Ordered failover list.
     */
    public function __construct(private array $rpcUrls) {}

    /**
     * Native SOL balance, returned as lamports (integer string).
     */
    public function getNativeBalance(string $address): string
    {
        $result = $this->call('getBalance', [$address]);

        // Result shape: { context: {...}, value: <int> }
        $lamports = $result['value'] ?? 0;

        return (string) $lamports;
    }

    /**
     * Returns every SPL token account owned by the wallet, parsed.
     *
     * Each entry looks like:
     *   [
     *     'mint'     => '<base58 mint address>',
     *     'amount'   => '<raw amount as string>',   // in mint's own decimals
     *     'decimals' => <int>,
     *     'uiAmount' => <float>,                    // already scaled by decimals
     *     'symbol'   => 'USDC' or null if unknown,
     *     'name'     => 'USD Coin' or null,
     *   ]
     *
     * Uses jsonParsed encoding so we don't have to decode base64 account
     * data ourselves. The RPC node does the parsing.
     */
    public function getTokenAccountsByOwner(string $address): array
    {
        $result = $this->call('getTokenAccountsByOwner', [
            $address,
            ['programId' => 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
            ['encoding' => 'jsonParsed'],
        ]);

        $accounts = $result['value'] ?? [];
        $tokens = [];

        foreach ($accounts as $account) {
            try {
                $info   = $account['account']['data']['parsed']['info'] ?? null;
                if (!$info) continue;

                $mint     = $info['mint'] ?? null;
                $amount   = $info['tokenAmount']['amount']     ?? '0';
                $decimals = (int) ($info['tokenAmount']['decimals'] ?? 0);
                $uiAmount = (float) ($info['tokenAmount']['uiAmount'] ?? 0);

                if (!$mint || $uiAmount <= 0) continue;

                // Skip the wrapped SOL mint — it duplicates the native balance.
                if ($mint === 'So11111111111111111111111111111111111111112') continue;

                $tokens[] = [
                    'mint'     => $mint,
                    'amount'   => (string) $amount,
                    'decimals' => $decimals,
                    'uiAmount' => $uiAmount,
                    'symbol'   => null, // filled in by the sync command via token lookup
                ];
            } catch (\Throwable $e) {
                // Malformed account — skip rather than abort the whole sync.
                continue;
            }
        }

        return $tokens;
    }

    /**
     * Converts a raw lamports / token amount string to a decimal string.
     * Solana RPC returns amounts as raw integers, so we divide by 10^decimals.
     */
    public function scaleDown(string $raw, int $decimals): string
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
     * JSON-RPC call with ordered failover across $rpcUrls.
     */
    private function call(string $method, array $params)
    {
        if (empty($this->rpcUrls)) {
            throw new RuntimeException('SolanaRpcService has no RPC URLs configured.');
        }

        $lastError = null;

        foreach ($this->rpcUrls as $url) {
            try {
                $response = Http::timeout(15)
                    ->acceptJson()
                    ->post($url, [
                        'jsonrpc' => '2.0',
                        'id'      => 1,
                        'method'  => $method,
                        'params'  => $params,
                    ]);

                if ($response->failed()) {
                    $lastError = "HTTP {$response->status()} from {$url}";
                    continue;
                }

                $json = $response->json();

                if (isset($json['error'])) {
                    $lastError = "RPC error from {$url}: " . json_encode($json['error']);
                    continue;
                }

                return $json['result'] ?? null;
            } catch (\Throwable $e) {
                $lastError = "{$url}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All Solana RPC URLs failed. Last error: {$lastError}");
    }
}
