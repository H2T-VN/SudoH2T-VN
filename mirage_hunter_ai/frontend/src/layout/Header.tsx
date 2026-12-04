import { useLocation } from 'react-router-dom'

const pageTitles: Record<string, string> = {
  '/': "Overview",
  '/experiments/new': "Create experiment",
  '/models': 'Model',
  '/results': "Results",
  '/minimization': 'Minimization',
}

export function Header() {
  const { pathname } = useLocation()
  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">H2T-MIRAGEHUNTER</p>
        <h1>{pageTitles[pathname] ?? 'MirageHunter'}</h1>
      </div>
      <div className="topbar__meta">
        <span className="environment-pill">Development scaffold</span>
      </div>
    </header>
  )
}
