<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Minimal JSON-RPC client for EVM chains.
 *
 * Reads chain->rpc_urls (an ordered array from the chains table) and tries
 * them in order — element 0 is preferred. If one URL fails (network error,
 * HTTP error, JSON-RPC error), the next is tried. Only when ALL fail does
 * the call throw.
 *
 * Handles 256-bit integers via bcmath, because PHP's int maxes out at 64 bits
 * and token balances routinely exceed that.
 */
class EvmRpcService
{
    /**
     * @param  array<int, string>  $rpcUrls  Ordered failover list.
     */
    public function __construct(private array $rpcUrls) {}

    /**
     * Native coin balance (in wei) for a wallet address.
     * Returns a 0x-prefixed hex string, or '0x0' if the address has none.
     */
    public function getNativeBalance(string $address): string
    {
        return $this->call('eth_getBalance', [$address, 'latest']);
    }

    /**
     * ERC-20 balance: balanceOf(address) → uint256.
     * Returns a 0x-prefixed hex string.
     */
    public function getErc20Balance(string $tokenAddress, string $walletAddress): string
    {
        // balanceOf(address) selector = 0x70a08231
        $padded = str_pad(substr($walletAddress, 2), 64, '0', STR_PAD_LEFT);
        $data   = '0x70a08231' . $padded;

        $result = $this->call('eth_call', [
            ['to' => $tokenAddress, 'data' => $data],
            'latest',
        ]);

        return $result ?: '0x0';
    }

    /**
     * Convert a 0x-prefixed hex string of arbitrary length to a decimal string.
     * Uses bcmath so 256-bit values do not overflow PHP's int.
     */
    public function hexToDecimalString(?string $hex): string
    {
        if (!$hex || $hex === '0x' || $hex === '0x0') {
            return '0';
        }

        $hex = ltrim($hex, '0x');
        if ($hex === '') {
            return '0';
        }

        $dec = '0';
        foreach (str_split($hex) as $char) {
            $dec = bcadd(bcmul($dec, '16', 0), (string) hexdec($char), 0);
        }

        return $dec;
    }

    /**
     * JSON-RPC call with ordered failover across $rpcUrls.
     */
    private function call(string $method, array $params): string
    {
        if (empty($this->rpcUrls)) {
            throw new RuntimeException('EvmRpcService has no RPC URLs configured.');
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

                return (string) ($json['result'] ?? '0x0');
            } catch (\Throwable $e) {
                $lastError = "{$url}: {$e->getMessage()}";
            }
        }

        throw new RuntimeException("All RPC URLs failed. Last error: {$lastError}");
    }
}
