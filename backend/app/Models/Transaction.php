<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * One income or expense row.
 *
 * `occurred_at` is stored at 00:00:00 UTC on the calendar date the user
 * entered, so a calendar month is an exact half-open range
 * [first-of-month, first-of-next-month) with no timezone arithmetic anywhere.
 * The API exposes that date as `transaction_date` ("YYYY-MM-DD") because the
 * frontend types it as a calendar date, not a timestamp
 * (features/budget/types.ts:26-27).
 *
 * `amount` is decimal(20,8) and always >= 0 — direction lives in `type`, and
 * a negative expense would be summed as income. `currency` is informational
 * only: everything reported is USD, per the contract.
 */
class Transaction extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'user_id',
        'category_id',
        'type',
        'amount',
        'currency',
        'amount_usd',
        'occurred_at',
        'description',
        'note',
    ];

    protected function casts(): array
    {
        return [
            // Kept as a string by the cast so the stored precision is never
            // lost on the way in; the API layer casts to float on the way out
            // because the contract requires JSON numbers for money.
            'amount'      => 'decimal:8',
            'amount_usd'  => 'decimal:8',
            'occurred_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
