import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from '../utils/cn'

/**
 * Form field primitives.
 *
 * Every control gets a real `<label htmlFor>`, an `aria-invalid` flag, and an
 * `aria-describedby` link to its error text. The error text is `role="alert"`
 * so it is announced when a submit fails, which makes it the accessible
 * counterpart to the toast.
 */

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter((value): value is string => value !== null)
  return ids.length > 0 ? ids.join(' ') : undefined
}

function FieldFrame({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-1.5">
        {label}
        {required && (
          <span className="text-destructive ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

const controlClass = (invalid: boolean) =>
  cn(
    'w-full px-3 py-2 rounded-lg border bg-background',
    invalid ? 'border-destructive focus-visible:ring-destructive' : 'border-border focus-visible:ring-primary',
  )

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string
  label: string
  hint?: string
  error?: string
}

export function TextField({ id, label, hint, error, required, ...rest }: TextFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required}>
      <input
        {...rest}
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(controlClass(Boolean(error)), rest.className)}
      />
    </FieldFrame>
  )
}

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> {
  id: string
  label: string
  hint?: string
  error?: string
  options: SelectOption[]
  placeholder?: string
}

export function SelectField({ id, label, hint, error, required, options, placeholder, ...rest }: SelectFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required}>
      <select
        {...rest}
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(controlClass(Boolean(error)), rest.className)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </FieldFrame>
  )
}

interface TextareaFieldProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {
  id: string
  label: string
  hint?: string
  error?: string
}

export function TextareaField({ id, label, hint, error, required, ...rest }: TextareaFieldProps) {
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} required={required}>
      <textarea
        {...rest}
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(controlClass(Boolean(error)), 'min-h-20 resize-y', rest.className)}
      />
    </FieldFrame>
  )
}

interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  id: string
  label: string
  description?: string
  disabled?: boolean
}

export function CheckboxField({ id, label, description, disabled, ...rest }: CheckboxFieldProps) {
  return (
    <div className="flex items-start gap-3">
      <input
        {...rest}
        id={id}
        type="checkbox"
        disabled={disabled}
        aria-describedby={description ? `${id}-hint` : undefined}
        className="h-4 w-4 mt-0.5 rounded border-border text-primary-600"
      />
      <div>
        <label htmlFor={id} className={cn('text-sm font-medium', disabled ? 'text-muted-foreground' : 'cursor-pointer')}>
          {label}
        </label>
        {description && (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground mt-0.5">
            {description}
          </p>
        )}
      </div>
    </div>
  )
}
