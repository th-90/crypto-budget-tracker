<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Budget-tracking domain (ROADMAP #63/#64), table 2 of 3.
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('transactions', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id');

            // NULL = uncategorised. Restrict, not cascade: a monthly summary
            // grouped by category must never silently lose a row because
            // somebody deleted a category.
            $table->foreignId('category_id')->nullable();

            // Direction of the money flow. enum() compiles to a real CHECK
            // constraint inside CREATE TABLE on BOTH PostgreSQL and SQLite, so
            // the allowed values are enforced by the database.
            $table->enum('type', ['income', 'expense']);

            // Money, never a float. 12 integer + 8 fractional digits.
            // Must be >= 0: direction lives in `type`, and a negative amount on
            // an expense would be counted as income by every SUM in
            // BudgetCalculator. NOT enforced by a CHECK (no portable CHECK --
            // see audit), so the validation layer must apply numeric|min:0.
            $table->decimal('amount', 20, 8);

            $table->string('currency', 3)->default('USD');

            // The USD value at the rate used WHEN the row was written. Storing
            // the historical rate is what makes last quarter's report correct
            // instead of silently revaluing it at today's rate. NULL when no
            // rate was available; the calculator then falls back to 1:1.
            $table->decimal('amount_usd', 20, 8)->nullable();

            // When the money actually moved, not when the row was typed. This
            // is the column the monthly summary filters on.
            $table->timestamp('occurred_at');

            $table->string('description', 255)->nullable();
            $table->text('note')->nullable();

            $table->timestamps();

            // THE ONLY soft delete in this schema, and it is deliberate. A
            // transaction is a financial record: deleting a month of history by
            // accident is unrecoverable (there is no ledger and no audit trail
            // for it yet), and P4 tax reporting (ROADMAP #117) needs the full
            // history. Wallets, categories and budgets deliberately do NOT use
            // soft deletes -- see each table's block comment for why.
            $table->softDeletes();

            $table->foreign('user_id')
                ->references('id')->on('users')
                ->cascadeOnDelete();

            $table->foreign('category_id')
                ->references('id')->on('categories')
                ->restrictOnDelete();

            // The budget domain's one hot query, from three roadmap tasks:
            //   getMonthlySummary(userId, month)  -- SUM(...) GROUP BY type
            //   getBudgetVsActual(userId, month) -- same window, grouped
            //   getCashFlow(userId, months)      -- ORDER BY occurred_at
            // All three are
            //   WHERE user_id = ? AND occurred_at BETWEEN ? AND ?
            // Equality on user_id FIRST, range column second -- the correct
            // order, because a range predicate is only useful once every
            // leading equality has already narrowed the scan. Reversing these
            // two columns would make the index unusable for the date window.
            //
            // No (user_id, category_id, occurred_at) companion index: the
            // monthly window is a few hundred rows per user, so filtering
            // category_id out of the rows this index already returns is cheaper
            // than maintaining a third B-tree on every insert. Revisit with
            // EXPLAIN ANALYZE (ROADMAP #93) if per-user volume grows.
            //
            // deleted_at is deliberately NOT part of the index; soft-deleted
            // rows are filtered after the index lookup. Fine for a monthly
            // window, but at high volume this wants a partial index
            // (WHERE deleted_at IS NULL) -- expressible on both drivers, not
            // through Blueprint.
            $table->index(['user_id', 'occurred_at'], 'transactions_user_occurred_index');

            // The other FK, indexed for a concrete reason: restrictOnDelete
            // means deleting a category runs a lookup by category_id ALONE.
            // Without this index that is a sequential scan of transactions --
            // the largest table in this schema -- on every category delete.
            // The composite above leads with user_id and cannot serve it.
            $table->index('category_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('transactions');
    }
};
