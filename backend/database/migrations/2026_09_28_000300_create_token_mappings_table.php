<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Manual override table: (chain, contract) -> CoinGecko id.
 *
 * Required by project-docs/AGENTS.md:111 ("Maintain token_mappings table for
 * manual overrides") and :112 ("Show 'Unknown' with balance only when no
 * mapping exists"). This is the write path the UI uses to fix a token that
 * CoinGecko does not know about.
 *
 * Shared reference data, not user data: an override stays useful after the
 * person who made it deletes their account, which is why created_by is
 * nullOnDelete and chain_id is cascadeOnDelete.
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('token_mappings', function (Blueprint $table) {
            $table->id();

            $table->string('chain_id', 32);
            $table->string('contract_address', 128)->nullable();

            // NOT NULL on purpose: an override with no target is not an
            // override. Use absence of the row to mean "unmapped".
            $table->string('coingecko_id', 64);

            // Provenance. 'manual' = a user fixed it in the UI; the other two
            // are for the CoinGecko / token-list seeder (ROADMAP #21).
            // enum() emits a real CHECK on both drivers. Adding a value later
            // requires a NEW migration that redefines the column -- see the
            // audit's "enumerations and old rows" note.
            $table->enum('source', ['manual', 'coingecko', 'tokenlist'])->default('manual');

            // Who made the override. NullOnDelete, NOT cascade: losing the row
            // because a user closed their account would silently discard shared
            // reference data. Lazily loaded, never on the hot resolver path.
            $table->foreignId('created_by')->nullable();
            $table->text('note')->nullable();

            $table->timestamps();

            $table->foreign('chain_id')
                ->references('id')->on('chains')
                ->cascadeOnDelete();

            $table->foreign('created_by')
                ->references('id')->on('users')
                ->nullOnDelete();

            // Exactly one effective mapping per (chain, contract). Re-pointing a
            // mapping is an UPDATE of coingecko_id, not a delete+insert, so the
            // provenance of the previous value is lost -- acceptable, `source`
            // records who won.
            $table->unique(['chain_id', 'contract_address'], 'token_mappings_chain_contract_unique');

            // Reverse lookup: "which contracts point at this CoinGecko id?"
            $table->index('coingecko_id');

            // Every FK needs an index, and this one has a concrete cost: the
            // nullOnDelete on created_by fires a lookup by created_by alone on
            // EVERY user deletion (the GDPR path). Without this index that is
            // a sequential scan of token_mappings per account deletion. The two
            // uniques above lead with chain_id, so neither covers it.
            $table->index('created_by');
        });

        // See the identical note in create_tokens_table: a plain unique index
        // does not constrain rows whose contract_address is NULL, so the native
        // token needs its own partial unique index to stay single-valued.
        DB::statement(
            'CREATE UNIQUE INDEX token_mappings_chain_native_unique ON token_mappings (chain_id) WHERE contract_address IS NULL'
        );
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('token_mappings');
    }
};
