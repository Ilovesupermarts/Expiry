import { useState } from 'react'
import {
  CalendarPlus,
  Check,
  Cloud,
  Crop,
  Download,
  Edit3,
  ExternalLink,
  Loader2,
  MapPin,
  PackageOpen,
  RotateCcw,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { cropPhotoToStudioCard, removePhotoBackground } from '../services/backgroundRemoval'
import {
  addDaysFromToday,
  buildGoogleCalendarUrl,
  downloadIcsReminder,
  formatReadableDate,
  formatZoneLabel,
  getStampInfo,
} from '../utils/dates'
import PackagingCropModal from './PackagingCropModal'

export default function DetailModal({
  item,
  settings,
  onClose,
  onEdit,
  onMarkEaten,
  onMarkDiscarded,
  onToggleOpened,
  onShortenExpiry,
  onUpdatePhoto,
  onDelete,
}) {
  const [photoTab, setPhotoTab] = useState('front')
  const [cleaningBg, setCleaningBg] = useState(false)
  const [bgProgress, setBgProgress] = useState('')
  const [bgError, setBgError] = useState('')
  const [cropOpen, setCropOpen] = useState(false)
  const [previousPhoto, setPreviousPhoto] = useState(item.originalPhotoUrl || '')

  const stamp = getStampInfo(item.expiryDate)
  const hasBothPhotos = Boolean(item.photoUrl && item.stampPhotoUrl)
  const activePhoto = photoTab === 'stamp' && item.stampPhotoUrl ? item.stampPhotoUrl : item.photoUrl

  const suggestedOpenedDate = addDaysFromToday(item.openedDays || 5)

  async function handleCleanExistingBg(manualBox = null) {
    if (!item.photoUrl || cleaningBg) return
    setCropOpen(false)
    setCleaningBg(true)
    setBgError('')
    setBgProgress('Preparing extraction…')
    try {
      const backup = previousPhoto || item.photoUrl
      const cleaned = await removePhotoBackground(backup, {
        settings,
        manualBox,
        onProgress: (msg) => setBgProgress(msg),
      })
      setPreviousPhoto(backup)
      await onUpdatePhoto(item, cleaned, backup)
    } catch (err) {
      setBgError(err.message || 'Could not extract packaging on this device.')
    } finally {
      setCleaningBg(false)
      setBgProgress('')
    }
  }

  async function handleCropOnly(manualBox) {
    const backup = previousPhoto || item.photoUrl
    if (!backup || cleaningBg) return
    setCropOpen(false)
    setCleaningBg(true)
    setBgError('')
    setBgProgress('Cropping packaging…')
    try {
      const cropped = await cropPhotoToStudioCard(backup, manualBox, 720)
      setPreviousPhoto(backup)
      await onUpdatePhoto(item, cropped, backup)
    } catch (err) {
      setBgError(err.message || 'Could not crop that photo.')
    } finally {
      setCleaningBg(false)
      setBgProgress('')
    }
  }

  async function handleUndoBg() {
    if (!previousPhoto) return
    const restore = previousPhoto
    setPreviousPhoto('')
    await onUpdatePhoto(item, restore, '')
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet-handle-bar" />
        <div className="sheet-header">
          <h2>{item.name}</h2>
          <button type="button" className="sheet-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="sheet-scroll">
          {activePhoto && (
            <div className="detail-photo-stage">
              <img src={activePhoto} alt={item.name} />
              {hasBothPhotos && (
                <div className="photo-toggle-pills">
                  <button
                    type="button"
                    className={photoTab === 'front' ? 'active' : ''}
                    onClick={() => setPhotoTab('front')}
                  >
                    Product
                  </button>
                  <button
                    type="button"
                    className={photoTab === 'stamp' ? 'active' : ''}
                    onClick={() => setPhotoTab('stamp')}
                  >
                    Expiry Stamp
                  </button>
                </div>
              )}
            </div>
          )}

          {item.photoUrl && photoTab === 'front' && (
            <div className="bg-clean-row">
              <button
                type="button"
                className="btn-clean-bg"
                onClick={() => handleCleanExistingBg()}
                disabled={cleaningBg}
              >
                {cleaningBg ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>{bgProgress || 'Extracting packaging…'}</span>
                  </>
                ) : (
                  <>
                    <Wand2 size={15} />
                    <span>{previousPhoto ? 'Re-extract' : 'Extract Packaging'}</span>
                  </>
                )}
              </button>
              {!cleaningBg && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setCropOpen(true)}
                  title="Frame packaging manually"
                >
                  <Crop size={14} />
                  <span>Crop</span>
                </button>
              )}
              {previousPhoto && !cleaningBg && (
                <button type="button" className="btn-secondary" onClick={handleUndoBg}>
                  <RotateCcw size={14} />
                  <span>Undo</span>
                </button>
              )}
            </div>
          )}

          {bgError && (
            <div className="ai-banner error">
              <span>{bgError}</span>
            </div>
          )}

          <div className="form-section-card">
            <div className="stamp-row">
              <span className={`expiry-stamp tier-${stamp.tier}`}>{stamp.label}</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-soft)', fontWeight: 600 }}>
                {item.dateType || 'Expiry'}: {formatReadableDate(item.expiryDate)}
              </span>
            </div>

            {item.description && (
              <p className="card-note" style={{ WebkitLineClamp: 'unset' }}>
                {item.description}
              </p>
            )}

            <div className="card-location">
              <MapPin size={15} />
              <span>{formatZoneLabel(item.zone)}</span>
              {item.opened && (
                <span className="opened-dot-tag" style={{ marginLeft: 'auto' }}>
                  Opened
                </span>
              )}
            </div>

            {item.drivePhotoUrl && (
              <a
                href={item.drivePhotoUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary"
                style={{ textDecoration: 'none' }}
              >
                <Cloud size={15} />
                <span>View Photo on Google Drive</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>

          {item.opened && stamp.days > (item.openedDays || 5) && (
            <div className="opened-prompt">
              <span>
                Since this item is <strong>opened</strong>, it usually stays freshest for about{' '}
                <strong>{item.openedDays || 5} days</strong>.
              </span>
              <div className="opened-prompt-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onShortenExpiry(item, suggestedOpenedDate)}
                >
                  Update expiry to {formatReadableDate(suggestedOpenedDate)}
                </button>
              </div>
            </div>
          )}

          {/* Calendar Reminder Buttons */}
          <div className="field-row-2">
            <a
              href={buildGoogleCalendarUrl(item)}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary"
              style={{ textDecoration: 'none' }}
            >
              <CalendarPlus size={15} />
              <span>Google Cal</span>
            </a>
            <button type="button" className="btn-secondary" onClick={() => downloadIcsReminder(item)}>
              <Download size={15} />
              <span>Phone Alert (.ics)</span>
            </button>
          </div>

          {/* Primary Lifecycle Actions */}
          <div className="field-row-2">
            <button
              type="button"
              className="btn-ai-scan"
              onClick={() => {
                onMarkEaten(item)
                onClose()
              }}
            >
              <Check size={16} />
              <span>Mark Eaten</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onToggleOpened(item)}
            >
              <PackageOpen size={16} />
              <span>{item.opened ? 'Mark Unopened' : 'Mark Opened'}</span>
            </button>
          </div>

          <div className="field-row-2">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                onClose()
                onEdit(item)
              }}
            >
              <Edit3 size={15} />
              <span>Edit Card</span>
            </button>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                onMarkDiscarded(item)
                onClose()
              }}
            >
              <Trash2 size={15} />
              <span>Tossed / Spoiled</span>
            </button>
          </div>

          <button
            type="button"
            style={{
              fontSize: '0.8rem',
              color: 'var(--ink-muted)',
              padding: '6px',
              textDecoration: 'underline',
            }}
            onClick={() => {
              onDelete(item)
              onClose()
            }}
          >
            Delete card permanently
          </button>
        </div>
      </div>

      {cropOpen && (previousPhoto || item.photoUrl) && (
        <PackagingCropModal
          imageSrc={previousPhoto || item.photoUrl}
          onCancel={() => setCropOpen(false)}
          onExtract={(box) => handleCleanExistingBg(box)}
          onCropOnly={handleCropOnly}
        />
      )}
    </div>
  )
}
