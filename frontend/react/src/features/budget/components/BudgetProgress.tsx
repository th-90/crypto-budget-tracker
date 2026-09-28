import { cn, formatCurrency } from '../../../shared/utils/cn'

interface BudgetProgressProps {
  name: string
  spent: number
  limit: number
  pctUsed: number
  color?: string | null
  onEdit?: () => void
}

/** `pct_used` is 0.0 when limit is 0 (contract:663) — never divide by it here. */
function barColour(pct: number): string {
  if (pct >= 100) return 'bg-red-600 dark:bg-red-500'
  if (pct >= 80) return 'bg-orange-500'
  return 'bg-primary-600'
}

function statusText(pct: number): string {
  if (pct >= 100) return 'Over budget'
  if (pct >= 80) return 'Close to limit'
  return 'On track'
}

export function BudgetProgress({ name, spent, limit, pctUsed, color, onEdit }: BudgetProgressProps) {
  const pct = Number.isFinite(pctUsed) ? Math.max(0, Math.min(100, pctUsed)) : 0
  const hasLimit = limit > 0
  const status = statusText(pct)

  return (
    <div className="p-4 rounded-lg border border-border">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full flex-shrink-0 border border-border"
            style={color ? { backgroundColor: color } : undefined}
          />
          <p className="font-medium truncate">{name}</p>
        </div>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="text-xs font-medium text-primary-600 hover:underline flex-shrink-0"
          >
            Edit limit
          </button>
        )}
      </div>

      {hasLimit ? (
        <>
          <div
            className="h-2.5 bg-muted rounded-full overflow-hidden"
            role="progressbar"
            aria-label={`${name} budget used`}
            aria-valuenow={Math.round(pct)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuetext={`${pct.toFixed(0)} percent of limit used`}
          >
            <div
              className={cn('h-full rounded-full transition-all duration-500', barColour(pct))}
              style={{ width: `${Math.max(pct, 1.5)}%` }}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-sm">
            <span className="text-muted-foreground tabular-nums">
              {formatCurrency(spent)} of {formatCurrency(limit)}
            </span>
            <span
              className={cn(
                'font-medium tabular-nums',
                pct >= 100 ? 'text-red-600 dark:text-red-400' : pct >= 80 ? 'text-orange-600 dark:text-orange-400' : 'text-muted-foreground',
              )}
            >
              {pct.toFixed(0)}% · {status}
            </span>
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {formatCurrency(spent)} spent · no limit set
        </p>
      )}
    </div>
  )
}
