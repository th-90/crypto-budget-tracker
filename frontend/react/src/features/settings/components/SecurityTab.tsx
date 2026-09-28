import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, KeyRound, LogOut, Monitor, Trash2, Shield } from 'lucide-react'
import { getErrorFieldMessages, getErrorMessage } from '../../auth/api'
import { TextField } from '../../../shared/components/Field'
import { Modal } from '../../../shared/components/Modal'
import { ErrorState } from '../../../shared/components/States'
import { useDeleteAccount, useRevokeSession, useSessions, useUpdatePassword } from '../hooks/useSettings'
import { formatDate, formatRelativeTime } from '../../../shared/utils/cn'

/**
 * Security tab: `POST /settings/password`, `GET /settings/sessions`,
 * `DELETE /settings/sessions/{id}`, `DELETE /settings/account`
 * (contract:745-749).
 */
const passwordSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password'),
    password: z
      .string()
      .min(12, 'Use at least 12 characters')
      .regex(/[a-z]/, 'Include a lowercase letter')
      .regex(/[A-Z]/, 'Include an uppercase letter')
      .regex(/[0-9]/, 'Include a number'),
    password_confirmation: z.string().min(1, 'Confirm the new password'),
  })
  .refine((values) => values.password === values.password_confirmation, {
    path: ['password_confirmation'],
    message: 'Passwords do not match',
  })

type PasswordFormValues = z.infer<typeof passwordSchema>

const PASSWORD_FIELDS = ['current_password', 'password', 'password_confirmation'] as const

