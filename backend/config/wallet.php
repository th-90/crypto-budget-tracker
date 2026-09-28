<?php

return [
    /*
     * Dedicated 32-byte base64 key for encrypting wallet addresses.
     * Separate from APP_KEY so that rotating one does not affect the other.
     */
    'encryption_key' => env('WALLET_ADDRESS_ENCRYPTION_KEY'),

    /*
     * Dedicated 32-byte base64 key for HMAC-SHA256 fingerprints of wallet
     * addresses. MUST be distinct from encryption_key (see the security
     * note in create_wallets_table).
     */
    'hmac_key' => env('WALLET_ADDRESS_HMAC_KEY'),
];
