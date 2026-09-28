<?php

return [
    /*
     * Blockscout instances per chain. The keys are chain.id values from
     * the chains table. Chains without an entry here won't have ERC-20
     * auto-discovery — their balances will still sync from the seeded
     * tokens table, but newly airdropped tokens won't appear.
     *
     * All instances are public. Rate limits vary per provider.
     *
     * NOTE: BNB Chain has no public Blockscout instance. Use BscScan API
     * (Etherscan V2, requires key) if auto-discovery is needed there later.
     */
    'urls' => [
        'ethereum' => 'https://eth.blockscout.com',
        'base'     => 'https://base.blockscout.com',
    ],
];