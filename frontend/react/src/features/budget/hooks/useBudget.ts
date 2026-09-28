import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getErrorMessage, shouldRetryQuery } from '../../auth/api'
import {
  createCategory,
  createTransaction,
  deleteCategory,
  deleteTransaction,
  fetchBudgetLimits,
  fetchBudgetSummary,
  fetchCategories,
  fetchTransactions,
  setBudgetLimit,
  updateCategory,
  updateTransaction,
} from '../api'
import type { TransactionPayload, TransactionType } from '../types'

/**
 * Budget data hooks.
 *
 * Server state lives in TanStack Query only (roadmap #74). No component
 * mirrors these payloads into component state — the month filter is the single
 * piece of local state and it is passed in, not duplicated.
 *
 * Every mutation invalidates the queries it can affect, so `by_category`
 * progress, the summary figures and the transaction list can never drift apart.
 */

export const budgetKeys = {
  summary: (month: string) => ['budget', 'summary', month] as const,
  transactions: (month: string, page: number, perPage: number, categoryId: string, type: string) =>
    ['budget', 'transactions', month, page, perPage, categoryId, type] as const,
  categories: () => ['budget', 'categories'] as const,
  limits: (month: string) => ['budget', 'limits', month] as const,
}

function invalidateBudget(queryClient: ReturnType<typeof useQueryClient>, month: string) {
  queryClient.invalidateQueries({ queryKey: ['budget', 'summary', month] })
  queryClient.invalidateQueries({ queryKey: ['budget', 'transactions'] })
  queryClient.invalidateQueries({ queryKey: ['budget', 'limits', month] })
  queryClient.invalidateQueries({ queryKey: ['budget', 'categories'] })
}

/* ---------------------------------- reads --------------------------------- */

export function useBudgetSummary(month: string) {
  return useQuery({
    queryKey: budgetKeys.summary(month),
    queryFn: () => fetchBudgetSummary(month),
    enabled: Boolean(month),
    retry: shouldRetryQuery,
  })
}

export function useTransactions(params: {
  month: string
  page: number
  perPage: number
  categoryId?: string
  type?: TransactionType
}) {
  return useQuery({
    queryKey: budgetKeys.transactions(
      params.month,
      params.page,
      params.perPage,
      params.categoryId ?? '',
      params.type ?? '',
    ),
    queryFn: () =>
      fetchTransactions({
        month: params.month,
        page: params.page,
        perPage: params.perPage,
        ...(params.categoryId ? { categoryId: params.categoryId } : {}),
        ...(params.type ? { type: params.type } : {}),
      }),
    enabled: Boolean(params.month),
    // Previous page stays on screen while the next one loads; no skeleton flash.
    placeholderData: (previous) => previous,
    retry: shouldRetryQuery,
  })
}

export function useCategories() {
  return useQuery({
    queryKey: budgetKeys.categories(),
    queryFn: fetchCategories,
    retry: shouldRetryQuery,
  })
}

export function useBudgets(month: string) {
  return useQuery({
    queryKey: budgetKeys.limits(month),
    queryFn: () => fetchBudgetLimits(month),
    enabled: Boolean(month),
    retry: shouldRetryQuery,
  })
}

/* -------------------------------- mutations ------------------------------- */

export function useCreateTransaction(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: TransactionPayload) => createTransaction(payload),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Transaction added')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useUpdateTransaction(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<TransactionPayload> }) =>
      updateTransaction(id, payload),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Transaction updated')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useDeleteTransaction(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteTransaction(id),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Transaction deleted')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useCreateCategory(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: { name: string; type: TransactionType; color?: string }) => createCategory(payload),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Category created')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useUpdateCategory(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { name?: string; type?: TransactionType; color?: string } }) =>
      updateCategory(id, payload),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Category updated')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useDeleteCategory(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Category deleted')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useSetBudgetLimit(month: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ categoryId, amount }: { categoryId: string; amount: number }) =>
      setBudgetLimit(categoryId, { amount, month }),
    onSuccess: () => {
      invalidateBudget(queryClient, month)
      toast.success('Budget limit saved')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}
