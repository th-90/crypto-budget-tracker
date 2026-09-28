import { useCallback, useState } from 'react'
import { Plus, CreditCard, PieChart, DollarSign, ChevronLeft, ChevronRight } from 'lucide-react'
import { useBudgets, useBudgetSummary, useCategories, useCreateCategory, useCreateTransaction, useDeleteCategory, useDeleteTransaction, useSetBudgetLimit, useTransactions, useUpdateCategory, useUpdateTransaction } from '../hooks/useBudget'
import { useCashFlow } from '../hooks/useCashFlow'
import { BudgetSummaryCards } from '../components/BudgetSummary'
import { BudgetProgress } from '../components/BudgetProgress'
import { BudgetLimitForm } from '../components/BudgetLimitForm'
import { CashFlowChart } from '../components/CashFlowChart'
import { CategoryManager } from '../components/CategoryManager'
import { TransactionForm } from '../components/TransactionForm'
import { TransactionList } from '../components/TransactionList'
import { EmptyState, ErrorState } from '../../../shared/components/States'
import { cn } from '../../../shared/utils/cn'
import type { BudgetLimit, CategorySpend, Transaction } from '../types'
import { currentMonth, formatMonthLabel, isFutureMonth, isValidMonth, shiftMonth } from '../utils/month'

type BudgetTab = 'transactions' | 'categories' | 'budgets'

const PER_PAGE = 25

const TABS: { id: BudgetTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'categories', label: 'Categories', icon: PieChart },
  { id: 'budgets', label: 'Budgets', icon: DollarSign },
]

