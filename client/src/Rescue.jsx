import { useState } from 'react'
import { ArrowDown, CheckCircle2, CircleAlert, Copy, RefreshCw, X } from 'lucide-react'
import { Glasses } from './Catalog'
import { price } from './api'

function ComparisonRow({ item, passed, etaLabel }) {
  const qty = item.stock ?? 0
  return (
    <article className={passed ? 'rscCard rscCardGood' : 'rscCard rscCardBad'}>
      <div className="rscCardTop">
        <span className={passed ? 'rscBadge rscBadgeGood' : 'rscBadge rscBadgeBad'}>
          {passed ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
          {passed ? 'Recommended' : 'Blocked'}
        </span>
        <span className="rscSku" title={item.id}>
          {item.id}
        </span>
      </div>

      <div className="rscBody">
        <div className="rscThumb">
          <Glasses frame={item} />
        </div>
        <div className="rscInfo">
          <h3 className="rscTitle" title={item.name}>
            {item.name}
          </h3>
          <div className="rscAttrs">
            {[item.color, item.shape, item.size].filter(Boolean).join(' · ') || 'Details unavailable'}
          </div>
        </div>
      </div>

      <div className="rscMetrics">
        <div className="rscMetric">
          <span className="rscMetricLabel">Price</span>
          <strong className="rscMetricValue">{price(item.price)}</strong>
        </div>
        <div className="rscMetric">
          <span className="rscMetricLabel">Stock</span>
          <strong className={qty > 0 ? 'rscMetricValue rscTextGood' : 'rscMetricValue rscTextBad'}>
            {qty > 0 ? qty + ' left' : 'Out'}
          </strong>
        </div>
        <div className="rscMetric">
          <span className="rscMetricLabel">Delivery</span>
          <strong className="rscMetricValue" title={etaLabel || undefined}>
            {item.days ? item.days + (item.days === 1 ? ' day' : ' days') : '—'}
          </strong>
        </div>
      </div>
    </article>
  )
}

export function Rescue({ decision, close, select, replace, locked }) {
  const [index, setIndex] = useState(0)
  const [copied, setCopied] = useState(false)
  const { product, alternatives, reasons, ms } = decision
  const best = alternatives[index] ?? alternatives[0]

  const scriptText = best
    ? `I can offer this ${best.product.color?.toLowerCase() || ''} frame at ${price(best.product.price)}. Our estimate is ${best.eta_label || (best.product.days === 1 ? 'tomorrow' : best.product.days + ' days')}. Would you like to try it?`.replace(
        /\s+/g,
        ' ',
      )
    : ''

  const deltaParts = []
  if (best) {
    if (best.difference > 0) deltaParts.push(price(best.difference) + ' less')
    else if (best.difference < 0) deltaParts.push(price(-best.difference) + ' more')
    else deltaParts.push('Same price')
    if (best.earlier > 0) {
      deltaParts.push(best.earlier + (best.earlier === 1 ? ' day earlier' : ' days earlier'))
    }
  }

  function copyScript() {
    if (!scriptText || !navigator.clipboard) return
    navigator.clipboard
      .writeText(scriptText)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      })
      .catch(() => {})
  }

  return (
    <section className="panel rscPanel" aria-label="Offer comparison">
      <div className="rscHeader">
        <div>
          <h2 className="rscHeading">Offer comparison</h2>
          {decision.proposed_eta_label && (
            <div className="rscSubtitle">
              Earliest delivery for proposed frame: <b>{decision.proposed_eta_label}</b>
            </div>
          )}
        </div>
        <button
          type="button"
          className="rscIconBtn"
          aria-label="Dismiss comparison"
          disabled={locked}
          onClick={close}
        >
          <X size={16} />
        </button>
      </div>

      {reasons.length > 0 && (
        <div className="rscReasons" aria-label="Policy issues">
          {reasons.map((reason) => (
            <span className="rscReasonChip" key={reason}>
              {reason}
            </span>
          ))}
        </div>
      )}

      <div className="rscStack">
        <ComparisonRow item={product} etaLabel={decision.proposed_eta_label} />

        {best ? (
          <>
            <div className="rscConnector" aria-hidden="true">
              <span className="rscDeltaPill">
                <ArrowDown size={13} />
                {deltaParts.join(' · ')}
              </span>
            </div>
            <ComparisonRow item={best.product} passed etaLabel={best.eta_label} />
          </>
        ) : (
          <div className="rscEmpty">
            No verified alternative matches all rules. Ask which preference the customer can relax.
          </div>
        )}
      </div>

      {best && (
        <>
          {best.same.length > 0 && (
            <div className="rscMetaLine">
              Matches {best.same.join(', ')} · List price (no discount applied)
            </div>
          )}

          <div className="rscScriptBox">
            <div className="rscScriptText">“{scriptText}”</div>
            <button
              type="button"
              className="rscCopyBtn"
              aria-label="Copy suggested response"
              onClick={copyScript}
            >
              <Copy size={13} />
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="rscActions">
            {alternatives.length > 1 && (
              <button
                type="button"
                className="rscBtnSecondary"
                disabled={locked}
                onClick={() => {
                  setCopied(false)
                  setIndex((index + 1) % alternatives.length)
                }}
              >
                Next ({index + 1}/{alternatives.length})
              </button>
            )}
            <button
              type="button"
              className="rscBtnPrimary"
              disabled={locked}
              onClick={() => replace(best.product)}
            >
              Use alternative
            </button>
          </div>
        </>
      )}

      <div className="rscFooter">
        <span className="rscFooterText">
          {decision.eligible_alternatives} alternatives · {ms} ms · Simulated stock
        </span>
        <button
          type="button"
          className="rscRecheckBtn"
          disabled={locked}
          onClick={() => select(product)}
        >
          <RefreshCw size={12} />
          Recheck
        </button>
      </div>
    </section>
  )
}
