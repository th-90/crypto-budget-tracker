<?php

namespace App\Services;

use App\Models\Chain;

/**
 * Normalises and hashes wallet addresses for the wallets.address_hmac
 * fingerprint.
 *
 * The HMAC is the ONLY way duplicate detection works: address_encrypted uses
 * a non-deterministic IV, so ciphertext equality cannot be compared. The
 * fingerprint is deterministic, keyed, and chain-scoped.
 *
 * See create_wallets_table for:
 *   - why the key is dedicated (not APP_KEY)
 *   - why the message includes the chain id (cross-chain isolation)
 *   - why normalisation is per ADDRESS SHAPE, not per chain alone
 */
class AddressHasher
{
    /**
     * Compute the fingerprint for (chain, address).
     *
     * Message format: "<chain_id>|<normalised_address>"
     * Hash:            HMAC-SHA256, 64 lowercase hex characters.
     * Key:             config('wallet.hmac_key'), a base64 string.
     */
    public function fingerprint(Chain $chain, string $address): string
    {
        $normalised = $this->normalise($address);

        return hash_hmac(
            'sha256',
            $chain->id . '|' . $normalised,
            $this->key()
        );
    }

    /**
     * Normalise an address for hashing.
     *
     * !! KEYED ON SHAPE, NOT ON chain->address_format. Bitcoin is seeded as
     *    'bech32' but P2PKH ('1...') and P2SH ('3...') addresses are base58
     *    and case-sensitive. Lowercasing those would collide two different
     *    addresses on the same fingerprint. See create_wallets_table.
     *
     * Rules:
     *   0x...   (EVM / Sui hex)      -> lowercase
     *   bc1/tb1 (Bitcoin bech32)     -> lowercase (case-insensitive per BIP-173)
     *   anything else (base58, XRP)  -> verbatim (case-sensitive)
     */
    public function normalise(string $address): string
    {
        $a = trim($address);

        if ($a === '') {
            return $a;
        }

        $lower = strtolower($a);

        // EVM / Sui hex: 0x + hex, case-insensitive by spec
        if (str_starts_with($lower, '0x')) {
            return $lower;
        }

        // Bitcoin bech32: bc1... (mainnet), tb1... (testnet)
        // Lowercase first, so 'BC1Q...' is caught too.
        if (str_starts_with($lower, 'bc1') || str_starts_with($lower, 'tb1')) {
            return $lower;
        }

        // Everything else: base58 (Solana, Bitcoin P2PKH/P2SH), XRP
        // base58check — case-sensitive, hash verbatim.
        return $a;
    }

    /**
     * Validate an address against the chain's regex.
     * The regex column stores a BARE pattern (no delimiters), so we wrap it.
     */
    public function validate(Chain $chain, string $address): bool
    {
        $address = trim($address);

        if ($address === '') {
            return false;
        }

        return preg_match($chain->addressPattern(), $address) === 1;
    }

    /**
     * Resolve the HMAC key from config, failing loudly if it is missing.
     * A silent empty key would produce a hash_hmac of the empty string,
     * which "works" but offers zero security.
     */
    private function key(): string
    {
        $key = config('wallet.hmac_key');

        if (!is_string($key) || $key === '') {
            throw new \RuntimeException(
                'config("wallet.hmac_key") is missing. '
                . 'Set WALLET_ADDRESS_HMAC_KEY in .env and run config:clear.'
            );
        }

        return $key;
    }
}