export function SecurityTab() {
  const sessionsQuery = useSessions()
  const revokeMutation = useRevokeSession()
  const deleteMutation = useDeleteAccount()

  const [passwordModalOpen, setPasswordModalOpen] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({})

  const [deletePassword, setDeletePassword] = useState('')
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { current_password: '', password: '', password_confirmation: '' },
    mode: 'onBlur',
  })

  const passwordMutation = useUpdatePassword()

  useEffect(() => {
    if (!passwordModalOpen) return
    setServerFieldErrors({})
    reset({ current_password: '', password: '', password_confirmation: '' })
  }, [passwordModalOpen, reset])

  useEffect(() => {
    if (!passwordMutation.isError) return
    for (const [field, messages] of Object.entries(getErrorFieldMessages(passwordMutation.error))) {
      if ((PASSWORD_FIELDS as readonly string[]).includes(field)) {
        const message = messages[0] ?? 'Invalid value'
        setServerFieldErrors((prev) => ({ ...prev, [field]: message }))
        setError(field as (typeof PASSWORD_FIELDS)[number], { type: 'server', message })
      }
    }
  }, [passwordMutation.isError, passwordMutation.error, setError])

  useEffect(() => {
    if (!deleteModalOpen) return
    setDeletePassword('')
    setDeleteError(undefined)
  }, [deleteModalOpen])

  return (
    <div className="space-y-6">
      <section aria-labelledby="security-password-heading" className="p-4 rounded-lg border border-border bg-muted/50">
        <div className="flex items-center gap-2 mb-2">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
          <h3 id="security-password-heading" className="font-semibold">
            Password
          </h3>
        </div>
        <p className="text-sm text-muted-foreground mb-4">
          Changing your password signs out every other device. Only this session stays signed in.
        </p>
        <button
          type="button"
          onClick={() => setPasswordModalOpen(true)}
          className="px-4 py-2 rounded-lg border border-border hover:bg-accent"
        >
          Change Password
        </button>
      </section>

      <section aria-labelledby="security-sessions-heading" className="p-4 rounded-lg border border-border bg-muted/50">
        <h3 id="security-sessions-heading" className="font-semibold mb-2">
          Active Sessions
        </h3>
        <p className="text-sm text-muted-foreground mb-4">
          Every device holding a token for your account. Revoking one takes effect immediately.
        </p>

        {sessionsQuery.isLoading ? (
          <div className="space-y-2" role="status" aria-label="Loading sessions">
            {[1, 2].map((i) => (
              <div key={i} className="h-14 bg-muted rounded animate-pulse" />
            ))}
          </div>
        ) : sessionsQuery.isError ? (
          <ErrorState
            title="Failed to load sessions"
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
          />
        ) : (
          <ul className="space-y-2">
            {(sessionsQuery.data ?? []).map((session) => (
              <li key={session.id} className="flex items-center gap-3 p-3 rounded-lg bg-card border border-border">
                <Monitor className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm truncate">
                    {session.name}
                    {session.is_current && <span className="ml-2 text-xs text-primary-600">this device</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Created {formatDate(session.created_at)} ·{' '}
                    {session.last_used_at ? `last used ${formatRelativeTime(session.last_used_at)}` : 'never used'}
                  </p>
                </div>
                {session.is_current ? (
                  <span className="text-xs text-muted-foreground flex-shrink-0">Current</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => revokeMutation.mutate(session.id)}
                    disabled={revokeMutation.isPending && revokeMutation.variables === session.id}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors disabled:opacity-50 flex-shrink-0"
                    aria-label={`Revoke session ${session.name}`}
                  >
                    {revokeMutation.isPending && revokeMutation.variables === session.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                )}
              </li>
            ))}
            {(sessionsQuery.data ?? []).length === 0 && (
              <li className="text-sm text-muted-foreground">No active sessions reported.</li>
            )}
          </ul>
        )}
      </section>

      <section aria-labelledby="security-2fa-heading" className="p-4 rounded-lg border border-border bg-muted/50">
        <div className="flex items-center gap-2 mb-2">
          <Shield className="h-5 w-5" aria-hidden="true" />
          <h3 id="security-2fa-heading" className="font-semibold">
            Two-Factor Authentication
          </h3>
        </div>
        <p className="text-sm text-muted-foreground mb-4">Add an extra layer of security to your account.</p>
        <button
          type="button"
          disabled
          className="px-4 py-2 rounded-lg border border-border opacity-50 cursor-not-allowed"
        >
          Enable 2FA
        </button>
        <p className="mt-2 text-xs text-muted-foreground">
          Not available yet — the contract has no 2FA endpoint. This button is disabled rather than a no-op
          that would look like a failed save.
        </p>
      </section>

      <section aria-labelledby="security-passkeys-heading" className="p-4 rounded-lg border border-border bg-muted/50">
        <h3 id="security-passkeys-heading" className="font-semibold mb-2">
          Passkeys
        </h3>
        <p className="text-sm text-muted-foreground mb-4">Use Face ID, Touch ID, or Windows Hello to sign in.</p>
        <button
          type="button"
          disabled
          className="px-4 py-2 rounded-lg border border-border opacity-50 cursor-not-allowed"
        >
          Add Passkey
        </button>
        <p className="mt-2 text-xs text-muted-foreground">Not available yet — no passkey endpoint exists.</p>
      </section>

      {/* Danger zone */}
      <div className="mt-8 pt-6 border-t border-border">
        <h3 className="font-semibold text-destructive mb-4 flex items-center gap-2">
          <Shield className="h-5 w-5" aria-hidden="true" />
          Danger Zone
        </h3>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 rounded-lg border border-destructive/50 bg-destructive/5">
          <div>
            <p className="font-medium text-destructive">Delete Account</p>
            <p className="text-sm text-muted-foreground">
              Permanently delete your account, wallets, budgets, alerts and history. This cannot be undone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 inline-flex items-center gap-2 self-start flex-shrink-0"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete Account
          </button>
        </div>
      </div>

      <Modal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        title="Change password"
        description="All other sessions are signed out when this succeeds."
      >
        <form
          onSubmit={handleSubmit((values) => {
            passwordMutation.mutate(values, {
              onSuccess: () => setPasswordModalOpen(false),
            })
          })}
          noValidate
          className="space-y-4"
        >
          <TextField
            id="settings-current-password"
            label="Current password"
            type="password"
            required
            autoComplete="current-password"
            error={errors.current_password?.message ?? serverFieldErrors.current_password}
            {...register('current_password')}
          />
          <TextField
            id="settings-new-password"
            label="New password"
            type="password"
            required
            autoComplete="new-password"
            hint="At least 12 characters, with upper case, lower case and a number."
            error={errors.password?.message ?? serverFieldErrors.password}
            {...register('password')}
          />
          <TextField
            id="settings-confirm-password"
            label="Confirm new password"
            type="password"
            required
            autoComplete="new-password"
            error={errors.password_confirmation?.message ?? serverFieldErrors.password_confirmation}
            {...register('password_confirmation')}
          />

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(false)}
              className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={passwordMutation.isPending}
              aria-busy={passwordMutation.isPending}
              className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {passwordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Change password
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Delete account"
        description="This deletes every wallet, budget, alert and snapshot. There is no undo."
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Confirm with your password. A confirmation email is sent before the data is removed.
          </p>
          <TextField
            id="settings-delete-password"
            label="Password"
            type="password"
            required
            autoComplete="current-password"
            error={deleteError}
            value={deletePassword}
            onChange={(event) => {
              setDeletePassword(event.target.value)
              setDeleteError(undefined)
            }}
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteMutation.isPending || deletePassword.length === 0}
              aria-busy={deleteMutation.isPending}
              onClick={() => {
                if (deletePassword.length === 0) {
                  setDeleteError('Enter your password to confirm')
                  return
                }
                deleteMutation.mutate(deletePassword, {
                  onSuccess: () => setDeleteModalOpen(false),
                  onError: (error) => setDeleteError(getErrorMessage(error)),
                })
              }}
              className="flex-1 px-4 py-2.5 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Delete permanently
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
