<?php

namespace App\Models;

use App\Models\Concerns\HasVersion7Uuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * User-owned wallets — the only PII-bearing table in this schema.
 *
 * address_encrypted : Crypt::encrypt() ciphertext; never displayed.
 * address_hmac      : HMAC-SHA256 fingerprint; used only for duplicate
 *                     detection and lookup. NEVER returned by the API.
 *
 * See create_wallets_table for the full encryption and normalisation rules.
 */
class Wallet extends Model
{
    use HasVersion7Uuids;

    /**
     * UUID primary key — NOT auto-increment. Without this line Eloquent
     * tries to read lastInsertId() and produces broken inserts.
     */
    protected $keyType = 'string';
    public $incrementing = false;

    protected $fillable = [
        'user_id',
        'chain_id',
        'address_encrypted',
        'address_hmac',
        'label',
        'is_active',
        'last_synced_at',
        'sync_error',
        'sync_error_at',
    ];

    /**
     * NEVER serialise these two columns. The API returns the plaintext
     * address via an explicit mapping in the controller instead.
     */
    protected $hidden = [
        'address_hmac',
        'address_encrypted',
    ];

    protected $casts = [
        'is_active'      => 'boolean',
        'last_synced_at' => 'datetime',
        'sync_error_at'  => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function chain(): BelongsTo
    {
        return $this->belongsTo(Chain::class, 'chain_id');
    }

    public function balances(): HasMany
    {
        return $this->hasMany(Balance::class, 'wallet_id');
    }

    /**
     * Decrypt and return the plaintext address.
     * The result must NEVER be logged or serialised outside an explicit
     * controller response.
     */
    public function plainAddress(): string
    {
        return \Crypt::decryptString($this->address_encrypted);
    }
}
