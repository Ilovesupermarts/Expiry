import { Check, MapPin, PackageOpen, Utensils } from 'lucide-react'
import { formatZoneLabel, getCardDateMeta } from '../utils/dates'

export default function FoodCard({ item, onSelect, onPhotoClick, onMarkEaten, onToggleOpened }) {
  const dateMeta = getCardDateMeta(item.expiryDate)
  const hasPhoto = Boolean(item.photoUrl || item.stampPhotoUrl)

  function handleThumbClick(e) {
    if (!hasPhoto || !onPhotoClick) return
    e.stopPropagation()
    onPhotoClick(item)
  }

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
      <div className="card-photo-frame">
        <span className="card-photo-tape" aria-hidden="true" />
        <div
          className={`card-photo-wrap ${hasPhoto ? 'is-clickable' : ''}`}
          onClick={handleThumbClick}
          role={hasPhoto ? 'button' : undefined}
          tabIndex={hasPhoto ? 0 : undefined}
          aria-label={hasPhoto ? `View photos of ${item.name}` : undefined}
          onKeyDown={
            hasPhoto
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    onPhotoClick?.(item)
                  }
                }
              : undefined
          }
        >
          {item.photoUrl ? (
            <img src={item.photoUrl} alt={item.name} loading="lazy" />
          ) : (
            <div className="card-photo-fallback" aria-hidden="true">
              <Utensils size={24} />
            </div>
          )}
          {item.stampPhotoUrl && <span className="card-photo-dual-tag">2 photos</span>}
        </div>
      </div>

      <div className="card-body">
        <div className="card-info">
          <h3 className="card-name">{item.name}</h3>

          {item.description && <p className="card-note">{item.description}</p>}

          <div className="card-meta-row">
            <span className="card-location">
              <MapPin size={12} strokeWidth={2.4} />
              <span className="card-location-text">
                {formatZoneLabel(item.zone, item.customLocation)}
              </span>
            </span>
            {dateMeta.text && (
              <>
                <span className="card-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span className={`card-expiry-date ${dateMeta.urgent ? 'is-urgent' : ''}`}>
                  {dateMeta.text}
                </span>
              </>
            )}
          </div>

          {item.storageDetails && (
            <p className="card-storage-details">{item.storageDetails}</p>
          )}
        </div>

        <div className="card-quick-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="card-pill-btn eaten"
            onClick={() => onMarkEaten(item)}
          >
            <Check size={13} strokeWidth={2.5} />
            <span>Eaten</span>
          </button>
          <button
            type="button"
            className={`card-pill-btn opened ${item.opened ? 'is-opened' : ''}`}
            onClick={() => onToggleOpened(item)}
          >
            <PackageOpen size={13} strokeWidth={2.2} />
            <span>{item.opened ? 'Opened' : 'Open'}</span>
          </button>
        </div>
      </div>
    </article>
  )
}
