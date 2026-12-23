import { useEffect, useState } from 'react'
import { api } from './api'
import { ClipboardCheck } from 'lucide-react'

export function ReviewQueue({ lib }) {
  const [stats, setStats] = useState(null)
  const [current, setCurrent] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    api('reviews')
      .then(setStats)
      .catch((e) => setNotice(e.message))
  }, [])
  async function load(id) {
    setBusy(true)
    setNotice('')
    try {
      const data = await api('transcripts/' + id)
      setCurrent({ id, text: data.text })
    } catch (e) {
      setNotice(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function save(e) {
    e.preventDefault()
    const input = Object.fromEntries(new FormData(e.currentTarget))
    for (const k of ['budget', 'max_days']) input[k] = Number(input[k]) || null
    setBusy(true)
    try {
      const result = await api('reviews/' + current.id, input)
      setStats(result)
      setNotice('Saved locally. The score includes this review.')
      setCurrent(null)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusy(false)
    }
  }
  const next = lib.ids.find((id) => !stats?.results.some((r) => r.id === id))
  return (
    <section className="panel queue">
      <div className="spread">
        <h2>
          <ClipboardCheck />
          Practice review
        </h2>
        {stats && !current && next && (
          <button disabled={busy} onClick={() => load(next)}>
            Review next transcript
          </button>
        )}
      </div>
      <p>
        Use only details the customer clearly requested. Leave uncertain fields blank. Five fields are
        compared with rule predictions. Labels stay in the local database.
      </p>
      {stats && (
        <b>
          {stats.count} of {lib.ids.length} reviewed · {stats.matched} exact matches
        </b>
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
                <select name={k}>
                  <option value="">Unspecified</option>
                  {values.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Frame budget (₹)
              <input type="number" min="1" max="1000000" name="budget" />
            </label>
            <label>
              Maximum days
              <input type="number" min="1" max="30" name="max_days" />
            </label>
          </div>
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
            Transcript {r.id} ·{' '}
            {r.differences.length ? 'Check ' + r.differences.join(', ') : 'Exact match'}
          </span>
          <button disabled={busy || Boolean(current)} onClick={() => load(r.id)}>
            Review again
          </button>
        </div>
      ))}
    </section>
  )
}
