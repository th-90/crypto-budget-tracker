import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, Search } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { CheckboxField, SelectField, TextField } from '../../../shared/components/Field'
import { Modal } from '../../../shared/components/Modal'
import { findCommonToken, filterCommonTokens } from '../commonTokens'
import type { Alert, AlertGroup, AlertPayload, AlertType, NotificationChannel } from '../types'
import { isBudgetType, isPortfolioType, isPriceType } from '../types'

/**
 * Client-side mirror of contract B.2 (contract:707-714).
 *
 *   price_above / price_below       -> target_id (CoinGecko id, 1-100), threshold
 *   portfolio_above / portfolio_below -> threshold
 *   budget_exceeded / budget_warning -> target_id (category uuid), threshold (1-100 percent)
 *   all                             -> notification_channels, at least one
 *
 * `push` is accepted and stored but not delivered (contract:714); the contract
 * also says at least one channel is required, because an alert that can never
 * notify is a silent failure.
 */
const THRESHOLD_MIN = '0.00000001'
const THRESHOLD_MAX = '99999999.99999999'

const alertSchema = z
  .object({
    group: z.enum(['price', 'portfolio', 'budget']),
    direction: z.enum(['above', 'below']),
    target_id: z.string(),
    threshold: z.string().min(1, 'Enter a threshold'),
    is_active: z.boolean(),
    email: z.boolean(),
    push: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (values.group === 'price') {
      if (values.target_id.trim().length === 0) {
        ctx.addIssue({ code: 'custom', path: ['target_id'], message: 'Enter a token id' })
      } else if (values.target_id.trim().length > 100) {
        ctx.addIssue({ code: 'custom', path: ['target_id'], message: 'Token id is too long' })
      }
    }
    if (values.group === 'budget') {
      if (values.target_id.trim().length === 0) {
        ctx.addIssue({ code: 'custom', path: ['target_id'], message: 'Select a category' })
      }
      const threshold = Number(values.threshold)
      if (!Number.isFinite(threshold) || threshold < 1 || threshold > 100) {
        ctx.addIssue({ code: 'custom', path: ['threshold'], message: 'Use a percentage from 1 to 100' })
      }
    } else {
      const threshold = Number(values.threshold)
      if (!Number.isFinite(threshold) || Number(threshold) <= 0) {
        ctx.addIssue({ code: 'custom', path: ['threshold'], message: 'Enter a value greater than zero' })
      } else if (Number(threshold) < Number(THRESHOLD_MIN) || Number(threshold) > Number(THRESHOLD_MAX)) {
        ctx.addIssue({ code: 'custom', path: ['threshold'], message: 'Threshold is out of range' })
      }
    }
    if (!values.email && !values.push) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Choose at least one notification channel',
      })
    }
  })

type AlertFormValues = z.infer<typeof alertSchema>

const SERVER_FIELDS = ['type', 'target_id', 'threshold', 'notification_channels'] as const

export function alertTypeFor(group: AlertGroup, direction: 'above' | 'below'): AlertType {
  if (group === 'price') return direction === 'above' ? 'price_above' : 'price_below'
  if (group === 'portfolio') return direction === 'above' ? 'portfolio_above' : 'portfolio_below'
  return direction === 'above' ? 'budget_exceeded' : 'budget_warning'
}

interface AlertFormProps {
  isOpen: boolean
  onClose: () => void
  /** Expense categories, for the budget alert's category field. */
  categories: { id: string; name: string; type: string }[]
  /** Present when editing an existing alert. */
  alert?: Alert
  onSubmit: (payload: AlertPayload) => void
  isSubmitting: boolean
  serverError?: unknown
}

