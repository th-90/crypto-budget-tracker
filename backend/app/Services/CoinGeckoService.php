<?php

namespace App\Services;

use App\Models\Balance;
use App\Models\Token;
use Illuminate\Support\Facades\Http;

/**
 * Fetches token prices from CoinGecko (free /coins/markets endpoint) and
 * writes them into the denormalized `balances.price_usd` and `balances.value_usd`
 * columns.
 *
 * Also exposes lookupContract() which resolves a token's CoinGecko ID by
 * (platform, contract address). Used by the EVM sync to distinguish real
 * tokens (LINK, MORPHO) from spam airdrops (which CoinGecko refuses to list).
 */
class CoinGeckoService
{
    private string $baseUrl = 'https://api.coingecko.com/api/v3';

    /**
     * Refresh all tokens that have a coingecko_id, then fan the new prices
     * out to every related balances row.
     */
    public function refreshAll(): void
    {
        $ids = Token::query()
            ->whereNotNull('coingecko_id')
            ->distinct()
            ->pluck('coingecko_id')
            ->all();

        if (empty($ids)) {
            return;
        }

        foreach (array_chunk($ids, 100) as $chunk) {
            $this->refreshChunk($chunk);
        }
    }

    /**
     * @param  array<int, string>  $coingeckoIds
     */
    private function refreshChunk(array $coingeckoIds): void
    {
        try {
            $response = Http::timeout(20)
                ->withHeaders($this->headers())
                ->retry(2, 500)
                ->get("{$this->baseUrl}/coins/markets", [
                    'vs_currency' => 'usd',
                    'ids' => implode(',', $coingeckoIds),
                    'per_page' => 250,
                    'page' => 1,
                    'sparkline' => 'false',
                ]);
        } catch (\Throwable $e) {
            // Http::retry throws on repeated failures (e.g. 429 rate limit).
            // Log and return so the scheduled job doesn't crash.
            logger()->warning('CoinGecko /coins/markets request failed', [
                'ids_count' => count($coingeckoIds),
                'error' => $e->getMessage(),
            ]);
            return;
        }

        if ($response->failed()) {
            logger()->warning('CoinGecko /coins/markets non-2xx', [
                'status' => $response->status(),
                'body' => substr($response->body(), 0, 500),
            ]);
            return;
        }

        $now = now();

        foreach ($response->json() as $coin) {
            $coingeckoId = $coin['id'] ?? null;
            if (!$coingeckoId) {
                continue;
            }

            $price = (float) ($coin['current_price'] ?? 0);
            $logo = $coin['image'] ?? null;

            $tokenIds = Token::where('coingecko_id', $coingeckoId)->pluck('id');

            if ($tokenIds->isEmpty()) {
                continue;
            }

            if ($logo) {
                Token::whereIn('id', $tokenIds)->update(['logo_url' => $logo]);
            }

            Balance::whereIn('token_id', $tokenIds)
                ->get()
                ->each(function (Balance $balance) use ($price, $now) {
                    $qty = (float) $balance->quantity;
                    $balance->update([
                        'price_usd' => $price,
                        'value_usd' => $qty * $price,
                        'fetched_at' => $now,
                    ]);
                });
        }
    }

    /**
     * Resolve a token's CoinGecko ID by (platform, contract address).
     *
     * Uses /coins/{platform}/contract/{address}. Returns null if CoinGecko
     * doesn't know the contract (which usually means it's a memecoin or
     * spam airdrop).
     *
     * $platform must be the CoinGecko platform slug from the chains table
     * (chains.coingecko_platform_id): 'ethereum', 'base',
     * 'binance-smart-chain', etc.
     *
     * Returns:
     *   [
     *     'coingecko_id' => 'chainlink',
     *     'symbol'       => 'LINK',
     *     'name'         => 'Chainlink',
     *     'logo_url'     => 'https://...',
     *   ]
     * or null.
     */
    public function lookupContract(string $platform, string $contractAddress): ?array
    {
        $contractAddress = strtolower($contractAddress);

        try {
            $response = Http::timeout(10)
                ->withHeaders($this->headers())
                ->get("{$this->baseUrl}/coins/{$platform}/contract/{$contractAddress}");

            if ($response->status() === 404) {
                return null;
            }

            if ($response->failed()) {
                logger()->warning('CoinGecko contract lookup failed', [
                    'platform' => $platform,
                    'contract' => $contractAddress,
                    'status' => $response->status(),
                ]);
                return null;
            }

            $json = $response->json();
            if (!is_array($json) || !isset($json['id'])) {
                return null;
            }

            return [
                'coingecko_id' => $json['id'],
                'symbol' => strtoupper($json['symbol'] ?? ''),
                'name' => $json['name'] ?? '',
                'logo_url' => $json['image']['large']
                    ?? $json['image']['small']
                    ?? null,
            ];
        } catch (\Throwable $e) {
            logger()->warning('CoinGecko contract lookup exception', [
                'platform' => $platform,
                'contract' => $contractAddress,
                'error' => $e->getMessage(),
            ]);
            return null;
        }
    }

    private function headers(): array
    {
        $headers = ['Accept' => 'application/json'];

        if ($key = env('COINGECKO_API_KEY')) {
            $headers['x-cg-demo-api-key'] = $key;
        }

        return $headers;
    }
}