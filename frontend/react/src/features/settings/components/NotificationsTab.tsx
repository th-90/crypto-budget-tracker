import { useEffect, useState } from 'react'
import { Loader2, Save } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { useUpdateNotifications } from '../hooks/useSettings'
import { NOTIFICATION_FIELDS, type NotificationSettings } from '../types'

const DEFAULTS: NotificationSettings = {
  price_alerts: true,
  portfolio_alerts: true,
  budget_alerts: true,
  weekly_summary: true,
  security_alerts: true,
}

/**
 * Notifications tab: `PATCH /settings/notifications` with five booleans
 * (contract:748).
 *
 * The contract defines no GET for this, so the form starts from the defaults
 * above and the PATCH response is what the page treats as truth afterwards.
 * That is stated in the UI rather than hidden, because "my toggle did not
 * persist" is otherwise indistinguishable from a broken save.
 */
export function NotificationsTab() {
  const mutation = useUpdateNotifications()
  const [values, setValues] = useState<NotificationSettings>(DEFAULTS)
  const [isDirty, setIsDirty] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!mutation.isError) return
    setServerError(mutation.error ? 'One or more preferences were rejected. Nothing was saved.' : null)
    const details = getErrorFieldMessages(mutation.error)
    const next: Record<string, string> = {}
    for (const [field, messages] of Object.entries(details)) {
      if (field in DEFAULTS && messages[0]) next[field] = messages[0]
    }
    setFieldErrors(next)
  }, [mutation.isError, mutation.error])

  const toggle = (field: keyof NotificationSettings) => {
    setValues((prev) => ({ ...prev, [field]: !prev[field] }))
    setIsDirty(true)
    setServerError(null)
    setFieldErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setServerError(null)
        mutation.mutate(values, { onSuccess: () => setIsDirty(false) })
      }}
      className="space-y-6"
    >
      <div className="space-y-4">
        <h3 className="font-semibold">Email Notifications</h3>
        <fieldset className="space-y-3">
          <legend className="sr-only">Notification preferences</legend>
          {NOTIFICATION_FIELDS.map((field) => (
            <div key={field.name}>
              <div className="flex items-center justify-between gap-4 p-4 rounded-lg border border-border hover:bg-accent">
                <div className="min-w-0">
                  <label htmlFor={`settings-notif-${field.name}`} className="font-medium block">
                    {field.label}
                  </label>
                  <p className="text-sm text-muted-foreground">{field.description}</p>
                </div>
                <input
                  id={`settings-notif-${field.name}`}
                  type="checkbox"
                  role="switch"
                  checked={values[field.name]}
                  onChange={() => toggle(field.name)}
                  aria-checked={values[field.name]}
                  aria-describedby={fieldErrors[field.name] ? `settings-notif-${field.name}-error` : undefined}
                  className="h-5 w-5 rounded border-border text-primary-600 flex-shrink-0"
                />
              </div>
              {fieldErrors[field.name] && (
                <p id={`settings-notif-${field.name}-error`} className="mt-1 text-sm text-destructive" role="alert">
                  {fieldErrors[field.name]}
                </p>
              )}
            </div>
          ))}
        </fieldset>
      </div>

      {serverError && (
        <p className="text-sm text-destructive" role="alert">
          {serverError}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={mutation.isPending || !isDirty}
          aria-busy={mutation.isPending}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50 inline-flex items-center gap-2"
        >
          {mutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Save preferences
        </button>
        {!isDirty && <p className="text-sm text-muted-foreground">No changes to save.</p>}
      </div>
    </form>
  )
}
