<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One row per (wallet, token): the latest observed holding.
 *
 * quantity / price_usd / value_usd are DECIMAL columns and must never be
 * treated as floats in PHP. The decimal cast makes Eloquent return them as
 * strings, which is what you want.
 *
 * is_hidden lets a user hide a token (spam airdrops, unwanted memecoins)
 * from the portfolio without deleting the row. PortfolioController filters
 * hidden rows out of the response.
 *
 * See create_balances_table for the SQLite caveat (dev only, not exact).
 */
class Balance extends Model
{
    protected $fillable = [
        'wallet_id',
        'token_id',
        'quantity',
        'price_usd',
        'value_usd',
        'fetched_at',
        'is_hidden',
    ];

    protected $casts = [
        'quantity'   => 'decimal:30',
        'price_usd'  => 'decimal:18',
        'value_usd'  => 'decimal:18',
        'fetched_at' => 'datetime',
        'is_hidden'  => 'boolean',
    ];

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(Wallet::class, 'wallet_id');
    }

    public function token(): BelongsTo
    {
        return $this->belongsTo(Token::class, 'token_id');
    }
}