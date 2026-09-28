<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Ramsey\Uuid\Uuid;

/**
 * UUIDv7 primary keys for Eloquent models.
 *
 * Laravel 11.56 ships HasUuids, but its newUniqueId() returns a v4 (fully
 * random) UUID. v7 is time-ordered, which keeps B-tree inserts index-local
 * instead of scattering them across the whole tree on every insert.
 *
 * See the argument in create_wallets_table.
 */
trait HasVersion7Uuids
{
    use HasUuids;

    public function newUniqueId(): string
    {
        return (string) Uuid::uuid7();
    }

    public function uniqueIds(): array
    {
        return ['id'];
    }
}
