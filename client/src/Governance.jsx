import { useState } from 'react'
import { CheckCircle2, ClipboardList, KeyRound, PackageCheck, ShieldAlert, Trash2 } from 'lucide-react'
import { price } from './api'

async function authedFetch(path, token, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (token.trim()) headers.Authorization = 'Bearer ' + token.trim()
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/' + path, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : 'Request failed (' + response.status + ').')
  }
  return data
}

export function Governance({ session, prefillOffer }) {
  const [token, setToken] = useState('')
  const [sku, setSku] = useState(prefillOffer?.product?.id || '')
  const [storeId, setStoreId] = useState('default')
  const [discount, setDiscount] = useState(prefillOffer?.discount ?? 15)
  const [reason, setReason] = useState('')
  const [approvals, setApprovals] = useState([])
  const [stockInfo, setStockInfo] = useState(null)
  const [stockQty, setStockQty] = useState(2)
  const [stockDays, setStockDays] = useState(2)
  const [auditLogs, setAuditLogs] = useState([])
  const [retentionDays, setRetentionDays] = useState(30)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(task, okMessage = '') {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await task()
      if (okMessage) setNotice(okMessage)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  function loadApprovals() {
    run(async () => {
      const data = await authedFetch('approvals', token)
      setApprovals(data.approvals || [])
    })
  }

  function requestApproval(e) {
    e.preventDefault()
    run(async () => {
      const created = await authedFetch('approvals', token, {
        method: 'POST',
        body: {
          product_id: sku.trim(),
          discount: Number(discount) || 0,
          store_id: storeId.trim() || 'default',
          needs: session.needs,
          reason,
        },
      })
      setApprovals((list) => [created, ...list])
      setReason('')
    }, 'Approval request created. A different manager must approve it.')
  }

  function decide(approvalId, decision) {
    run(async () => {
      const updated = await authedFetch('approvals/' + encodeURIComponent(approvalId) + '/decide', token, {
        method: 'POST',
        body: { decision, note: 'Reviewed in Governance panel' },
      })
      setApprovals((list) => list.map((a) => (a.approval_id === approvalId ? updated : a)))
    }, 'Decision recorded: ' + decision + '.')
  }

  function verify(record) {
    run(async () => {
      const result = await authedFetch('approvals/' + encodeURIComponent(record.approval_id) + '/verify', token, {
        method: 'POST',
        body: {
          product_id: sku.trim() || record.product_id,
          discount: Number(discount) || 0,
          store_id: storeId.trim() || record.store_id,
          needs: session.needs,
        },
      })
      if (result.valid) {
        setNotice('Approval is still valid for the current frame, discount, needs, and policy.')
      } else {
        setError(result.reason || 'Approval invalidated.')
      }
    })
  }

  function checkStock() {
    if (!sku.trim()) return
    run(async () => {
      const data = await authedFetch(
        'stock/' + encodeURIComponent(sku.trim()) + '?store_id=' + encodeURIComponent(storeId.trim() || 'default'),
        token,
      )
      setStockInfo(data)
    })
  }

  function saveStock(e) {
    e.preventDefault()
    if (!sku.trim()) return
    run(async () => {
      const data = await authedFetch('stock/' + encodeURIComponent(sku.trim()), token, {
        method: 'PUT',
        body: {
          store_id: storeId.trim() || 'default',
          available_qty: Number(stockQty),
          eta_days: Number(stockDays),
          source: 'feed',
        },
      })
      setStockInfo(data)
    }, 'Stock record refreshed.')
  }

  function loadAudit() {
    run(async () => {
      const data = await authedFetch('audit?limit=50', token)
      setAuditLogs(data.events || [])
    })
  }

  function purge() {
    run(async () => {
      const data = await authedFetch('privacy/purge', token, {
        method: 'POST',
        body: { retention_days: Number(retentionDays) },
      })
      setNotice(
        'Purged ' + data.replay_deleted + ' replay events and ' + data.audit_deleted + ' audit entries.',
      )
    })
  }

  return (
    <>
      <div className="spread heading">
        <div>
          <h1>Governance</h1>
          <small>Approvals, stock freshness, access logs, and retention controls.</small>
        </div>
      </div>

      {error && (
        <div role="alert" className="warning">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="good">
          {notice}
        </div>
      )}

      <section className="panel">
        <div className="spread">
          <h2>
            <KeyRound />
            Role token (in-memory only)
          </h2>
          {token && (
            <button type="button" onClick={() => setToken('')}>
              Clear token
            </button>
          )}
        </div>
        <small>
          Configure <code>CARALAYS_TOKENS_JSON</code> or role token env vars on the server. Tokens stay
          in this tab&apos;s memory and are never saved to localStorage.
        </small>
        <div className="fields">
          <label>
            Bearer token
            <input
              type="password"
              autoComplete="off"
              placeholder="Associate, manager, or reviewer token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
          <label>
            Store ID
            <input value={storeId} onChange={(e) => setStoreId(e.target.value)} placeholder="default" />
          </label>
        </div>
      </section>

      <div className="grid">
        <section className="panel">
          <div className="spread">
            <h2>
              <CheckCircle2 />
              Manager approvals
            </h2>
            <button type="button" disabled={busy} onClick={loadApprovals}>
              Refresh list
            </button>
          </div>
          <small>
            Requests bind to the frame, server catalog price, discount, current customer needs, and
            policy version. Requesters cannot approve their own requests.
          </small>
          <form onSubmit={requestApproval}>
            <div className="fields">
              <label>
                Frame SKU
                <input
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. CL-101"
                />
              </label>
              <label>
                Discount (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </label>
              <label>
                Reason
                <input
                  maxLength="300"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional justification"
                />
              </label>
            </div>
            <button className="primary" disabled={busy || !sku.trim()}>
              Request approval
            </button>
          </form>
          {approvals.map((a) => (
            <div className="row" key={a.approval_id}>
              <div className="spread">
                <b>
                  {a.product_id} · {a.discount}% · {a.status}
                </b>
                <small>
                  {a.price != null ? price(a.price) : '—'} · {a.policy_version}
                </small>
              </div>
              <small>
                Requested by {a.requested_by}
                {a.decided_by ? ' · Decided by ' + a.decided_by : ''}
              </small>
              <div className="line">
                {a.status === 'pending' && (
                  <>
                    <button disabled={busy} onClick={() => decide(a.approval_id, 'approved')}>
                      Approve
                    </button>
                    <button disabled={busy} onClick={() => decide(a.approval_id, 'rejected')}>
                      Reject
                    </button>
                  </>
                )}
                <button disabled={busy} onClick={() => verify(a)}>
                  Verify against current offer
                </button>
              </div>
            </div>
          ))}
        </section>

        <section className="panel">
          <div className="spread">
            <h2>
              <PackageCheck />
              Stock freshness
            </h2>
            <button type="button" disabled={busy || !sku.trim()} onClick={checkStock}>
              Check SKU
            </button>
          </div>
          <small>Rechecked on every offer. Zero, missing, or stale stock blocks confirmation.</small>
          <form onSubmit={saveStock}>
            <div className="fields">
              <label>
                Frame SKU
                <input
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. CL-101"
                />
              </label>
              <label>
                Available qty
                <input
                  type="number"
                  min="0"
                  max="100000"
                  value={stockQty}
                  onChange={(e) => setStockQty(e.target.value)}
                />
              </label>
              <label>
                ETA (days)
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={stockDays}
                  onChange={(e) => setStockDays(e.target.value)}
                />
              </label>
            </div>
            <button disabled={busy || !sku.trim()}>Update stock (manager)</button>
          </form>
          {stockInfo && (
            <div className={stockInfo.stale || !stockInfo.available_qty ? 'warning' : 'good'}>
              <b>
                {stockInfo.sku} · {stockInfo.available_qty ?? '—'} in stock ·{' '}
                {stockInfo.eta_days ?? '—'} day ETA
              </b>
              <small>
                Source: {stockInfo.source} · {stockInfo.stale ? 'Stale' : 'Fresh'} · Refreshed{' '}
                {stockInfo.refreshed_at}
              </small>
            </div>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="spread">
          <h2>
            <ClipboardList />
            Audit log &amp; retention
          </h2>
          <div className="line">
            <button type="button" disabled={busy} onClick={loadAudit}>
              Load audit log
            </button>
          </div>
        </div>
        <small>
          Metadata only (no raw audio or transcript text). Requires a manager or reviewer token.
        </small>
        <div className="line">
          <label className="line">
            <small>Retention (days)</small>
            <input
              type="number"
              min="0"
              max="3650"
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
            />
          </label>
          <button type="button" disabled={busy} onClick={purge}>
            <Trash2 size={15} />
            Purge expired (manager)
          </button>
        </div>
        {!auditLogs.length && (
          <div className="empty">
            <ShieldAlert size={15} /> Load logs with a manager or reviewer token.
          </div>
        )}
        {auditLogs.map((ev) => (
          <div className="spread row" key={ev.id}>
            <span>
              <b>{ev.event_type}</b> · {ev.resource} · {ev.status}
            </span>
            <small>
              {ev.actor} ({ev.role}) · {ev.created_at}
            </small>
          </div>
        ))}
      </section>
    </>
  )
}
