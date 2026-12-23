import { useState } from 'react'
import { ArrowRight, Search, ShieldCheck, X } from 'lucide-react'
import { api, price } from './api'

export function Glasses({ frame }) {
  const ink =
    {
      Brown: '#754333',
      Transparent: '#969eb4',
      Blue: '#314b8a',
      Gold: '#b08b4b',
      Silver: '#73778a',
      Red: '#a13240',
    }[frame.color] || '#202237'
  const radius = { Round: 34, Rectangle: 10, Square: 14, Aviator: 25 }[frame.shape] || 17
  const height = frame.shape === 'Rectangle' ? 40 : 55
  const description = [
    frame.color || 'Uncolored',
    frame.shape || 'unspecified shape',
    'eyewear frame illustration',
    frame.size ? 'in ' + frame.size + ' fit' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <svg className="glasses" viewBox="0 0 220 100" role="img" aria-label={description}>
      <g stroke={ink} fill="none" strokeLinecap="round">
        <path d="M16 35L157 17q15-3 22 9M204 35L63 17Q48 14 41 26" strokeWidth="4" opacity=".65" />
        <path d="M94 40Q110 32 126 40M10 34H21M199 34H210" strokeWidth="7" />
        {[18, 124].map((x) => (
          <g key={x}>
            <rect
              x={x}
              y="26"
              width="78"
              height={height}
              rx={radius}
              fill="#fcfdff"
              fillOpacity=".7"
              strokeWidth="5"
            />
            <path d={'M' + (x + 16) + ' 46l8-9m0 12l10-12'} stroke="white" strokeWidth="3" />
          </g>
        ))}
      </g>
    </svg>
  )
}

export function Frame({ item, select }) {
  return (
    <button className="frame" onClick={() => select(item)}>
      <div className="art">
        <Glasses frame={item} />
        <span className={item.stock ? 'stock' : 'out'}>
          {item.stock ? item.stock + ' in stock' : 'Sold out'}
        </span>
      </div>
      <div className="frameInfo">
        <strong>{item.name}</strong>
        <small>
          {item.color || 'No color'} · {item.size || 'Size unknown'} · {item.id}
        </small>
        <div className="spread">
          <b>{price(item.price)}</b>
          <ArrowRight size={17} />
        </div>
      </div>
    </button>
  )
}

export function Catalog({ frames, select }) {
  const [term, setTerm] = useState('')
  const [limit, setLimit] = useState(12)
  const filtered = frames.filter((p) => {
    const words = [p.id, p.name, p.color, p.shape, p.size].join(' ').toLowerCase()
    return term
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((t) => words.includes(t))
  })
  return (
    <>
      <div className="spread heading">
        <h1>Frame catalog</h1>
        <span>{filtered.length} frames</span>
      </div>
      <div className="search">
        <Search size={18} />
        <input
          aria-label="Find a frame"
          placeholder="Search by color, shape, size or ID"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value)
            setLimit(12)
          }}
        />
      </div>
      <p>Illustrative shapes · Simulated inventory and delivery · Select any frame to check an offer.</p>
      <div className="frames">
        {filtered.slice(0, limit).map((item) => (
          <Frame key={item.id} item={item} select={select} />
        ))}
      </div>
      {filtered.length === 0 && <p>No matching frames. Try fewer filters.</p>}
      {filtered.length > limit && (
        <button className="more" onClick={() => setLimit(limit + 12)}>
          Show more
        </button>
      )}
    </>
  )
}

export function Offer({ item, needs, close, record, compare, requestApproval }) {
  const [discount, setDiscount] = useState(0)
  const [answer, setAnswer] = useState(null)
  const [checking, setChecking] = useState(false)
  async function check(e) {
    e.preventDefault()
    setChecking(true)
    try {
      const result = await api('offer', { needs, product_id: item.id, discount })
      setAnswer(result)
      record(result, discount)
    } catch (err) {
      setAnswer({ status: 'Unavailable', reasons: [err.message] })
    } finally {
      setChecking(false)
    }
  }
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onCancel={(e) => {
        e.preventDefault()
        if (!checking) close()
      }}
    >
      <div className="spread">
        <h2>Check an offer</h2>
        <button disabled={checking} className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <Glasses frame={item} />
      <h3>
        {item.name} · {price(item.price)}
      </h3>
      <p>
        {item.size || 'Unknown size'} · {item.color} · {item.stock} in stock · {item.days} day delivery
      </p>
      <form onSubmit={check}>
        <label>
          Requested discount (%)
          <input
            disabled={checking}
            type="number"
            required
            min="0"
            max="100"
            value={discount}
            onChange={(e) => {
              setDiscount(e.target.value)
              setAnswer(null)
            }}
          />
        </label>
        <p>
          List price must fit the budget. Discounts over 10% require manager review. No order will be
          placed.
        </p>
        <button disabled={checking} className="primary">
          <ShieldCheck size={17} />
          Check against current preferences
        </button>
      </form>
      {answer && (
        <div role="status" className={answer.status === 'Eligible' ? 'good' : 'warning'}>
          <strong>{answer.status}</strong>
          {answer.reasons.map((r) => (
            <div key={r}>{r}</div>
          ))}
          {answer.stock_check && (
            <small>
              Stock source: {answer.stock_check.source} ·{' '}
              {answer.stock_check.stale ? 'Stale' : 'Fresh'}
            </small>
          )}
          {answer.status === 'Manager review' && (
            <>
              <small>
                Requires a separate manager approval bound to this frame, price, discount, and policy
                version ({answer.policy_version || 'policy-v2'}).
              </small>
              {requestApproval && (
                <button
                  type="button"
                  className="full"
                  onClick={() => requestApproval(item, Number(discount) || 0)}
                >
                  Open Governance to request approval
                </button>
              )}
            </>
          )}
        </div>
      )}
      {answer?.status === 'Blocked' && (
        <button className="primary full" onClick={() => compare(answer)}>
          Compare alternatives
        </button>
      )}
    </dialog>
  )
}
