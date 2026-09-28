import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { TextField } from '../../../shared/components/Field'
import { Modal } from '../../../shared/components/Modal'
import { formatCurrency } from '../../../shared/utils/cn'
import type { BudgetLimit } from '../types'

/**
 * `PUT /budget/limits/{category_id}` with `{ amount, month }` (contract:648).
 * One limit per category per month, upserted.
 */
const limitSchema = z.object({
  amount: z
    .string()
    .min(1, 'Enter a limit')
    .refine((value) => Number.isFinite(Number(value)) && Number(value) >= 0, 'Enter zero or more')
    .refine((value) => Number(value) <= 9_999_999_999.99, 'Limit is too large'),
})

type LimitFormValues = z.infer<typeof limitSchema>

interface BudgetLimitFormProps {
  isOpen: boolean
  onClose: () => void
  category: BudgetLimit | undefined
  categoryName: string
  month: string
  onSubmit: (amount: number) => void
  isSubmitting: boolean
  serverError?: unknown
}

export function BudgetLimitForm({
  isOpen,
  onClose,
  category,
  categoryName,
  month,
  onSubmit,
  isSubmitting,
  serverError,
}: BudgetLimitFormProps) {
  const [error, setErrorMessage] = useState<string | undefined>(undefined)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LimitFormValues>({
    resolver: zodResolver(limitSchema),
    defaultValues: { amount: '' },
    mode: 'onBlur',
  })

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage(undefined)
    reset({ amount: category && category.amount > 0 ? String(category.amount) : '' })
  }, [isOpen, category, reset])

  useEffect(() => {
    if (!serverError) return
    const amountMessages = getErrorFieldMessages(serverError).amount
    if (amountMessages?.[0]) setErrorMessage(amountMessages[0])
  }, [serverError])

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Set budget — ${categoryName}`}
      description={`Monthly limit for ${month}. Set 0 to remove the limit.`}
    >
      <form
        onSubmit={handleSubmit((values) => onSubmit(Number(values.amount)))}
        noValidate
        className="space-y-4"
      >
        {category && category.spent > 0 && (
          <p className="text-sm text-muted-foreground">
            {formatCurrency(category.spent)} spent so far this month.
          </p>
        )}

        <TextField
          id="budget-limit-amount"
          label="Limit (USD)"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          max="9999999999.99"
          required
          autoComplete="off"
          placeholder="600.00"
          error={error ?? errors.amount?.message}
          {...register('amount')}
        />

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
            Save limit
          </button>
        </div>
      </form>
    </Modal>
  )
}
