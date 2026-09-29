<?php

namespace App\Services;

/**
 * Turns a raw adapter exception message into a short, address-free reason
 * that is safe to store in wallets.sync_error and return from
 * GET /api/wallets.
 *
 * WHY THIS EXISTS
 * The chain adapters put the address in the request they make: BitcoinRpcService
 * builds "/address/{$address}" (BitcoinRpcService.php:42), InjectiveRpcService
 * builds "/cosmos/bank/v1beta1/balances/{$address}" (InjectiveRpcService.php:44)
 * and TaostatsService builds "?address=" (TaostatsService.php:52-53). Each one
 * then formats the FULL URL into its error text (BitcoinRpcService.php:111,
 * InjectiveRpcService.php:102/108/115, TaostatsService.php:72-74), so one
 * upstream 429 put a plaintext wallet address into the DB column, the log and
 * the HTTP response body.
 *
 * WHY "COLLAPSE THE URL, THEN REDACT", NOT "REDACT THE ADDRESS"
 * Replacing just the address inside the URL leaves "HTTP 429 from
 * https://blockstream.info/api/address/[address]/utxo" — still useless to a
 * reader, and it leaves every other URL-borne secret in place (a key in a query
 * string, a path segment an adapter chose to build from user input). Collapsing
 * each URL to its origin removes the address AND the path and query in one
 * step, and keeps the part an operator actually acts on: WHICH endpoint failed.
 * The address patterns then run over whatever is left, which is what covers the
 * cases a URL rule cannot see — a third-party response body inlined by
 * SuiRpcService.php:117/123/129, or a future adapter that echoes the address
 * with no URL around it. Two cheap passes, no per-adapter special cases to
 * forget when the next chain is added.
 *
 * WHAT IS DELIBERATELY NOT KEPT
 * The raw message. project-docs/AGENTS.md:93 says never to log a decrypted
 * address, so this sanitised string is the only form of the message that leaves
 * the process. The caller pairs it with the wallet id and chain id, which is
 * how an operator identifies the wallet that failed without the address ever
 * being written down in the clear a second time.
 */
class SyncErrorSanitiser
{
    /**
     * Upper bound on the stored reason. The column is TEXT
     * (create_wallets_table.php:128), so this is not a schema limit — it bounds
     * what the operator reads on the wallets screen and what the client
     * receives, and SuiRpcService inlines 200 characters of raw response body.
     */
    private const MAX_LENGTH = 255;

    /**
     * Stored when redaction removes the whole message. NULL would be worse than
     * useless here: the client renders sync_error as a failure badge and a NULL
     * column reads as "this wallet has never failed", which is the one thing
     * known to be false at the point this is called.
     */
    private const REDACTED_FALLBACK = 'Sync failed';

    /**
     * Address shapes, taken from the seeded chains.address_regex values in
     * database/seeders/ChainSeeder.php so this cannot drift from the addresses
     * the app actually accepts:
     *
     *   0x + 40..64 hex   evm (ChainSeeder.php:48) and sui (ChainSeeder.php:160)
     *   bech32            bitcoin bc1/tb1 (ChainSeeder.php:126), injective inj1
     *                     (:190), cardano addr1 (:228) — written generically as
     *                     "<hrp>1<bech32 data>" so an unseeded chain's bech32
     *                     address is covered too
     *   base58 32..48     solana (ChainSeeder.php:100), bittensor ss58 (:209)
     *   '1'/'3' + 25..34  bitcoin P2PKH/P2SH (ChainSeeder.php:126)
     *   'r' + 24..34      xrp (ChainSeeder.php:142)
     *
     * \b on both ends is load-bearing: without it a 40-hex address would also
     * match as a 40-char base58 run and a longer identifier could be half
     * replaced, leaving half an address behind.
     */
    private const ADDRESS_PATTERNS = [
        '~\b0x[a-fA-F0-9]{40,64}\b~',
        '~\b[a-z]{2,10}1[02-9ac-hj-np-z]{20,}\b~i',
        '~\b[1-9A-HJ-NP-Za-km-z]{32,48}\b~',
        '~\b[13][1-9A-HJ-NP-Za-km-z]{25,34}\b~',
        '~\br[1-9A-HJ-NP-Za-km-z]{24,34}\b~',
    ];

    /**
     * The address-free reason, or self::REDACTED_FALLBACK if nothing survives.
     */
    public function sanitise(string $message): string
    {
        $clean = $this->collapseUrls($message);

        foreach (self::ADDRESS_PATTERNS as $pattern) {
            $clean = preg_replace($pattern, '[address]', $clean) ?? $clean;
        }

        // Collapse to one line: the column is rendered inline in the wallets
        // payload, and an inlined response body would otherwise inject
        // newlines into the JSON string the frontend parses.
        $clean = trim(preg_replace('~\s+~', ' ', $clean) ?? '');

        if ($clean === '') {
            return self::REDACTED_FALLBACK;
        }

        if (mb_strlen($clean) > self::MAX_LENGTH) {
            $clean = rtrim(mb_substr($clean, 0, self::MAX_LENGTH - 1)) . '…';
        }

        return $clean;
    }

    /**
     * Replace every URL with its scheme://host[:port].
     *
     * Any scheme is matched, not just http(s), so an adapter that builds an
     * adapter-specific URL cannot slip past by picking a different one.
     */
    private function collapseUrls(string $message): string
    {
        $collapsed = preg_replace_callback(
            '~\b[a-z][a-z0-9+.-]*://[^\s]+~i',
            function (array $match): string {
                $url = $match[0];

                // A URL in a message usually ends in the sentence's own
                // punctuation — ".../v2:", "(see https://curl.se/...)". Peel
                // that off first, or parse_url folds it into the path and the
                // collapsed origin eats the reader's full stop.
                $trailing = '';

                if (preg_match('~[)\]},.;:]+$~', $url, $tail) === 1) {
                    $url = substr($url, 0, -strlen($tail[0]));
                    $trailing = $tail[0];
                }

                $parts = parse_url($url);

                // Never fall back to returning the match: it is the address.
                if ($parts === false || empty($parts['host'])) {
                    return '[url]' . $trailing;
                }

                $origin = ($parts['scheme'] ?? 'https') . '://' . $parts['host'];

                if (!empty($parts['port'])) {
                    $origin .= ':' . $parts['port'];
                }

                return $origin . $trailing;
            },
            $message
        );

        return $collapsed ?? $message;
    }
}
