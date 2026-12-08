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
  ScanText,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import {
  cropPhotoToStudioCard,
  extractExpiryStampPhoto,
  removePhotoBackground,
} from '../services/backgroundRemoval'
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
  const [cropTarget, setCropTarget] = useState(null) // null | 'front' | 'stamp'
  const [previousPhoto, setPreviousPhoto] = useState(item.originalPhotoUrl || '')
  const [previousStampPhoto, setPreviousStampPhoto] = useState(item.originalStampPhotoUrl || '')

  const stamp = getStampInfo(item.expiryDate)
  const hasBothPhotos = Boolean(item.photoUrl && item.stampPhotoUrl)
  const showingStamp = Boolean(item.stampPhotoUrl && (photoTab === 'stamp' || !item.photoUrl))
  const activePhoto = showingStamp ? item.stampPhotoUrl : item.photoUrl

  const suggestedOpenedDate = addDaysFromToday(item.openedDays || 5)

  async function handleCleanExistingBg(manualBox = null) {
    if (!item.photoUrl || cleaningBg) return
    setCropTarget(null)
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
      await onUpdatePhoto(item, cleaned, backup, 'front')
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
    setCropTarget(null)
    setCleaningBg(true)
    setBgError('')
    setBgProgress('Cropping packaging…')
    try {
      const cropped = await cropPhotoToStudioCard(backup, manualBox, 720)
      setPreviousPhoto(backup)
      await onUpdatePhoto(item, cropped, backup, 'front')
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
    await onUpdatePhoto(item, restore, '', 'front')
  }

  async function handleCropStamp(manualBox = null) {
    if (!item.stampPhotoUrl || cleaningBg) return
    setCropTarget(null)
    setCleaningBg(true)
    setBgError('')
    setBgProgress(manualBox ? 'Cropping expiry date…' : 'Finding expiry date…')
    try {
      const backup = previousStampPhoto || item.stampPhotoUrl
      const { croppedUrl, found } = await extractExpiryStampPhoto(backup, {
        settings,
        manualBox,
        onProgress: (msg) => setBgProgress(msg),
      })
      if (found && croppedUrl) {
        setPreviousStampPhoto(backup)
        await onUpdatePhoto(item, croppedUrl, backup, 'stamp')
      } else {
        setCropTarget('stamp')
      }
    } catch (err) {
      setBgError(err.message || 'Could not crop expiry date photo.')
    } finally {
      setCleaningBg(false)
      setBgProgress('')
    }
  }

  async function handleUndoStamp() {
    if (!previousStampPhoto) return
    const restore = previousStampPhoto
    setPreviousStampPhoto('')
    await onUpdatePhoto(item, restore, '', 'stamp')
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
                    onClick={() => {
                      setBgError('')
                      setPhotoTab('front')
                    }}
                  >
                    Product
                  </button>
                  <button
                    type="button"
                    className={photoTab === 'stamp' ? 'active' : ''}
                    onClick={() => {
                      setBgError('')
                      setPhotoTab('stamp')
                    }}
                  >
                    Expiry Stamp
                  </button>
                </div>
              )}
            </div>
          )}

          {item.photoUrl && !showingStamp && (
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
                  onClick={() => setCropTarget('front')}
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

          {item.stampPhotoUrl && showingStamp && (
            <div className="bg-clean-row">
              <button
                type="button"
                className="btn-clean-bg"
                onClick={() => handleCropStamp()}
                disabled={cleaningBg}
              >
                {cleaningBg ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>{bgProgress || 'Cropping to date…'}</span>
                  </>
                ) : (
                  <>
                    <ScanText size={15} />
                    <span>{previousStampPhoto ? 'Re-crop Date' : 'Crop to Date'}</span>
                  </>
                )}
              </button>
              {!cleaningBg && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setCropTarget('stamp')}
                  title="Frame expiry date manually"
                >
                  <Crop size={14} />
                  <span>Crop</span>
                </button>
              )}
              {previousStampPhoto && !cleaningBg && (
                <button type="button" className="btn-secondary" onClick={handleUndoStamp}>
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

      {cropTarget === 'front' && (previousPhoto || item.photoUrl) && (
        <PackagingCropModal
          mode="packaging"
          imageSrc={previousPhoto || item.photoUrl}
          onCancel={() => setCropTarget(null)}
          onExtract={(box) => handleCleanExistingBg(box)}
          onCropOnly={handleCropOnly}
        />
      )}

      {cropTarget === 'stamp' && (previousStampPhoto || item.stampPhotoUrl) && (
        <PackagingCropModal
          mode="stamp"
          imageSrc={previousStampPhoto || item.stampPhotoUrl}
          onCancel={() => setCropTarget(null)}
          onCropOnly={(box) => handleCropStamp(box)}
        />
      )}
    </div>
  )
}
