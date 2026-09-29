<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Adds `categories.type` and relaxes the name uniqueness to include it.
 *
 * WHY: the API contract (audits/2026-09-27-api-designer-contract.md, B.1) and
 * the built frontend both require a category to be either `income` or
 * `expense` — `Category.type` in features/budget/types.ts:14 is
 * `'income' | 'expense'`, and createCategory() sends it. The table created by
 * 2026_09_28_000600 had no such column, so the contract could not be
 * implemented without it. `transactions.type` already exists as an enum with
 * the same two values; this makes the two domains agree.
 *
 * WHY the unique changes: the old `UNIQUE(user_id, name)` made it impossible
 * to have "Food" as an expense and "Food" as an income in one account. With
 * `type` in the key they are distinct buckets and "by category" reporting
 * stays unambiguous.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            // enum() compiles to a real CHECK on both PostgreSQL and SQLite,
            // matching how transactions.type was declared. The default keeps
            // the ALTER valid on a table that already has rows.
            $table->enum('type', ['income', 'expense'])->default('expense')->after('name');
        });

        // Only touches rows the default could not cover (a pre-existing row
        // written before the column existed gets the default; this is a
        // belt-and-braces guard for any row the default did not apply to).
        DB::table('categories')->whereNull('type')->update(['type' => 'expense']);

        Schema::table('categories', function (Blueprint $table) {
            $table->dropUnique('categories_user_name_unique');
            $table->unique(['user_id', 'name', 'type'], 'categories_user_name_type_unique');
        });
    }

    public function down(): void
    {
        // Reversing collapses (user, name, type) back to (user, name), so it
        // cannot be done while a user has the same name under two types. That
        // is a real data decision, not something a migration may decide
        // silently, so refuse loudly instead of merging rows behind the
        // operator's back.
        $clashes = DB::table('categories')
            ->select('user_id', 'name')
            ->groupBy('user_id', 'name')
            ->havingRaw('COUNT(*) > 1')
            ->get();

        if ($clashes->isNotEmpty()) {
            throw new RuntimeException(
                'Cannot revert: '.count($clashes).' user/name pair(s) exist under more than one '
                .'type. Rename or merge them first, then re-run migrate:rollback.'
            );
        }

        Schema::table('categories', function (Blueprint $table) {
            $table->dropUnique('categories_user_name_type_unique');
            $table->dropColumn('type');
            $table->unique(['user_id', 'name'], 'categories_user_name_unique');
        });
    }
};
