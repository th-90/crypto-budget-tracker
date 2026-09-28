import { useMemo } from 'react'
import { TrendingUp, Calendar, DollarSign } from 'lucide-react'
import { formatCurrency } from '../../../shared/utils/cn'
import { cn } from '../../../shared/utils/cn'
import type { BudgetSummary } from '../types'

interface BudgetSummaryCardsProps {
  summary: BudgetSummary | undefined
  monthLabel: string
  isLoading: boolean
}

type Tone = 'income' | 'expense' | 'net'

/**
 * The four figures the placeholder hardcoded to zero (BudgetPage.tsx:83-126):
 * Income, Expenses, Net, and the month. Values now come from
 * `GET /budget/summary` (contract:651-661).
 */
export function BudgetSummaryCards({ summary, monthLabel, isLoading }: BudgetSummaryCardsProps) {
  const net = summary?.net ?? 0

  return (
    <div className="grid gap-4 md:grid-cols-4">
      <SummaryCard label="Income" value={summary?.income ?? 0} tone="income" isLoading={isLoading} />
      <SummaryCard label="Expenses" value={summary?.expenses ?? 0} tone="expense" isLoading={isLoading} />
      <SummaryCard
        label="Net"
        value={net}
        tone="net"
        isLoading={isLoading}
        note={net >= 0 ? 'Surplus this month' : 'Over budget this month'}
        valueClassName={net < 0 ? 'text-red-600 dark:text-red-400' : undefined}
      />
      <div className="bg-card rounded-xl border border-border p-6">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
            <Calendar className="h-5 w-5 text-purple-600 dark:text-purple-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Month</p>
            <p className="text-lg font-bold tabular-nums truncate">{monthLabel}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

const TONES: Record<Tone, { chip: string; icon: string }> = {
  income: { chip: 'bg-green-100 dark:bg-green-900/30', icon: 'text-green-600 dark:text-green-400' },
  expense: { chip: 'bg-red-100 dark:bg-red-900/30', icon: 'text-red-600 dark:text-red-400' },
  net: { chip: 'bg-blue-100 dark:bg-blue-900/30', icon: 'text-blue-600 dark:text-blue-400' },
}

function SummaryCard({
  label,
  value,
  tone,
  isLoading,
  note,
  valueClassName,
}: {
  label: string
  value: number
  tone: Tone
  isLoading: boolean
  note?: string
  valueClassName?: string
}) {
  const classes = useMemo(() => TONES[tone], [tone])

  return (
    <div className="bg-card rounded-xl border border-border p-6">
      <div className="flex items-center gap-3">
        <div className={cn('p-2 rounded-lg flex-shrink-0', classes.chip)}>
          {tone === 'net' ? (
            <DollarSign className={cn('h-5 w-5', classes.icon)} aria-hidden="true" />
          ) : (
            <TrendingUp
              className={cn('h-5 w-5', classes.icon, tone === 'expense' && 'rotate-180')}
              aria-hidden="true"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">{label}</p>
          {isLoading ? (
            <div className="h-7 w-24 bg-muted rounded mt-1 animate-pulse" />
          ) : (
            <p className={cn('text-2xl font-bold tabular-nums truncate', valueClassName)}>
              {formatCurrency(value)}
            </p>
          )}
          {note && !isLoading && <p className="text-xs text-muted-foreground truncate">{note}</p>}
        </div>
      </div>
    </div>
  )
}
