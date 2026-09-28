/** Month helpers, "YYYY-MM" throughout (contract:638, :647). */

export function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function shiftMonth(month: string, delta: number): string {
  const [yearPart, monthPart] = month.split('-')
  const year = Number(yearPart)
  const index = Number(monthPart)
  if (!Number.isInteger(year) || !Number.isInteger(index)) return month
  const date = new Date(year, index - 1 + delta, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function formatMonthLabel(month: string): string {
  const [yearPart, monthPart] = month.split('-')
  const year = Number(yearPart)
  const index = Number(monthPart)
  if (!Number.isInteger(year) || !Number.isInteger(index)) return month
  return new Date(year, index - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

/** True when `month` is after the current month — the API rejects a future date (contract:671). */
export function isFutureMonth(month: string): boolean {
  return month > currentMonth()
}
