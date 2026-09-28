/**
 * Alert types.
 *
 * Field-for-field against contract B.2
 * (audits/2026-09-27-api-designer-contract.md:692-725).
 */

/** The six values of the `type` CHECK constraint (contract:705, :707-711). */
export type AlertType =
  | 'price_above'
  | 'price_below'
  | 'portfolio_above'
  | 'portfolio_below'
  | 'budget_exceeded'
  | 'budget_warning'

/** `target_type` discriminates the two identifier spaces (contract:717-723). */
export type AlertTargetType = 'token' | 'portfolio' | 'category'

export type NotificationChannel = 'email' | 'push'

export interface Alert {
  id: string
  type: AlertType
  target_type: AlertTargetType
  /**
   * CoinGecko id for token alerts, category UUID for budget alerts, null for
   * portfolio alerts. One column, two identifier spaces (contract:723).
   */
  target_id: string | null
  /** USD for price/portfolio alerts, percent for budget alerts. */
  threshold: number
  /** `gte` for the `*_above` / `_exceeded` types, `lt` for the rest. */
  condition: string
  is_active: boolean
  notification_channels: NotificationChannel[]
  last_triggered_at: string | null
  created_at: string
}

export interface AlertPayload {
  type: AlertType
  target_id?: string
  threshold: number
  notification_channels: NotificationChannel[]
  is_active?: boolean
}

export interface AlertTestResult {
  /** Whether the alert's condition is true against the current cached price. */
  triggered: boolean
  current_value: number | null
  message: string
}

/* ----------------------------- UI grouping ------------------------------- */

export type AlertGroup = 'price' | 'portfolio' | 'budget'

export const ALERT_GROUP_LABEL: Record<AlertGroup, string> = {
  price: 'Price Alerts',
  portfolio: 'Portfolio Alerts',
  budget: 'Budget Alerts',
}

export const ALERT_GROUP_DESCRIPTION: Record<AlertGroup, string> = {
  price: 'Get notified when a token crosses a price threshold',
  portfolio: 'Alert when total portfolio value changes significantly',
  budget: 'Warning when category spending approaches limit',
}

export function groupForType(type: AlertType): AlertGroup {
  if (type.startsWith('price_')) return 'price'
  if (type.startsWith('portfolio_')) return 'portfolio'
  return 'budget'
}

export function isPriceType(type: AlertType): boolean {
  return type.startsWith('price_')
}

export function isPortfolioType(type: AlertType): boolean {
  return type.startsWith('portfolio_')
}

export function isBudgetType(type: AlertType): boolean {
  return type.startsWith('budget_')
}

export function conditionForType(type: AlertType): 'gte' | 'lt' {
  return type === 'price_above' || type === 'portfolio_above' || type === 'budget_exceeded' ? 'gte' : 'lt'
}
