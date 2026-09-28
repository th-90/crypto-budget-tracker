import { User, Wallet, Bell, Shield, Palette, Globe, Loader2, Moon, Sun, Save } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../../features/auth/AuthContext'
import { toast } from 'sonner'
import { cn } from '../../../shared/utils/cn'
import { useTheme } from '../../../shared/providers/ThemeProvider'

type SettingsTab = 'profile' | 'security' | 'notifications' | 'appearance' | 'wallets'

export function SettingsPage() {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile')
  const [isSaving, setIsSaving] = useState(false)

  const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'wallets', label: 'Wallets', icon: Wallet },
  ]

  const handleSave = async () => {
    setIsSaving(true)
    await new Promise(r => setTimeout(r, 1000))
    setIsSaving(false)
    toast.success('Settings saved')
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Settings</h1>
          <p className="text-muted-foreground">Manage your account and preferences</p>
        </div>
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="px-4 py-2 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 flex items-center gap-2 disabled:opacity-50"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Changes
        </button>
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="border-b border-border p-4">
          <nav className="flex flex-wrap gap-1" aria-label="Settings tabs">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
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

        <div className="p-6 max-w-3xl">
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 rounded-full bg-primary-100 dark:bg-primary-900 flex items-center justify-center">
                  <User className="h-10 w-10 text-primary-700 dark:text-primary-300" />
                </div>
                <div>
                  <h3 className="text-xl font-semibold">{user?.name || 'User'}</h3>
                  <p className="text-muted-foreground">{user?.email}</p>
                  <p className="text-xs text-muted-foreground mt-1">Member since {new Date(user?.created_at || '').toLocaleDateString()}</p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Name</label>
                  <input
                    defaultValue={user?.name || ''}
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    placeholder="Your name"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Email</label>
                  <input
                    defaultValue={user?.email || ''}
                    type="email"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-background"
                    disabled
                  />
                  <p className="text-xs text-muted-foreground mt-1">Email cannot be changed</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Timezone</label>
                  <select className="w-full px-3 py-2 rounded-lg border border-border bg-background">
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">Eastern Time (US)</option>
                    <option value="America/Chicago">Central Time (US)</option>
                    <option value="America/Denver">Mountain Time (US)</option>
                    <option value="America/Los_Angeles">Pacific Time (US)</option>
                    <option value="Europe/London">London</option>
                    <option value="Europe/Paris">Paris</option>
                    <option value="Asia/Tokyo">Tokyo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Currency</label>
                  <select className="w-full px-3 py-2 rounded-lg border border-border bg-background">
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="JPY">JPY (¥)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-6">
              <div className="p-4 rounded-lg border border-border bg-muted/50">
                <h3 className="font-semibold mb-2">Password</h3>
                <p className="text-sm text-muted-foreground mb-4">Your account uses a password for authentication.</p>
                <button className="px-4 py-2 rounded-lg border border-border hover:bg-accent">
                  Change Password
                </button>
              </div>

              <div className="p-4 rounded-lg border border-border bg-muted/50">
                <h3 className="font-semibold mb-2">Two-Factor Authentication</h3>
                <p className="text-sm text-muted-foreground mb-4">Add an extra layer of security to your account.</p>
                <button className="px-4 py-2 rounded-lg border border-border hover:bg-accent">
                  Enable 2FA
                </button>
              </div>

              <div className="p-4 rounded-lg border border-border bg-muted/50">
                <h3 className="font-semibold mb-2">Passkeys</h3>
                <p className="text-sm text-muted-foreground mb-4">Use Face ID, Touch ID, or Windows Hello to sign in.</p>
                <button className="px-4 py-2 rounded-lg border border-border hover:bg-accent">
                  Add Passkey
                </button>
              </div>

              <div className="p-4 rounded-lg border border-border bg-muted/50">
                <h3 className="font-semibold mb-2">Active Sessions</h3>
                <p className="text-sm text-muted-foreground mb-4">Manage devices logged into your account.</p>
                <button className="px-4 py-2 rounded-lg border border-border hover:bg-accent">
                  View Sessions
                </button>
              </div>
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <div className="space-y-4">
                <h3 className="font-semibold">Email Notifications</h3>
                {[
                  { label: 'Price Alerts', desc: 'When token prices cross your thresholds' },
                  { label: 'Portfolio Alerts', desc: 'When portfolio value changes significantly' },
                  { label: 'Budget Alerts', desc: 'When category spending approaches limits' },
                  { label: 'Weekly Summary', desc: 'Weekly portfolio and budget digest' },
                  { label: 'Security Alerts', desc: 'New login, password changes, etc.' },
                ].map((item, i) => (
                  <label key={i} className="flex items-center justify-between p-4 rounded-lg border border-border hover:bg-accent cursor-pointer">
                    <div>
                      <p className="font-medium">{item.label}</p>
                      <p className="text-sm text-muted-foreground">{item.desc}</p>
                    </div>
                    <input type="checkbox" defaultChecked className="h-5 w-5 rounded border-border text-primary-600" />
                  </label>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-6">
              <div>
                <h3 className="font-semibold mb-4">Theme</h3>
                <div className="grid gap-4 grid-cols-3">
                  {['light', 'dark', 'system'].map((t) => (
                    <button
                      key={t}
                      onClick={() => setTheme(t as 'light' | 'dark')}
                      className={cn(
                        'p-6 rounded-xl border-2 transition-all',
                        theme === t
                          ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-border hover:border-primary-300 dark:hover:border-primary-700'
                      )}
                    >
                      <div className="text-center">
                        {t === 'light' && <Sun className="h-8 w-8 mx-auto mb-2 text-yellow-500" />}
                        {t === 'dark' && <Moon className="h-8 w-8 mx-auto mb-2 text-blue-400" />}
                        {t === 'system' && <Globe className="h-8 w-8 mx-auto mb-2 text-green-500" />}
                        <p className="font-medium capitalize">{t}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-semibold mb-4">Density</h3>
                <div className="flex gap-4">
                  {['comfortable', 'compact'].map((d) => (
                    <button
                      key={d}
                      className={cn(
                        'flex-1 p-4 rounded-xl border-2',
                        'border-border hover:border-primary-300'
                      )}
                    >
                      <p className="font-medium capitalize">{d}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {d === 'comfortable' ? 'More spacing' : 'Less spacing'}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'wallets' && (
            <div className="text-center py-12">
              <Wallet className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Wallet Management</h3>
              <p className="text-muted-foreground mb-6">Manage your wallet addresses on the Wallets page</p>
              <a href="/wallets" className="px-6 py-2.5 rounded-lg bg-primary-600 text-primary-foreground hover:bg-primary-700 inline-block">
                Go to Wallets
              </a>
            </div>
          )}

          {/* Danger Zone */}
          {activeTab === 'security' && (
            <div className="mt-8 pt-6 border-t border-border">
              <h3 className="font-semibold text-destructive mb-4 flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Danger Zone
              </h3>
              <div className="flex items-center justify-between p-4 rounded-lg border border-destructive/50 bg-destructive/5">
                <div>
                  <p className="font-medium text-destructive">Delete Account</p>
                  <p className="text-sm text-muted-foreground">Permanently delete your account and all data</p>
                </div>
                <button className="px-4 py-2 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  Delete Account
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}