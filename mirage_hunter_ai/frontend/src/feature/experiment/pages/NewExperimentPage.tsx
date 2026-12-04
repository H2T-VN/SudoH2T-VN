import { useState } from 'react'

import { Button } from '../../../shared/components/Button'
import { Card } from '../../../shared/components/Card'
import { Input } from '../../../shared/components/Input'

export function NewExperimentPage() {
  const [name, setName] = useState('')
  const [label, setLabel] = useState('')

  return (
    <div className="page-stack">
      <section className="section-heading section-heading--intro">
        <div>
          <p className="eyebrow">EXPERIMENT SETUP</p>
          <h2>Prepare a test run</h2>
          <p className="muted">The input interface is ready; the actual pipeline is not on.</p>
        </div>
        <span className="status-badge status-badge--warning">Not implemented</span>
      </section>

      <div className="form-grid">
        <Card>
          <h3>Image information</h3>
          <div className="form-stack">
            <Input id="experiment-name" label="Experiment name" placeholder="For example, the Lighting Smoke test." value={name} onChange={(event) => setName(event.target.value)} />
            <label className="field" htmlFor="image-file">
              <span className="field__label">Test image</span>
              <input className="field__input field__input--file" id="image-file" type="file" accept="image/*" />
              <span className="field__hint">Just the interface options on the scaffold; the file hasn't been uploaded.</span>
            </label>
            <Input id="ground-truth" label="Correct label" placeholder="Enter the ground-truth label" value={label} onChange={(event) => setLabel(event.target.value)} />
          </div>
        </Card>

        <Card>
          <div className="card__header-row">
            <div>
              <h3>Compatible model</h3>
              <p className="muted">Up to 3 models</p>
            </div>
            <span className="counter">0 / 3</span>
          </div>
          <div className="empty-state empty-state--compact">
            <span className="empty-state__icon">◈</span>
            <strong>No available model yet.</strong>
            <p className="muted">Model registry is not yet deployed so model selection is not possible.</p>
          </div>
        </Card>
      </div>

      <Card>
        <div className="card__header-row">
          <div>
            <h3>The transformation</h3>
            <p className="muted">The AI pipeline will include noise, brightness, and blur.</p>
          </div>
          <span className="status-badge status-badge--neutral">Not implemented</span>
        </div>
        <div className="transform-chips">
          <span>Noise</span><span>Brightness</span><span>Blur</span><span>JPEG</span>
        </div>
      </Card>

      <div className="form-actions">
        <Button disabled title="Backend not supported creating and running the experiment">Running the test</Button>
        <span className="muted">The button will open when the backend has the API to create the experiment.</span>
      </div>
    </div>
  )
}
