import { X } from 'lucide-react'
import { Glasses } from './Catalog'
import { price } from './api'

export function CompareDialog({ frames, close, select }) {
  return (
    <dialog
      className="compareModal"
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="spread">
        <h2>Compare shortlisted frames</h2>
        <button className="icon" aria-label="Close comparison" onClick={close}>
          <X />
        </button>
      </div>
      <p>Side-by-side comparison to help an undecided customer choose.</p>
      <div className="compareGrid">
        {frames.map((item) => (
          <div className="compareProduct" key={item.id}>
            <Glasses frame={item} />
            <h3>{item.name}</h3>
            <small>{item.id}</small>
            <div className="row spread">
              <small>Price</small>
              <b>{price(item.price)}</b>
            </div>
            <div className="row spread">
              <small>Color</small>
              <b>{item.color || '—'}</b>
            </div>
            <div className="row spread">
              <small>Shape</small>
              <b>{item.shape || '—'}</b>
            </div>
            <div className="row spread">
              <small>Size</small>
              <b>{item.size || '—'}</b>
            </div>
            <div className="row spread">
              <small>Stock</small>
              <b>{item.stock ? item.stock + ' in stock' : 'Sold out'}</b>
            </div>
            <div className="row spread">
              <small>Delivery</small>
              <b>{item.days ? item.days + (item.days === 1 ? ' day' : ' days') : '—'}</b>
            </div>
            <button className="primary full" onClick={() => select(item)}>
              Check offer
            </button>
          </div>
        ))}
      </div>
    </dialog>
  )
}
