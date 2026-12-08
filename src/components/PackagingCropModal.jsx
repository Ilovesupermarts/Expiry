import { useRef, useState } from 'react'
import { Crop, Wand2, X } from 'lucide-react'

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

export default function PackagingCropModal({
  imageSrc,
  mode = 'packaging',
  onCancel,
  onExtract,
  onCropOnly,
}) {
  const isStamp = mode === 'stamp'
  const minSpan = isStamp ? 0.06 : 0.12
  const [box, setBox] = useState(
    isStamp
      ? { x1: 0.1, y1: 0.34, x2: 0.9, y2: 0.66 }
      : { x1: 0.12, y1: 0.1, x2: 0.88, y2: 0.9 },
  )
  const stageRef = useRef(null)
  const dragRef = useRef(null)

  function beginDrag(e, dragMode) {
    e.preventDefault()
    e.stopPropagation()
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || !rect.width || !rect.height) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      mode: dragMode,
      startX: e.clientX,
      startY: e.clientY,
      rect,
      initial: { ...box },
    }
  }

  function handlePointerMove(e) {
    const drag = dragRef.current
    if (!drag) return
    e.preventDefault()
    const dx = (e.clientX - drag.startX) / drag.rect.width
    const dy = (e.clientY - drag.startY) / drag.rect.height
    const init = drag.initial

    if (drag.mode === 'move') {
      const w = init.x2 - init.x1
      const h = init.y2 - init.y1
      const nextX1 = clamp(init.x1 + dx, 0, 1 - w)
      const nextY1 = clamp(init.y1 + dy, 0, 1 - h)
      setBox({
        x1: nextX1,
        y1: nextY1,
        x2: nextX1 + w,
        y2: nextY1 + h,
      })
      return
    }

    let { x1, y1, x2, y2 } = init
    if (drag.mode.includes('w')) x1 = clamp(init.x1 + dx, 0, init.x2 - minSpan)
    if (drag.mode.includes('e')) x2 = clamp(init.x2 + dx, init.x1 + minSpan, 1)
    if (drag.mode.includes('n')) y1 = clamp(init.y1 + dy, 0, init.y2 - minSpan)
    if (drag.mode.includes('s')) y2 = clamp(init.y2 + dy, init.y1 + minSpan, 1)
    setBox({ x1, y1, x2, y2 })
  }

  function endDrag() {
    dragRef.current = null
  }

  return (
    <div className="crop-overlay-backdrop" onClick={onCancel} role="dialog" aria-modal="true">
      <div className="crop-overlay-panel" onClick={(e) => e.stopPropagation()}>
        <div className="crop-overlay-header">
          <div>
            <h3>{isStamp ? 'Frame Expiry Date' : 'Frame Product Packaging'}</h3>
            <p>
              {isStamp
                ? 'Drag corners tightly around just the printed date'
                : 'Drag corners around the product to leave out hands & clutter'}
            </p>
          </div>
          <button type="button" className="sheet-close-btn" onClick={onCancel} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="crop-stage-outer">
          <div
            ref={stageRef}
            className="crop-stage"
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <img
              src={imageSrc}
              alt={isStamp ? 'Frame expiry date stamp' : 'Frame product packaging'}
              draggable={false}
            />

            <div
              className="crop-selection-box"
              style={{
                left: `${box.x1 * 100}%`,
                top: `${box.y1 * 100}%`,
                width: `${(box.x2 - box.x1) * 100}%`,
                height: `${(box.y2 - box.y1) * 100}%`,
              }}
              onPointerDown={(e) => beginDrag(e, 'move')}
            >
              <div className="crop-grid-lines" aria-hidden="true" />
              <span
                className="crop-handle corner nw"
                onPointerDown={(e) => beginDrag(e, 'nw')}
              />
              <span
                className="crop-handle corner ne"
                onPointerDown={(e) => beginDrag(e, 'ne')}
              />
              <span
                className="crop-handle corner sw"
                onPointerDown={(e) => beginDrag(e, 'sw')}
              />
              <span
                className="crop-handle corner se"
                onPointerDown={(e) => beginDrag(e, 'se')}
              />
              <span
                className="crop-handle edge n"
                onPointerDown={(e) => beginDrag(e, 'n')}
              />
              <span
                className="crop-handle edge s"
                onPointerDown={(e) => beginDrag(e, 's')}
              />
              <span
                className="crop-handle edge w"
                onPointerDown={(e) => beginDrag(e, 'w')}
              />
              <span
                className="crop-handle edge e"
                onPointerDown={(e) => beginDrag(e, 'e')}
              />
            </div>
          </div>
        </div>

        <div className={`crop-overlay-actions ${isStamp ? 'single-action' : ''}`}>
          {isStamp ? (
            <button
              type="button"
              className="btn-ai-scan"
              onClick={() => onCropOnly(box)}
            >
              <Crop size={16} />
              <span>Crop to Date</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onCropOnly(box)}
              >
                <Crop size={15} />
                <span>Crop Only</span>
              </button>
              <button
                type="button"
                className="btn-ai-scan"
                onClick={() => onExtract(box)}
              >
                <Wand2 size={16} />
                <span>Extract Packaging</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
