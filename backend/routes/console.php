<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
 * Staggered every-five-minutes schedule:
 *
 *   wallets:sync   — hits RPC for every active wallet
 *   prices:refresh — hits CoinGecko for every token with a coingecko_id
 *
 * Staggered by 2 minutes so they don't fire at exactly the same time
 * (different rate limits, different providers, no reason to burst).
 *
 * withoutOverlapping() prevents a slow RPC or CoinGecko response from
 * causing a second invocation to stack up on top of a still-running one.
 *
 * onOneServer() requires a shared cache driver (Redis, database). On a
 * single-process dev setup it is a no-op; on a multi-worker production
 * deployment it ensures the job runs once, not once-per-worker.
 */
Schedule::command('wallets:sync')
    ->everyFiveMinutes()
    ->withoutOverlapping()
    ->onOneServer();

Schedule::command('prices:refresh')
    ->everyFiveMinutes()
    ->withoutOverlapping()
    ->onOneServer();