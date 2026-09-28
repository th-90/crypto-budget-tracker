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
     * Every address_regex here is a PCRE pattern, anchored at both ends. All
     * seven were executed against known-good and known-bad vectors; see the
     * audit file for the command and its output.
     *
     * These are FORMAT filters only. They are not checksum validation:
     *  - EVM: format is checked here, the EIP-55 checksum separately
     *    (AGENTS.md:94, ROADMAP #11). EIP-55 is mixed case, so a lowercase
     *    0x-prefixed 40-hex string is still a well-formed address.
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
                // Public endpoints. Rate limited and run by third parties --
                // replace with a paid provider key before production. See the
                // audit's warning: once a provider key is in the URL, that URL
                // becomes a credential and must live in the secret store, not
                // in a seeded row.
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
                // 32-44 base58 characters, excluding 0 O I l. Solana addresses
                // are 32 raw bytes with no checksum, so the adapter must
                // decode and confirm 32 bytes -- this only bounds the shape.
                'address_regex' => '^[1-9A-HJ-NP-Za-km-z]{32,44}$',
                'coingecko_platform_id' => 'solana',
                'explorer_url_template' => 'https://solscan.io/account/{address}',
                'rpc_urls' => [
                    // Per ROADMAP open question #4 and SESSION_NOTES decision
                    // #4, Helius is the intended provider. The project env
                    // var is documented in the audit; it is deliberately NOT
                    // interpolated here so no secret can end up in a seeded row.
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
                'address_format' => 'bech32',
                // Bitcoin Core's IsValidDestination rule: P2PKH, P2SH and
                // bech32/bech32m. Case-insensitive; lowercase before hashing.
                'address_regex' => '^([13][a-km-zA-HJ-NP-Z1-9]{25,34}|bc1[ac-hj-np-z02-9]{11,71})$',
                'coingecko_platform_id' => 'bitcoin',
                'explorer_url_template' => 'https://mempool.space/address/{address}',
                'rpc_urls' => [
                    // Not a JSON-RPC endpoint: the Bitcoin adapter uses the
                    // Blockstream REST API per AGENTS.md:116. Kept in the
                    // ordered failover array so the "never hardcode a URL"
                    // rule holds for this chain too.
                    'https://blockstream.info/api',
                ],
                'utxo_based' => true,
                // No token support for the MVP (AGENTS.md:119).
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 5,
            ],
            [
                'id' => 'xrp',
                'name' => 'XRP',
                'symbol' => 'XRP',
                'address_format' => 'xrp',
                // Classic address: 'r' + 24-34 base58 characters. base58check
                // is case-SIGNIFICANT, so hash verbatim -- never lowercase.
                'address_regex' => '^r[1-9A-HJ-NP-Za-km-z]{24,34}$',
                'coingecko_platform_id' => 'ripple',
                'explorer_url_template' => 'https://xrpscan.com/account/{address}',
                'rpc_urls' => [
                    'https://xrpl-node.xrpl.org/v2',
                ],
                'utxo_based' => false,
                // ROADMAP open question #3 is unresolved: issued-currency
                // mapping to CoinGecko is not reliable yet, so native only.
                'supports_tokens' => false,
                'is_active' => true,
                'sort_order' => 6,
            ],
            [
                'id' => 'sui',
                'name' => 'Sui',
                'symbol' => 'SUI',
                // NOT 'base58': a Sui address is 32 raw bytes rendered as
                // 0x + 64 hex characters. Hex has no case, so it is hashed
                // lowercase like EVM. The signature scheme (ed25519) has
                // nothing to do with the address text format.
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
        ];

        $now = now();

        foreach ($chains as $chain) {
            // rpc_urls MUST be encoded here. The query builder applies no casts
            // (only Eloquent's `array` cast does that), so a raw PHP array
            // bound to this column raises "Array to string conversion" and the
            // insert is rejected. Verified failing before this line existed:
            //   Array to string conversion (Connection: sqlite, SQL: insert
            //   into "chains" (... "rpc_urls" ...) values (..., ?, ...))
            $values = $chain + ['created_at' => $now, 'updated_at' => $now];
            $values['rpc_urls'] = json_encode($chain['rpc_urls'], JSON_THROW_ON_ERROR);

            // updateOrInsert (NOT updateOrCreate) because there is no Eloquent
            // model yet and this is the query builder. Keyed on the natural key
            // so re-running is idempotent. Timestamps are set explicitly --
            // unlike Eloquent, the query builder does not maintain them.
            DB::table('chains')->updateOrInsert(
                ['id' => $chain['id']],
                $values,
            );
        }
    }
}
