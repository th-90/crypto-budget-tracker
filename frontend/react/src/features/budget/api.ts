import { api } from '../auth/api'
import type {
  BudgetLimit,
  BudgetSummary,
  Category,
  Paginated,
  Transaction,
  TransactionPayload,
} from './types'

/**
 * Budget API client. One function per endpoint in contract B.1
 * (audits/2026-09-27-api-designer-contract.md:636-648). Every response is read
 * through the `{ data: … }` envelope (contract:83) — never a bare body.
 */

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/** Guard against a bad month string reaching the query string. */
function assertMonth(month: string): string {
  if (!MONTH_PATTERN.test(month)) {
    throw new Error(`Invalid month "${month}", expected YYYY-MM`)
  }
  return month
}

export async function fetchBudgetSummary(month: string): Promise<BudgetSummary> {
  const response = await api.get('/budget/summary', { params: { month: assertMonth(month) } })
  return response.data.data
}

export async function fetchTransactions(params: {
  month: string
  page: number
  perPage: number
  categoryId?: string
  type?: string
}): Promise<Paginated<Transaction>> {
  const response = await api.get('/budget/transactions', {
    params: {
      month: assertMonth(params.month),
      page: params.page,
      per_page: params.perPage,
      ...(params.categoryId ? { category_id: params.categoryId } : {}),
      ...(params.type ? { type: params.type } : {}),
    },
  })
  return response.data.data
}

export async function createTransaction(payload: TransactionPayload): Promise<Transaction> {
  const response = await api.post('/budget/transactions', payload)
  return response.data.data
}

export async function updateTransaction(id: string, payload: Partial<TransactionPayload>): Promise<Transaction> {
  const response = await api.patch(`/budget/transactions/${encodeURIComponent(id)}`, payload)
  return response.data.data
}

export async function deleteTransaction(id: string): Promise<void> {
  await api.delete(`/budget/transactions/${encodeURIComponent(id)}`)
}

export async function fetchCategories(): Promise<Category[]> {
  const response = await api.get('/budget/categories')
  return response.data.data
}

export async function createCategory(payload: { name: string; type: string; color?: string }): Promise<Category> {
  const response = await api.post('/budget/categories', payload)
  return response.data.data
}

export async function updateCategory(
  id: string,
  payload: { name?: string; type?: string; color?: string },
): Promise<Category> {
  const response = await api.patch(`/budget/categories/${encodeURIComponent(id)}`, payload)
  return response.data.data
}

export async function deleteCategory(id: string): Promise<void> {
  await api.delete(`/budget/categories/${encodeURIComponent(id)}`)
}

export async function fetchBudgetLimits(month: string): Promise<BudgetLimit[]> {
  const response = await api.get('/budget/limits', { params: { month: assertMonth(month) } })
  return response.data.data
}

export async function setBudgetLimit(categoryId: string, payload: { amount: number; month: string }): Promise<BudgetLimit> {
  const response = await api.put(`/budget/limits/${encodeURIComponent(categoryId)}`, {
    amount: payload.amount,
    month: assertMonth(payload.month),
  })
  return response.data.data
}
