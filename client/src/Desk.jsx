import { Plus, Sparkles } from 'lucide-react'
import { price } from './api'

const pages = ['Consultation', 'Catalog', 'Replay', 'Evaluate', 'Governance']

export function Navigation({ page, setPage, locked, source, reset }) {
  return (
    <header className="gHeader">
      <nav className="gNav">
        <div className="gBrand">
          <img src="/caralays.svg" alt="" width="30" height="30" />
          <span>Caralays</span>
          <span className="gSourcePill">
            <i />
            {source}
          </span>
        </div>
        <div className="gTabs" role="tablist" aria-label="Primary navigation">
          {pages.map((title) => (
            <button
              key={title}
              role="tab"
              aria-selected={page === title}
              aria-current={page === title ? 'page' : undefined}
              disabled={locked}
              onClick={() => setPage(title)}
            >
              {title}
            </button>
          ))}
        </div>
        <button className="gNewBtn" disabled={locked} onClick={reset}>
          <Plus size={16} />
          New session
        </button>
      </nav>
    </header>
  )
}

export function Desk({ session, lib, locked, example }) {
  const budget = session.needs.budget
  return (
    <div className="gSubbar">
      <div className="gSubTitle">
        <h1>Store copilot</h1>
        <span className="gMeta">
          {lib.count} frames · Budget {budget ? price(budget) : 'unset'}
          {session.confirmed && budget ? ' (confirmed)' : ''}
        </span>
      </div>
      <div className="line">
        <button className="gTonalBtn" disabled={locked} onClick={example}>
          <Sparkles size={15} />
          Try a live case
        </button>
      </div>
    </div>
  )
}
