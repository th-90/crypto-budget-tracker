<?php

namespace App\Console\Commands;

use App\Models\Balance;
use App\Models\Token;
use App\Models\Wallet;
use App\Services\EvmRpcService;
use App\Services\SolanaRpcService;
use App\Services\BitcoinRpcService;
use App\Services\XrpRpcService;
use App\Services\SuiRpcService;
use App\Services\InjectiveRpcService;
use App\Services\TaostatsService;
use App\Services\KoiosRpcService;
use App\Services\BlockscoutService;
use App\Services\CoinGeckoService;
use App\Services\SyncErrorSanitiser;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

/**
 * Fetches the current on-chain balance of every active wallet and upserts
 * one row per (wallet, token) in the balances table.
 *
 * Dispatches by chain->address_format:
 *   evm      -> EvmRpcService (eth_getBalance / balanceOf) + Blockscout discovery
 *   base58   -> SolanaRpcService (getBalance / getTokenAccountsByOwner)
 *   bech32   -> BitcoinRpcService (Blockstream REST)
 *   xrp      -> XrpRpcService (account_info)
 *   hex      -> SuiRpcService (GraphQL address/balance)
 *
 * Prices are NOT fetched here — the prices:refresh command handles that.
 */
class SyncWalletBalances extends Command
{
    protected $signature = 'wallets:sync
                            {--wallet= : Sync a single wallet by ID}';

    protected $description = 'Fetch on-chain balances for active wallets via RPC';

    public function handle(): int
    {
        $query = Wallet::with('chain')->where('is_active', true);

        if ($id = $this->option('wallet')) {
            $query->where('id', $id);
        }

        $wallets = $query->get();

        if ($wallets->isEmpty()) {
            $this->info('No wallets to sync.');
            return self::SUCCESS;
        }

        $this->info("Syncing {$wallets->count()} wallet(s)...");

        foreach ($wallets as $wallet) {
            $this->syncOne($wallet);
        }

        $this->info('Done.');
        return self::SUCCESS;
    }

    private function syncOne(Wallet $wallet): void
    {
        $chain = $wallet->chain;

        if (!$chain) {
            $this->warn("  wallet {$wallet->id}: unknown chain {$wallet->chain_id}");
            return;
        }

        if (empty($chain->rpc_urls)) {
            $this->warn("  wallet {$wallet->id} ({$chain->id}): no RPC URLs configured");
            return;
        }

        try {
            // Dispatch on chain_id first for chains that share an
            // address_format with another chain:
            //   injective  -> bech32 (same as bitcoin)
            //   bittensor  -> base58 (same as solana)
            $specialChains = ['injective', 'bittensor', 'cardano'];

            if (in_array($chain->id, $specialChains, true)) {
                match ($chain->id) {
                    'injective' => $this->syncInjectiveWallet($wallet),
                    'bittensor' => $this->syncBittensorWallet($wallet),
                    'cardano' => $this->syncCardanoWallet($wallet),
                };
            } else {
                match ($chain->address_format) {
                    'evm' => $this->syncEvmWallet($wallet),
                    'base58' => $this->syncSolanaWallet($wallet),
                    'bech32' => $this->syncBitcoinWallet($wallet),
                    'xrp' => $this->syncXrpWallet($wallet),
                    'hex' => $this->syncSuiWallet($wallet),
                    default => $this->line("  wallet {$wallet->id} ({$chain->id}): skipped — format '{$chain->address_format}' not implemented yet"),
                };
            }

            $wallet->update([
                'last_synced_at' => now(),
                'sync_error' => null,
                'sync_error_at' => null,
            ]);
        } catch (\Throwable $e) {
            // Sanitise ONCE, for all three sinks, and never let the raw
            // message leave the process. The chain adapters format the full
            // request URL into their error text (BitcoinRpcService.php:111,
            // InjectiveRpcService.php:102/108/115, TaostatsService.php:72-74)
            // and the address is in that URL, so the previous version of this
            // catch wrote a plaintext wallet address into the DB column, the
            // log and the API response. The raw message is dropped from the
            // log too rather than kept "server-side only":
            // project-docs/AGENTS.md:93 says never to log a decrypted address,
            // and a scheduler or queue worker writing to stdout is still a log.
            // The wallet id and chain id below are how an operator finds the
            // wallet that failed; the address itself stays in
            // address_encrypted and nowhere else.
            $reason = (new SyncErrorSanitiser())->sanitise($e->getMessage());

            Log::warning('wallet sync failed', [
                'wallet_id' => $wallet->id,
                'chain'     => $chain->id,
                'exception' => $e::class,
                'error'     => $reason,
            ]);

            $this->error("  wallet {$wallet->id} ({$chain->id}): {$reason}");

            $wallet->update([
                'sync_error' => $reason,
                'sync_error_at' => now(),
            ]);
        }
    }

