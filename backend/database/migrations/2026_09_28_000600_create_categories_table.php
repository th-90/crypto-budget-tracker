<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Budget-tracking domain (ROADMAP #63/#64), table 1 of 3.
 * categories -> transactions -> budgets
 *
 * No PII in this table. CascadeOnDelete from users so an account deletion takes
 * the whole financial history with it, leaving no soft-delete shadow rows.
 *
 * NO SOFT DELETES here, unlike transactions. A category with transactions
 * attached cannot be deleted at all -- the FK from transactions.category_id
 * RESTRICTs it, loudly -- and a category with no transactions has nothing to
 * recover. A soft-deleted row would only occupy the unique slot below and
 * make it impossible to re-create a category the user deleted by accident.
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();

            $table->foreignId('user_id');

            $table->string('name', 64);

            // Either a hex colour (#RRGGBB) or a design-token / CSS class name.
            // The frontend has no category UI yet (BudgetPage.tsx:46-79 is a
            // placeholder), so both forms are accepted; 32 chars covers a token
            // name. Validated in the model, not by a CHECK (see audit).
            $table->string('color', 32)->nullable();
            $table->string('icon', 32)->nullable();

            // Seeded for the user (Food, Rent, ...) vs created by them.
            $table->boolean('is_default')->default(false);
            $table->boolean('is_active')->default(true);
            $table->smallInteger('sort_order')->default(0);

            $table->timestamps();

            $table->foreign('user_id')
                ->references('id')->on('users')
                ->cascadeOnDelete();

            // Two categories with the same name in one account is a data-entry
            // accident, and "by category" reporting would show two identical
            // rows. Enforced in the database, not only in a validator.
            $table->unique(['user_id', 'name'], 'categories_user_name_unique');

            // The category picker:
            //   WHERE user_id = ? AND is_active = 1 ORDER BY sort_order
            // user_id leads: it is the most selective column, and it is also
            // the leading column of the unique above, so the planner can use
            // that index for the WHERE alone if this one is ever dropped.
            // is_active is a second equality. sort_order last, so the ORDER BY
            // is satisfied by the index with no sort step.
            $table->index(['user_id', 'is_active', 'sort_order'], 'categories_user_active_sort_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('categories');
    }
};
