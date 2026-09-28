<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Reference data: a token that can be held on a chain.
 *
 * Contract addresses are PUBLIC chain data, not PII, so they are stored in
 * PLAINTEXT. They must stay queryable (the duplicate-detection rule below) and
 * must be returned by the API (frontend/react/.../WalletsPage.tsx:24 declares
 * `contract_address: string | null`). Encrypting them would make both
 * impossible. Only wallet addresses are encrypted.
 *
 * `contract_address IS NULL` means "the chain's native token". There is no
 * separate is_native column: a second copy of the same fact is a second thing
 * that can drift. The API derives it, and the frontend already treats NULL as
 * native (WalletsPage.tsx:256 keys on `contract_address || 'native'`).
 *
 * Reversible: down() drops the table. The partial unique index goes with it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tokens', function (Blueprint $table) {
            $table->id();

            $table->string('chain_id', 32);

            $table->string('symbol', 32);
            $table->string('name', 128);
            $table->string('contract_address', 128)->nullable();

            // 0-30. The upper bound is a consequence of balances.quantity being
            // DECIMAL(65,30): 30 fractional digits is the most any tracked
            // quantity can carry, so a token with 31+ decimals is not
            // representable and must be rejected rather than silently rounded.
            // NOT enforced by a CHECK (no portable CHECK available -- see
            // audit); the validation layer must apply integer|min:0|max:30.
            $table->unsignedTinyInteger('decimals');

            // Join key into CoinGecko /simple/price and /coins/markets.
            $table->string('coingecko_id', 64)->nullable();
            $table->string('logo_url', 512)->nullable();

            // Soft retirement. A token is never hard-deleted while a balance
            // references it (FK below), so is_active is the deprecation path.
            $table->boolean('is_active')->default(true);

            $table->timestamps();

            $table->foreign('chain_id')
                ->references('id')->on('chains')
                ->restrictOnDelete();

            // One token row per (chain, symbol) -- a chain cannot list two
            // different tokens under the same ticker.
            $table->unique(['chain_id', 'symbol'], 'tokens_chain_symbol_unique');

            // One token row per (chain, contract). Also serves every
            // "tokens on this chain" lookup, so no extra index is needed.
            $table->unique(['chain_id', 'contract_address'], 'tokens_chain_contract_unique');

            // Price sync: WHERE coingecko_id IN (...). Low cardinality per row
            // but high value to a different query than the uniques above.
            $table->index('coingecko_id');
        });

        // The native-token half of the rule above. A plain
        // UNIQUE(chain_id, contract_address) CANNOT enforce it: NULLs are
        // distinct in a unique index on both PostgreSQL and SQLite, so any
        // number of native rows would be accepted. Verified:
        //   sqlite> CREATE TABLE t(chain_id, contract_address);
        //   sqlite> CREATE UNIQUE INDEX t_cc ON t (chain_id, contract_address);
        //   sqlite> INSERT INTO t VALUES ('ethereum', NULL);  -- twice
        //   sqlite> SELECT count(*) FROM t;  ->  2
        // A partial unique index is the fix. The statement below is byte-for-
        // byte valid on BOTH drivers (PostgreSQL CREATE INDEX ... WHERE and
        // SQLite CREATE INDEX ... WHERE), so it is portable; it is not
        // expressible through Blueprint, hence the raw statement.
        DB::statement(
            'CREATE UNIQUE INDEX tokens_chain_native_unique ON tokens (chain_id) WHERE contract_address IS NULL'
        );
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('tokens');
    }
};
