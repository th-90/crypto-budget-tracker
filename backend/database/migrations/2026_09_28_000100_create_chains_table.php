<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reference data: one row per supported blockchain.
 *
 * PRIMARY KEY IS A NATURAL KEY (a slug), NOT an auto-increment. The frontend
 * keys its chain-icon map off these exact strings
 * (frontend/react/src/features/wallet/pages/WalletsPage.tsx:73-81) and reads
 * `c.id` for both the <select> option value and the icon lookup
 * (WalletsPage.tsx:146, WalletsPage.tsx:208). A surrogate key here would force
 * the API to invent a second identifier and the icons would break.
 *
 * This table contains no PII and no user data: it is safe to expose in full.
 *
 * Reversible: down() drops the table and nothing else.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chains', function (Blueprint $table) {
            // Natural key. Lowercase by convention; there is no CHECK available
            // (see audit: Laravel 11.56.1 has no Blueprint::check() and SQLite
            // cannot ALTER TABLE ADD CONSTRAINT), so the seeder and the
            // validation layer must supply lowercase slugs only.
            $table->string('id', 32)->primary();

            $table->string('name', 64);
            $table->string('symbol', 16);

            // Drives adapter dispatch AND the HMAC normalisation rule.
            //   evm     -> lowercase before hashing (EIP-55 is display-only)
            //   hex     -> lowercase before hashing (Sui: 32 bytes as 0x+64
            //               hex; hex has no case. NOT 'base58' -- the
            //               ed25519 signature scheme is unrelated to the
            //               address text format)
            //   bech32  -> lowercase before hashing (BIP-173 is case-insensitive
            //               input, lowercase-only output)
            //   base58  -> case-SENSITIVE, hash verbatim (Solana)
            //   xrp     -> case-SENSITIVE (base58check), hash verbatim
            // enum() compiles to a real CHECK in CREATE TABLE on BOTH pgsql
            // and sqlite, so the allowed values are enforced by the database.
            //
            // !! TRAP: 'bech32' is NOT sufficient on its own. Bitcoin is seeded
            // as bech32 but its regex also accepts P2PKH (1...) and P2SH
            // (3...), which are BASE58 and case-SENSITIVE. A hasher that keys
            // normalisation off this column alone will lowercase them and
            // collide two different addresses onto one fingerprint (reproduced:
            // 3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy and 3j98t1wpEZ73CNmQviecrnyiWrnqRhWNLy
            //  produce the identical hmac). Normalise on the address SHAPE, not
            // on the chain: lowercase only a bc1... prefix, hash the rest
            // verbatim. See ChainSeeder.php for the full reproduction.
            $table->enum('address_format', ['evm', 'hex', 'base58', 'bech32', 'xrp']);

            // PCRE pattern, anchored (^...$). All seven seeded patterns are
            // linear-time: no nested quantifiers, so no catastrophic
            // backtracking (ReDoS) if an admin edits this column.
            // NOT applied in SQL: PostgreSQL's ~ is POSIX ERE, not PCRE.
            // Applied in PHP with preg_match() only.
            //
            // !! TRAP: the stored value is a BARE pattern with no delimiters.
            // preg_match() requires them. `preg_match($chain->address_regex, $a)`
            // emits "preg_match(): No ending delimiter" and returns false, so
            // EVERY address would be rejected. Callers must wrap it:
            //     preg_match('~' . $chain->address_regex . '~', $address)
            // Verified: the raw call warns and returns 0 for all 7 chains.
            $table->text('address_regex');

            // CoinGecko platform slug (e.g. "binance-smart-chain"). This is the
            // join key into /coins/list?include_platform=true, so it is
            // unique when present. NULL allowed; NULLs are distinct in a unique
            // index on both drivers, so "at most one un-mapped chain" is
            // correctly NOT enforced.
            $table->string('coingecko_platform_id', 64)->nullable();

            $table->string('explorer_url_template', 255)->nullable();

            // ORDERED failover list. Element 0 is preferred. Encoded as a JSON
            // array because order is part of the data.
            // Portability: ->json() emits `json` on PostgreSQL and `text` on
            // SQLite (SQLiteGrammar::typeJson returns 'text'). Both round-trip
            // through Laravel's `array` cast. Deliberately NOT ->jsonb() and
            // deliberately NO GIN index -- both are PostgreSQL-only, and a
            // GIN index is unnecessary: the list is always read whole per chain.
            $table->json('rpc_urls');

            // Bitcoin is UTXO-based and has no token support for the MVP.
            $table->boolean('utxo_based')->default(false);
            $table->boolean('supports_tokens')->default(true);

            // Soft retirement instead of deletion: deleting a chain row that
            // wallets still reference is blocked by the FK on wallets.chain_id.
            $table->boolean('is_active')->default(true);

            $table->smallInteger('sort_order')->default(0);

            // Deliberately NOT a foreign key.
            //  (a) It would be circular: tokens.chain_id -> chains.id and
            //      chains.native_token_id -> tokens.id.
            //  (b) SQLite cannot add a foreign key to an existing table, so
            //      the constraint could only be declared by hand-writing
            //      CREATE TABLE for two dialects. Losing portability to gain
            //      one redundant check is not worth it.
            // Integrity that matters IS enforced: tokens.chain_id has a real FK.
            // Backfilled by the TokenSeeder (native token per chain).
            $table->unsignedBigInteger('native_token_id')->nullable();

            $table->timestamps();

            // ONE index, on the only column that is genuinely a join key.
            // There is deliberately no index on is_active/sort_order: the
            // table is 7 rows and /chains reads it whole, so an index there
            // is pure write cost and would never be chosen by a planner.
            $table->unique('coingecko_platform_id');

            // `symbol` is DELIBERATELY NOT UNIQUE. An earlier draft of this
            // migration had unique(symbol) and it was wrong at the domain
            // level, not merely inconvenient: several chains share a ticker.
            // Base settles in ETH, so chains rows ethereum/ETH and base/ETH
            // are both correct, and arbitrum/optimism/polygon will repeat it.
            // A ticker is a display attribute, not an identifier -- the
            // natural key `id` is the identifier, and coingecko_platform_id
            // below is the external join key. The frontend only ever renders
            // symbol into a <select> label (WalletsPage.tsx:146) and never
            // looks a chain up by it.
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('chains');
    }
};
