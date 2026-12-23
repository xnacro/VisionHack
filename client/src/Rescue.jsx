import { useState } from 'react'
import { ArrowRight, Check, CircleAlert, X } from 'lucide-react'
import { Glasses } from './Catalog'
import { price } from './api'

function Product({ item, passed }) {
  return (
    <div className={'compareProduct ' + (passed ? 'preferred' : 'rejected')}>
      <div className="line">
        {passed ? <Check size={16} /> : <CircleAlert size={16} />}
        {passed ? 'Available alternative' : 'Proposed frame'} · {item.id}
      </div>
      <Glasses frame={item} />
      <h3>{item.name}</h3>
      <small>
        {item.color} · {item.shape} · {item.size}
      </small>
      <div className="facts">
        <b>{price(item.price)}</b>
        <b>{item.stock} in stock</b>
        <b>
          {item.days} {item.days === 1 ? 'day' : 'days'}
        </b>
      </div>
    </div>
  )
}

export function Rescue({ decision, close, select, replace, locked }) {
  const [index, setIndex] = useState(0)
  const { product, alternatives, reasons, ms } = decision
  const best = alternatives[index] ?? alternatives[0]
  return (
    <section className="panel rescue">
      <div className="spread">
        <h2>Offer comparison</h2>
        <button className="icon" aria-label="Dismiss comparison" disabled={locked} onClick={close}>
          <X size={18} />
        </button>
      </div>
      <div className="reason">
        {reasons.map((reason) => (
          <span key={reason}>{reason}</span>
        ))}
      </div>
      <div className="duo">
        <Product item={product} />
        <ArrowRight />
        {best ? (
          <Product item={best.product} passed />
        ) : (
          <div className="empty">
            No verified alternative. Check the missing details or ask which preference can change.
          </div>
        )}
      </div>
      {decision.proposed_eta_label && (
        <small>
          Proposed frame earliest delivery estimate: <b>{decision.proposed_eta_label}</b>
        </small>
      )}
      {best && (
        <>
          <div className="spread promise">
            <div>
              <b>
                {best.difference > 0
                  ? price(best.difference) + ' less'
                  : best.difference < 0
                    ? price(-best.difference) + ' more'
                    : 'Same price'}
                {best.earlier > 0 &&
                  ' · ' + best.earlier + ' day' + (best.earlier === 1 ? '' : 's') + ' earlier'}
              </b>
              <p>
                {best.same.length ? 'Same ' + best.same.join(', ') + '. ' : ''}List price, with no
                discount applied.
              </p>
            </div>
            <div className="line">
              {alternatives.length > 1 && (
                <button disabled={locked} onClick={() => setIndex((index + 1) % alternatives.length)}>
                  Next option
                </button>
              )}
              <button disabled={locked} className="primary" onClick={() => replace(best.product)}>
                Use alternative
              </button>
            </div>
          </div>
          <div className="speechline">
            “I can offer this {best.product.color?.toLowerCase()} frame at {price(best.product.price)}.
            Our estimate is{' '}
            {best.eta_label
              ? best.eta_label
              : best.product.days === 1
                ? 'tomorrow'
                : best.product.days + ' days'}
            . Would you like to try it?”
          </div>
        </>
      )}
      <div className="spread">
        <small>
          {decision.eligible_alternatives} eligible alternatives · {ms} ms · Simulated stock and delivery
        </small>
        <button disabled={locked} className="icon" onClick={() => select(product)}>
          Recheck offer
        </button>
      </div>
    </section>
  )
}
