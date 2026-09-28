<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Reference data: a token that can be held on a chain.
 *
 * contract_address IS NULL means "the chain's native token" — there is no
 * is_native column by design (see create_tokens_table).
 */
class Token extends Model
{
    protected $fillable = [
        'chain_id',
        'symbol',
        'name',
        'contract_address',
        'decimals',
        'coingecko_id',
        'logo_url',
        'is_active',
    ];

    protected $casts = [
        'decimals'  => 'integer',
        'is_active' => 'boolean',
    ];

    public function chain(): BelongsTo
    {
        return $this->belongsTo(Chain::class, 'chain_id');
    }

    public function balances(): HasMany
    {
        return $this->hasMany(Balance::class, 'token_id');
    }

    public function isNative(): bool
    {
        return $this->contract_address === null;
    }
}
