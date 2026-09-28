import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getErrorMessage, shouldRetryQuery } from '../../auth/api'
import { createAlert, deleteAlert, fetchAlerts, testAlert, updateAlert } from '../api'
import type { AlertPayload } from '../types'

/**
 * Alerts data hooks. Server state lives in TanStack Query only; the list, the
 * create/edit form and the "test" button all read the same `['alerts']` key so
 * a mutation cannot leave a stale row on screen.
 */
export const alertKeys = {
  all: ['alerts'] as const,
}

export function useAlerts() {
  return useQuery({
    queryKey: alertKeys.all,
    queryFn: fetchAlerts,
    retry: shouldRetryQuery,
  })
}

export function useCreateAlert() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AlertPayload) => createAlert(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: alertKeys.all })
      toast.success('Alert created')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useUpdateAlert() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<AlertPayload> }) => updateAlert(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: alertKeys.all })
      toast.success('Alert updated')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useDeleteAlert() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteAlert(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: alertKeys.all })
      toast.success('Alert deleted')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useTestAlert() {
  return useMutation({
    mutationFn: (id: string) => testAlert(id),
    onSuccess: (result) => {
      toast.success(result.triggered ? 'Alert would fire right now' : 'Alert is not triggered')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}
