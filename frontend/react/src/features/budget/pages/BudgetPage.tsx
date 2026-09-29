import { UnavailableFeature } from '../../../shared/components/States'

export function BudgetPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Budget</h1>
        <p className="text-muted-foreground">Track your income and expenses</p>
      </div>

      <UnavailableFeature
        title="Budget tracking is not available yet"
        description="Recording income and expenses, splitting them into categories, and setting monthly limits all need a backend that has not been built. This page is here so the navigation is honest about that, rather than showing you an empty dashboard that looks like a bug."
        planned={[
          'Income and expense transactions',
          'Categories, with a monthly spend summary per category',
          'Monthly limits per category, with progress against each limit',
          'Cash flow across the month',
        ]}
      />
    </div>
  )
}
