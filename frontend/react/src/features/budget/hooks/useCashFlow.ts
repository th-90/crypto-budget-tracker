import { useQuery } from '@tanstack/react-query'
import { fetchTransactions } from '../api'
import { shouldRetryQuery } from '../../auth/api'
import type { Transaction } from '../types'

/**
 * Monthly cash-flow series for the chart.
 *
 * The contract has no daily-aggregate endpoint (Part B.1, contract:636-648), so
 * the series is derived client-side from `GET /budget/transactions` for the
 * month. That endpoint is capped at `per_page` 100 (contract:684) and is
 * paginated, so a month with more than 100 transactions produces a chart that
 * covers only the first page. The chart says so on screen rather than quietly
 * showing a truncated picture.
 */
export interface CashFlowPoint {
  day: number
  label: string
  income: number
  expense: number
  net: number
}

export const CASH_FLOW_MAX_TRANSACTIONS = 100

export function useCashFlow(month: string) {
  return useQuery({
    queryKey: ['budget', 'cashflow', month],
    queryFn: async () => {
      const page = await fetchTransactions({ month, page: 1, perPage: CASH_FLOW_MAX_TRANSACTIONS })
      return buildCashFlowSeries(page.items, month, page.meta.total)
    },
    enabled: Boolean(month),
    retry: shouldRetryQuery,
  })
}

export function buildCashFlowSeries(
  items: Transaction[],
  month: string,
  totalFromServer: number,
): { series: CashFlowPoint[]; truncated: boolean; total: number } {
  const dayCount = daysInMonth(month)
  const buckets: CashFlowPoint[] = Array.from({ length: dayCount }, (_, index) => ({
    day: index + 1,
    label: String(index + 1),
    income: 0,
    expense: 0,
    net: 0,
  }))

  for (const item of items) {
    const day = Number(item.transaction_date?.slice(8, 10))
    if (!Number.isInteger(day) || day < 1 || day > dayCount) continue
    const bucket = buckets[day - 1]
    if (!bucket) continue
    const amount = Number(item.amount) || 0
    if (item.type === 'income') bucket.income += amount
    else bucket.expense += amount
  }

  let running = 0
  for (const bucket of buckets) {
    running += bucket.income - bucket.expense
    bucket.net = running
  }

  return {
    series: buckets,
    truncated: totalFromServer > items.length,
    total: totalFromServer,
  }
}

function daysInMonth(month: string): number {
  const [yearPart, monthPart] = month.split('-')
  const year = Number(yearPart)
  const index = Number(monthPart)
  if (!Number.isInteger(year) || !Number.isInteger(index)) return 30
  return new Date(year, index, 0).getDate()
}