export function AlertForm({ isOpen, onClose, categories, alert, onSubmit, isSubmitting, serverError }: AlertFormProps) {
  const isEdit = Boolean(alert)
  const [tokenQuery, setTokenQuery] = useState('')

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    watch,
    formState: { errors },
  } = useForm<AlertFormValues>({
    resolver: zodResolver(alertSchema),
    defaultValues: {
      group: 'price',
      direction: 'above',
      target_id: '',
      threshold: '',
      is_active: true,
      email: true,
      push: false,
    },
    mode: 'onBlur',
  })

  useEffect(() => {
    if (!isOpen) return
    setTokenQuery('')
    if (alert) {
      const group: AlertGroup = alert.type.startsWith('price_')
        ? 'price'
        : alert.type.startsWith('portfolio_')
          ? 'portfolio'
          : 'budget'
      const direction = alert.type.endsWith('above') || alert.type.endsWith('exceeded') ? 'above' : 'below'
      reset({
        group,
        direction,
        target_id: alert.target_id ?? '',
        threshold: String(alert.threshold ?? ''),
        is_active: alert.is_active,
        email: alert.notification_channels.includes('email'),
        push: alert.notification_channels.includes('push'),
      })
    } else {
      reset({
        group: 'price',
        direction: 'above',
        target_id: '',
        threshold: '',
        is_active: true,
        email: true,
        push: false,
      })
    }
  }, [isOpen, alert, reset])

  useEffect(() => {
    if (!serverError) return
    for (const [field, messages] of Object.entries(getErrorFieldMessages(serverError))) {
      if ((SERVER_FIELDS as readonly string[]).includes(field)) {
        // `type` is a UI concept here; the payload field is composed on submit.
        const path = field === 'type' ? 'target_id' : field
        setError(path as 'target_id' | 'threshold', {
          type: 'server',
          message: messages[0] ?? 'Invalid value',
        })
      }
    }
  }, [serverError, setError])

  const group = watch('group')
  const direction = watch('direction')
  const targetId = watch('target_id')
  const tokenSuggestions = useMemo(() => filterCommonTokens(tokenQuery), [tokenQuery])
  const selectedToken = useMemo(() => findCommonToken(targetId), [targetId])
  const expenseCategories = categories.filter((category) => category.type === 'expense')

  const submit = (values: AlertFormValues) => {
    const channels: NotificationChannel[] = []
    if (values.email) channels.push('email')
    if (values.push) channels.push('push')

    const type = alertTypeFor(values.group, values.direction)
    const payload: AlertPayload = {
      type,
      threshold: Number(values.threshold),
      notification_channels: channels,
      is_active: values.is_active,
      // `target_id` is required for price and budget alerts, absent for portfolio.
      ...(isPriceType(type) || isBudgetType(type) ? { target_id: values.target_id.trim() } : {}),
    }
    onSubmit(payload)
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={isEdit ? 'Edit Alert' : 'Create Alert'}
      description="Alerts are checked every 15 minutes against cached prices."
    >
      <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
        <SelectField
          id="alert-group"
          label="Alert Type"
          required
          value={group}
          onChange={(event) => {
            const nextGroup = event.target.value as AlertGroup
            setValue('group', nextGroup, { shouldValidate: true })
            // A target from the previous group is meaningless; clear it.
            if (nextGroup !== 'price' || !isPriceType(alertTypeFor(group, direction))) {
              setValue('target_id', '')
            }
          }}
          error={errors.group?.message}
          options={[
            { value: 'price', label: 'Price Alert (Token)' },
            { value: 'portfolio', label: 'Portfolio Value Alert' },
            { value: 'budget', label: 'Budget Limit Alert' },
          ]}
        />

        {/* Price alerts: token search + condition + price. */}
        {isPriceType(alertTypeFor(group, direction)) && (
          <>
            <div>
              <label htmlFor="alert-token" className="block text-sm font-medium mb-1.5">
                Token
              </label>
              <div className="relative">
                <Search
                  className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id="alert-token"
                  type="text"
                  autoComplete="off"
                  list="alert-token-options"
                  placeholder="ethereum, bitcoin, solana…"
                  aria-invalid={errors.target_id ? true : undefined}
                  aria-describedby={errors.target_id ? 'alert-token-error' : 'alert-token-hint'}
                  className={`w-full pl-9 pr-3 py-2 rounded-lg border bg-background ${
                    errors.target_id ? 'border-destructive' : 'border-border'
                  }`}
                  {...register('target_id', {
                    onChange: (event) => setTokenQuery(event.target.value),
                  })}
                />
              </div>
              <datalist id="alert-token-options">
                {tokenSuggestions.map((token) => (
                  <option key={token.id} value={token.id}>
                    {token.name} ({token.symbol})
                  </option>
                ))}
              </datalist>
              {selectedToken && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {selectedToken.name} · {selectedToken.symbol} · id <span className="font-mono">{selectedToken.id}</span>
                </p>
              )}
              {errors.target_id ? (
                <p id="alert-token-error" className="mt-1 text-sm text-destructive" role="alert">
                  {errors.target_id.message}
                </p>
              ) : (
                <p id="alert-token-hint" className="mt-1 text-xs text-muted-foreground">
                  A CoinGecko id, e.g. <span className="font-mono">ethereum</span>. Suggestions are a convenience
                  list; any valid id works.
                </p>
              )}
            </div>

            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              <SelectField
                id="alert-direction"
                label="Condition"
                required
                value={direction}
                onChange={(event) => setValue('direction', event.target.value as 'above' | 'below', { shouldValidate: true })}
                error={errors.direction?.message}
                options={[
                  { value: 'above', label: 'Price rises above' },
                  { value: 'below', label: 'Price falls below' },
                ]}
              />
              <TextField
                id="alert-threshold"
                label="Price (USD)"
                type="number"
                inputMode="decimal"
                step="any"
                min={THRESHOLD_MIN}
                max={THRESHOLD_MAX}
                required
                autoComplete="off"
                placeholder="3000"
                error={errors.threshold?.message}
                {...register('threshold')}
              />
            </div>
          </>
        )}

        {/* Portfolio alerts: condition + value. */}
        {isPortfolioType(alertTypeFor(group, direction)) && (
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
            <SelectField
              id="alert-direction"
              label="Condition"
              required
              value={direction}
              onChange={(event) => setValue('direction', event.target.value as 'above' | 'below', { shouldValidate: true })}
              error={errors.direction?.message}
              options={[
                { value: 'above', label: 'Value rises above' },
                { value: 'below', label: 'Value falls below' },
              ]}
            />
            <TextField
              id="alert-threshold"
              label="Portfolio value (USD)"
              type="number"
              inputMode="decimal"
              step="any"
              min={THRESHOLD_MIN}
              max={THRESHOLD_MAX}
              required
              autoComplete="off"
              placeholder="10000"
              error={errors.threshold?.message}
              {...register('threshold')}
            />
          </div>
        )}

        {/* Budget alerts: category from the API + percentage. */}
        {isBudgetType(alertTypeFor(group, direction)) && (
          <>
            <SelectField
              id="alert-category"
              label="Category"
              required
              error={errors.target_id?.message}
              hint={
                expenseCategories.length === 0
                  ? 'No expense categories exist yet. Create one on the Budget page first.'
                  : 'Populated from GET /budget/categories, not a hardcoded list.'
              }
              placeholder={expenseCategories.length === 0 ? 'No categories available' : 'Select category'}
              disabled={expenseCategories.length === 0}
              options={expenseCategories.map((category) => ({ value: category.id, label: category.name }))}
              {...register('target_id')}
            />
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
              <SelectField
                id="alert-direction"
                label="Condition"
                required
                value={direction}
                onChange={(event) => setValue('direction', event.target.value as 'above' | 'below', { shouldValidate: true })}
                error={errors.direction?.message}
                options={[
                  { value: 'above', label: 'Spending exceeds' },
                  { value: 'below', label: 'Warning at percent' },
                ]}
              />
              <TextField
                id="alert-threshold"
                label="Threshold (%)"
                type="number"
                inputMode="decimal"
                step="any"
                min="1"
                max="100"
                required
                autoComplete="off"
                placeholder="80"
                error={errors.threshold?.message}
                {...register('threshold')}
              />
            </div>
          </>
        )}

        <fieldset className="space-y-3 pt-2 border-t border-border">
          <legend className="text-sm font-medium">Notification Channels</legend>
          <CheckboxField id="alert-channel-email" label="Email" {...register('email')} />
          {errors.email && (
            <p className="text-sm text-destructive" role="alert">
              {errors.email.message}
            </p>
          )}
          <CheckboxField
            id="alert-channel-push"
            label="Push (Coming Soon)"
            description="Accepted and stored by the server, but not delivered yet."
            {...register('push')}
          />
          <CheckboxField id="alert-active" label="Alert is active" {...register('is_active')} />
        </fieldset>

        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isEdit ? 'Save changes' : 'Create alert'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
