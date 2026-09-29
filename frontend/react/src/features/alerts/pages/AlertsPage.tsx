import { UnavailableFeature } from '../../../shared/components/States'

export function AlertsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Alerts</h1>
        <p className="text-muted-foreground">Get notified when prices or budgets cross thresholds</p>
      </div>

      <UnavailableFeature
        title="Alerts are not available yet"
        description="Price, portfolio and budget alerts need a backend that has not been built, so nothing can be saved and no notification can be sent. This page states that plainly instead of showing an empty list that could be mistaken for having no alerts configured."
        planned={[
          'Price alerts on a token rising above or falling below a threshold',
          'Portfolio alerts when total value moves past a threshold',
          'Budget alerts when category spending approaches its limit',
          'Notification by email',
        ]}
      />
    </div>
  )
}
