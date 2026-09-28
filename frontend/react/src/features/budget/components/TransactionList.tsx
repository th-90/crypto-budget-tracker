import { useState } from 'react'
import { CreditCard, Pencil, Trash2, Loader2, ChevronLeft, ChevronRight, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { cn, formatCurrency, formatDate } from '../../../shared/utils/cn'
import { EmptyState } from '../../../shared/components/States'
import type { Category, Paginated, Transaction, TransactionType } from '../types'

interface TransactionListProps {
  data: Paginated<Transaction> | undefined
  categories: Category[]
  isLoading: boolean
  isFetching: boolean
  page: number
  onPageChange: (page: number) => void
  onEdit: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
  onAdd: () => void
  deletingId: string | null
}

/**
 * Paginated list over `GET /budget/transactions` (contract:639, :684).
 * Per-page and page are owned by the page component, which also holds the
 * month; the list does not keep its own copy of either.
 */
export function TransactionList({
  data,
  categories,
  isLoading,
  isFetching,
  page,
  onPageChange,
  onEdit,
  onDelete,
  onAdd,
  deletingId,
}: TransactionListProps) {
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('')
  const [categoryFilter, setCategoryFilter] = useState('')

  const items = data?.items ?? []
  const meta = data?.meta
  const visible = items.filter((item) => {
    if (typeFilter && item.type !== typeFilter) return false
    if (categoryFilter && item.category_id !== categoryFilter) return false
    return true
  })

  if (isLoading) {
    return (
      <div className="space-y-3" role="status" aria-label="Loading transactions">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 bg-card rounded-xl border border-border animate-pulse" />
        ))}
      </div>
    )
  }

  if (meta && meta.total === 0) {
    return (
      <EmptyState
        title="No transactions yet"
        description="Add your first transaction to start tracking"
        actionLabel="Add Transaction"
        onAction={onAdd}
        icon={CreditCard}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="transaction-filter-type" className="text-sm text-muted-foreground">
            Type
          </label>
          <select
            id="transaction-filter-type"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value as TransactionType | '')}
            className="px-2 py-1.5 rounded-lg border border-border bg-background text-sm"
          >
            <option value="">All</option>
            <option value="expense">Expenses</option>
            <option value="income">Income</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="transaction-filter-category" className="text-sm text-muted-foreground">
            Category
          </label>
          <select
            id="transaction-filter-category"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            className="px-2 py-1.5 rounded-lg border border-border bg-background text-sm max-w-[12rem]"
          >
            <option value="">All</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        {meta && (
          <p className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">
            {meta.total} transaction{meta.total === 1 ? '' : 's'} · page {meta.current_page} of {Math.max(meta.last_page, 1)}
          </p>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No matching transactions"
          description="No transaction on this page matches the selected filters."
          icon={CreditCard}
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((transaction) => (
            <li
              key={transaction.id}
              className="bg-card rounded-xl border border-border p-4 flex items-center gap-4"
            >
              <div
                className={cn(
                  'p-2 rounded-lg flex-shrink-0',
                  transaction.type === 'income'
                    ? 'bg-green-100 dark:bg-green-900/30'
                    : 'bg-red-100 dark:bg-red-900/30',
                )}
                aria-hidden="true"
              >
                {transaction.type === 'income' ? (
                  <ArrowDownLeft className="h-4 w-4 text-green-600 dark:text-green-400" />
                ) : (
                  <ArrowUpRight className="h-4 w-4 text-red-600 dark:text-red-400" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-medium truncate">{transaction.category?.name ?? 'Uncategorised'}</p>
                  {transaction.description && (
                    <p className="text-sm text-muted-foreground truncate max-w-full">{transaction.description}</p>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">{formatDate(transaction.transaction_date)}</p>
              </div>

              <p
                className={cn(
                  'font-mono text-sm font-medium tabular-nums flex-shrink-0',
                  transaction.type === 'income' ? 'text-green-600 dark:text-green-400' : 'text-destructive',
                )}
              >
                {transaction.type === 'income' ? '+' : '-'}
                {formatCurrency(transaction.amount)}
              </p>

              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => onEdit(transaction)}
                  className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
                  aria-label={`Edit transaction ${transaction.description || transaction.category?.name || transaction.id}`}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(transaction)}
                  disabled={deletingId === transaction.id}
                  className="p-2 rounded-lg border border-border hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 transition-colors disabled:opacity-50"
                  aria-label={`Delete transaction ${transaction.description || transaction.category?.name || transaction.id}`}
                >
                  {deletingId === transaction.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {meta && meta.last_page > 1 && (
        <nav className="flex items-center justify-between gap-3 pt-2" aria-label="Transaction pages">
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1 || isFetching}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border hover:bg-accent disabled:opacity-50 text-sm"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Previous
          </button>
          <p className="text-sm text-muted-foreground tabular-nums">
            {meta.current_page} / {meta.last_page}
          </p>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= meta.last_page || isFetching}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border hover:bg-accent disabled:opacity-50 text-sm"
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  )
}
