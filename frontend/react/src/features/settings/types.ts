/**
 * Settings types.
 *
 * Field-for-field against contract B.3
 * (audits/2026-09-27-api-designer-contract.md:727-765).
 */

export interface ProfileSettings {
  name: string | null
  email: string
  /** One of the eight values the UI already offers (contract:751, SettingsPage.tsx:104-112). */
  timezone: string
  /** One of four display currencies. Display-only — never re-denominates a `*_usd` value (contract:753). */
  currency: string
  email_verified_at: string | null
  created_at: string
}

/** `PATCH /settings/profile` accepts a whitelist of exactly these three (contract:755). */
export interface ProfileUpdate {
  name?: string
  timezone?: string
  currency?: string
}

export interface PasswordUpdate {
  current_password: string
  password: string
  password_confirmation: string
}

export interface Session {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
  is_current: boolean
}

/**
 * The five notification toggles (contract:748).
 *
 * ⚠️ The contract says "5 booleans" without naming them. The keys below are
 * taken from the five labels the page already renders
 * (SettingsPage.tsx:168-172). They are the one place in this feature where I
 * had to choose a name, so the backend must be told these exact keys.
 */
export interface NotificationSettings {
  price_alerts: boolean
  portfolio_alerts: boolean
  budget_alerts: boolean
  weekly_summary: boolean
  security_alerts: boolean
}

export const TIMEZONES: { value: string; label: string }[] = [
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'Eastern Time (US)' },
  { value: 'America/Chicago', label: 'Central Time (US)' },
  { value: 'America/Denver', label: 'Mountain Time (US)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (US)' },
  { value: 'Europe/London', label: 'London' },
  { value: 'Europe/Paris', label: 'Paris' },
  { value: 'Asia/Tokyo', label: 'Tokyo' },
]

export const CURRENCIES: { value: string; label: string }[] = [
  { value: 'USD', label: 'USD ($)' },
  { value: 'EUR', label: 'EUR (€)' },
  { value: 'GBP', label: 'GBP (£)' },
  { value: 'JPY', label: 'JPY (¥)' },
]

export const NOTIFICATION_FIELDS: { name: keyof NotificationSettings; label: string; description: string }[] = [
  {
    name: 'price_alerts',
    label: 'Price Alerts',
    description: 'When token prices cross your thresholds',
  },
  {
    name: 'portfolio_alerts',
    label: 'Portfolio Alerts',
    description: 'When portfolio value changes significantly',
  },
  {
    name: 'budget_alerts',
    label: 'Budget Alerts',
    description: 'When category spending approaches limits',
  },
  {
    name: 'weekly_summary',
    label: 'Weekly Summary',
    description: 'Weekly portfolio and budget digest',
  },
  {
    name: 'security_alerts',
    label: 'Security Alerts',
    description: 'New login, password changes, etc.',
  },
]
