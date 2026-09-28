<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * User-owned wallets. The only PII-bearing table in this schema.
 *
 * ---------------------------------------------------------------------------
 * THE ENCRYPTION PROBLEM THIS SCHEMA SOLVES
 * ---------------------------------------------------------------------------
 * Wallet addresses are encrypted at rest with Crypt::encrypt() (AES-256-CBC +
 * HMAC, project-docs/AGENTS.md:92). Two consequences follow, and both are
 * handled by the two address columns below:
 *
 *   1. The ciphertext is NON-DETERMINISTIC (a random IV per call), so
 *      UNIQUE(address_encrypted) would never fire and
 *      WHERE address_encrypted = ? would never match. Neither the duplicate
 *      rule nor the lookup can be built on the ciphertext.
 *
 *   2. The API must still return the plaintext address: the frontend copies it
 *      to the clipboard (WalletsPage.tsx:227) and truncates it for display
 *      (WalletsPage.tsx:212), both from the /wallets list response.
 *
 * So the table stores TWO columns:
 *
 *   address_encrypted  text    Crypt::encrypt($address). Display never reads
 *                              this column; only the RPC adapter decrypts it,
 *                              and it must never be logged (AGENTS.md:93).
 *
 *   address_hmac        char(64) lowercase hex of
 *                              hash_hmac('sha256', "<chain_id>|<normalised>",
 *                                        $WALLET_ADDRESS_HMAC_KEY)
 *                              Used ONLY to answer "does this user already
 *                              track this address?" -- for the unique index and
 *                              the SELECT. Never displayed, never returned by
 *                              the API. The Wallet model MUST list it in
 *                              $hidden.
 *
 * WHY THE NAME IS address_hmac AND NOT address_hash: the name is a safety
 * mechanism. An engineer reaching for `hash('sha256', $address)` would produce
 * an unkeyed, trivially reversible digest -- given any candidate address (a
 * known exchange hot wallet, a donation address) an attacker with a database
 * read can simply hash it and learn whether that address is tracked. A name
 * that says "HMAC" makes that mistake visible.
 *
 * NORMALISATION IS LOAD-BEARING and is chain-family dependent (this is what
 * chains.address_format exists for):
 *   evm     (ethereum, bnb, base) -> strtolower(); EIP-55 checksum is
 *                                    presentation-only, the 20 bytes are not
 *   hex     (sui)                 -> strtolower(); hex has no case
 *   bech32  (bitcoin)             -> strtolower(); BIP-173 output is lowercase
 *   base58  (solana)              -> VERBATIM; case-significant
 *   xrp                           -> VERBATIM; base58check is case-significant
 * If normalisation is skipped, the same address added in two different casings
 * produces two rows and defeats the unique index. The HMAC message also
 * includes the chain id, so a fingerprint learned for one chain says nothing
 * about the user's holdings on any other chain.
 *
 * KEY HANDLING: a DEDICATED key, not APP_KEY. Reusing one secret for both
 * AES-CBC and HMAC is the classic misuse (see Krawczyk) -- a padding-oracle or
 * chosen-ciphertext side channel on the encryption can be turned into an HMAC
 * forgery. Store it as WALLET_ADDRESS_HMAC_KEY (32 random bytes, base64) in
 * the environment / GitHub Environment secrets, surfaced through
 * config('wallet.hmac_key'). It is NOT created by this migration because the
 * value is a secret and must never appear in a file that can be committed.
 *
 * ACCEPTED TRADE-OFF: a deterministic fingerprint leaks EQUALITY. Two rows
 * sharing an address_hmac are the same (user, chain, address) -- that is
 * exactly what the unique index needs and exactly what it gives up. An
 * attacker holding a database dump WITHOUT the key learns which wallets are
 * duplicates and nothing more; recovering the address from a 256-bit keyed
 * hash is not brute-forceable over a 160-bit address space. Anyone holding both
 * the key and the dump could already read address_encrypted, so the fingerprint
 * adds no capability they did not already have. This is inherent to "encrypted
 * but searchable"; the only alternative (a random per-row salt) destroys the
 * uniqueness rule entirely.
 *
 * ---------------------------------------------------------------------------
 * ID: UUID, NOT AUTO-INCREMENT. See the audit for the full argument.
 * ---------------------------------------------------------------------------
 * DELETION: HARD delete, not soft delete. A soft-deleted row still occupies
 * the unique index slot (deleted_at is not part of it, and NULLs are distinct
 * in a unique index so it cannot simply be added), so the user could never
 * re-add an address they had deleted by accident. Nothing recoverable is lost:
 * the address is held by the user and every other column is re-derivable by a
 * re-sync. The UI already tells them this is not undoable
 * (WalletsPage.tsx:237 "This cannot be undone.").
 *
 * Reversible: down() drops the table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('wallets', function (Blueprint $table) {
            // UUID primary key. Set by the model via HasVersion7Uuids (Laravel
            // 11.56.1 has no Blueprint::uuid7(), and neither PostgreSQL 16 nor
            // SQLite can generate one server-side). v7 rather than v4 because
            // the leading timestamp keeps inserts index-local.
            $table->uuid('id')->primary();

            $table->foreignId('user_id');

            $table->string('chain_id', 32);

            $table->text('address_encrypted');

            // The 64 is ENFORCED ON POSTGRESQL AND SILENTLY IGNORED ON SQLITE.
            // Verified on both drivers against this exact schema:
            //   pgsql : inserting a 65-char value -> SQLSTATE 22001,
            //           "value too long for type character varying(64)"
            //   sqlite: the same 65-char value is ACCEPTED and STORED (the
            //           column is emitted as a bare `varchar`, no length).
            // So a length bug in the hasher passes in dev and 500s in prod.
            // Always write hex-lowercase, exactly 64 chars:
            //     hash_hmac('sha256', ...) returns 64 lowercase hex chars.
            $table->string('address_hmac', 64);

            $table->string('label', 64)->nullable();

            // Paused wallets are retained and excluded from sync.
            $table->boolean('is_active')->default(true);

            $table->timestamp('last_synced_at')->nullable();

            $table->text('sync_error')->nullable();
            // Paired with sync_error so a stale error can be aged out without
            // parsing the message. NULL whenever sync_error is NULL.
            $table->timestamp('sync_error_at')->nullable();

            $table->timestamps();

            // GDPR: deleting an account must not leave a wallet address behind.
            // Hard cascade -- the PII goes with the user, no soft-delete
            // shadow row, no manual purge job to forget.
            $table->foreign('user_id')
                ->references('id')->on('users')
                ->cascadeOnDelete();

            // Reference data, not user data: a chain cannot be deleted out from
            // under wallets that still point at it. Soft-retire with
            // chains.is_active instead.
            $table->foreign('chain_id')
                ->references('id')->on('chains')
                ->restrictOnDelete();

            // THE DUPLICATE RULE: one user cannot add the same chain+address
            // twice, enforced by the database rather than only in a validator.
            //
            // Column order, all three equality:
            //   user_id      leading, so the index is also usable as a prefix
            //                for the hottest query in the app, /wallets
            //                (WHERE user_id = ?) -- this is why there is no
            //                separate index on user_id.
            //   chain_id     the rule is per-chain, and it puts rows in chain
            //                order, which is how the /wallets list is sorted.
            //   address_hmac the actual fingerprint; varchar(64) so the row
            //                width is fixed and the index stays compact.
            $table->unique(['user_id', 'chain_id', 'address_hmac'], 'wallets_user_chain_address_unique');

            // SyncAllWalletsJob (ROADMAP #15/#16) walks wallets grouped by
            // chain, so chain_id has to lead. is_active second: equality
            // before the query can narrow, never alone.
            $table->index(['chain_id', 'is_active'], 'wallets_chain_active_index');

            // The 5-minute staleness sweep:
            //   WHERE is_active = 1 AND (last_synced_at IS NULL OR last_synced_at < ?)
            // Equality on is_active, then a range on last_synced_at -- the
            // correct order for a B-tree. No partial index is possible via
            // Blueprint and the OR-branch would defeat one anyway.
            $table->index(['is_active', 'last_synced_at'], 'wallets_stale_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('wallets');
    }
};
