<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One row per (wallet, token): the latest observed holding.
 *
 * This is derived, re-fetchable data. It is upserted by WalletSyncService and
 * never hard-deleted on sync -- a token that drops to zero keeps its row with
 * quantity 0 so `fetched_at` history and the "held it, then moved it" signal
 * survive. The UI filters zero rows out
 * (WalletsPage.tsx:253, DashboardPage.tsx:87).
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('balances', function (Blueprint $table) {
            $table->id();

            $table->uuid('wallet_id');
            $table->foreignId('token_id');

            // NEVER a float. Token quantity, up to 18 decimals in practice and
            // 30 by schema (tokens.decimals is capped at 30 to match).
            // DECIMAL(65,30) = 35 integer digits + 30 fractional digits.
            //   * PostgreSQL 16: numeric(65,30), exact base-10 storage, no
            //     rounding, no drift. This is the target and it is exact.
            //   * SQLite: the precision arguments are DISCARDED
            //     (SQLiteGrammar::typeDecimal returns a bare 'numeric'), and
            //     NUMERIC affinity silently converts the value to INTEGER or
            //     REAL. Verified:
            //       sqlite> CREATE TABLE b (q numeric(65,30));
            //       sqlite> INSERT INTO b VALUES
            //              ('123456789012345678.123456789012345678');
            //       sqlite> SELECT typeof(q), q FROM b;
            //       ->  |integer|123456789012345680
            //     The fractional part is dropped entirely.
            //   => SQLite is a DEVELOPMENT environment only. It is not a
            //      fidelity-valid store for quantity/price, and the app must
            //      never do float arithmetic on these columns.
            // Default 0 so an "unknown balance" row is explicit rather than NULL.
            $table->decimal('quantity', 65, 30)->default(0);

            // Price at fetch time, in USD. 18 integer + 18 fractional digits
            // covers every plausible token price (WBTC at 60,000.123456... is
            // 5+18 significant places; SHIB at 0.00000001 needs 8).
            $table->decimal('price_usd', 36, 18)->default(0);

            // quantity * price_usd AS-STORED at fetch time, so the row is
            // internally consistent: a client recomputing value from the two
            // stored columns gets the same figure back. Not a computed column
            // because generated columns are not portable to SQLite.
            $table->decimal('value_usd', 36, 18)->default(0);

            // When this particular reading was taken. The staleness warning in
            // the UI (>5 min, AGENTS.md:129) is computed from this.
            $table->timestamp('fetched_at');

            $table->timestamps();

            // The wallet is the parent; deleting it takes its readings with it.
            $table->foreign('wallet_id')
                ->references('id')->on('wallets')
                ->cascadeOnDelete();

            // Reference data: a token cannot be deleted while a balance cites it.
            // Soft-retire with tokens.is_active instead.
            $table->foreign('token_id')
                ->references('id')->on('tokens')
                ->restrictOnDelete();

            // One reading per (wallet, token). This is the upsert key for
            // WalletSyncService and it also serves the per-wallet listing, so
            // there is no separate index on wallet_id.
            $table->unique(['wallet_id', 'token_id'], 'balances_wallet_token_unique');

            // Every FK needs an index. token_id gets its own because the unique
            // above leads with wallet_id and cannot serve
            // "which wallets hold this token" (needed by price sync fan-out and
            // by token removal). Note: ->constrained() does NOT create an index
            // in Laravel 11 -- see ForeignIdColumnDefinition::constrained() --
            // so this line is not redundant.
            $table->index('token_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('balances');
    }
};
