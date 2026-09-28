import { api } from '../auth/api'
import type { NotificationSettings, ProfileSettings, ProfileUpdate, Session } from './types'

/**
 * Settings API client. One function per endpoint in contract B.3
 * (audits/2026-09-27-api-designer-contract.md:741-749).
 *
 * Appearance deliberately has no client here: the contract states it is not
 * server state and `ThemeProvider` already persists it locally (contract:736).
 */

export async function fetchProfile(): Promise<ProfileSettings> {
  const response = await api.get('/settings/profile')
  return response.data.data
}

/**
 * Sends only whitelisted keys. `email` is never included — the contract has the
 * server reject it with a 422 rather than ignore it (contract:739, :755), and
 * an email change without re-verification is an account-takeover primitive.
 */
export async function updateProfile(payload: ProfileUpdate): Promise<ProfileSettings> {
  const body: ProfileUpdate = {}
  if (payload.name !== undefined) body.name = payload.name
  if (payload.timezone !== undefined) body.timezone = payload.timezone
  if (payload.currency !== undefined) body.currency = payload.currency

  const response = await api.patch('/settings/profile', body)
  return response.data.data
}

/** 204 on success; every other token for the user is revoked server-side (contract:759). */
export async function updatePassword(payload: {
  current_password: string
  password: string
  password_confirmation: string
}): Promise<void> {
  await api.post('/settings/password', payload)
}

export async function fetchSessions(): Promise<Session[]> {
  const response = await api.get('/settings/sessions')
  return response.data.data
}

export async function revokeSession(id: string): Promise<void> {
  await api.delete(`/settings/sessions/${encodeURIComponent(id)}`)
}

export async function updateNotifications(payload: NotificationSettings): Promise<NotificationSettings> {
  const response = await api.patch('/settings/notifications', payload)
  return response.data.data
}

/** Irreversible. Requires the password so a replayed request cannot trigger it (contract:749, :761). */
export async function deleteAccount(password: string): Promise<void> {
  await api.delete('/settings/account', { data: { password } })
}
