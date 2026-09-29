<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A user-owned spending/income bucket.
 *
 * `type` was added by 2026_09_29_090000_add_type_to_categories_table; before
 * that the column did not exist and the API contract's `Category.type` could
 * not be honoured. The name uniqueness deliberately includes it, so "Food" as
 * an expense and "Food" as an income are two distinct buckets.
 *
 * `color` is either a hex value (#RRGGBB) or a design-token name. It is
 * validated in the API layer, not by a CHECK — see the original migration.
 */
class Category extends Model
{
    protected $fillable = [
        'user_id',
        'name',
        'type',
        'color',
        'icon',
        'is_default',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'is_active'  => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    /** Monthly caps set against this category. */
    public function budgets(): HasMany
    {
        return $this->hasMany(Budget::class);
    }
}
