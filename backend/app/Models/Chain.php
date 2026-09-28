<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Reference data: one row per supported blockchain.
 *
 * Primary key is a natural slug ('ethereum', 'polygon', ...), not an
 * auto-increment. See create_chains_table for the full rationale.
 */
class Chain extends Model
{
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'id',
        'name',
        'symbol',
        'address_format',
        'address_regex',
        'coingecko_platform_id',
        'explorer_url_template',
        'rpc_urls',
        'utxo_based',
        'supports_tokens',
        'is_active',
        'sort_order',
        'native_token_id',
    ];

    protected $casts = [
        'rpc_urls'        => 'array',
        'utxo_based'      => 'boolean',
        'supports_tokens' => 'boolean',
        'is_active'       => 'boolean',
        'sort_order'      => 'integer',
        'native_token_id' => 'integer',
    ];

    public function tokens(): HasMany
    {
        return $this->hasMany(Token::class, 'chain_id');
    }

    public function wallets(): HasMany
    {
        return $this->hasMany(Wallet::class, 'chain_id');
    }

    public function nativeToken(): BelongsTo
    {
        return $this->belongsTo(Token::class, 'native_token_id');
    }

    /**
     * The stored address_regex is a BARE pattern with no delimiters.
     * preg_match() requires delimiters, so callers must wrap it.
     * See create_chains_table for the trap this avoids.
     */
    public function addressPattern(): string
    {
        return '~' . $this->address_regex . '~';
    }
}
