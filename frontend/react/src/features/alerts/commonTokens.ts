/**
 * Curated CoinGecko id list for the price-alert token field.
 *
 * WHY THIS IS A COMPILE-TIME LIST AND NOT A SEARCH ENDPOINT
 * -------------------------------------------------------
 * Roadmap #85 asks for "token search". There is no endpoint for it: the
 * contract's alert table (audits/2026-09-27-api-designer-contract.md:696-703)
 * defines `GET/POST/GET-one/PATCH/DELETE /alerts` and `POST /alerts/{id}/test`
 * and nothing else, and `target_id` is documented as a CoinGecko id of 1-100
 * characters (contract:709). Inventing `GET /tokens/search` here would put the
 * frontend ahead of the contract the backend is being written against.
 *
 * So the field accepts free text (any valid CoinGecko id works) and offers a
 * datalist of common ids. When the backend ships a search endpoint, replace
 * `COMMON_TOKEN_IDS` with that call and the rest of the component is unchanged.
 *
 * These ids are the `id` field from CoinGecko's `/coins/list`, not symbols —
 * the contract stores the id (contract:709).
 */
export interface CommonToken {
  id: string
  symbol: string
  name: string
}

export const COMMON_TOKENS: CommonToken[] = [
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { id: 'solana', symbol: 'SOL', name: 'Solana' },
  { id: 'binancecoin', symbol: 'BNB', name: 'BNB' },
  { id: 'ripple', symbol: 'XRP', name: 'XRP' },
  { id: 'cardano', symbol: 'ADA', name: 'Cardano' },
  { id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
  { id: 'tron', symbol: 'TRX', name: 'TRON' },
  { id: 'the-open-network', symbol: 'TON', name: 'Toncoin' },
  { id: 'sui', symbol: 'SUI', name: 'Sui' },
  { id: 'chainlink', symbol: 'LINK', name: 'Chainlink' },
  { id: 'polkadot', symbol: 'DOT', name: 'Polkadot' },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche' },
  { id: 'litecoin', symbol: 'LTC', name: 'Litecoin' },
  { id: 'uniswap', symbol: 'UNI', name: 'Uniswap' },
  { id: 'aave', symbol: 'AAVE', name: 'Aave' },
  { id: 'near', symbol: 'NEAR', name: 'NEAR Protocol' },
  { id: 'aptos', symbol: 'APT', name: 'Aptos' },
  { id: 'arbitrum', symbol: 'ARB', name: 'Arbitrum' },
  { id: 'optimism', symbol: 'OP', name: 'Optimism' },
  { id: 'cosmos', symbol: 'ATOM', name: 'Cosmos Hub' },
  { id: 'stellar', symbol: 'XLM', name: 'Stellar' },
  { id: 'monero', symbol: 'XMR', name: 'Monero' },
  { id: 'ethereum-classic', symbol: 'ETC', name: 'Ethereum Classic' },
  { id: 'shiba-inu', symbol: 'SHIB', name: 'Shiba Inu' },
  { id: 'pepe', symbol: 'PEPE', name: 'Pepe' },
  { id: 'internet-computer', symbol: 'ICP', name: 'Internet Computer' },
  { id: 'filecoin', symbol: 'FIL', name: 'Filecoin' },
  { id: 'hedera-hashgraph', symbol: 'HBAR', name: 'Hedera' },
  { id: 'render-token', symbol: 'RENDER', name: 'Render' },
  { id: 'injective-protocol', symbol: 'INJ', name: 'Injective' },
]

/** Case-insensitive match on id, symbol or name. Used only for the datalist filter. */
export function filterCommonTokens(query: string, limit = 8): CommonToken[] {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return COMMON_TOKENS.slice(0, limit)
  return COMMON_TOKENS.filter(
    (token) =>
      token.id.toLowerCase().includes(needle) ||
      token.symbol.toLowerCase().includes(needle) ||
      token.name.toLowerCase().includes(needle),
  ).slice(0, limit)
}

export function findCommonToken(id: string): CommonToken | undefined {
  const needle = id.trim().toLowerCase()
  return COMMON_TOKENS.find((token) => token.id.toLowerCase() === needle)
}
