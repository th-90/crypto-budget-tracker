import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCurrency } from '../../../shared/utils/cn'
import type { CashFlowPoint } from '../hooks/useCashFlow'

interface CashFlowChartProps {
  series: CashFlowPoint[]
  isLoading: boolean
  /** True when the month has more transactions than the paginated fetch returns. */
  truncated: boolean
  total: number
  monthLabel: string
}

/**
 * Daily income/expense bars with a cumulative net line.
 *
 * recharts is already a dependency (package.json:24) and is code-split into the
 * `ui` chunk (vite.config.ts:41-43). The container is given an explicit height
 * so ResponsiveContainer never collapses to zero and shift the page.
 */
export function CashFlowChart({ series, isLoading, truncated, total, monthLabel }: CashFlowChartProps) {
  if (isLoading) {
    return (
      <div className="h-64 bg-muted rounded animate-pulse" role="status" aria-label="Loading cash flow chart" />
    )
  }

  const hasActivity = series.some((point) => point.income > 0 || point.expense > 0)

  return (
    <div className="space-y-2">
      <div className="h-64 w-full" role="img" aria-label={`Daily cash flow for ${monthLabel}`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#16a34a" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#16a34a" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#dc2626" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#dc2626" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
              tickLine={false}
              axisLine={false}
              width={64}
              tickFormatter={(value: number) => formatCurrency(value).replace(/\.\d{2}$/, '')}
            />
            <Tooltip
              contentStyle={{
                background: 'hsl(var(--popover))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '0.5rem',
                fontSize: '0.875rem',
              }}
              formatter={(value, name) => [formatCurrency(Number(value)), String(name)]}
              labelFormatter={(label) => `Day ${String(label)}`}
            />
            <Area
              type="monotone"
              dataKey="income"
              name="Income"
              stroke="#16a34a"
              strokeWidth={2}
              fill="url(#incomeFill)"
            />
            <Area
              type="monotone"
              dataKey="expense"
              name="Expenses"
              stroke="#dc2626"
              strokeWidth={2}
              fill="url(#expenseFill)"
            />
            <Area type="monotone" dataKey="net" name="Net" stroke="#2563eb" strokeWidth={2} fill="none" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Chart state is never left to the user to infer. */}
      {!hasActivity ? (
        <p className="text-sm text-muted-foreground text-center">
          No transactions recorded in {monthLabel} yet.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <LegendSwatch className="bg-green-600" label="Income" />
          <LegendSwatch className="bg-red-600" label="Expenses" />
          <LegendSwatch className="bg-blue-600" label="Net (cumulative)" />
        </div>
      )}

      {truncated && (
        <p className="text-xs text-muted-foreground">
          Showing the first 100 of {total} transactions. The contract caps this endpoint at 100 per page
          and offers no monthly aggregate, so the chart covers part of the month.
        </p>
      )}
    </div>
  )
}

function LegendSwatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${className}`} aria-hidden="true" />
      {label}
    </span>
  )
}
