import { UnavailableFeature } from '../../../shared/components/States'

export function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground">Manage your account and preferences</p>
      </div>

      <UnavailableFeature
        title="Settings are not available yet"
        description="There is no backend for account and preference settings, so nothing on this page is saved. The previous version of this page looked editable and silently threw changes away, which is worse than saying so."
        planned={[
          'Profile name, timezone and display currency',
          'Password change, two-factor authentication and passkeys',
          'Email notification preferences',
          'Appearance and density preferences',
        ]}
      />
    </div>
  )
}
