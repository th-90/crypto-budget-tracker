import { Plus, CreditCard, TrendingUp, Calendar, DollarSign, PieChart } from 'lucide-react'
import { useState } from 'react'
import { formatCurrency } from '../../../shared/utils/cn'

export function BudgetPage() {
  const [activeTab, setActiveTab] = useState<'transactions' | 'categories' | 'budgets'>('transactions')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Budget</h1>
          <p className="text-muted-foreground">Track your income and expenses</p>
        </div>
        <button className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2">
          <Plus className="h-4 w-4" />
          Add Transaction
        </button>
      </div>

      <div className="bg-card rounded-xl border border-border">
        <div className="border-b border-border">
          <nav className="flex gap-1 p-1" aria-label="Budget tabs">
            {[
              { id: 'transactions', label: 'Transactions', icon: CreditCard },
              { id: 'categories', label: 'Categories', icon: PieChart },
              { id: 'budgets', label: 'Budgets', icon: DollarSign },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-primary-600 text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                <tab.icon className="h-4 w-4" />
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'transactions' && (
            <div className="text-center py-12">
              <CreditCard className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No transactions yet</h3>
              <p className="text-muted-foreground mb-6">Add your first transaction to start tracking</p>
              <button className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700">
                Add Transaction
              </button>
            </div>
          )}

          {activeTab === 'categories' && (
            <div className="text-center py-12">
              <PieChart className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No categories yet</h3>
              <p className="text-muted-foreground mb-6">Create categories to organize your transactions</p>
              <button className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700">
                Add Category
              </button>
            </div>
          )}

          {activeTab === 'budgets' && (
            <div className="text-center py-12">
              <DollarSign className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No budgets set</h3>
              <p className="text-muted-foreground mb-6">Set monthly budgets for your categories</p>
              <button className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700">
                Set Budget
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Monthly Summary Placeholder */}
      <div className="grid gap-4 md:grid-cols-4">
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-green-100 dark:bg-green-900/30">
              <TrendingUp className="h-5 w-5 text-green-600 dark:text-green-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Income</p>
              <p className="text-2xl font-bold tabular-nums text-green-600">{formatCurrency(0)}</p>
            </div>
          </div>
        </div>
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30">
              <TrendingUp className="h-5 w-5 text-red-600 dark:text-red-400 rotate-180" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Expenses</p>
              <p className="text-2xl font-bold tabular-nums text-red-600">{formatCurrency(0)}</p>
            </div>
          </div>
        </div>
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
              <DollarSign className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Net</p>
              <p className="text-2xl font-bold tabular-nums">{formatCurrency(0)}</p>
            </div>
          </div>
        </div>
        <div className="bg-card rounded-xl border border-border p-6">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
              <Calendar className="h-5 w-5 text-purple-600 dark:text-purple-400" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">This Month</p>
              <p className="text-2xl font-bold tabular-nums">{new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}