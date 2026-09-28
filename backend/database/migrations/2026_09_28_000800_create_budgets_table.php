<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Budget-tracking domain (ROADMAP #63/#64), table 3 of 3.
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('budgets', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id');

            // NOT NULL: every budget in ROADMAP #68 is a per-category cap
            // ("Set monthly budgets for your categories", #72). An "overall
            // monthly cap" would need this nullable plus another partial unique
            // index -- a real request to make explicitly, not a guess.
            $table->foreignId('category_id');

            // The period this budget applies to, as explicit year + month
            // rather than a date range or a 'YYYY-MM' string. That keeps the
            // uniqueness rule below a plain composite and means no driver has
            // to parse or format a date to compare it -- a class of bug that
            // differs between PostgreSQL and SQLite. Maps to the `month`
            // argument of getMonthlySummary / getBudgetVsActual.
            $table->smallInteger('period_year');
            $table->unsignedTinyInteger('period_month');

            // Money, never a float. >= 0, enforced in the validation layer.
            $table->decimal('amount', 20, 8);

            $table->timestamps();

            // No softDeletes here, unlike transactions. A budget is a single
            // mutable number with no dependent rows, so there is nothing to
            // recover -- and a soft-deleted row would still occupy the unique
            // slot below, making it impossible to set a budget for that
            // category and month a second time. Deleting is the right verb: the
            // number is gone and the user can retype it.
            $table->foreign('user_id')
                ->references('id')->on('users')
                ->cascadeOnDelete();

            $table->foreign('category_id')
                ->references('id')->on('categories')
                ->restrictOnDelete();

            // One budget per (user, category, month). This is what makes
            // "budget vs actual" well defined: without it two rows for the same
            // month would have to be summed and the UI could not render a
            // single progress bar per category. All equality predicates, so the
            // column order follows selectivity, with user_id leading.
            $table->unique(
                ['user_id', 'category_id', 'period_year', 'period_month'],
                'budgets_user_category_period_unique'
            );

            // The budget tab:
            //   WHERE user_id = ? AND period_year = ? AND period_month = ?
            //   then joined to categories for the labels.
            // All equality, so the column order follows selectivity, not display
            // order. The unique index above leads with category_id and cannot
            // serve this; without it the planner scans every budget the user has
            // ever set (~12 categories x 12 months and growing).
            $table->index(['user_id', 'period_year', 'period_month'], 'budgets_user_period_index');

            // The category FK. Neither index above leads with category_id
            // (the unique is user_id, category_id, ...), so restrictOnDelete on
            // a category would otherwise scan the whole budgets table.
            $table->index('category_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('budgets');
    }
};
