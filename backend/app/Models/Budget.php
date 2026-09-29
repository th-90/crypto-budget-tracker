<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A monthly spending cap for one category.
 *
 * The period is two integer columns (period_year, period_month) rather than a
 * `YYYY-MM` string or a date range. That was a deliberate choice in
 * 2026_09_28_000800: a composite unique over two integers needs no driver to
 * parse or format a date in order to compare it, which removes a whole class
 * of locale and driver bug.
 *
 * `amount` is the cap; `spent` is never stored — it is derived from the
 * transactions in the period, so the two cannot drift apart.
 */
class Budget extends Model
{
    protected $fillable = [
        'user_id',
        'category_id',
        'period_year',
        'period_month',
        'amount',
    ];

    protected function casts(): array
    {
        return [
            'amount'        => 'decimal:8',
            'period_year'   => 'integer',
            'period_month'  => 'integer',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
