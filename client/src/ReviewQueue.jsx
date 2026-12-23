import { useEffect, useState } from 'react'
import { api } from './api'
import { ClipboardCheck } from 'lucide-react'

const fallbackActions = [
  'Offer an eye test before proceeding',
  'Confirm whether a prescription is required',
  'Ask for the maximum frame price',
  'Confirm the customer’s frame size',
  'Ask which preference the customer can change',
  'Show the best available frame matches',
  'Block offer',
  'Manager review',
]

export function ReviewQueue({ lib }) {
  const [stats, setStats] = useState(null)
  const [current, setCurrent] = useState(null)
  const [splitFilter, setSplitFilter] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const actions = lib.approved_actions?.length ? lib.approved_actions : fallbackActions

  useEffect(() => {
    const query = splitFilter ? '?split=' + encodeURIComponent(splitFilter) : ''
    api('reviews' + query)
      .then(setStats)
      .catch((e) => setNotice(e.message))
  }, [splitFilter])

  async function load(id, existing = null) {
    setBusy(true)
    setNotice('')
    try {
      const data = await api('transcripts/' + id)
      setCurrent({ id, text: data.text, existing })
    } catch (e) {
      setNotice(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function save(e) {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const input = {
      color: String(formData.get('color') || ''),
      shape: String(formData.get('shape') || ''),
      size: String(formData.get('size') || ''),
      budget: Number(formData.get('budget')) || null,
      max_days: Number(formData.get('max_days')) || null,
      rx: formData.get('rx') || null,
      split: formData.get('split') || null,
      reviewer: String(formData.get('reviewer') || ''),
      evidence: String(formData.get('evidence') || ''),
      acceptable_actions: formData.getAll('acceptable_actions').map(String),
      disallowed_offers: String(formData.get('disallowed_offers') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    }
    setBusy(true)
    try {
      const result = await api('reviews/' + current.id, input)
      setStats(result)
      setSplitFilter('')
      setNotice('Saved locally. Aggregate scores and splits updated.')
      setCurrent(null)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusy(false)
    }
  }

  const next = lib.ids.find((id) => !stats?.results.some((r) => r.id === id))
  const existing = current?.existing || {}

  return (
    <section className="panel queue">
      <div className="spread">
        <h2>
          <ClipboardCheck />
          Practice review
        </h2>
        <div className="line">
          <select
            aria-label="Filter split"
            value={splitFilter}
            onChange={(e) => setSplitFilter(e.target.value)}
          >
            <option value="">All splits</option>
            <option value="dev">dev (60%)</option>
            <option value="val">val (20%)</option>
            <option value="final">final (20%)</option>
          </select>
          {stats && !current && next && (
            <button disabled={busy} onClick={() => load(next)}>
              Review next transcript
            </button>
          )}
        </div>
      </div>
      <p>
        Use only explicit customer requests. Leave uncertain fields blank. Keep <code>final</code>{' '}
        untouched during tuning. Labels stay in the local database.
      </p>
      {stats && (
        <div className="fields">
          <div>
            <b>
              {stats.count} / {lib.ids.length} reviewed · {stats.matched} exact matches
            </b>
            <small>
              Splits · dev {stats.by_split?.dev ?? 0} · val {stats.by_split?.val ?? 0} · final{' '}
              {stats.by_split?.final ?? 0}
            </small>
          </div>
          <div>
            <small>
              Next-action accuracy:{' '}
              <b>
                {stats.next_action_accuracy?.correct ?? 0} /{' '}
                {stats.next_action_accuracy?.total ?? 0}
              </b>
            </small>
            <small>
              Missed invalid:{' '}
              <b>
                {stats.missed_invalid_actions?.missed ?? 0} /{' '}
                {stats.missed_invalid_actions?.total ?? 0}
              </b>{' '}
              · False blocks:{' '}
              <b>
                {stats.false_blocks?.blocked ?? 0} / {stats.false_blocks?.total ?? 0}
              </b>
            </small>
          </div>
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
      {current && (
        <form key={current.id} onSubmit={save}>
          <h3>Transcript {current.id}</h3>
          <div className="bubble">{current.text}</div>
          <div className="fields">
            {Object.entries(lib.options).map(([k, values]) => (
              <label key={k}>
                Expected {k}
                <select name={k} defaultValue={existing[k] || ''}>
                  <option value="">Unspecified</option>
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Frame budget (₹)
              <input
                type="number"
                min="1"
                max="1000000"
                name="budget"
                defaultValue={existing.budget ?? ''}
              />
            </label>
            <label>
              Maximum days
              <input
                type="number"
                min="1"
                max="30"
                name="max_days"
                defaultValue={existing.max_days ?? ''}
              />
            </label>
            <label>
              Prescription status
              <select name="rx" defaultValue={existing.rx || ''}>
                <option value="">Unspecified</option>
                <option value="Unknown">Unknown</option>
                <option value="Verified">Verified</option>
                <option value="Missing">Missing</option>
                <option value="Not required">Not required</option>
              </select>
            </label>
            <label>
              Split
              <select name="split" defaultValue={existing.split || ''}>
                <option value="">Auto (60/20/20)</option>
                <option value="dev">dev</option>
                <option value="val">val</option>
                <option value="final">final</option>
              </select>
            </label>
            <label>
              Reviewer
              <input
                type="text"
                name="reviewer"
                maxLength="80"
                placeholder="Optional reviewer name"
                defaultValue={existing.reviewer || ''}
              />
            </label>
            <label>
              Disallowed offer SKUs (comma-separated)
              <input
                type="text"
                name="disallowed_offers"
                placeholder="e.g. CL-101, CL-105"
                defaultValue={(existing.disallowed_offers || []).join(', ')}
              />
            </label>
          </div>
          <label>
            Supporting evidence phrase
            <input
              type="text"
              name="evidence"
              maxLength="500"
              placeholder="Short exact quote supporting the label"
              defaultValue={existing.evidence || ''}
            />
          </label>
          <fieldset className="panel">
            <legend>Acceptable next actions</legend>
            <div className="fields">
              {actions.map((action) => (
                <label className="line" key={action}>
                  <input
                    type="checkbox"
                    name="acceptable_actions"
                    value={action}
                    defaultChecked={(existing.acceptable_actions || []).includes(action)}
                  />
                  <small>{action}</small>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="line">
            <button disabled={busy} className="primary">
              Save review
            </button>
            <button type="button" disabled={busy} onClick={() => setCurrent(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {stats?.results.map((r) => (
        <div key={r.id} className="row spread">
          <span>
            Transcript {r.id} · <b>{r.split}</b> ·{' '}
            {r.differences.length ? 'Check ' + r.differences.join(', ') : 'Exact match'}
            {r.next_action_ok === false && ' · Action mismatch'}
            {r.disallowed_missed > 0 && ' · Missed invalid offer'}
            {r.false_block && ' · False block'}
          </span>
          <button disabled={busy || Boolean(current)} onClick={() => load(r.id, r.label)}>
            Review again
          </button>
        </div>
      ))}
    </section>
  )
}
