<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Manual override table: (chain, contract) -> CoinGecko id.
 *
 * Shared reference data, not user data. See create_token_mappings_table.
 */
class TokenMapping extends Model
{
    protected $fillable = [
        'chain_id',
        'contract_address',
        'coingecko_id',
        'source',
        'created_by',
        'note',
    ];

    public function chain(): BelongsTo
    {
        return $this->belongsTo(Chain::class, 'chain_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
