import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'

export default function PhotoLightbox({ item, onClose }) {
  const slides = useMemo(() => {
    const list = []
    if (item?.photoUrl) list.push({ key: 'front', label: 'Product', src: item.photoUrl })
    if (item?.stampPhotoUrl) list.push({ key: 'stamp', label: 'Expiry Stamp', src: item.stampPhotoUrl })
    return list
  }, [item])

  const [activeIndex, setActiveIndex] = useState(0)
  const trackRef = useRef(null)
  const touchStartRef = useRef({ x: 0, y: 0, dragged: false })

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && slides.length > 1) {
        goToSlide(Math.min(slides.length - 1, activeIndex + 1))
      }
      if (e.key === 'ArrowLeft' && slides.length > 1) {
        goToSlide(Math.max(0, activeIndex - 1))
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [activeIndex, onClose, slides.length])

  function goToSlide(idx) {
    const track = trackRef.current
    if (!track) return
    track.scrollTo({
      left: idx * track.clientWidth,
      behavior: 'smooth',
    })
    setActiveIndex(idx)
  }

  function handleScroll() {
    const track = trackRef.current
    if (!track || !track.clientWidth) return
    const nextIdx = Math.round(track.scrollLeft / track.clientWidth)
    if (nextIdx !== activeIndex && nextIdx >= 0 && nextIdx < slides.length) {
      setActiveIndex(nextIdx)
    }
  }

  function handleTouchStart(e) {
    const t = e.touches?.[0]
    if (!t) return
    touchStartRef.current = { x: t.clientX, y: t.clientY, dragged: false }
  }

  function handleTouchMove(e) {
    const t = e.touches?.[0]
    if (!t) return
    const dx = Math.abs(t.clientX - touchStartRef.current.x)
    const dy = Math.abs(t.clientY - touchStartRef.current.y)
    if (dx > 10 || dy > 10) {
      touchStartRef.current.dragged = true
    }
  }

  function handleOutsideTap() {
    if (touchStartRef.current.dragged) {
      touchStartRef.current.dragged = false
      return
    }
    onClose()
  }

  if (!slides.length) return null

  return (
    <div
      className="lightbox-backdrop"
      onClick={handleOutsideTap}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      role="dialog"
      aria-modal="true"
      aria-label={`${item.name} photos`}
    >
      <div className="lightbox-top" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-title-wrap">
          <span className="lightbox-title">{item.name}</span>
          <span className="lightbox-counter">
            {slides.length > 1
              ? `${activeIndex + 1} / ${slides.length} · ${slides[activeIndex]?.label}`
              : slides[0].label}
          </span>
        </div>
        <button
          type="button"
          className="lightbox-close-btn"
          onClick={onClose}
          aria-label="Close photo viewer"
        >
          <X size={20} />
        </button>
      </div>

      <div
        ref={trackRef}
        className="lightbox-track"
        onScroll={handleScroll}
        onClick={handleOutsideTap}
      >
        {slides.map((slide) => (
          <div key={slide.key} className="lightbox-slide" onClick={handleOutsideTap}>
            <img
              src={slide.src}
              alt={`${item.name} — ${slide.label}`}
              className="lightbox-img"
              onClick={(e) => e.stopPropagation()}
              draggable={false}
            />
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="lightbox-footer" onClick={(e) => e.stopPropagation()}>
          <div className="lightbox-pills">
            {slides.map((slide, idx) => (
              <button
                key={slide.key}
                type="button"
                className={`lightbox-pill ${idx === activeIndex ? 'active' : ''}`}
                onClick={() => goToSlide(idx)}
              >
                {slide.label}
              </button>
            ))}
          </div>
          <span className="lightbox-hint">Swipe photo or tap outside to close</span>
        </div>
      )}
    </div>
  )
}
