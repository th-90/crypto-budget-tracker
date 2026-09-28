import { useState } from 'react'
import { Plus, Bell, Pencil, Trash2, Loader2, FlaskConical, Power, TrendingUp, PieChart, LineChart } from 'lucide-react'
import { useAlerts, useCreateAlert, useDeleteAlert, useTestAlert, useUpdateAlert } from '../hooks/useAlerts'
import { useCategories } from '../../budget/hooks/useBudget'
import { AlertForm } from '../components/AlertForm'
import { EmptyState, ErrorState } from '../../../shared/components/States'
import { Modal } from '../../../shared/components/Modal'
import { cn, formatCurrency, formatRelativeTime } from '../../../shared/utils/cn'
import type { Alert, AlertGroup, AlertPayload } from '../types'
import { ALERT_GROUP_DESCRIPTION, ALERT_GROUP_LABEL, groupForType } from '../types'

export function AlertsPage() {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editing, setEditing] = useState<Alert | undefined>(undefined)
  const [pendingDelete, setPendingDelete] = useState<Alert | null>(null)
  const [testResult, setTestResult] = useState<{ id: string; text: string } | null>(null)

  const alertsQuery = useAlerts()
  const categoriesQuery = useCategories()
  const createAlertMutation = useCreateAlert()
  const updateAlertMutation = useUpdateAlert()
  const deleteAlertMutation = useDeleteAlert()
  const testAlertMutation = useTestAlert()

  const alerts = alertsQuery.data ?? []

  const openCreate = () => {
    setEditing(undefined)
    createAlertMutation.reset()
    setIsModalOpen(true)
  }

  const openEdit = (alert: Alert) => {
    setEditing(alert)
    updateAlertMutation.reset()
    setIsModalOpen(true)
  }

  const closeForm = () => {
    setIsModalOpen(false)
    setEditing(undefined)
  }

  const mutation = editing ? updateAlertMutation : createAlertMutation

  const handleSubmit = (payload: AlertPayload) => {
    if (editing) {
      updateAlertMutation.mutate({ id: editing.id, payload }, { onSuccess: closeForm })
    } else {
      createAlertMutation.mutate(payload, { onSuccess: closeForm })
    }
  }

  const handleTest = (alert: Alert) => {
    setTestResult(null)
    testAlertMutation.mutate(alert.id, {
      onSuccess: (result) => {
        const value = result.current_value === null ? 'n/a' : formatCurrency(result.current_value)
        setTestResult({ id: alert.id, text: `${result.message} (current value ${value})` })
      },
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Alerts</h1>
          <p className="text-muted-foreground">Get notified when prices or budgets cross thresholds</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2 self-start"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Alert
        </button>
      </div>

      {alertsQuery.isError ? (
        <ErrorState
          title="Failed to load alerts"
          error={alertsQuery.error}
          onRetry={() => void alertsQuery.refetch()}
        />
      ) : alertsQuery.isLoading ? (
        <div className="space-y-3" role="status" aria-label="Loading alerts">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-card rounded-xl border border-border animate-pulse" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <div className="bg-card rounded-xl border border-border p-6">
          <EmptyState
            title="No alerts yet"
            description="Create alerts to get notified via email when token prices, portfolio value, or budget limits cross your thresholds."
            actionLabel="Create Your First Alert"
            onAction={openCreate}
            icon={Bell}
          />
        </div>
      ) : (
        <ul className="space-y-3">
          {alerts.map((alert) => (
            <li key={alert.id}>
              <AlertRow
                alert={alert}
                isTesting={testAlertMutation.isPending && testAlertMutation.variables === alert.id}
                testText={testResult?.id === alert.id ? testResult.text : null}
                onEdit={() => openEdit(alert)}
                onTest={() => handleTest(alert)}
                onDelete={() => setPendingDelete(alert)}
                isDeleting={deleteAlertMutation.isPending && deleteAlertMutation.variables === alert.id}
              />
            </li>
          ))}
        </ul>
      )}

      {/* Alert type explainer. */}
      <div className="grid gap-4 md:grid-cols-3">
        {(['price', 'portfolio', 'budget'] as AlertGroup[]).map((group) => {
          const Icon = group === 'price' ? LineChart : group === 'portfolio' ? TrendingUp : PieChart
          const chip =
            group === 'price'
              ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
              : group === 'portfolio'
                ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'
                : 'bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400'
          return (
            <div key={group} className="bg-card rounded-xl border border-border p-6">
              <div className={cn('p-2 rounded-lg mb-4 inline-block', chip)}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="font-semibold mb-1">{ALERT_GROUP_LABEL[group]}</h3>
              <p className="text-sm text-muted-foreground">{ALERT_GROUP_DESCRIPTION[group]}</p>
            </div>
          )
        })}
      </div>

      <AlertForm
        isOpen={isModalOpen}
        onClose={closeForm}
        categories={categoriesQuery.data ?? []}
        alert={editing}
        isSubmitting={mutation.isPending}
        serverError={mutation.error}
        onSubmit={handleSubmit}
      />

      <Modal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete alert"
        description="The alert stops being evaluated. This cannot be undone."
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDelete) deleteAlertMutation.mutate(pendingDelete.id)
                setPendingDelete(null)
              }}
              className="flex-1 px-4 py-2.5 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete alert
            </button>
          </div>
        }
      >
        <p className="text-sm text-muted-foreground">
          {pendingDelete ? describeAlert(pendingDelete) : ''} will be removed.
        </p>
      </Modal>
    </div>
  )
}

