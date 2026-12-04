import { Link } from 'react-router-dom'

import { Badge } from '../../../shared/components/Badge'
import { Button } from '../../../shared/components/Button'
import { Card } from '../../../shared/components/Card'
import { Icon } from '../../../shared/components/Icon'
import { MOCK_MODE } from '../../../service/mockService'

const steps = [
  { number: '01', title: "Select the model", copy: "Check the model and the metadata.", icon: 'box' as const },
  { number: '02', title: "Select the dataset", copy: "Upload images and labels.csv.", icon: 'layers' as const },
  { number: '03', title: 'Baseline', copy: "Measure the model on the original.", icon: 'chart' as const },
  { number: '04', title: "Create hunt", copy: "Find the candidate through transformation.", icon: 'target' as const },
  { number: '05', title: "Verify that", copy: "Save the failure as a regression test.", icon: 'spark' as const },
]

export function HomePage() {
  return <div className="home-page">
    <section className="home-hero">
      <div className="home-hero__grid" />
      <div className="home-hero__content">
        <Badge tone="info" dot>{MOCK_MODE ? 'Demo workspace' : 'Connected workspace'}</Badge>
        <h2>Find the failure<br /><span>before it's released.</span></h2>
        <p>Find and save the wrong prediction case models.</p>
        <div className="home-hero__actions"><Link to="/hunts/new"><Button size="lg" endIcon={<Icon name="arrow" size={17} />}>Try the demo.</Button></Link><Link to="/models"><Button size="lg" variant="secondary" startIcon={<Icon name="upload" size={17} />}>Upload model</Button></Link></div>
        <div className="hero-footnote"><span><span className="status-live" />No need for inference.</span><span><Icon name="clock" size={15} /> Setup nhanh</span></div>
      </div>
      <div className="home-hero__visual" aria-label="Describe the failure demo map">
        <div className="hero-orbit hero-orbit--one" /><div className="hero-orbit hero-orbit--two" /><div className="hero-core"><span>MH</span><small>ROBUSTNESS<br />LAB</small></div>
        <div className="hero-node hero-node--one"><span>brightness</span><b>−32%</b></div><div className="hero-node hero-node--two"><span>blur</span><b>σ 1.8</b></div><div className="hero-node hero-node--three"><span>JPEG</span><b>Q 12</b></div>
      </div>
      <div className="home-hero__scroll"><span />The discovery</div>
    </section>

    <section className="home-section home-section--intro">
      <div><p className="eyebrow">WORKFLOW</p><h3>Find the failure<br /><em>can be reproduced.</em></h3></div>
      <p className="home-section__lead">Tracking labels, predictions and evidence in a stream.</p>
    </section>
    <section className="process-grid">{steps.map((step, index) => <Card className={index === 3 ? 'process-card process-card--active' : 'process-card'} key={step.number}><div className="process-card__top"><span className="process-card__number">{step.number}</span><Icon name={step.icon} size={21} /></div><h4>{step.title}</h4><p>{step.copy}</p>{index < steps.length - 1 ? <span className="process-card__line" /> : null}</Card>)}</section>

    <section className="home-demo-banner"><div><p className="eyebrow">The Devil is a demon</p><h3>The data is labeled.</h3><p>The current data only illustrates the interface.</p></div><Link to="/dashboard"><Button variant="secondary" endIcon={<Icon name="arrow" size={16} />}>Xem dashboard</Button></Link></section>

    <footer className="site-footer"><div className="site-footer__brand"><div className="brand__mark">M</div><strong>MirageHunter <span>AI</span></strong><p>Test the model clearly.</p></div><div className="site-footer__column"><strong>The discovery</strong><Link to="/dashboard">Dashboard</Link><Link to="/models">Models</Link><Link to="/datasets">Datasets</Link></div><div className="site-footer__column"><strong>Contact</strong><a href="mailto:contact@miragehunter.ai">contact@miragehunter.ai</a><a href="tel:+842812345678">+84 28 1234 5678</a><span>Ho Chi Minh City</span></div><div className="site-footer__column"><strong>Other</strong><a href="https://github.com" target="_blank" rel="noreferrer"><Icon name="github" size={16} /> GitHub</a><a href="https://facebook.com" target="_blank" rel="noreferrer"><Icon name="facebook" size={16} /> Facebook</a></div><div className="site-footer__bottom"><span>© 2024 H2T</span><span>Privacy · Terms</span></div></footer>
  </div>
}
