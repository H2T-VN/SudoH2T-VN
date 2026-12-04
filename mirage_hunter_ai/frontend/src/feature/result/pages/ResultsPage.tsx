import { Card } from '../../../shared/components/Card'

export function ResultsPage() {
  return (
    <div className="page-stack">
      <section className="section-heading section-heading--intro">
        <div>
          <p className="eyebrow">FAILURE EXPLORER</p>
          <h2>Results</h2>
          <p className="muted">Compare the original, the transformed, the ground truth and the prediction.</p>
        </div>
        <span className="status-badge status-badge--warning">Not implemented</span>
      </section>
      <Card className="empty-state">
        <span className="empty-state__icon">◫</span>
        <h3>No results yet to be shown.</h3>
        <p className="muted">No experiment was run without showing fake AI data.</p>
      </Card>
    </div>
  )
}
