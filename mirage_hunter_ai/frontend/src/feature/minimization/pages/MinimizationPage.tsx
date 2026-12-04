import { Card } from '../../../shared/components/Card'

export function MinimizationPage() {
  return (
    <div className="page-stack">
      <section className="section-heading section-heading--intro">
        <div>
          <p className="eyebrow">FAILURE MINIMIZATION</p>
          <h2>Minimization</h2>
          <p className="muted">Reducing the intensity of the transformation while still keeping the fault verified.</p>
        </div>
        <span className="status-badge status-badge--warning">Not implemented</span>
      </section>
      <Card className="empty-state">
        <span className="empty-state__icon">⌁</span>
        <h3>Not implemented</h3>
        <p className="muted">The minimizer will only work after the evaluator and the experiment execution.</p>
      </Card>
    </div>
  )
}
