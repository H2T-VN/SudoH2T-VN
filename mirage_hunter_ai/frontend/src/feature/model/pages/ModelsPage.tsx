import { Card } from '../../../shared/components/Card'

export function ModelsPage() {
  return (
    <div className="page-stack">
      <section className="section-heading section-heading--intro">
        <div>
          <p className="eyebrow">MODEL REGISTRY</p>
          <h2>Model</h2>
          <p className="muted">Modeling and mapping of the compatible label.</p>
        </div>
        <span className="status-badge status-badge--warning">Not implemented</span>
      </section>
      <Card className="empty-state">
        <span className="empty-state__icon">◈</span>
        <h3>Not implemented</h3>
        <p className="muted">Model registry, upload and label compatibility checks will be added later.</p>
      </Card>
    </div>
  )
}
