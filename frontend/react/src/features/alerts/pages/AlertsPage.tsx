import { Plus, Bell } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

export function AlertsPage() {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [alertType, setAlertType] = useState<'price' | 'portfolio' | 'budget'>('price')

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Alerts</h1>
          <p className="text-muted-foreground">Get notified when prices or budgets cross thresholds</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          Create Alert
        </button>
      </div>

      <div className="bg-card rounded-xl border border-border p-6 text-center py-12">
        <Bell className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
        <h3 className="text-lg font-semibold mb-2">No alerts yet</h3>
        <p className="text-muted-foreground mb-6 max-w-md mx-auto">
          Create alerts to get notified via email when token prices, portfolio value, or budget limits cross your thresholds.
        </p>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700"
        >
          Create Your First Alert
        </button>
      </div>

      {/* Alert Types Info */}
      <div className="grid gap-4 md:grid-cols-3">
        {[
          { icon: Bell, title: 'Price Alerts', desc: 'Get notified when a token crosses a price threshold', color: 'blue' },
          { icon: Bell, title: 'Portfolio Alerts', desc: 'Alert when total portfolio value changes significantly', color: 'purple' },
          { icon: Bell, title: 'Budget Alerts', desc: 'Warning when category spending approaches limit', color: 'orange' },
        ].map((type, i) => (
          <div key={i} className="bg-card rounded-xl border border-border p-6">
            <div className="p-2 rounded-lg bg-{type.color}-100 dark:bg-{type.color}-900/30 mb-4 inline-block">
              <type.icon className="h-5 w-5 text-{type.color}-600 dark:text-{type.color}-400" />
            </div>
            <h3 className="font-semibold mb-1">{type.title}</h3>
            <p className="text-sm text-muted-foreground">{type.desc}</p>
          </div>
        ))}
      </div>

      {/* Create Alert Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-card rounded-xl border border-border w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-border flex items-center justify-between">
              <h2 className="text-xl font-semibold">Create Alert</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-lg hover:bg-accent transition-colors"
              >
                ✕
              </button>
            </div>
            <form className="p-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setIsModalOpen(false); toast.success('Alert created (demo)'); }}>
              <div>
                <label className="block text-sm font-medium mb-1.5">Alert Type</label>
                <select
                  value={alertType}
                  onChange={(e) => setAlertType(e.target.value as typeof alertType)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                >
                  <option value="price">Price Alert (Token)</option>
                  <option value="portfolio">Portfolio Value Alert</option>
                  <option value="budget">Budget Limit Alert</option>
                </select>
              </div>

              {alertType === 'price' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Token</label>
                    <input type="text" placeholder="Search token (e.g., ETH, BTC)" className="w-full px-3 py-2 rounded-lg border border-border bg-background" />
                  </div>
                  <div className="grid gap-4 grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium mb-1.5">Condition</label>
                      <select className="w-full px-3 py-2 rounded-lg border border-border bg-background">
                        <option value="above">Above</option>
                        <option value="below">Below</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1.5">Price (USD)</label>
                      <input type="number" step="0.01" placeholder="3000" className="w-full px-3 py-2 rounded-lg border border-border bg-background" />
                    </div>
                  </div>
                </div>
              )}

              {alertType === 'portfolio' && (
                <div className="space-y-4">
                  <div className="grid gap-4 grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium mb-1.5">Condition</label>
                      <select className="w-full px-3 py-2 rounded-lg border border-border bg-background">
                        <option value="above">Above</option>
                        <option value="below">Below</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-1.5">Value (USD)</label>
                      <input type="number" step="100" placeholder="10000" className="w-full px-3 py-2 rounded-lg border border-border bg-background" />
                    </div>
                  </div>
                </div>
              )}

              {alertType === 'budget' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Category</label>
                    <select className="w-full px-3 py-2 rounded-lg border border-border bg-background">
                      <option value="">Select category</option>
                      <option value="dining">Dining</option>
                      <option value="transport">Transport</option>
                      <option value="shopping">Shopping</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1.5">Threshold (%)</label>
                    <input type="number" min="1" max="100" value={80} className="w-full px-3 py-2 rounded-lg border border-border bg-background" />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium mb-1.5">Notification Channels</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" defaultChecked className="h-4 w-4 rounded border-border text-primary-600" />
                    Email
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" className="h-4 w-4 rounded border-border text-primary-600" />
                    Push (Coming Soon)
                  </label>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 px-4 py-2.5 rounded-lg border border-border hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700"
                >
                  Create Alert
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}