    // ---------------------------------------------------------------- EVM

    private function syncEvmWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new EvmRpcService($chain->rpc_urls);
        $coingeckoService = new CoinGeckoService();
        $address = $wallet->plainAddress();
        $now = now();

        // -------------------------------------------------------- native
        $native = $chain->nativeToken;
        if ($native) {
            $rawHex = $rpc->getNativeBalance($address);
            $wei = $rpc->hexToDecimalString($rawHex);
            $quantity = $this->scaleDown($wei, $native->decimals);

            $this->upsertBalance($wallet, $native, $quantity, $now);
            $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
        } else {
            $this->warn("  [{$chain->id}] native token not seeded");
        }

        // ------------------------------------------------- seeded ERC-20s
        $tokens = Token::where('chain_id', $chain->id)
            ->whereNotNull('contract_address')
            ->where('is_active', true)
            ->get();

        foreach ($tokens as $token) {
            try {
                $rawHex = $rpc->getErc20Balance($token->contract_address, $address);
                $wei = $rpc->hexToDecimalString($rawHex);
                $quantity = $this->scaleDown($wei, $token->decimals);

                $this->upsertBalance($wallet, $token, $quantity, $now);
            } catch (\Throwable $e) {
                $this->warn("    {$token->symbol}: {$e->getMessage()}");
            }
        }

        // ------------------------------------ auto-discover via Blockscout
        $blockscoutUrl = config("blockscout.urls.{$chain->id}");
        if (!$blockscoutUrl) {
            return;
        }

        try {
            $blockscout = new BlockscoutService($blockscoutUrl);
            $discovered = $blockscout->getErc20Balances($address);
        } catch (\Throwable $e) {
            $this->warn("    Blockscout discovery failed: {$e->getMessage()}");
            return;
        }

        $newTokens = 0;
        $newBalances = 0;
        $hiddenSpam = 0;

        foreach ($discovered as $entry) {
            try {
                // Disambiguate symbol collisions. The schema has a unique
                // (chain_id, symbol) constraint; several spam tokens reuse
                // the generic symbol "ERC20" or "TOKEN". If the symbol is
                // already taken by a different contract on this chain,
                // append a short contract prefix.
                $symbol = $entry['symbol'];

                $symbolTaken = Token::where('chain_id', $chain->id)
                    ->where('symbol', $symbol)
                    ->where(function ($q) use ($entry) {
                        $q->whereNull('contract_address')
                            ->orWhere('contract_address', '!=', $entry['contract_address']);
                    })
                    ->exists();

                if ($symbolTaken) {
                    $symbol = $symbol . '-' . substr($entry['contract_address'], 2, 6);
                }

                $token = Token::firstOrCreate(
                    [
                        'chain_id' => $chain->id,
                        'contract_address' => $entry['contract_address'],
                    ],
                    [
                        'symbol' => $symbol,
                        'name' => $entry['name'],
                        'decimals' => $entry['decimals'],
                        'coingecko_id' => null,
                        'logo_url' => $entry['icon_url'],
                        'is_active' => true,
                    ]
                );

                if ($token->wasRecentlyCreated) {
                    $newTokens++;
                }

                if ($token->decimals !== $entry['decimals']) {
                    $token->update(['decimals' => $entry['decimals']]);
                }

                // Resolve CoinGecko ID by contract address if we don't have it.
                if ($token->coingecko_id === null && $chain->coingecko_platform_id) {
                    $meta = $coingeckoService->lookupContract(
                        $chain->coingecko_platform_id,
                        $entry['contract_address']
                    );
                    if ($meta) {
                        $token->update([
                            'coingecko_id' => $meta['coingecko_id'],
                            'symbol' => $meta['symbol'] ?: $token->symbol,
                            'name' => $meta['name'] ?: $token->name,
                            'logo_url' => $meta['logo_url'] ?: $token->logo_url,
                        ]);
                        $token->refresh();
                    }
                }

                if (!$token->logo_url && $entry['icon_url']) {
                    $token->update(['logo_url' => $entry['icon_url']]);
                }

                $quantity = $this->scaleDown($entry['balance'], $entry['decimals']);

                $isSpam = $entry['reputation'] !== 'ok';
                $hasNoPrice = $token->coingecko_id === null;
                $shouldHide = $isSpam || $hasNoPrice;

                Balance::updateOrCreate(
                    ['wallet_id' => $wallet->id, 'token_id' => $token->id],
                    [
                        'quantity' => $quantity,
                        'fetched_at' => $now,
                        'is_hidden' => $shouldHide,
                    ]
                );

                $newBalances++;
                if ($shouldHide) {
                    $hiddenSpam++;
                }
            } catch (\Throwable $e) {
                $this->warn("    token {$entry['contract_address']} skipped: {$e->getMessage()}");
                continue;
            }
        }

