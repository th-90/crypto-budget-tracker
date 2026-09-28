import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { SelectField, TextField, TextareaField } from '../../../shared/components/Field'
import { Modal } from '../../../shared/components/Modal'
import type { Category, Transaction, TransactionPayload, TransactionType } from '../types'
import { today } from '../utils/month'

/**
 * Client-side mirror of the server rules in contract B.1 (contract:666-672).
 * The server stays authoritative; this exists so the user learns what is wrong
 * without a round trip, and so `required` alone never carries validation.
 */
const transactionSchema = z.object({
  amount: z
    .string()
    .min(1, 'Enter an amount')
    .refine((value) => Number.isFinite(Number(value)) && Number(value) > 0, 'Enter a number greater than zero')
    .refine((value) => Number(value) <= 9_999_999_999.99, 'Amount is too large'),
  type: z.enum(['income', 'expense'], { required_error: 'Choose income or expense' }),
  category_id: z.string().min(1, 'Select a category'),
  description: z.string().max(500, 'Keep the description under 500 characters'),
  transaction_date: z
    .string()
    .min(1, 'Choose a date')
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date picker')
    .refine((value) => value >= '2000-01-01', 'Date cannot be earlier than 2000')
    .refine((value) => value <= today(), 'Date cannot be in the future'),
})

type TransactionFormValues = z.infer<typeof transactionSchema>

/** Field names the server may return validation detail for (contract:682). */
const SERVER_FIELDS = ['amount', 'type', 'category_id', 'description', 'transaction_date'] as const

interface TransactionFormProps {
  isOpen: boolean
  onClose: () => void
  categories: Category[]
  /** Present when editing; absent when creating. */
  transaction?: Transaction
  onSubmit: (payload: TransactionPayload) => void
  isSubmitting: boolean
  /** A server rejection, so its field map can be painted inline. */
  serverError?: unknown
}

export function TransactionForm({
  isOpen,
  onClose,
  categories,
  transaction,
  onSubmit,
  isSubmitting,
  serverError,
}: TransactionFormProps) {
  const isEdit = Boolean(transaction)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    watch,
    formState: { errors },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      amount: '',
      type: 'expense',
      category_id: '',
      description: '',
      transaction_date: today(),
    },
    // Validate on blur and on submit, not on every keystroke.
    mode: 'onBlur',
  })

  // Reload defaults when the target changes (opened for create, or for edit).
  useEffect(() => {
    if (!isOpen) return
    reset({
      amount: transaction ? String(transaction.amount) : '',
      type: transaction?.type ?? 'expense',
      category_id: transaction?.category_id ?? '',
      description: transaction?.description ?? '',
      transaction_date: transaction?.transaction_date ?? today(),
    })
  }, [isOpen, transaction, reset])

  // Server 422 detail lands on the fields it belongs to, not only in a toast.
  useEffect(() => {
    if (!serverError) return
    const fieldErrors = getErrorFieldMessages(serverError)
    for (const [field, messages] of Object.entries(fieldErrors)) {
      if ((SERVER_FIELDS as readonly string[]).includes(field)) {
        setError(field as (typeof SERVER_FIELDS)[number], { type: 'server', message: messages[0] ?? 'Invalid value' })
      }
    }
  }, [serverError, setError])

  const typeValue = watch('type')
  // Only categories of the matching type; the server would 422 otherwise.
  const eligibleCategories = categories.filter((category) => category.type === typeValue)

  const handleTypeChange = (nextType: TransactionType) => {
    setValue('type', nextType, { shouldValidate: true })
    const current = categories.find((category) => category.id === watch('category_id'))
    // A category of the wrong type would be rejected; clear it rather than fail later.
    if (current && current.type !== nextType) setValue('category_id', '')
  }

  const submit = (values: TransactionFormValues) => {
    onSubmit({
      amount: Number(values.amount),
      type: values.type,
      category_id: values.category_id,
      description: values.description.trim() === '' ? null : values.description.trim(),
      transaction_date: values.transaction_date,
    })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Edit Transaction' : 'Add Transaction'}
      description={isEdit ? 'Changes update the month totals immediately.' : 'Pick a category to file it under.'}
    >
      <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
        <fieldset className="space-y-4">
          <legend className="sr-only">Transaction details</legend>

          <SelectField
            id="transaction-type"
            label="Type"
            required
            value={typeValue}
            onChange={(event) => handleTypeChange(event.target.value as TransactionType)}
            error={errors.type?.message}
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
            ]}
          />

          <TextField
            id="transaction-amount"
            label="Amount (USD)"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            max="9999999999.99"
            required
            autoComplete="off"
            placeholder="0.00"
            error={errors.amount?.message}
            {...register('amount')}
          />

          <SelectField
            id="transaction-category"
            label="Category"
            required
            error={errors.category_id?.message}
            hint={
              eligibleCategories.length === 0
                ? `No ${typeValue} categories yet. Create one on the Categories tab first.`
                : undefined
            }
            placeholder={eligibleCategories.length === 0 ? 'No categories available' : 'Select a category'}
            disabled={eligibleCategories.length === 0}
            options={eligibleCategories.map((category) => ({ value: category.id, label: category.name }))}
            {...register('category_id')}
          />

          <TextField
            id="transaction-date"
            label="Date"
            type="date"
            required
            min="2000-01-01"
            max={today()}
            error={errors.transaction_date?.message}
            {...register('transaction_date')}
          />

          <TextareaField
            id="transaction-description"
            label="Description (optional)"
            rows={3}
            maxLength={500}
            placeholder="Lunch"
            error={errors.description?.message}
            {...register('description')}
          />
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
            {isEdit ? 'Save changes' : 'Add transaction'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
