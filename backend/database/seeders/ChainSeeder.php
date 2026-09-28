<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Seeds the seven chains the frontend already expects.
 *
 * THE `id` VALUES ARE LOAD-BEARING. The frontend has a hardcoded icon map keyed
 * by these exact strings:
 *
 *   frontend/react/src/features/wallet/pages/WalletsPage.tsx:73-81
 *     ethereum  bnb  base  solana  bitcoin  xrp  sui
 *
 * and uses `c.id` both as the <select> option value and as the icon lookup key
 * (WalletsPage.tsx:146) and as the icon lookup key for an existing wallet
 * (WalletsPage.tsx:208). A different spelling -- "BNB Chain", "binance", "eth" --
 * silently renders the generic link glyph instead of the chain icon. There is
 * no error; it just looks broken. Do not rename these ids without changing
 * CHAIN_ICONS in the same commit.
 *
 * IDEMPOTENT: keyed on the natural key, so it can be re-run on a populated
 * database (staging refreshes, tests) without duplicating rows.
 */
class ChainSeeder extends Seeder
{
    /**
     * Every address_regex here is a PCRE pattern, anchored at both ends.
     *
     * These are FORMAT filters only. They are not checksum validation:
     *  - EVM: format is checked here, the EIP-55 checksum separately.
     *  - Solana/XRP/Sui (base58): a regex cannot validate base58check, so the
     *    adapter must additionally decode and check the length (32 bytes for
     *    Solana, 20 for XRP/Sui).
     *  - Bitcoin: the pattern is Bitcoin Core's destination rule (P2PKH, P2SH
     *    and bech32/bech32m).
     */
    public function run(): void
    {
        $chains = [
            [
                'id' => 'ethereum',
                'name' => 'Ethereum',
                'symbol' => 'ETH',
                'address_format' => 'evm',
                'address_regex' => '^0x[a-fA-F0-9]{40}$',
                'coingecko_platform_id' => 'ethereum',
                'explorer_url_template' => 'https://etherscan.io/address/{address}',
                'rpc_urls' => [
                    'https://ethereum-rpc.publicnode.com',
                    'https://eth.llamarpc.com',
                    'https://rpc.ankr.com/eth',
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 1,
            ],
            [
                'id' => 'bnb',
                'name' => 'BNB Smart Chain',
                'symbol' => 'BNB',
                'address_format' => 'evm',
                'address_regex' => '^0x[a-fA-F0-9]{40}$',
                'coingecko_platform_id' => 'binance-smart-chain',
                'explorer_url_template' => 'https://bscscan.com/address/{address}',
                'rpc_urls' => [
                    'https://bsc-rpc.publicnode.com',
                    'https://bsc-dataseed.binance.org',
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 2,
            ],
            [
                'id' => 'base',
                'name' => 'Base',
                'symbol' => 'ETH',
                'address_format' => 'evm',
                'address_regex' => '^0x[a-fA-F0-9]{40}$',
                'coingecko_platform_id' => 'base',
                'explorer_url_template' => 'https://basescan.org/address/{address}',
                'rpc_urls' => [
                    'https://base-rpc.publicnode.com',
                    'https://mainnet.base.org',
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 3,
            ],
            [
                'id' => 'solana',
                'name' => 'Solana',
                'symbol' => 'SOL',
                'address_format' => 'base58',
                'address_regex' => '^[1-9A-HJ-NP-Za-km-z]{32,44}$',
                'coingecko_platform_id' => 'solana',
                'explorer_url_template' => 'https://solscan.io/account/{address}',
                'rpc_urls' => [
                    env('SOLANA_RPC_URL', 'https://api.mainnet-beta.solana.com'),
                    'https://solana-rpc.publicnode.com',
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 4,
            ],
            [
                'id' => 'bitcoin',
                'name' => 'Bitcoin',
                'symbol' => 'BTC',
                // !! READ address_format BEFORE WRITING THE HASHER FOR BITCOIN !!
                //
                // 'bech32' is here because bc1... IS bech32, but the regex
                // below also accepts P2PKH (1...) and P2SH (3...), and those
                // are BASE58 and CASE-SENSITIVE. A hasher that does the
                // documented `bech32 => strtolower()` will therefore lowercase
                // two thirds of valid Bitcoin addresses and produce a real
                // fingerprint COLLISION. Normalise on the address SHAPE, not
                // on the chain.
                'address_format' => 'bech32',
                'address_regex' => '^([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{11,71})$',
                'coingecko_platform_id' => 'bitcoin',
                'explorer_url_template' => 'https://mempool.space/address/{address}',
                'rpc_urls' => [
                    'https://blockstream.info/api',
                ],
                'utxo_based' => true,
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 5,
            ],
            [
                'id' => 'xrp',
                'name' => 'XRP',
                'symbol' => 'XRP',
                'address_format' => 'xrp',
                'address_regex' => '^r[1-9A-HJ-NP-Za-km-z]{24,34}$',
                'coingecko_platform_id' => 'ripple',
                'explorer_url_template' => 'https://xrpscan.com/account/{address}',
                'rpc_urls' => [
                    'https://xrpl-node.xrpl.org/v2',
                ],
                'utxo_based' => false,
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 6,
            ],
            [
                'id' => 'sui',
                'name' => 'Sui',
                'symbol' => 'SUI',
                'address_format' => 'hex',
                'coingecko_platform_id' => 'sui',
                'explorer_url_template' => 'https://suiscan.xyz/mainnet/account/{address}',
                'address_regex' => '^0x[a-fA-F0-9]{64}$',
                'rpc_urls' => [
                    env('SUI_RPC_URL', 'https://fullnode.mainnet.sui.io:443'),
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 7,
            ],
            [
                'id' => 'hyperliquid',
                'name' => 'Hyperliquid',
                'symbol' => 'HYPE',
                'address_format' => 'evm',
                'address_regex' => '^0x[a-fA-F0-9]{40}$',
                'coingecko_platform_id' => 'hyperliquid',
                'explorer_url_template' => 'https://app.hyperliquid.xyz/explorer/address/{address}',
                'rpc_urls' => [
                    'https://rpc.hyperliquid.xyz/evm',
                ],
                'utxo_based' => false,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 8,
            ],
            [
                'id' => 'injective',
                'name' => 'Injective',
                'symbol' => 'INJ',
                'address_format' => 'bech32',
                'address_regex' => '^inj1[a-z0-9]{38}$',
                'coingecko_platform_id' => 'injective',
                'explorer_url_template' => 'https://explorer.injective.network/account/{address}',
                'rpc_urls' => [
                    'https://sentry.lcd.injective.network',
                ],
                'utxo_based' => false,
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 9,
            ],
            [
                'id' => 'bittensor',
                'name' => 'Bittensor',
                'symbol' => 'TAO',
                // SS58 is base58-encoded (Polkadot/Bittensor address scheme).
                // We reuse the 'base58' enum value and dispatch by chain_id
                // in the sync command, so no migration is needed.
                'address_format' => 'base58',
                'address_regex' => '^5[1-9A-HJ-NP-Za-km-z]{47}$',
                'coingecko_platform_id' => 'bittensor',
                'explorer_url_template' => 'https://taostats.io/account/{address}',
                'rpc_urls' => [
                    // Not an RPC endpoint: the TaostatsService uses their REST
                    // API with an API key. Kept in the ordered failover array
                    // for consistency with the other chains.
                    'https://api.taostats.io',
                ],
                'utxo_based' => false,
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 10,
            ],
            [
                'id' => 'cardano',
                'name' => 'Cardano',
                'symbol' => 'ADA',
                'address_format' => 'bech32',
                'address_regex' => '^addr1[a-z0-9]+$',
                'coingecko_platform_id' => 'cardano',
                'explorer_url_template' => 'https://cardanoscan.io/address/{address}',
                'rpc_urls' => [
                    'https://api.koios.rest/api/v1',
                ],
                'utxo_based' => true,
                'supports_tokens' => true,
                'is_active' => true,
                'sort_order' => 11,
            ],
        ];

        $now = now();

        foreach ($chains as $chain) {
            $values = $chain + ['created_at' => $now, 'updated_at' => $now];
            $values['rpc_urls'] = json_encode($chain['rpc_urls'], JSON_THROW_ON_ERROR);

            DB::table('chains')->updateOrInsert(
                ['id' => $chain['id']],
                $values,
            );
        }
    }
}