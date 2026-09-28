<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Seeds the native token of every chain (chains.native_token_id depends on it)
 * plus the major tokens the Phase 1 roadmap asks for (ROADMAP #2, #56).
 *
 * IDEMPOTENT: keyed on (chain_id, contract_address) via updateOrCreate, so
 * re-running is safe. The key deliberately uses the natural key, not the
 * auto-increment id, which is only known after the insert.
 *
 * VERIFICATION STATUS -- READ THIS BEFORE TRUSTING THE CONTRACT ADDRESSES.
 * The native tokens (ETH 18, BNB 18, SOL 9, BTC 8, XRP 6, SUI 9 decimals) are
 * firm. The ERC-20 / SPL contract addresses below are the well-known mainnet
 * addresses but were NOT verified against an issuer registry from this
 * environment. A wrong address means a wrong price and a wrong balance with no
 * error anywhere. Verify each one against the issuer's own registry before
 * enabling price sync in production, and prefer adding them through
 * token_mappings (the manual-override table the project convention already
 * requires) rather than editing this file.
 */
class TokenSeeder extends Seeder
{
    public function run(): void
    {
        $tokens = [
            // ---------------------------------------------------------- native
            // contract_address NULL = the chain's native token. The partial
            // unique index tokens_chain_native_unique allows exactly one of
            // these per chain, which is what makes chains.native_token_id
            // unambiguous.
            ['chain_id' => 'ethereum', 'contract_address' => null, 'symbol' => 'ETH', 'name' => 'Ethereum', 'decimals' => 18, 'coingecko_id' => 'ethereum', 'logo_url' => 'https://assets.coingecko.com/coins/images/279/ethereum.png'],
            ['chain_id' => 'bnb', 'contract_address' => null, 'symbol' => 'BNB', 'name' => 'BNB', 'decimals' => 18, 'coingecko_id' => 'binancecoin', 'logo_url' => 'https://assets.coingecko.com/coins/images/825/bnb-icon2_2x.png'],
            // Base has no native token of its own: gas is ETH and the native
            // balance is an Ethereum balance observed on the Base chain.
            ['chain_id' => 'base', 'contract_address' => null, 'symbol' => 'ETH', 'name' => 'Ethereum', 'decimals' => 18, 'coingecko_id' => 'ethereum', 'logo_url' => 'https://assets.coingecko.com/coins/images/279/ethereum.png'],
            ['chain_id' => 'solana', 'contract_address' => null, 'symbol' => 'SOL', 'name' => 'Solana', 'decimals' => 9, 'coingecko_id' => 'solana', 'logo_url' => 'https://assets.coingecko.com/coins/images/4128/solana.png'],
            ['chain_id' => 'bitcoin', 'contract_address' => null, 'symbol' => 'BTC', 'name' => 'Bitcoin', 'decimals' => 8, 'coingecko_id' => 'bitcoin', 'logo_url' => 'https://assets.coingecko.com/coins/images/1/bitcoin.png'],
            ['chain_id' => 'xrp', 'contract_address' => null, 'symbol' => 'XRP', 'name' => 'XRP', 'decimals' => 6, 'coingecko_id' => 'ripple', 'logo_url' => 'https://assets.coingecko.com/coins/images/44/xrp.png'],
            ['chain_id' => 'sui', 'contract_address' => null, 'symbol' => 'SUI', 'name' => 'Sui', 'decimals' => 9, 'coingecko_id' => 'sui', 'logo_url' => 'https://assets.coingecko.com/coins/images/26375/sui.png'],
            ['chain_id' => 'hyperliquid', 'contract_address' => null, 'symbol' => 'HYPE', 'name' => 'Hyperliquid', 'decimals' => 18, 'coingecko_id' => 'hyperliquid', 'logo_url' => 'https://assets.coingecko.com/coins/images/50882/hyperliquid.jpg'],
            ['chain_id' => 'injective', 'contract_address' => null, 'symbol' => 'INJ', 'name' => 'Injective', 'decimals' => 18, 'coingecko_id' => 'injective-protocol', 'logo_url' => 'https://assets.coingecko.com/coins/images/12882/injective_logo.jpg'],
            ['chain_id' => 'bittensor', 'contract_address' => null, 'symbol' => 'TAO', 'name' => 'Bittensor', 'decimals' => 9, 'coingecko_id' => 'bittensor', 'logo_url' => 'https://assets.coingecko.com/coins/images/28453/bittensor.png'],
            ['chain_id' => 'cardano', 'contract_address' => null, 'symbol' => 'ADA', 'name' => 'Cardano', 'decimals' => 6, 'coingecko_id' => 'cardano', 'logo_url' => 'https://assets.coingecko.com/coins/images/975/cardano.png'],

            // ---------------------------------------------------------- ERC-20
            // Stored PLAINTEXT, and stored LOWERCASE: for EVM, EIP-55 checksum
            // is presentation-only, so a lowercased address is the same
            // address. Normalising here is what makes the
            // (chain_id, contract_address) unique index actually fire.
            ['chain_id' => 'ethereum', 'contract_address' => '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', 'symbol' => 'USDC', 'name' => 'USD Coin', 'decimals' => 6, 'coingecko_id' => 'usd-coin', 'logo_url' => 'https://assets.coingecko.com/coins/images/6319/usdc.png'],
            ['chain_id' => 'ethereum', 'contract_address' => '0xdac17f958d2ee523a2206206994597c13d831ec7', 'symbol' => 'USDT', 'name' => 'Tether', 'decimals' => 6, 'coingecko_id' => 'tether', 'logo_url' => 'https://assets.coingecko.com/coins/images/325/tether.png'],
            ['chain_id' => 'ethereum', 'contract_address' => '0x6b175474e89094c44da98b954eedeac495271d0f', 'symbol' => 'DAI', 'name' => 'Dai', 'decimals' => 18, 'coingecko_id' => 'dai', 'logo_url' => 'https://assets.coingecko.com/coins/images/4943/dai.png'],
            ['chain_id' => 'ethereum', 'contract_address' => '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', 'symbol' => 'WBTC', 'name' => 'Wrapped Bitcoin', 'decimals' => 8, 'coingecko_id' => 'wrapped-bitcoin', 'logo_url' => 'https://assets.coingecko.com/coins/images/7598/wrapped-bitcoin.png'],
            ['chain_id' => 'ethereum', 'contract_address' => '0x514910771af9ca656af840dff83e8264ecf986ca', 'symbol' => 'LINK', 'name' => 'Chainlink', 'decimals' => 18, 'coingecko_id' => 'chainlink', 'logo_url' => 'https://assets.coingecko.com/coins/images/877/chainlink-new-logo.png'],

            ['chain_id' => 'base', 'contract_address' => '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', 'symbol' => 'USDC', 'name' => 'USD Coin', 'decimals' => 6, 'coingecko_id' => 'usd-coin', 'logo_url' => 'https://assets.coingecko.com/coins/images/6319/usdc.png'],

            ['chain_id' => 'bnb', 'contract_address' => '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', 'symbol' => 'USDC', 'name' => 'USD Coin', 'decimals' => 18, 'coingecko_id' => 'usd-coin', 'logo_url' => 'https://assets.coingecko.com/coins/images/6319/usdc.png'],
            ['chain_id' => 'bnb', 'contract_address' => '0x55d398326f99059ff775485246999027b3197955', 'symbol' => 'USDT', 'name' => 'Tether', 'decimals' => 18, 'coingecko_id' => 'tether', 'logo_url' => 'https://assets.coingecko.com/coins/images/325/tether.png'],

            // --------------------------------------------------------- SPL
            // Solana mint addresses are base58 and CASE-SIGNIFICANT, so
            // these are stored verbatim, never lowercased.
            ['chain_id' => 'solana', 'contract_address' => 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'symbol' => 'USDC', 'name' => 'USD Coin', 'decimals' => 6, 'coingecko_id' => 'usd-coin', 'logo_url' => 'https://assets.coingecko.com/coins/images/6319/usdc.png'],
            ['chain_id' => 'solana', 'contract_address' => 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'symbol' => 'USDT', 'name' => 'Tether', 'decimals' => 6, 'coingecko_id' => 'tether', 'logo_url' => 'https://assets.coingecko.com/coins/images/325/tether.png'],
            
            // ------------------------------------------------- Cardano native assets
            // Cardano native assets are identified by a policy_id (not a
            // contract address), stored here in the contract_address column.
            // NIGHT (cNIGHT) is the Midnight token distributed to ADA holders.
            ['chain_id' => 'cardano', 'contract_address' => '0691b2fecca1ac4f53cb6dfb00b7013e561d1f34403b957cbb5af1fa4e49474854', 'symbol' => 'NIGHT', 'name' => 'Midnight', 'decimals' => 6, 'coingecko_id' => 'midnight-3', 'logo_url' => null],
        ];

        $now = now();
        $chainIds = [];

        foreach ($tokens as $token) {
            $chainIds[$token['chain_id']] = true;

            // updateOrInsert (NOT updateOrCreate) because there is no Eloquent
            // model yet and this is the query builder. Keyed on the natural key
            // (chain_id, contract_address) -- the same pair the unique index
            // enforces -- so a re-run updates in place instead of duplicating.
            // Timestamps are set explicitly; the query builder does not
            // maintain them.
            DB::table('tokens')->updateOrInsert(
                [
                    'chain_id' => $token['chain_id'],
                    'contract_address' => $token['contract_address'],
                ],
                [
                    'chain_id' => $token['chain_id'],
                    'contract_address' => $token['contract_address'],
                    'symbol' => $token['symbol'],
                    'name' => $token['name'],
                    'decimals' => $token['decimals'],
                    'coingecko_id' => $token['coingecko_id'],
                    'logo_url' => $token['logo_url'],
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ],
            );
        }

        // Backfill chains.native_token_id now that the native token rows exist.
        // That column is deliberately not a foreign key (circular reference,
        // and SQLite cannot add an FK to an existing table), so nothing keeps
        // it correct after this point -- a maintenance command should re-run
        // this if tokens are ever re-imported from CoinGecko.
        $nativeTokenIds = DB::table('tokens')
            ->whereIn('chain_id', array_keys($chainIds))
            ->whereNull('contract_address')
            ->pluck('id', 'chain_id');

        foreach ($nativeTokenIds as $chainId => $tokenId) {
            DB::table('chains')
                ->where('id', $chainId)
                ->update(['native_token_id' => $tokenId, 'updated_at' => $now]);
        }
    }
}