export function BudgetPage() {
  // The month is the only local state on this page. It drives every query key,
  // so switching months is a query change, not a refetch-and-filter.
  const [month, setMonth] = useState(currentMonth)
  const [activeTab, setActiveTab] = useState<BudgetTab>('transactions')
  const [page, setPage] = useState(1)

  const [formOpen, setFormOpen] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>(undefined)
  const [limitFormOpen, setLimitFormOpen] = useState(false)
  const [editingLimit, setEditingLimit] = useState<BudgetLimit | undefined>(undefined)

  const summaryQuery = useBudgetSummary(month)
  const transactionsQuery = useTransactions({ month, page, perPage: PER_PAGE })
  const categoriesQuery = useCategories()
  const limitsQuery = useBudgets(month)
  const cashFlowQuery = useCashFlow(month)

  const createTransactionMutation = useCreateTransaction(month)
  const updateTransactionMutation = useUpdateTransaction(month)
  const deleteTransactionMutation = useDeleteTransaction(month)
  const createCategoryMutation = useCreateCategory(month)
  const updateCategoryMutation = useUpdateCategory(month)
  const deleteCategoryMutation = useDeleteCategory(month)
  const setLimitMutation = useSetBudgetLimit(month)

  const goToMonth = useCallback((next: string) => {
    if (!isValidMonth(next) || isFutureMonth(next)) return
    setMonth(next)
    setPage(1)
  }, [])

  const closeTransactionForm = useCallback(() => {
    setFormOpen(false)
    setEditingTransaction(undefined)
    // Clear the previous failure so a reopened form does not show stale errors.
    createTransactionMutation.reset()
    updateTransactionMutation.reset()
  }, [createTransactionMutation, updateTransactionMutation])

  const closeLimitForm = useCallback(() => {
    setLimitFormOpen(false)
    setEditingLimit(undefined)
    setLimitMutation.reset()
  }, [setLimitMutation])

  const summary = summaryQuery.data
  const categories = categoriesQuery.data ?? []
  const monthLabel = formatMonthLabel(month)

  // `by_category` is the only per-category figure the summary returns
  // (contract:657-658); limits fill in the editable amounts.
  const spendByCategory = new Map<string, CategorySpend>(
    (summary?.by_category ?? []).map((entry) => [entry.category_id, entry]),
  )
  const limits = limitsQuery.data ?? []
  const limitByCategory = new Map<string, BudgetLimit>(limits.map((limit) => [limit.category_id, limit]))

  const budgetRows = categories
    .filter((category) => category.type === 'expense')
    .map((category) => {
      const spend = spendByCategory.get(category.id)
      const limit = limitByCategory.get(category.id)
      return {
        categoryId: category.id,
        name: category.name,
        color: category.color,
        spent: spend?.spent ?? limit?.spent ?? 0,
        limit: spend?.limit ?? limit?.amount ?? 0,
        pctUsed: spend?.pct_used ?? limit?.pct_used ?? 0,
      }
    })

  const transactionMutation = editingTransaction ? updateTransactionMutation : createTransactionMutation
  const transactionServerError = transactionMutation.error

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Budget</h1>
          <p className="text-muted-foreground">Track your income and expenses</p>
        </div>
        <div className="flex items-center gap-3">
          <MonthPicker month={month} onChange={goToMonth} label={monthLabel} />
          {activeTab === 'transactions' && (
            <button
              type="button"
              onClick={() => {
                setEditingTransaction(undefined)
                createTransactionMutation.reset()
                setFormOpen(true)
              }}
              className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Transaction
            </button>
          )}
        </div>
      </div>

      {summaryQuery.isError ? (
        <ErrorState
          title="Failed to load budget summary"
          error={summaryQuery.error}
          onRetry={() => void summaryQuery.refetch()}
        />
      ) : (
        <BudgetSummaryCards summary={summary} monthLabel={monthLabel} isLoading={summaryQuery.isLoading} />
      )}

      <div className="bg-card rounded-xl border border-border">
        <div className="border-b border-border">
          <nav className="flex gap-1 p-1 overflow-x-auto scrollbar-hide" aria-label="Budget tabs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={activeTab === tab.id ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                  activeTab === tab.id
                    ? 'bg-primary-600 text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <tab.icon className="h-4 w-4" aria-hidden="true" />
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="p-6">
          {/* ------------------------- Transactions ------------------------- */}
          {activeTab === 'transactions' && (
            <div className="space-y-6">
              <section aria-labelledby="cash-flow-heading">
                <h2 id="cash-flow-heading" className="text-lg font-semibold mb-4">
                  Cash flow
                </h2>
                {cashFlowQuery.isError ? (
                  <ErrorState
                    title="Failed to load cash flow"
                    error={cashFlowQuery.error}
                    onRetry={() => void cashFlowQuery.refetch()}
                  />
                ) : (
                  <CashFlowChart
                    series={cashFlowQuery.data?.series ?? []}
                    isLoading={cashFlowQuery.isLoading}
                    truncated={cashFlowQuery.data?.truncated ?? false}
                    total={cashFlowQuery.data?.total ?? 0}
                    monthLabel={monthLabel}
                  />
                )}
              </section>

              <section aria-labelledby="transactions-heading">
                <h2 id="transactions-heading" className="text-lg font-semibold mb-4">
                  Transactions
                </h2>
                {transactionsQuery.isError ? (
                  <ErrorState
                    title="Failed to load transactions"
                    error={transactionsQuery.error}
                    onRetry={() => void transactionsQuery.refetch()}
                  />
                ) : (
                  <TransactionList
                    data={transactionsQuery.data}
                    categories={categories}
                    isLoading={transactionsQuery.isLoading}
                    isFetching={transactionsQuery.isFetching}
                    page={page}
                    onPageChange={setPage}
                    onAdd={() => {
                      setEditingTransaction(undefined)
                      createTransactionMutation.reset()
                      setFormOpen(true)
                    }}
                    onEdit={(transaction) => {
                      updateTransactionMutation.reset()
                      setEditingTransaction(transaction)
                      setFormOpen(true)
                    }}
                    onDelete={(transaction) => {
                      const label = transaction.description || transaction.category?.name || 'this transaction'
                      if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return
                      deleteTransactionMutation.mutate(transaction.id)
                    }}
                    deletingId={
                      deleteTransactionMutation.isPending ? deleteTransactionMutation.variables : null
                    }
                  />
                )}
              </section>
            </div>
          )}

          {/* -------------------------- Categories -------------------------- */}
          {activeTab === 'categories' && (
            <CategoryManager
              categories={categories}
              isLoading={categoriesQuery.isLoading}
              isSaving={createCategoryMutation.isPending || updateCategoryMutation.isPending}
              deletingId={deleteCategoryMutation.isPending ? deleteCategoryMutation.variables : null}
              onCreate={(payload) => createCategoryMutation.mutate(payload)}
              onUpdate={(id, payload) => updateCategoryMutation.mutate({ id, payload })}
              onDelete={(id) => {
                if (!window.confirm('Delete this category? Transactions already filed under it are not deleted.')) return
                deleteCategoryMutation.mutate(id)
              }}
            />
          )}

          {/* ---------------------------- Budgets --------------------------- */}
          {activeTab === 'budgets' && (
            <div className="space-y-6">
              {limitsQuery.isError ? (
                <ErrorState
                  title="Failed to load budgets"
                  error={limitsQuery.error}
                  onRetry={() => void limitsQuery.refetch()}
                />
              ) : categories.filter((category) => category.type === 'expense').length === 0 ? (
                <EmptyState
                  title="No expense categories"
                  description="Create an expense category on the Categories tab before setting a budget."
                  icon={PieChart}
                />
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Spending against each category limit for {monthLabel}. Figures come from the monthly summary.
                  </p>
                  {budgetRows.map((row) => (
                    <BudgetProgress
                      key={row.categoryId}
                      name={row.name}
                      color={row.color}
                      spent={row.spent}
                      limit={row.limit}
                      pctUsed={row.pctUsed}
                      onEdit={() => {
                        setLimitMutation.reset()
                        setEditingLimit({
                          category_id: row.categoryId,
                          name: row.name,
                          type: 'expense',
                          amount: row.limit,
                          spent: row.spent,
                          pct_used: row.pctUsed,
                        })
                        setLimitFormOpen(true)
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <TransactionForm
        isOpen={formOpen}
        onClose={closeTransactionForm}
        categories={categories}
        transaction={editingTransaction}
        isSubmitting={transactionMutation.isPending}
        serverError={transactionServerError}
        onSubmit={(payload) => {
          if (editingTransaction) {
            updateTransactionMutation.mutate({ id: editingTransaction.id, payload }, { onSuccess: closeTransactionForm })
          } else {
            createTransactionMutation.mutate(payload, { onSuccess: closeTransactionForm })
          }
        }}
      />

      <BudgetLimitForm
        isOpen={limitFormOpen}
        onClose={closeLimitForm}
        category={editingLimit}
        categoryName={editingLimit?.name ?? 'Category'}
        month={monthLabel}
        isSubmitting={setLimitMutation.isPending}
        serverError={setLimitMutation.error}
        onSubmit={(amount) => {
          if (!editingLimit) return
          setLimitMutation.mutate({ categoryId: editingLimit.category_id, amount }, { onSuccess: closeLimitForm })
        }}
      />
    </div>
  )
}

interface MonthPickerProps {
  month: string
  label: string
  onChange: (month: string) => void
}

function MonthPicker({ month, label, onChange }: MonthPickerProps) {
  const canGoForward = !isFutureMonth(shiftMonth(month, 1))

  return (
    <div className="flex items-center gap-1 rounded-lg border border-border p-1">
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        className="p-2 rounded-md hover:bg-accent transition-colors"
        aria-label="Previous month"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <span className="px-2 text-sm font-medium min-w-[9rem] text-center tabular-nums" aria-live="polite">
        {label}
      </span>
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        disabled={!canGoForward}
        className="p-2 rounded-md hover:bg-accent transition-colors disabled:opacity-40"
        aria-label="Next month"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
