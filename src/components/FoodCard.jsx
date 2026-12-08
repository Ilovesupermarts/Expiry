import { Check, MapPin, PackageOpen, Utensils } from 'lucide-react'
import { formatZoneLabel, getStampInfo } from '../utils/dates'

export default function FoodCard({ item, onSelect, onMarkEaten, onToggleOpened }) {
  const stamp = getStampInfo(item.expiryDate)

  return (
    <article
      className="food-card"
      onClick={() => onSelect(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(item)
        }
      }}
    >
      <div className="card-photo-wrap">
        {item.photoUrl ? (
          <img src={item.photoUrl} alt={item.name} loading="lazy" />
        ) : (
          <div className="card-photo-fallback" aria-hidden="true">
            <Utensils size={28} />
          </div>
        )}
        {item.stampPhotoUrl && <span className="card-photo-dual-tag">2 photos</span>}
      </div>

      <div className="card-body">
        <div className="stamp-row">
          <span className={`expiry-stamp tier-${stamp.tier}`}>{stamp.label}</span>
          {item.opened && <span className="opened-dot-tag">Opened</span>}
        </div>

        <h2 className="card-name">{item.name}</h2>

        {item.description && <p className="card-note">{item.description}</p>}

        <div className="card-location">
          <MapPin size={14} strokeWidth={2.4} />
          <span>{formatZoneLabel(item.zone)}</span>
        </div>

        <div className="card-quick-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="card-pill-btn eaten"
            onClick={() => onMarkEaten(item)}
          >
            <Check size={14} strokeWidth={2.5} />
            <span>Eaten</span>
          </button>
          <button
            type="button"
            className={`card-pill-btn opened ${item.opened ? 'is-opened' : ''}`}
            onClick={() => onToggleOpened(item)}
          >
            <PackageOpen size={14} strokeWidth={2.2} />
            <span>{item.opened ? 'Opened' : 'Open'}</span>
          </button>
        </div>
      </div>
    </article>
  )
}
