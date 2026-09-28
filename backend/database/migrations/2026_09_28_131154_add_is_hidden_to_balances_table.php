<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Adds is_hidden to balances.
 *
 * Purpose: let a user hide a token from their portfolio without deleting
 * the balance row. Spam tokens (Blockscout reputation != "ok") are hidden
 * automatically; real tokens can be hidden manually if the user doesn't
 * want them counted.
 *
 * The row is kept so history, fetched_at, and future re-enable are all
 * possible. PortfolioController filters is_hidden=0 out of the response.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('balances', function (Blueprint $table) {
            $table->boolean('is_hidden')->default(false)->after('fetched_at');
            $table->index(['wallet_id', 'is_hidden'], 'balances_wallet_hidden_index');
        });
    }

    public function down(): void
    {
        Schema::table('balances', function (Blueprint $table) {
            $table->dropIndex('balances_wallet_hidden_index');
            $table->dropColumn('is_hidden');
        });
    }
};