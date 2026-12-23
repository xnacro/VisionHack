import { ArrowUpRight, Plus, Sparkles } from 'lucide-react'
import { price } from './api'

const pages = ['Consultation', 'Catalog', 'Replay', 'Evaluate', 'Governance']

export function Navigation({ page, setPage, locked, source, reset }) {
  return (
    <header>
      <nav>
        <div className="brand">
          <img src="/caralays.svg" alt="" width="40" height="40" />
          <div>
            Caralays
            <small>
              <i />
              {source}
            </small>
          </div>
        </div>
        <div className="tabs">
          {pages.map((title) => (
            <button
              key={title}
              aria-current={page === title ? 'page' : undefined}
              disabled={locked}
              onClick={() => setPage(title)}
            >
              <span className="folder" aria-hidden="true" />
              {title}
            </button>
          ))}
        </div>
        <button className="new" disabled={locked} onClick={reset}>
          <Plus size={17} />
          New consultation
        </button>
      </nav>
    </header>
  )
}

export function Desk({ session, lib, viewCatalog, locked, example }) {
  const budget = session.needs.budget
  return (
    <div className="desk">
      <button className="photo" disabled={locked} onClick={viewCatalog}>
        <img src="/shades.svg" alt="" />
        <span>
          {lib.count} frames <ArrowUpRight size={14} />
        </span>
      </button>
      <div className="title">
        <h1>
          Store <mark>Copilot</mark>
          <Sparkles aria-hidden="true" />
        </h1>
        <button className="trial" disabled={locked} onClick={example}>
          Try a live case <ArrowUpRight size={15} />
        </button>
      </div>
      <button
        className="memo"
        disabled={locked}
        onClick={() => document.getElementById('frame-limit')?.focus()}
      >
        <span>Frame budget</span>
        <strong>{budget ? price(budget) : 'Ask first'}</strong>
        <small>{session.confirmed && budget ? 'Confirmed' : 'Pending review'}</small>
      </button>
    </div>
  )
}
