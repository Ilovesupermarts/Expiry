import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Check,
  ChevronDown,
  Crop,
  ImagePlus,
  Layers,
  Loader2,
  MapPin,
  Refrigerator,
  RotateCcw,
  ScanText,
  Snowflake,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import { analyzeFoodPhotos } from '../services/aiVision'
import {
  cropPhotoToStudioCard,
  extractExpiryStampPhoto,
  removePhotoBackground,
} from '../services/backgroundRemoval'
import { addDaysFromToday, compressImageFile } from '../utils/dates'
import PackagingCropModal from './PackagingCropModal'

const ZONES = [
  { id: 'fridge', label: 'Fridge', hint: 'Chilled storage', icon: Refrigerator },
  { id: 'shelf', label: 'Shelf', hint: 'Pantry & room temp', icon: Layers },
  { id: 'freezer', label: 'Freezer', hint: 'Frozen storage', icon: Snowflake },
  { id: 'other', label: 'Others', hint: 'Enter a custom location', icon: MapPin },
]

const STANDARD_ZONE_IDS = new Set(['fridge', 'shelf', 'freezer'])
const STORAGE_DETAILS_PLACEHOLDER =
  'Optional — add more details (e.g. top shelf, crisper drawer, or extra notes)'

function resolveInitialStorage(editingItem) {
  const rawZone = editingItem?.zone
  if (!rawZone) return { zone: 'fridge', customLocation: '' }
  if (rawZone === 'other') {
    return { zone: 'other', customLocation: editingItem?.customLocation || '' }
  }
  if (STANDARD_ZONE_IDS.has(rawZone)) {
    return { zone: rawZone, customLocation: editingItem?.customLocation || '' }
  }
  return { zone: 'other', customLocation: String(rawZone) }
}

