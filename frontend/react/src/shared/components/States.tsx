import { AlertTriangle, RefreshCw, Inbox, Construction } from 'lucide-react'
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

interface UnavailableFeatureProps {
  title: string
  /** What this area is meant to do, so the page still explains itself. */
  description: string
  /** Short list of capabilities that are planned but not built yet. */
  planned?: string[]
}

/**
 * For a feature that is deliberately not shipped: the backend route does not
 * exist, so there is nothing to load. This reads as a planned state rather than
 * an error, and it deliberately renders no sample data, no figures and no call
 * to action, because none of it would work.
 */
export function UnavailableFeature({ title, description, planned }: UnavailableFeatureProps) {
  return (
    <div className="bg-card rounded-xl border border-border p-8 sm:p-12 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-accent mb-5">
        <Construction className="h-6 w-6 text-foreground" aria-hidden="true" />
      </span>
      <h2 className="text-lg font-semibold mb-2">{title}</h2>
      <p className="text-muted-foreground max-w-md mx-auto">{description}</p>

      {planned && planned.length > 0 && (
        <div className="max-w-md mx-auto mt-8 text-left">
          <h3 className="text-sm font-semibold text-foreground mb-3">Planned for this page</h3>
          <ul className="space-y-2">
            {planned.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-muted-foreground">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 rounded-full bg-border flex-shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted-foreground mt-8 max-w-md mx-auto">
        Nothing on this page is stored or sent anywhere, and nothing here is broken. The features
        above have not been built yet, so there is nothing to load.
      </p>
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
