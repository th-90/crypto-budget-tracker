<?php

namespace App\Console\Commands;

use App\Services\CoinGeckoService;
use Illuminate\Console\Command;

/**
 * Fetches current USD prices from CoinGecko and fans them out to every
 * balances row whose token has a coingecko_id.
 *
 * Separate from wallets:sync because the failure domains are different:
 * a slow or rate-limited CoinGecko must not prevent on-chain balances
 * from being refreshed, and vice versa.
 */
class RefreshTokenPrices extends Command
{
    protected $signature = 'prices:refresh';

    protected $description = 'Refresh USD prices for all tracked tokens from CoinGecko';

    public function handle(CoinGeckoService $coingecko): int
    {
        $this->info('Refreshing token prices from CoinGecko...');
        $coingecko->refreshAll();
        $this->info('Done.');

        return self::SUCCESS;
    }
}
