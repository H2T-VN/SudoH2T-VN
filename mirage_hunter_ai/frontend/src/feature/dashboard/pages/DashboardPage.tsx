import { useEffect, useState } from 'react'

import { Card } from '../../../shared/components/Card'
import { mapHealthToConnection, unavailableConnection } from '../../../mapper/healthMapper'
import { healthService } from '../../../service/healthService'
import type { ConnectionState } from '../../../types/api'

const initialConnection: ConnectionState = { status: 'UNKNOWN', label: "Checking" }

function ConnectionCard({ title, connection }: { title: string; connection: ConnectionState }) {
  return (
    <Card className="connection-card">
      <div className={`status-dot status-dot--${connection.status.toLowerCase()}`} />
      <div>
        <p className="card__label">{title}</p>
        <strong>{connection.label}</strong>
        <p className="muted">{connection.detail ?? "No response yet."}</p>
      </div>
    </Card>
  )
}

export function DashboardPage() {
  const [backend, setBackend] = useState<ConnectionState>(initialConnection)
  const [ai, setAi] = useState<ConnectionState>(initialConnection)

  useEffect(() => {
    void healthService.getBackendHealth()
      .then((response) => setBackend(mapHealthToConnection(response)))
      .catch((error: Error) => setBackend(unavailableConnection(error.message)))

    void healthService.getAiHealth()
      .then((response) => setAi(mapHealthToConnection(response)))
      .catch((error: Error) => setAi(unavailableConnection(error.message)))
  }, [])

  return (
    <div className="page-stack">
      <section className="hero-panel">
        <div className="hero-panel__content">
          <p className="eyebrow">MODEL ROBUSTNESS WORKBENCH</p>
          <h2>Find the weakness that can be reconstructed in the image classification model.</h2>
          <p className="hero-panel__copy">
            MirageHunter is a photo-per-photo durability testing platform. Scaffold currently focuses on service connectivity and API contracts; AI results have not been created at this stage.
          </p>
        </div>
        <div className="hero-panel__orb" aria-hidden="true"><span>MH</span></div>
      </section>

      <div className="section-heading">
        <div>
          <p className="eyebrow">SYSTEM STATUS</p>
          <h2>Connecting services</h2>
        </div>
        <span className="muted">Automatically check when you open the page</span>
      </div>
      <div className="connection-grid">
        <ConnectionCard title="Backend API" connection={backend} />
        <ConnectionCard title="AI service" connection={ai} />
      </div>

      <Card className="notice-card">
        <div className="notice-card__icon">i</div>
        <div>
          <h3>Range of scaffold</h3>
          <p className="muted">
            No inference models, search algorithms, minimization or precision metrics have been implemented. No false results are shown.
          </p>
        </div>
      </Card>
    </div>
  )
}