        if ($newTokens > 0 || $newBalances > 0) {
            $this->line("  [{$chain->id}] Blockscout: +{$newTokens} new tokens, {$newBalances} balances ({$hiddenSpam} hidden)");
        }
    }

    // ------------------------------------------------------------- Solana

    private function syncSolanaWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new SolanaRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if ($native) {
            $lamports = $rpc->getNativeBalance($address);
            $quantity = $rpc->scaleDown($lamports, $native->decimals);

            $this->upsertBalance($wallet, $native, $quantity, $now);
            $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
        }

        $splTokens = $rpc->getTokenAccountsByOwner($address);

        // Same CoinGecko service used for EVM — Solana also has a
        // coingecko_platform_id ('solana') for contract lookups.
        $coingeckoService = new CoinGeckoService();

        $hiddenCount = 0;

        foreach ($splTokens as $spl) {
            $token = Token::firstOrCreate(
                [
                    'chain_id' => $chain->id,
                    'contract_address' => $spl['mint'],
                ],
                [
                    'symbol' => $this->shortMintSymbol($spl['mint']),
                    'name' => 'Unknown SPL token',
                    'decimals' => $spl['decimals'],
                    'coingecko_id' => null,
                    'is_active' => true,
                ]
            );

            if ($token->decimals !== $spl['decimals']) {
                $token->update(['decimals' => $spl['decimals']]);
            }

            // Resolve CoinGecko ID by contract (mint) if we don't have it.
            if ($token->coingecko_id === null && $chain->coingecko_platform_id) {
                $meta = $coingeckoService->lookupContract(
                    $chain->coingecko_platform_id,
                    $spl['mint']
                );
                if ($meta) {
                    $token->update([
                        'coingecko_id' => $meta['coingecko_id'],
                        'symbol' => $meta['symbol'] ?: $token->symbol,
                        'name' => $meta['name'] ?: $token->name,
                        'logo_url' => $meta['logo_url'] ?: $token->logo_url,
                    ]);
                    $token->refresh();
                }
            }

            $quantity = $rpc->scaleDown($spl['amount'], $spl['decimals']);

            // Same auto-hide rule as EVM: hide tokens with no CoinGecko ID.
            $hasNoPrice = $token->coingecko_id === null;

            Balance::updateOrCreate(
                ['wallet_id' => $wallet->id, 'token_id' => $token->id],
                [
                    'quantity' => $quantity,
                    'fetched_at' => $now,
                    'is_hidden' => $hasNoPrice,
                ]
            );

            if ($hasNoPrice) {
                $hiddenCount++;
            }

            $this->line("  [{$chain->id}] {$token->symbol} = {$quantity}" . ($hasNoPrice ? ' (hidden)' : ''));
        }

        if ($hiddenCount > 0) {
            $this->line("  [{$chain->id}] {$hiddenCount} unpriced SPL tokens hidden");
        }
    }

    // ------------------------------------------------------------ Bitcoin

    private function syncBitcoinWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new BitcoinRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if (!$native) {
            $this->warn("  [{$chain->id}] native token not seeded");
            return;
        }

        $quantity = $rpc->getBalance($address);

        $this->upsertBalance($wallet, $native, $quantity, $now);
        $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
    }

    // ---------------------------------------------------------------- XRP

    private function syncXrpWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new XrpRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if (!$native) {
            $this->warn("  [{$chain->id}] native token not seeded");
            return;
        }

        $quantity = $rpc->getBalance($address);

        $this->upsertBalance($wallet, $native, $quantity, $now);
        $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
    }

    // ---------------------------------------------------------------- Sui

    private function syncSuiWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new SuiRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if (!$native) {
            $this->warn("  [{$chain->id}] native token not seeded");
            return;
        }

        $quantity = $rpc->getBalance($address);

        $this->upsertBalance($wallet, $native, $quantity, $now);
        $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
    }

    // ------------------------------------------------------------ Injective

    private function syncInjectiveWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new InjectiveRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if (!$native) {
            $this->warn("  [{$chain->id}] native token not seeded");
            return;
        }

        $quantity = $rpc->getBalance($address);

        $this->upsertBalance($wallet, $native, $quantity, $now);
        $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
    }

    // ---------------------------------------------------------- Bittensor

    private function syncBittensorWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;

        $apiKey = config('services.taostats.api_key');
        if (!$apiKey) {
            $this->warn("  [{$chain->id}] Taostats API key not configured");
            return;
        }

        $svc = new TaostatsService(
            config('services.taostats.base_url'),
            $apiKey
        );

        $address = $wallet->plainAddress();
        $now = now();

        $native = $chain->nativeToken;
        if (!$native) {
            $this->warn("  [{$chain->id}] native token not seeded");
            return;
        }

        $quantity = $svc->getBalance($address);

        $this->upsertBalance($wallet, $native, $quantity, $now);
        $this->line("  [{$chain->id}] native {$native->symbol} = {$quantity}");
    }

    // ------------------------------------------------------------ Cardano

    private function syncCardanoWallet(Wallet $wallet): void
    {
        $chain = $wallet->chain;
        $rpc = new KoiosRpcService($chain->rpc_urls);
        $address = $wallet->plainAddress();
        $now = now();

        // ---- ADA (native) ----
        $native = $chain->nativeToken;
        if ($native) {
            $ada = $rpc->getBalance($address, 'lovelace');
            $this->upsertBalance($wallet, $native, $ada, $now);
            $this->line("  [{$chain->id}] native {$native->symbol} = {$ada}");
        } else {
            $this->warn("  [{$chain->id}] native token not seeded");
        }

        // ---- Native assets (NIGHT and any other policy-id tokens) ----
        // Cardano native assets use their policy_id as the identifier in
        // tokens.contract_address. Iterate every non-native token we have
        // seeded for this chain and fetch each one individually.
        $tokens = Token::where('chain_id', $chain->id)
            ->whereNotNull('contract_address')
            ->where('is_active', true)
            ->get();

        foreach ($tokens as $token) {
            try {
                $quantity = $rpc->getBalance($address, $token->contract_address);
                $this->upsertBalance($wallet, $token, $quantity, $now);
                $this->line("  [{$chain->id}] {$token->symbol} = {$quantity}");
            } catch (\Throwable $e) {
                $this->warn("    {$token->symbol}: {$e->getMessage()}");
            }
        }
    }

    /**
     * First 4 chars of the mint + last 2, prefixed so it's obviously a placeholder.
     */
    private function shortMintSymbol(string $mint): string
    {
        if (strlen($mint) <= 8) {
            return $mint;
        }

        return substr($mint, 0, 4) . '…' . substr($mint, -2);
    }

    // -------------------------------------------------------- shared utils

    private function upsertBalance(Wallet $wallet, Token $token, string $quantity, $now): void
    {
        Balance::updateOrCreate(
            ['wallet_id' => $wallet->id, 'token_id' => $token->id],
            [
                'quantity' => $quantity,
                'fetched_at' => $now,
            ]
        );
    }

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
}