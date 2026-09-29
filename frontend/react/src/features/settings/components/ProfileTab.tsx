import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, Save, User } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { useAuth } from '../../auth/AuthContext'
import { SelectField, TextField } from '../../../shared/components/Field'
import { ErrorState } from '../../../shared/components/States'
import { useProfile, useUpdateProfile } from '../hooks/useSettings'
import { CURRENCIES, TIMEZONES } from '../types'

/**
 * Profile tab: `GET/PATCH /settings/profile` (contract:743-744).
 *
 * The email field stays disabled and is never submitted — the contract has the
 * server reject an `email` key with a 422 rather than ignore it (contract:739,
 * :755), and an email change without re-verification is an account-takeover
 * primitive.
 */
const profileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100, 'Keep the name under 100 characters'),
  timezone: z.enum(TIMEZONES.map((option) => option.value) as [string, ...string[]], {
    errorMap: () => ({ message: 'Choose a supported timezone' }),
  }),
  currency: z.enum(CURRENCIES.map((option) => option.value) as [string, ...string[]], {
    errorMap: () => ({ message: 'Choose a supported currency' }),
  }),
})

type ProfileFormValues = z.infer<typeof profileSchema>

const SERVER_FIELDS = ['name', 'timezone', 'currency'] as const

export function ProfileTab() {
  const { user, refreshUser } = useAuth()
  const profileQuery = useProfile()
  const updateMutation = useUpdateProfile(refreshUser)

  // TanStack Query types a mutation's error as `Error | null`. Declaring this
  // `unknown` made the render below an invalid ReactNode assignment.
  const [serverError, setServerError] = useState<Error | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: '', timezone: 'UTC', currency: 'USD' },
    mode: 'onBlur',
  })

  // Seed the form once the server profile lands. Reset, not a mirroring effect.
  useEffect(() => {
    const profile = profileQuery.data
    if (!profile) return
    reset({
      name: profile.name ?? '',
      timezone: profile.timezone,
      currency: profile.currency,
    })
  }, [profileQuery.data, reset])

  useEffect(() => {
    if (!updateMutation.isError) return
    setServerError(updateMutation.error)
    for (const [field, messages] of Object.entries(getErrorFieldMessages(updateMutation.error))) {
      if ((SERVER_FIELDS as readonly string[]).includes(field)) {
        setError(field as (typeof SERVER_FIELDS)[number], {
          type: 'server',
          message: messages[0] ?? 'Invalid value',
        })
      }
    }
  }, [updateMutation.isError, updateMutation.error, setError])

  if (profileQuery.isLoading) {
    return (
      <div className="space-y-4" role="status" aria-label="Loading profile">
        <div className="flex items-center gap-4">
          <div className="h-20 w-20 rounded-full bg-muted animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="h-5 w-40 bg-muted rounded" />
            <div className="h-3 w-56 bg-muted rounded" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 bg-muted rounded animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (profileQuery.isError) {
    return <ErrorState title="Failed to load profile" error={profileQuery.error} onRetry={() => void profileQuery.refetch()} />
  }

  const profile = profileQuery.data

  return (
    <form
      onSubmit={handleSubmit((values) => {
        setServerError(null)
        updateMutation.mutate({ name: values.name.trim(), timezone: values.timezone, currency: values.currency })
      })}
      noValidate
      className="space-y-6"
    >
      <div className="flex items-center gap-4">
        <div className="h-20 w-20 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center flex-shrink-0">
          <User className="h-10 w-10 text-primary-700 dark:text-primary-300" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-xl font-semibold truncate">{user?.name || 'User'}</h3>
          <p className="text-muted-foreground truncate">{profile?.email ?? user?.email}</p>
          {profile?.created_at && (
            <p className="text-xs text-muted-foreground mt-1">
              Member since {new Date(profile.created_at).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>

      <fieldset className="grid gap-4 md:grid-cols-2">
        <legend className="sr-only">Profile details</legend>

        <TextField
          id="settings-name"
          label="Name"
          required
          autoComplete="name"
          placeholder="Your name"
          error={errors.name?.message}
          {...register('name')}
        />

        <div>
          <label htmlFor="settings-email" className="block text-sm font-medium mb-1.5">
            Email
          </label>
          <input
            id="settings-email"
            type="email"
            value={profile?.email ?? user?.email ?? ''}
            readOnly
            disabled
            aria-describedby="settings-email-hint"
            className="w-full px-3 py-2 rounded-lg border border-border bg-muted/50 text-muted-foreground"
          />
          <p id="settings-email-hint" className="mt-1 text-xs text-muted-foreground">
            Email cannot be changed. A change without re-verification would let anyone who controls a mailbox take
            over the account.
          </p>
        </div>

        <SelectField
          id="settings-timezone"
          label="Timezone"
          required
          error={errors.timezone?.message}
          options={TIMEZONES.map((option) => ({ value: option.value, label: option.label }))}
          {...register('timezone')}
        />

        <SelectField
          id="settings-currency"
          label="Currency"
          required
          error={errors.currency?.message}
          hint="Display only. Every stored amount stays in USD and is never re-denominated."
          options={CURRENCIES.map((option) => ({ value: option.value, label: option.label }))}
          {...register('currency')}
        />
      </fieldset>

      {serverError && (
        <p className="text-sm text-destructive" role="alert">
          Nothing was saved. Fix the highlighted fields and try again.
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={updateMutation.isPending || !isDirty}
          aria-busy={updateMutation.isPending}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50 inline-flex items-center gap-2"
        >
          {updateMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Save profile
        </button>
        {!isDirty && !updateMutation.isPending && (
          <p className="text-sm text-muted-foreground">No changes to save.</p>
        )}
      </div>
    </form>
  )
}