interface AlertRowProps {
  alert: Alert
  isTesting: boolean
  isDeleting: boolean
  testText: string | null
  onEdit: () => void
  onTest: () => void
  onDelete: () => void
}

function AlertRow({ alert, isTesting, isDeleting, testText, onEdit, onTest, onDelete }: AlertRowProps) {
  const group = groupForType(alert.type)

  return (
    <div className={cn('bg-card rounded-xl border border-border p-5', !alert.is_active && 'opacity-70')}>
      <div className="flex flex-col sm:flex-row sm:items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <p className="font-medium">{describeAlert(alert)}</p>
            {!alert.is_active && (
              <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                <Power className="h-3 w-3" aria-hidden="true" />
                Paused
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {ALERT_GROUP_LABEL[group]} · via {alert.notification_channels.join(', ') || 'no channel'} ·{' '}
            {alert.last_triggered_at
              ? `last triggered ${formatRelativeTime(alert.last_triggered_at)}`
              : 'never triggered'}
          </p>
          {testText && (
            <p className="text-sm mt-2 text-primary-700 dark:text-primary-300" role="status">
              {testText}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            className="p-2 rounded-lg border border-border hover:bg-accent transition-colors disabled:opacity-50"
            aria-label={`Test alert: ${describeAlert(alert)}`}
            title="Test this alert against the current price"
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="p-2 rounded-lg border border-border hover:bg-accent transition-colors"
            aria-label={`Edit alert: ${describeAlert(alert)}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className="p-2 rounded-lg border border-border hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 transition-colors disabled:opacity-50"
            aria-label={`Delete alert: ${describeAlert(alert)}`}
          >
            {isDeleting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * One line describing what the alert does. Built from the contract's type
 * vocabulary (contract:707-711); every branch is bounded, and the target id is
 * rendered as text so an unexpected value cannot inject markup.
 */
function describeAlert(alert: Alert): string {
  const threshold = alert.type.startsWith('budget_') ? `${alert.threshold}%` : formatCurrency(alert.threshold)
  const target = alert.target_id ?? 'your portfolio'

  if (alert.type === 'price_above') return `Notify when ${target} rises above ${threshold}`
  if (alert.type === 'price_below') return `Notify when ${target} falls below ${threshold}`
  if (alert.type === 'portfolio_above') return `Notify when portfolio value rises above ${threshold}`
  if (alert.type === 'portfolio_below') return `Notify when portfolio value falls below ${threshold}`
  if (alert.type === 'budget_exceeded') return `Notify when ${target} spending exceeds ${threshold} of its limit`
  return `Warn when ${target} spending reaches ${threshold} of its limit`
}
