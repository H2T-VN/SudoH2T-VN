import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { Badge, type BadgeTone } from '../../../shared/components/Badge'
import { Button } from '../../../shared/components/Button'
import { Card } from '../../../shared/components/Card'
import { Icon } from '../../../shared/components/Icon'
import { PageHeader } from '../../../shared/components/PageHeader'
import { getDataset, getFailure, getHunt, getModel, mockImage } from '../../../service/mockService'
import type { ResultState } from '../../../types/domain'

const stateLabels: Record<ResultState, string> = { baseline_incorrect: 'Baseline incorrect', candidate: 'Candidate', confirmed_failure: 'Confirmed failure', not_failed: 'Not failed', invalid: 'Invalid' }
const stateTones: Record<ResultState, BadgeTone> = { baseline_incorrect: 'warning', candidate: 'purple', confirmed_failure: 'danger', not_failed: 'success', invalid: 'neutral' }

export function FailureDetailPage() {
  const { failureId = 'failure-101' } = useParams()
  const navigate = useNavigate()
  const failure = getFailure(failureId)
  const model = getModel(failure.modelId)
  const dataset = getDataset(failure.datasetId)
  const hunt = getHunt(failure.huntId)
  const [state, setState] = useState<ResultState>(failure.state)
  const [verified, setVerified] = useState(failure.state === 'confirmed_failure')
  const [minimized, setMinimized] = useState(false)
  const [notice, setNotice] = useState('')

  const confirmFailure = () => {
    if (!verified) {
      setNotice("Confirm the candidate still maintains ground truth first.")
      return
    }
    setState('confirmed_failure')
    setNotice("Case was verified by user manipulation in the demo.")
  }

  return <div className="page-stack">
    <div className="detail-back"><button className="text-button" onClick={() => navigate('/failures')}><Icon name="chevron" size={15} /> Back</button><span>/ {failure.id}</span></div>
    <PageHeader eyebrow="FAILURE DETAIL" title={failure.groundTruth + ' → ' + failure.afterPrediction} description={failure.id + ' · ' + failure.transform + ' ' + failure.transformValue} action={<div className="detail-header-actions"><Button variant="secondary" onClick={() => setNotice("I've created a candidate demo with seed. " + failure.seed + '.')} startIcon={<Icon name="refresh" size={16} />}>Run again</Button><Button onClick={() => setNotice("Saved the test in the demo workspace.")} startIcon={<Icon name="check" size={16} />}>Save test</Button></div>} />
    <div className="detail-status-row"><Badge tone={stateTones[state]} dot>{stateLabels[state]}</Badge><span><Icon name="target" size={14} /> Hunt {hunt.id}</span><span><Icon name="clock" size={14} /> {failure.createdAt}</span><span className="status-note">A decrease in confidence doesn't automatically mean the wrong model.</span></div>
    {notice ? <div className="inline-alert inline-alert--success"><Icon name="check" size={17} /><span>{notice}</span><button onClick={() => setNotice('')}><Icon name="close" size={14} /></button></div> : null}
    <div className="comparison-grid"><Card className="comparison-image-card"><div className="comparison-image-card__header"><div><p className="eyebrow">ORIGINAL</p><h3>Original image</h3></div><Badge tone={failure.beforePrediction === failure.groundTruth ? 'success' : 'warning'}>{failure.beforePrediction === failure.groundTruth ? "Correct" : 'Baseline sai'}</Badge></div><div className="detail-image"><img src={mockImage(failure.imageVariant)} alt="Demo original image" /><span className="image-corner-label">input</span></div><div className="prediction-row"><div><span>Correct label</span><strong>{failure.groundTruth}</strong></div><div><span>Prediction</span><strong>{failure.beforePrediction}</strong></div><div><span>Confidence</span><strong>{(failure.beforeConfidence * 100).toFixed(0)}%</strong></div></div></Card><Card className="comparison-image-card comparison-image-card--transformed"><div className="comparison-image-card__header"><div><p className="eyebrow">TRANSFORMED {minimized ? '· MINIMIZED' : ''}</p><h3>Transformed image</h3></div><Badge tone={failure.afterPrediction !== failure.groundTruth ? 'danger' : 'success'}>{failure.afterPrediction !== failure.groundTruth ? "Wrong prediction" : "Still correct"}</Badge></div><div className="detail-image"><img src={mockImage(failure.imageVariant, true)} alt="Demo transformed image" /><span className="image-corner-label">{minimized ? "lower-severity candidate" : failure.transform}</span></div><div className="prediction-row"><div><span>Correct label</span><strong>{failure.groundTruth}</strong></div><div><span>Prediction</span><strong className={failure.afterPrediction !== failure.groundTruth ? 'text-danger' : ''}>{failure.afterPrediction}</strong></div><div><span>Confidence</span><strong>{(failure.afterConfidence * 100).toFixed(0)}%</strong></div></div></Card></div>
    <div className="detail-grid-layout"><div className="detail-main"><Card className="evidence-card"><div className="card__header-row"><div><p className="eyebrow">VERIFICATION</p><h3>The ground-truth label is preserved</h3><p className="muted">Candidate is only a failure after evidence.</p></div><Badge tone={verified ? 'success' : 'warning'} dot>{verified ? "Verified" : "Review needed"}</Badge></div><label className="verify-check"><input type="checkbox" checked={verified} onChange={(event) => setVerified(event.target.checked)} /><span className="verify-check__box"><Icon name="check" size={14} /></span><span>I'm confirming the transformation of the image holding the label <strong>{failure.groundTruth}</strong> And the baseline is valid.</span></label><div className="evidence-actions"><Button onClick={confirmFailure} disabled={state === 'confirmed_failure'} startIcon={<Icon name="check" size={15} />}>{state === 'confirmed_failure' ? "Verified" : "Verify that"}</Button><Button variant="secondary" onClick={() => { setMinimized(true); setNotice("I've found a lighter candidate in the budget demo.") }} startIcon={<Icon name="scale" size={15} />}>Minimize</Button></div></Card>{minimized ? <Card className="minimize-result"><div className="card__header-row"><div><p className="eyebrow">MINIMIZATION</p><h3>Lower-severity candidate</h3></div><Badge tone="info">Trong budget</Badge></div><div className="minimize-compare"><div><span>Before</span><strong>{failure.transformValue}</strong></div><Icon name="arrow" size={18} /><div><span>Found</span><strong>{failure.transform === 'brightness' ? '-24%' : failure.transform === 'blur' ? 'σ 1.2 px' : 'Q 18'}</strong></div></div><p className="muted">The lighter level is found in the budget demo.</p></Card> : null}</div><Card className="metadata-card"><p className="eyebrow">METADATA</p><div className="metadata-list"><div><span>Strategy</span><strong>{hunt.strategy}</strong></div><div><span>Seed</span><code>{failure.seed}</code></div><div><span>Transform</span><strong>{failure.transform}</strong></div><div><span>Parameter</span><code>{failure.transformValue}</code></div><div><span>Model version</span><strong>{model.version}</strong></div><div><span>Dataset</span><strong>{dataset.name}</strong></div><div><span>First failure</span><strong>Inference #{hunt.firstFailureAt ?? '—'}</strong></div></div><div className="metadata-note"><Icon name="alert" size={15} /> The demo value</div></Card></div>
    <div className="detail-footer-actions"><Link to="/failures"><Button variant="ghost" startIcon={<Icon name="chevron" size={15} />}>Back to list</Button></Link><div><Button variant="secondary" onClick={() => setNotice("Saved the draft test in Reports.")}>Save test</Button><Button onClick={() => navigate('/hunts/new')} endIcon={<Icon name="arrow" size={15} />}>Create hunt</Button></div></div>
  </div>
}
