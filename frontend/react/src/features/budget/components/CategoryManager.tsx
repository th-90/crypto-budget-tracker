import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, Plus, Pencil, Trash2, PieChart } from 'lucide-react'
import { getErrorFieldMessages } from '../../auth/api'
import { SelectField, TextField } from '../../../shared/components/Field'
import { Modal } from '../../../shared/components/Modal'
import { EmptyState } from '../../../shared/components/States'
import { cn } from '../../../shared/utils/cn'
import type { Category, TransactionType } from '../types'

/**
 * Category CRUD over `GET/POST/PATCH/DELETE /budget/categories`
 * (contract:644-646). The category select used to be a hardcoded
 * `dining | transport | shopping` list (AlertsPage.tsx:128-130); the contract
 * calls that "a lie" (contract:689), so it is populated from the API instead.
 */
const categorySchema = z.object({
  name: z.string().min(1, 'Enter a name').max(100, 'Keep the name under 100 characters'),
  type: z.enum(['income', 'expense'], { required_error: 'Choose a type' }),
  color: z
    .string()
    .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Use a hex colour such as #FF6B6B')
    .or(z.literal(''))
    .optional(),
})

type CategoryFormValues = z.infer<typeof categorySchema>

const SERVER_FIELDS = ['name', 'type', 'color'] as const

const PRESET_COLORS = ['#16a34a', '#dc2626', '#2563eb', '#9333ea', '#ea580c', '#0891b2', '#65a30d', '#db2777']

interface CategoryManagerProps {
  categories: Category[]
  isLoading: boolean
  onCreate: (payload: { name: string; type: TransactionType; color?: string }) => void
  onUpdate: (id: string, payload: { name?: string; type?: TransactionType; color?: string }) => void
  onDelete: (id: string) => void
  isSaving: boolean
  deletingId: string | null
}

export function CategoryManager({
  categories,
  isLoading,
  onCreate,
  onUpdate,
  onDelete,
  isSaving,
  deletingId,
}: CategoryManagerProps) {
  const [editing, setEditing] = useState<Category | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [serverError, setServerError] = useState<unknown>(null)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: '', type: 'expense', color: '' },
    mode: 'onBlur',
  })

  useEffect(() => {
    if (!isModalOpen) return
    setServerError(null)
    reset({
      name: editing?.name ?? '',
      type: editing?.type ?? 'expense',
      color: editing?.color ?? '',
    })
  }, [isModalOpen, editing, reset])

  // Server 422 detail lands on its own field, not only in a toast.
  useEffect(() => {
    if (!serverError) return
    for (const [field, messages] of Object.entries(getErrorFieldMessages(serverError))) {
      if ((SERVER_FIELDS as readonly string[]).includes(field)) {
        setError(field as (typeof SERVER_FIELDS)[number], { type: 'server', message: messages[0] ?? 'Invalid value' })
      }
    }
  }, [serverError, setError])

  const openCreate = () => {
    setEditing(null)
    setIsModalOpen(true)
  }

  const close = () => {
    setIsModalOpen(false)
    setEditing(null)
    setServerError(null)
  }

  const submit = (values: CategoryFormValues) => {
    const color = values.color?.trim() ? values.color.trim() : undefined
    if (editing) {
      onUpdate(editing.id, { name: values.name.trim(), type: values.type, ...(color ? { color } : {}) })
    } else {
      onCreate({ name: values.name.trim(), type: values.type, ...(color ? { color } : {}) })
    }
    close()
  }

  const expenses = categories.filter((category) => category.type === 'expense')
  const income = categories.filter((category) => category.type === 'income')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          Categories are per-account. A duplicate name within the same type is rejected by the server.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 inline-flex items-center gap-2 self-start"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Category
        </button>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Loading categories">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-card rounded-xl border border-border animate-pulse" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Create categories to organize your transactions"
          actionLabel="Add Category"
          onAction={openCreate}
          icon={PieChart}
        />
      ) : (
        <div className="space-y-6">
          <CategoryGroup
            title="Expense categories"
            categories={expenses}
            emptyLabel="No expense categories yet."
            onEdit={setEditingAndOpen}
            onDelete={onDelete}
            deletingId={deletingId}
          />
          <CategoryGroup
            title="Income categories"
            categories={income}
            emptyLabel="No income categories yet."
            onEdit={setEditingAndOpen}
            onDelete={onDelete}
            deletingId={deletingId}
          />
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={close}
        title={editing ? 'Edit Category' : 'Add Category'}
        description="Name and type are required. Colour is optional and used for the category dot."
      >
        <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
          <TextField
            id="category-name"
            label="Name"
            required
            autoComplete="off"
            placeholder="Dining"
            error={errors.name?.message}
            {...register('name')}
          />

          <SelectField
            id="category-type"
            label="Type"
            required
            error={errors.type?.message}
            options={[
              { value: 'expense', label: 'Expense' },
              { value: 'income', label: 'Income' },
            ]}
            {...register('type')}
          />

          <TextField
            id="category-color"
            label="Colour (optional)"
            placeholder="#FF6B6B"
            autoComplete="off"
            error={errors.color?.message}
            hint="Hex only, for example #FF6B6B"
            className="font-mono"
            {...register('color')}
          />

          <div className="flex flex-wrap gap-2" role="group" aria-label="Preset colours">
            {PRESET_COLORS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => reset((prev) => ({ ...prev, color: preset }))}
                className="h-7 w-7 rounded-full border border-border"
                style={{ backgroundColor: preset }}
                aria-label={`Use colour ${preset}`}
              />
            ))}
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={close}
              className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              aria-busy={isSaving}
              className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editing ? 'Save changes' : 'Create category'}
            </button>
          </div>
        </form>
      </Modal>

    </div>
  )

  function setEditingAndOpen(category: Category) {
    setEditing(category)
    setIsModalOpen(true)
  }
}

interface CategoryGroupProps {
  title: string
  categories: Category[]
  emptyLabel: string
  onEdit: (category: Category) => void
  onDelete: (id: string) => void
  deletingId: string | null
}

function CategoryGroup({ title, categories, emptyLabel, onEdit, onDelete, deletingId }: CategoryGroupProps) {
  const headingId = `category-group-${title.replace(/\s+/g, '-').toLowerCase()}`

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">
        {title}
      </h3>
      {categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const isDeleting = deletingId === category.id
            return (
              <li key={category.id} className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={cn('h-3 w-3 rounded-full flex-shrink-0 border border-border', !category.color && 'bg-muted')}
                  style={category.color ? { backgroundColor: category.color } : undefined}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{category.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{category.type}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => onEdit(category)}
                    className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
                    aria-label={`Edit category ${category.name}`}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(category.id)}
                    disabled={isDeleting}
                    className="p-2 rounded-lg border border-border hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 transition-colors disabled:opacity-50"
                    aria-label={`Delete category ${category.name}`}
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
