import { AlertTriangle, RefreshCw, Inbox } from 'lucide-react'
import { getErrorMessage, getErrorRequestId } from '../../features/auth/api'

interface ErrorStateProps {
  title?: string
  error: unknown
  onRetry?: () => void
}

export function ErrorState({ title = 'Something went wrong', error, onRetry }: ErrorStateProps) {
  const message = getErrorMessage(error)
  const requestId = getErrorRequestId(error)

  return (
    <div role="alert" className="bg-card rounded-xl border border-border p-12 text-center">
      <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" aria-hidden="true" />
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <p className="text-muted-foreground mb-6 max-w-md mx-auto">{message}</p>
      {requestId && (
        <p className="text-xs text-muted-foreground mb-6 font-mono">
          Reference: <span className="select-all">{requestId}</span>
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 inline-flex items-center gap-2"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try Again
        </button>
      )}
    </div>
  )
}

interface EmptyStateProps {
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  icon?: React.ComponentType<{ className?: string }>
}

export function EmptyState({ title, description, actionLabel, onAction, icon: Icon = Inbox }: EmptyStateProps) {
  return (
    <div className="text-center py-12">
      <Icon className="h-16 w-16 text-muted-foreground mx-auto mb-4" aria-hidden="true" />
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <p className="text-muted-foreground mb-6 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 inline-flex items-center gap-2"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function CardSkeleton({ count = 3, className = '' }: { count?: number; className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="bg-card rounded-xl border border-border p-6 animate-pulse">
          <div className="h-4 w-1/3 bg-muted rounded mb-4" />
          <div className="h-7 w-1/2 bg-muted rounded" />
        </div>
      ))}
    </div>
  )
}

/** Visually hidden text for screen readers. */
export function ScreenReaderOnly({ children }: { children: React.ReactNode }) {
  return <span className="sr-only">{children}</span>
}
