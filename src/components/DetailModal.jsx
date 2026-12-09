import { useMemo, useRef, useState } from 'react'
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
  const [activeSlideIndex, setActiveSlideIndex] = useState(0)
  const [cleaningBg, setCleaningBg] = useState(false)
  const [bgProgress, setBgProgress] = useState('')
  const [bgError, setBgError] = useState('')
  const [cropTarget, setCropTarget] = useState(null) // null | 'front' | 'stamp'
  const [previousPhoto, setPreviousPhoto] = useState(item.originalPhotoUrl || '')
  const [previousStampPhoto, setPreviousStampPhoto] = useState(item.originalStampPhotoUrl || '')

  const trackRef = useRef(null)
  const dragRef = useRef(null)

  const slides = useMemo(() => {
    const list = []
    if (item.photoUrl) list.push({ key: 'front', label: 'Product', src: item.photoUrl })
    if (item.stampPhotoUrl) list.push({ key: 'stamp', label: 'Expiry Stamp', src: item.stampPhotoUrl })
    return list
  }, [item.photoUrl, item.stampPhotoUrl])

  const stamp = getStampInfo(item.expiryDate)
  const safeSlideIndex = Math.min(activeSlideIndex, Math.max(0, slides.length - 1))
  const activeSlide = slides[safeSlideIndex] || null
  const showingStamp = activeSlide?.key === 'stamp'

  const suggestedOpenedDate = addDaysFromToday(item.openedDays || 5)

  function goToSlide(idx) {
    const track = trackRef.current
    if (!track) return
    const clamped = Math.max(0, Math.min(slides.length - 1, idx))
    track.scrollTo({
      left: clamped * track.clientWidth,
      behavior: 'smooth',
    })
    setActiveSlideIndex(clamped)
    setBgError('')
  }

  function handleTrackScroll() {
    const track = trackRef.current
    if (!track || !track.clientWidth) return
    const nextIdx = Math.round(track.scrollLeft / track.clientWidth)
    if (nextIdx !== activeSlideIndex && nextIdx >= 0 && nextIdx < slides.length) {
      setActiveSlideIndex(nextIdx)
      setBgError('')
    }
  }

  function handleTrackPointerDown(e) {
    if (e.pointerType !== 'mouse' || slides.length <= 1) return
    const track = trackRef.current
    if (!track) return
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: track.scrollLeft,
    }
    track.classList.add('is-dragging')
    track.setPointerCapture(e.pointerId)
  }

  function handleTrackPointerMove(e) {
    const drag = dragRef.current
    const track = trackRef.current
    if (!drag || !track || drag.pointerId !== e.pointerId) return
    track.scrollLeft = drag.startScrollLeft - (e.clientX - drag.startX)
  }

  function handleTrackPointerUp(e) {
    const drag = dragRef.current
    const track = trackRef.current
    if (!drag || !track || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.startX
    dragRef.current = null
    track.classList.remove('is-dragging')
    if (track.hasPointerCapture(e.pointerId)) {
      track.releasePointerCapture(e.pointerId)
    }
    const threshold = Math.min(60, track.clientWidth * 0.18)
    let targetIdx = safeSlideIndex
    if (dx < -threshold && safeSlideIndex < slides.length - 1) {
      targetIdx = safeSlideIndex + 1
    } else if (dx > threshold && safeSlideIndex > 0) {
      targetIdx = safeSlideIndex - 1
    }
    goToSlide(targetIdx)
  }

  function handleTrackKeyDown(e) {
    if (slides.length <= 1) return
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      goToSlide(safeSlideIndex + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      goToSlide(safeSlideIndex - 1)
    }
  }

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
          {slides.length > 0 && (
            <div className="detail-photo-carousel">
              <div
                className="detail-photo-stage"
                role={slides.length > 1 ? 'region' : undefined}
                aria-label={slides.length > 1 ? 'Product and expiry stamp photos' : undefined}
                tabIndex={slides.length > 1 ? 0 : undefined}
                onKeyDown={handleTrackKeyDown}
              >
                <div
                  ref={trackRef}
                  className={`detail-photo-track ${slides.length > 1 ? 'is-swipeable' : ''}`}
                  onScroll={handleTrackScroll}
                  onPointerDown={handleTrackPointerDown}
                  onPointerMove={handleTrackPointerMove}
                  onPointerUp={handleTrackPointerUp}
                  onPointerCancel={handleTrackPointerUp}
                >
                  {slides.map((slide) => (
                    <div key={slide.key} className="detail-photo-slide">
                      <img
                        src={slide.src}
                        alt={`${item.name} — ${slide.label}`}
                        draggable={false}
                      />
                    </div>
                  ))}
                </div>
              </div>
              {slides.length > 1 && (
                <div className="detail-photo-dots" role="tablist" aria-label="Swipe between photos">
                  {slides.map((slide, idx) => (
                    <button
                      key={slide.key}
                      type="button"
                      role="tab"
                      aria-selected={idx === safeSlideIndex}
                      aria-label={slide.label}
                      className={`detail-photo-dot ${idx === safeSlideIndex ? 'active' : ''}`}
                      onClick={() => goToSlide(idx)}
                    />
                  ))}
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

            {item.description && <p className="detail-description">{item.description}</p>}

            <div className="card-location">
              <MapPin size={15} />
              <span>{formatZoneLabel(item.zone, item.customLocation)}</span>
              {item.opened && (
                <span className="opened-dot-tag" style={{ marginLeft: 'auto' }}>
                  Opened
                </span>
              )}
            </div>

            {item.storageDetails && (
              <div className="detail-storage-details">
                <span className="detail-storage-details-label">More Details</span>
                <p>{item.storageDetails}</p>
              </div>
            )}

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
