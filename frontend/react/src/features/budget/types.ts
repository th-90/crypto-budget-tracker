/**
 * Budget feature types.
 *
 * Field-for-field against Part B.1 of the API contract
 * (audits/2026-09-27-api-designer-contract.md:632-690). Money fields are
 * JSON numbers in USD, never strings and never minor units (contract:91).
 */

export type TransactionType = 'income' | 'expense'

export interface Category {
  id: string
  name: string
  type: TransactionType
  /** Hex string from the server, e.g. "#FF6B6B". May be null. */
  color: string | null
}

export interface Transaction {
  id: string
  amount: number
  type: TransactionType
  category_id: string
  category: Category
  description: string | null
  /** Calendar date, "YYYY-MM-DD". Not a timestamp. */
  transaction_date: string
  created_at: string
}

export interface TransactionPayload {
  amount: number
  type: TransactionType
  category_id: string
  description: string | null
  transaction_date: string
}

/** The one paginated endpoint in the API (contract:684). */
export interface Paginated<T> {
  items: T[]
  meta: {
    current_page: number
    per_page: number
    last_page: number
    total: number
  }
}

export interface CategorySpend {
  category_id: string
  name: string
  type: TransactionType
  spent: number
  limit: number
  /** `spent / limit * 100`, `0.0` when limit is 0 — never null, never Infinity (contract:663). */
  pct_used: number
}

export interface BudgetSummary {
  /** "YYYY-MM" */
  month: string
  income: number
  expenses: number
  net: number
  by_category: CategorySpend[]
  by_type: { income: number; expense: number }
}

export interface BudgetLimit {
  category_id: string
  name: string
  type: TransactionType
  amount: number
  spent: number
  pct_used: number
}

export interface TransactionFilters {
  month: string
  page: number
  perPage: number
  categoryId?: string
  type?: TransactionType
}
