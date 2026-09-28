import { safeImageUrl } from '../utils/safeImageUrl'

interface TokenLogoProps {
  symbol: string
  logoUrl: string | null | undefined
  size?: 'sm' | 'md'
}

/**
 * Token logo with a hard client-side URL allowlist.
 *
 * Renders the symbol badge when `logo_url` is missing, non-https, or on a host
 * that is not allowlisted — see `safeImageUrl` for the threat. `loading="lazy"`
 * and `referrerPolicy="no-referrer"` keep the third-party request from carrying
 * the page URL.
 */
export function TokenLogo({ symbol, logoUrl, size = 'sm' }: TokenLogoProps) {
  const safeUrl = safeImageUrl(logoUrl)
  const dimension = size === 'md' ? 'h-6 w-6' : 'h-5 w-5'
  const fontSize = size === 'md' ? 'text-xs' : 'text-[10px]'

  if (safeUrl) {
    return (
      <img
        src={safeUrl}
        alt=""
        aria-hidden="true"
        width={size === 'md' ? 24 : 20}
        height={size === 'md' ? 24 : 20}
        className={`${dimension} rounded-full object-cover`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
    )
  }

  return (
    <div
      className={`${dimension} rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center flex-shrink-0`}
      aria-hidden="true"
    >
      <span className={`${fontSize} font-semibold text-primary-700 dark:text-primary-300`}>
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    </div>
  )
}