export default function ScanModal({ settings, editingItem, onClose, onSave }) {
  const initialStorage = resolveInitialStorage(editingItem)
  const [frontPhoto, setFrontPhoto] = useState(editingItem?.photoUrl || '')
  const [originalFrontPhoto, setOriginalFrontPhoto] = useState(editingItem?.originalPhotoUrl || '')
  const [stampPhoto, setStampPhoto] = useState(editingItem?.stampPhotoUrl || '')
  const [originalStampPhoto, setOriginalStampPhoto] = useState(
    editingItem?.originalStampPhotoUrl || '',
  )
  const [name, setName] = useState(editingItem?.name || '')
  const [description, setDescription] = useState(editingItem?.description || '')
  const [expiryDate, setExpiryDate] = useState(editingItem?.expiryDate || addDaysFromToday(7))
  const [rawDateText, setRawDateText] = useState(editingItem?.rawDateText || '')
  const [dateType, setDateType] = useState(editingItem?.dateType || 'Best Before')
  const [confidence, setConfidence] = useState(editingItem?.confidence || '')
  const [zone, setZone] = useState(initialStorage.zone)
  const [customLocation, setCustomLocation] = useState(initialStorage.customLocation)
  const [storageDetails, setStorageDetails] = useState(editingItem?.storageDetails || '')
  const [detailsFocused, setDetailsFocused] = useState(false)
  const [zoneMenuOpen, setZoneMenuOpen] = useState(false)
  const [zoneMenuUpward, setZoneMenuUpward] = useState(false)
  const [openedDays, setOpenedDays] = useState(editingItem?.openedDays || 5)
  const [remindDaysBefore, setRemindDaysBefore] = useState(
    editingItem?.remindDaysBefore ?? settings.defaultRemindDays ?? 3,
  )

  const [analyzing, setAnalyzing] = useState(false)
  const [removingBg, setRemovingBg] = useState(false)
  const [bgProgress, setBgProgress] = useState('')
  const [croppingStamp, setCroppingStamp] = useState(false)
  const [stampProgress, setStampProgress] = useState('')
  const [cropTarget, setCropTarget] = useState(null) // null | 'front' | 'stamp'
  const [aiStatus, setAiStatus] = useState(null) // { type: 'ok' | 'demo' | 'error', text }

  const frontCamRef = useRef(null)
  const frontGalleryRef = useRef(null)
  const stampCamRef = useRef(null)
  const stampGalleryRef = useRef(null)
  const zoneDropdownRef = useRef(null)
  const zoneMenuRef = useRef(null)
  const customLocationInputRef = useRef(null)

  const selectedZone = ZONES.find((z) => z.id === zone) || ZONES[0]
  const SelectedZoneIcon = selectedZone.icon

  function computeShouldOpenUpward() {
    const triggerEl = zoneDropdownRef.current
    if (!triggerEl) return false
    const triggerRect = triggerEl.getBoundingClientRect()
    const scrollParent = triggerEl.closest('.sheet-scroll')
    const bounds = scrollParent
      ? scrollParent.getBoundingClientRect()
      : { top: 0, bottom: window.innerHeight }
    const spaceBelow = bounds.bottom - triggerRect.bottom
    const spaceAbove = triggerRect.top - bounds.top
    return spaceBelow < 235 && spaceAbove > spaceBelow
  }

  function toggleZoneMenu() {
    setZoneMenuOpen((open) => {
      const next = !open
      if (next) setZoneMenuUpward(computeShouldOpenUpward())
      return next
    })
  }

  useEffect(() => {
    if (!zoneMenuOpen) return undefined

    function handleOutsidePointer(e) {
      if (zoneDropdownRef.current && !zoneDropdownRef.current.contains(e.target)) {
        setZoneMenuOpen(false)
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setZoneMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsidePointer)
    document.addEventListener('touchstart', handleOutsidePointer, { passive: true })
    document.addEventListener('keydown', handleKeyDown)

    const frameId = requestAnimationFrame(() => {
      zoneMenuRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })

    return () => {
      cancelAnimationFrame(frameId)
      document.removeEventListener('mousedown', handleOutsidePointer)
      document.removeEventListener('touchstart', handleOutsidePointer)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [zoneMenuOpen])

  function handleSelectZone(nextZoneId) {
    setZone(nextZoneId)
    setZoneMenuOpen(false)
    if (nextZoneId === 'other') {
      requestAnimationFrame(() => {
        customLocationInputRef.current?.focus()
        customLocationInputRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
    }
  }

  function handleZoneTriggerKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!zoneMenuOpen) {
        setZoneMenuUpward(computeShouldOpenUpward())
        setZoneMenuOpen(true)
        return
      }
      const idx = ZONES.findIndex((z) => z.id === zone)
      const delta = e.key === 'ArrowDown' ? 1 : -1
      const next = ZONES[(idx + delta + ZONES.length) % ZONES.length]
      setZone(next.id)
    }
  }

  const hasAiKey =
    settings.aiProvider === 'openai'
      ? Boolean(settings.openaiApiKey?.trim())
      : Boolean(settings.geminiApiKey?.trim())

  async function handleRemoveBg(sourcePhoto = frontPhoto, manualBox = null) {
    if (!sourcePhoto || removingBg) return
    setCropTarget(null)
    setRemovingBg(true)
    setBgProgress('Preparing extraction…')
    setAiStatus(null)
    try {
      const backup = originalFrontPhoto || sourcePhoto
      const cleaned = await removePhotoBackground(backup, {
        settings,
        manualBox,
        onProgress: (msg) => setBgProgress(msg),
      })
      setOriginalFrontPhoto(backup)
      setFrontPhoto(cleaned)
    } catch (err) {
      setAiStatus({
        type: 'error',
        text: err.message || 'Could not extract packaging on this device. Keeping original photo.',
      })
    } finally {
      setRemovingBg(false)
      setBgProgress('')
    }
  }

  async function handleCropOnly(manualBox) {
    const backup = originalFrontPhoto || frontPhoto
    if (!backup || removingBg) return
    setCropTarget(null)
    setRemovingBg(true)
    setBgProgress('Cropping packaging…')
    setAiStatus(null)
    try {
      const cropped = await cropPhotoToStudioCard(backup, manualBox, 720)
      setOriginalFrontPhoto(backup)
      setFrontPhoto(cropped)
    } catch (err) {
      setAiStatus({
        type: 'error',
        text: err.message || 'Could not crop that photo.',
      })
    } finally {
      setRemovingBg(false)
      setBgProgress('')
    }
  }

  function handleUndoBg() {
    if (!originalFrontPhoto) return
    setFrontPhoto(originalFrontPhoto)
    setOriginalFrontPhoto('')
  }

  async function handleCropStampToDate(sourcePhoto = stampPhoto, opts = {}) {
    const { manualBox = null, dateBox = null, silent = false } = opts
    if (!sourcePhoto || croppingStamp) return
    setCropTarget(null)
    setCroppingStamp(true)
    setStampProgress(manualBox ? 'Cropping expiry date…' : 'Finding expiry date…')
    if (!silent) setAiStatus(null)
    try {
      const backup = originalStampPhoto || sourcePhoto
      const { croppedUrl, found } = await extractExpiryStampPhoto(backup, {
        settings,
        manualBox,
        dateBox,
        onProgress: (msg) => setStampProgress(msg),
      })
      if (found && croppedUrl) {
        setOriginalStampPhoto(backup)
        setStampPhoto(croppedUrl)
      } else if (!silent) {
        // Fall back seamlessly to manual crop frame if AI couldn't detect a date or no API key is set
        setCropTarget('stamp')
      }
    } catch (err) {
      if (!silent) {
        setAiStatus({
          type: 'error',
          text: err.message || 'Could not crop expiry date photo.',
        })
      }
    } finally {
      setCroppingStamp(false)
      setStampProgress('')
    }
  }

  function handleUndoStampCrop() {
    if (!originalStampPhoto) return
    setStampPhoto(originalStampPhoto)
    setOriginalStampPhoto('')
  }

  async function handleFileSelect(e, target) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const compressed = await compressImageFile(file, 960, 0.84)
      if (target === 'front') {
        setOriginalFrontPhoto('')
        setFrontPhoto(compressed)
        if (settings.autoRemoveBg) {
          handleRemoveBg(compressed)
        }
      } else {
        setOriginalStampPhoto('')
        setStampPhoto(compressed)
        if (hasAiKey) {
          handleCropStampToDate(compressed, { silent: true })
        }
      }
    } catch {
      setAiStatus({ type: 'error', text: 'Could not read that photo. Please try again.' })
    }
  }

  async function handleAnalyze() {
    const ocrFront = originalFrontPhoto || frontPhoto
    const ocrStamp = originalStampPhoto || stampPhoto
    if (!ocrFront && !ocrStamp) {
      setAiStatus({ type: 'error', text: 'Snap or pick at least one photo first.' })
      return
    }
    setAnalyzing(true)
    setAiStatus(null)
    try {
      const result = await analyzeFoodPhotos({ frontPhoto: ocrFront, stampPhoto: ocrStamp, settings })
      if (result.name) setName(result.name)
      if (result.description) setDescription(result.description)
      if (result.expiryDate) setExpiryDate(result.expiryDate)
      setRawDateText(result.rawDateText || '')
      setDateType(result.dateType || 'Best Before')
      setConfidence(result.confidence || 'medium')
      if (result.zone) setZone(result.zone)
      if (result.openedDays) setOpenedDays(result.openedDays)

      // If AI located the date stamp and it wasn't cropped yet, crop tightly to just the date
      if (result.stampDateBox && ocrStamp && !originalStampPhoto) {
        try {
          const { croppedUrl } = await extractExpiryStampPhoto(ocrStamp, {
            dateBox: result.stampDateBox,
          })
          if (croppedUrl) {
            setOriginalStampPhoto(ocrStamp)
            setStampPhoto(croppedUrl)
          }
        } catch {
          // Non-fatal: keep original stamp photo
        }
      }

      if (result.isDemo) {
        setAiStatus({
          type: 'demo',
          text: 'Demo AI fill applied. Add your free Gemini API key in Settings to scan real labels & expiry dates.',
        })
      } else {
        setAiStatus({
          type: 'ok',
          text: result.expiryDate
            ? `Spotted "${result.rawDateText || result.expiryDate}" (${result.confidence} confidence). Please double-check below.`
            : 'Product read! Expiry stamp was not clearly visible — please enter the date manually.',
        })
      }
    } catch (err) {
      setAiStatus({ type: 'error', text: err.message || 'AI scan failed. You can fill in manually.' })
    } finally {
      setAnalyzing(false)
    }
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!name.trim()) {
      setAiStatus({ type: 'error', text: 'Please give this food item a name.' })
      return
    }
    const id = editingItem?.id || `food-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    onSave({
      ...(editingItem || {}),
      id,
      name: name.trim(),
      description: description.trim(),
      expiryDate,
      rawDateText,
      dateType,
      confidence,
      zone,
      customLocation: zone === 'other' ? customLocation.trim() : '',
      storageDetails: storageDetails.trim(),
      openedDays: Number(openedDays) || 5,
      remindDaysBefore: Number(remindDaysBefore) || 3,
      photoUrl: frontPhoto,
      originalPhotoUrl: originalFrontPhoto,
      stampPhotoUrl: stampPhoto,
      originalStampPhotoUrl: originalStampPhoto,
      status: editingItem?.status || 'active',
      opened: editingItem?.opened || false,
      isSample: false,
      createdAt: editingItem?.createdAt || new Date().toISOString(),
    })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet-handle-bar" />
        <div className="sheet-header">
          <h2>{editingItem ? 'Edit Kitchen Card' : 'Snap a Food Item'}</h2>
          <button type="button" className="sheet-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form className="sheet-scroll" onSubmit={handleSubmit}>
          {/* Hidden camera & gallery inputs */}
          <input
            ref={frontCamRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => handleFileSelect(e, 'front')}
          />
          <input
            ref={frontGalleryRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleFileSelect(e, 'front')}
          />
          <input
            ref={stampCamRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => handleFileSelect(e, 'stamp')}
          />
          <input
            ref={stampGalleryRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => handleFileSelect(e, 'stamp')}
          />

          {/* Dual Photo Capture */}
          <div className="photo-capture-grid">
            <div className={`photo-slot ${frontPhoto ? 'has-photo' : ''}`}>
              {frontPhoto ? (
                <>
                  <img src={frontPhoto} alt="Product front" />
                  <button
                    type="button"
                    className="photo-remove-btn"
                    onClick={() => {
                      setFrontPhoto('')
                      setOriginalFrontPhoto('')
                    }}
                    aria-label="Remove product photo"
                  >
                    <X size={15} />
                  </button>
                </>
              ) : (
                <>
                  <Camera size={24} color="#8a7c6b" />
                  <span className="photo-slot-label">1. Product Front</span>
                  <span className="photo-slot-hint">Label &amp; packaging</span>
                  <div className="photo-slot-actions">
                    <button
                      type="button"
                      className="photo-mini-btn"
                      onClick={() => frontCamRef.current?.click()}
                    >
                      <Camera size={12} /> Camera
                    </button>
                    <button
                      type="button"
                      className="photo-mini-btn"
                      onClick={() => frontGalleryRef.current?.click()}
                    >
                      <ImagePlus size={12} /> Pick
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className={`photo-slot is-stamp ${stampPhoto ? 'has-photo' : ''}`}>
              {stampPhoto ? (
                <>
                  <img src={stampPhoto} alt="Expiry stamp close-up" />
                  <button
                    type="button"
                    className="photo-remove-btn"
                    onClick={() => {
                      setStampPhoto('')
                      setOriginalStampPhoto('')
                    }}
                    aria-label="Remove date stamp photo"
                  >
                    <X size={15} />
                  </button>
                </>
              ) : (
                <>
                  <Sparkles size={22} color="#8a7c6b" />
                  <span className="photo-slot-label">2. Date Close-Up</span>
                  <span className="photo-slot-hint">Auto-crops to date</span>
                  <div className="photo-slot-actions">
                    <button
                      type="button"
                      className="photo-mini-btn"
                      onClick={() => stampCamRef.current?.click()}
                    >
                      <Camera size={12} /> Camera
                    </button>
                    <button
                      type="button"
                      className="photo-mini-btn"
                      onClick={() => stampGalleryRef.current?.click()}
                    >
                      <ImagePlus size={12} /> Pick
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {frontPhoto && (
            <div className="bg-clean-row">
              <button
                id="remove-bg-btn"
                type="button"
                className="btn-clean-bg"
                onClick={() => handleRemoveBg()}
                disabled={removingBg}
              >
                {removingBg ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>{bgProgress || 'Extracting packaging…'}</span>
                  </>
                ) : (
                  <>
                    <Wand2 size={15} />
                    <span>{originalFrontPhoto ? 'Re-extract' : 'Extract Packaging'}</span>
                  </>
                )}
              </button>
              {!removingBg && (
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
              {originalFrontPhoto && !removingBg && (
                <button type="button" className="btn-secondary" onClick={handleUndoBg}>
                  <RotateCcw size={14} />
                  <span>Undo</span>
                </button>
              )}
            </div>
          )}

          {stampPhoto && (
            <div className="bg-clean-row">
              <button
                id="crop-stamp-btn"
                type="button"
                className="btn-clean-bg"
                onClick={() => handleCropStampToDate()}
                disabled={croppingStamp}
              >
                {croppingStamp ? (
                  <>
                    <Loader2 size={15} className="spin" />
                    <span>{stampProgress || 'Cropping to date…'}</span>
                  </>
                ) : (
                  <>
                    <ScanText size={15} />
                    <span>{originalStampPhoto ? 'Re-crop Date' : 'Crop to Date'}</span>
                  </>
                )}
              </button>
              {!croppingStamp && (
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
              {originalStampPhoto && !croppingStamp && (
                <button type="button" className="btn-secondary" onClick={handleUndoStampCrop}>
                  <RotateCcw size={14} />
                  <span>Undo</span>
                </button>
              )}
            </div>
          )}

          <button
            id="ai-analyze-btn"
            type="button"
            className="btn-ai-scan"
            onClick={handleAnalyze}
            disabled={analyzing || removingBg || croppingStamp || (!frontPhoto && !stampPhoto)}
          >
            {analyzing ? (
              <>
                <Loader2 size={18} className="spin" />
                <span>Reading label &amp; expiry stamp…</span>
              </>
            ) : (
              <>
                <Sparkles size={18} />
                <span>{hasAiKey ? 'Read Product & Date with AI' : 'Try Demo AI Scan'}</span>
              </>
            )}
          </button>

          {aiStatus && (
            <div className={`ai-banner ${aiStatus.type === 'demo' ? 'demo' : aiStatus.type === 'error' ? 'error' : ''}`}>
              <strong>
                {aiStatus.type === 'demo'
                  ? 'Demo Scan Mode'
                  : aiStatus.type === 'error'
                    ? 'Heads up'
                    : 'AI Detection Ready'}
              </strong>
              <span>{aiStatus.text}</span>
            </div>
          )}

          <div className="form-section-card">
            <div className="field-group">
              <label className="field-label" htmlFor="food-name-input">
                Product Name
              </label>
              <input
                id="food-name-input"
                className="field-input"
                type="text"
                placeholder="e.g. Organic Oat Milk"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="food-desc-input">
                Brief Description
              </label>
              <input
                id="food-desc-input"
                className="field-input"
                type="text"
                placeholder="Short AI note (flavor, size, brand)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label className="field-label" htmlFor="food-expiry-input">
                  Expiry Date
                </label>
                <input
                  id="food-expiry-input"
                  className="field-input"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="food-remind-input">
                  Remind Before
                </label>
                <select
                  id="food-remind-input"
                  className="field-select"
                  value={remindDaysBefore}
                  onChange={(e) => setRemindDaysBefore(Number(e.target.value))}
                >
                  <option value={1}>1 day</option>
                  <option value={2}>2 days</option>
                  <option value={3}>3 days</option>
                  <option value={5}>5 days</option>
                  <option value={7}>7 days</option>
                </select>
              </div>
            </div>

            <div className="field-group" ref={zoneDropdownRef}>
              <span className="field-label" id="food-zone-label">
                Where is it stored?
              </span>
              <div className={`zone-dropdown ${zoneMenuOpen ? 'is-open' : ''}`}>
                <button
                  id="food-zone-trigger"
                  type="button"
                  className={`zone-dropdown-trigger ${selectedZone.id} ${zoneMenuOpen ? 'is-open' : ''}`}
                  aria-haspopup="listbox"
                  aria-expanded={zoneMenuOpen}
                  aria-controls="food-zone-listbox"
                  aria-labelledby="food-zone-label food-zone-trigger-value"
                  onClick={toggleZoneMenu}
                  onKeyDown={handleZoneTriggerKeyDown}
                >
                  <span className="zone-dropdown-value" id="food-zone-trigger-value">
                    <span className={`zone-icon-badge ${selectedZone.id}`} aria-hidden="true">
                      <SelectedZoneIcon size={15} strokeWidth={2.2} />
                    </span>
                    <span className="zone-dropdown-text">{selectedZone.label}</span>
                  </span>
                  <ChevronDown
                    size={17}
                    strokeWidth={2.3}
                    className={`zone-dropdown-caret ${zoneMenuOpen ? 'is-open' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {zoneMenuOpen && (
                  <div
                    ref={zoneMenuRef}
                    id="food-zone-listbox"
                    className={`zone-dropdown-menu ${zoneMenuUpward ? 'open-upward' : ''}`}
                    role="listbox"
                    aria-labelledby="food-zone-label"
                  >
                    {ZONES.map((z) => {
                      const ZoneIcon = z.icon
                      const isSelected = zone === z.id
                      return (
                        <button
                          key={z.id}
                          id={`food-zone-option-${z.id}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          className={`zone-dropdown-option ${z.id} ${isSelected ? 'selected' : ''}`}
                          onClick={() => handleSelectZone(z.id)}
                        >
                          <span className={`zone-icon-badge ${z.id}`} aria-hidden="true">
                            <ZoneIcon size={15} strokeWidth={2.2} />
                          </span>
                          <span className="zone-option-copy">
                            <span className="zone-option-label">{z.label}</span>
                            <span className="zone-option-hint">{z.hint}</span>
                          </span>
                          {isSelected && (
                            <span className="zone-option-check" aria-hidden="true">
                              <Check size={15} strokeWidth={2.6} />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {zone === 'other' && (
              <div className="field-group custom-location-field">
                <label className="field-label" htmlFor="food-custom-location-input">
                  Custom Location
                </label>
                <input
                  ref={customLocationInputRef}
                  id="food-custom-location-input"
                  className="field-input"
                  type="text"
                  placeholder="e.g. Pantry, Countertop, Spice rack"
                  value={customLocation}
                  onChange={(e) => setCustomLocation(e.target.value)}
                />
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="food-storage-details-input">
                <span>More Details</span>
                <span className="field-optional-tag">Optional</span>
              </label>
              <textarea
                id="food-storage-details-input"
                className="field-textarea storage-details-textarea"
                rows={2}
                placeholder={detailsFocused ? '' : STORAGE_DETAILS_PLACEHOLDER}
                value={storageDetails}
                onFocus={() => setDetailsFocused(true)}
                onBlur={() => setDetailsFocused(false)}
                onChange={(e) => setStorageDetails(e.target.value)}
              />
            </div>
          </div>

          <button id="save-food-btn" type="submit" className="btn-primary">
            {editingItem ? 'Save Changes' : 'Save to Kitchen Shelf'}
          </button>
        </form>
      </div>

      {cropTarget === 'front' && (originalFrontPhoto || frontPhoto) && (
        <PackagingCropModal
          mode="packaging"
          imageSrc={originalFrontPhoto || frontPhoto}
          onCancel={() => setCropTarget(null)}
          onExtract={(box) => handleRemoveBg(originalFrontPhoto || frontPhoto, box)}
          onCropOnly={handleCropOnly}
        />
      )}

      {cropTarget === 'stamp' && (originalStampPhoto || stampPhoto) && (
        <PackagingCropModal
          mode="stamp"
          imageSrc={originalStampPhoto || stampPhoto}
          onCancel={() => setCropTarget(null)}
          onCropOnly={(box) => handleCropStampToDate(originalStampPhoto || stampPhoto, { manualBox: box })}
        />
      )}
    </div>
  )
}
