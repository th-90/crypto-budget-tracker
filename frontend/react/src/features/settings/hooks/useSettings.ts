import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getErrorMessage, shouldRetryQuery } from '../../auth/api'
import { deleteAccount, fetchProfile, fetchSessions, revokeSession, updateNotifications, updatePassword, updateProfile } from '../api'
import type { ProfileUpdate } from '../types'

/**
 * Settings hooks.
 *
 * `GET /settings/profile` is redundant with `GET /auth/me` by the contract's own
 * admission (contract:765), so on a successful profile update the auth user is
 * refreshed rather than mirrored: the name in the sidebar must not go stale.
 *
 * There is deliberately no notifications *query*. The contract lists only
 * `PATCH /settings/notifications` (contract:748) and no GET, so a read would be
 * an invented endpoint. The tab holds the five booleans as form state and
 * writes the whole object; the PATCH response becomes the cached value.
 */
export const settingsKeys = {
  profile: ['settings', 'profile'] as const,
  sessions: ['settings', 'sessions'] as const,
}

export function useProfile() {
  return useQuery({
    queryKey: settingsKeys.profile,
    queryFn: fetchProfile,
    retry: shouldRetryQuery,
  })
}

export function useUpdateProfile(onUpdated?: () => void | Promise<void>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ProfileUpdate) => updateProfile(payload),
    onSuccess: async (profile) => {
      queryClient.setQueryData(settingsKeys.profile, profile)
      // The sidebar renders `user.name` from the auth context, so keep it in step.
      await onUpdated?.()
      toast.success('Profile updated')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useUpdatePassword() {
  return useMutation({
    mutationFn: (payload: { current_password: string; password: string; password_confirmation: string }) =>
      updatePassword(payload),
    onSuccess: () => {
      // Every other token is revoked server-side (contract:759). Say so, or a
      // user whose other devices just signed out thinks the change failed.
      toast.success('Password changed. Other sessions have been signed out.')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useSessions() {
  return useQuery({
    queryKey: settingsKeys.sessions,
    queryFn: fetchSessions,
    retry: shouldRetryQuery,
  })
}

export function useRevokeSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => revokeSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: settingsKeys.sessions })
      toast.success('Session revoked')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useUpdateNotifications() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: Parameters<typeof updateNotifications>[0]) => updateNotifications(payload),
    onSuccess: (settings) => {
      queryClient.setQueryData(['settings', 'notifications'], settings)
      toast.success('Notification preferences saved')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: (password: string) => deleteAccount(password),
    onSuccess: () => {
      // The backend cascades the deletes and revokes every token
      // (contract:761). The 401 interceptor then clears storage and redirects;
      // nothing else to do here.
      toast.success('Account deleted')
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error))
    },
  })
}
