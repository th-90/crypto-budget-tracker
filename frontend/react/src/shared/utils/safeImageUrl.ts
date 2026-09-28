/**
 * `logo_url` guard.
 *
 * The value comes from the API (`TokenBalance.logo_url`), which reads
 * `tokens.logo_url` in the database. An `<img src>` cannot run script, but it
 * does make the browser issue a request to *any* URL in the column — including
 * `http://169.254.169.254/…` on a cloud host — which turns a bad row into a
 * browser-side port scanner, and leaks the user's IP and page-visit timing to
 * whatever host is named.
 *
 * The contract requires the server to null out anything not on this list
 * (audits/2026-09-27-api-designer-contract.md:408, :824). This is defence in
 * depth: the client does not trust the column even if the server-side check is
 * missing or a row predates it.
 *
 * Only `https:` is accepted, and only these exact hosts:
 *   - assets.coingecko.com   — the documented allowlist
 *   - <app origin host>      — the project's own CDN, if the app is served over https
 * Anything else renders as `null` and the caller falls back to a symbol badge.
 */
const ALLOWED_LOGO_HOSTS = new Set(['assets.coingecko.com'])

export function safeImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  if (ALLOWED_LOGO_HOSTS.has(parsed.hostname)) return parsed.href

  // The project's own origin is allowed: a self-hosted CDN on the same host is
  // not a third-party tracking vector. `window` is guarded so this module stays
  // importable outside a browser (SSR, tests, the planned Ionic build).
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    if (parsed.hostname === window.location.hostname) return parsed.href
  }

  return null
}
