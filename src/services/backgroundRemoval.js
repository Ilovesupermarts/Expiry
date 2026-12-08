/**
 * AI-guided + on-device product packaging extraction and warm studio card compositing.
 * Pipeline:
 *   1. Optional semantic packaging localization (Gemini/OpenAI or manual crop box)
 *   2. Focused crop + contrasting backdrop suppression of hands & neighboring clutter
 *   3. High-precision on-device segmentation (@imgly/background-removal isnet_fp16 w/ quint8 fallback)
 *   4. Deterministic matte refinement (haze removal, primary component isolation, hole fill, defringing)
 *   5. Warm Kitchen Shelf studio card compositing with grounded shadow
 */

import { locateExpiryStamp, locateProductPackaging } from './aiVision'
import {
  pickContrastingBackdropColor,
  refineCutoutMatte,
  suppressExteriorClutter,
} from './matteRefinement'

async function sourceToBlob(imageSrc) {
  const res = await fetch(imageSrc)
  if (!res.ok) throw new Error('Could not read photo for background removal')
  return res.blob()
}

function loadBitmapFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not decode cutout image'))
    }
    img.src = url
  })
}

function loadImageDirectly(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode photo for extraction'))
    img.src = src
  })
}

async function loadImageFromSrc(imageSrc) {
  if (imageSrc.startsWith('data:') || imageSrc.startsWith('blob:')) {
    return loadImageDirectly(imageSrc)
  }
  try {
    const blob = await sourceToBlob(imageSrc)
    return await loadBitmapFromBlob(blob)
  } catch {
    return loadImageDirectly(imageSrc)
  }
}

function canvasToBlob(canvas, type = 'image/png', quality = 0.95) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Could not encode image buffer'))
      },
      type,
      quality,
    )
  })
}

function toPixelBox(box1000, width, height) {
  return {
    x1: (box1000[1] / 1000) * width,
    y1: (box1000[0] / 1000) * height,
    x2: (box1000[3] / 1000) * width,
    y2: (box1000[2] / 1000) * height,
  }
}

/**
 * Build a focused, clutter-suppressed crop around the detected/manual packaging box
 * so IS-Net runs at maximum effective resolution with zero surrounding hands or snacks.
 */
async function prepareFocusedInput(sourceImg, localized) {
  const srcW = sourceImg.naturalWidth || sourceImg.width
  const srcH = sourceImg.naturalHeight || sourceImg.height

  const rawBox = toPixelBox(localized.productBox, srcW, srcH)
  const bw = Math.max(16, rawBox.x2 - rawBox.x1)
  const bh = Math.max(16, rawBox.y2 - rawBox.y1)

  // Add ~16% clean studio breathing room on all 4 sides so IS-Net has crisp backdrop context
  const pad = Math.max(28, Math.round(Math.max(bw, bh) * 0.16))
  const cropX = Math.round(rawBox.x1 - pad)
  const cropY = Math.round(rawBox.y1 - pad)
  const cropW = Math.round(bw + pad * 2)
  const cropH = Math.round(bh + pad * 2)

  // Cap working buffer to 1024px (IS-Net's native input size) for fast mobile execution
  const maxDim = 1024
  const scale = Math.min(1, maxDim / Math.max(cropW, cropH))
  const outW = Math.max(64, Math.round(cropW * scale))
  const outH = Math.max(64, Math.round(cropH * scale))

  const mapX = (sx) => (sx - cropX) * scale
  const mapY = (sy) => (sy - cropY) * scale

  const localRegion = {
    isManualCrop: Boolean(localized.isManualCrop),
    shape: localized.shape || 'contour',
    productBox: {
      x1: mapX(rawBox.x1),
      y1: mapY(rawBox.y1),
      x2: mapX(rawBox.x2),
      y2: mapY(rawBox.y2),
    },
    corners: Array.isArray(localized.corners)
      ? localized.corners.map(([y, x]) => ({
          x: mapX((x / 1000) * srcW),
          y: mapY((y / 1000) * srcH),
        }))
      : [],
    excludeBoxes: Array.isArray(localized.excludeBoxes)
      ? localized.excludeBoxes.map((b) => {
          const pb = toPixelBox(b, srcW, srcH)
          return {
            x1: mapX(pb.x1),
            y1: mapY(pb.y1),
            x2: mapX(pb.x2),
            y2: mapY(pb.y2),
          }
        })
      : [],
  }

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d', { willReadFrequently: true })

  // Draw the source image offset into the padded focused canvas
  ctx.clearRect(0, 0, outW, outH)
  ctx.drawImage(sourceImg, -cropX * scale, -cropY * scale, srcW * scale, srcH * scale)

  const imgData = ctx.getImageData(0, 0, outW, outH)
  const backdropRgb = pickContrastingBackdropColor(
    imgData.data,
    outW,
    outH,
    localRegion.productBox,
  )

  // Fill any out-of-frame padding pixels (alpha === 0) with the contrasting backdrop color
  const d = imgData.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) {
      const a = d[i + 3] / 255
      d[i] = Math.round(d[i] * a + backdropRgb[0] * (1 - a))
      d[i + 1] = Math.round(d[i + 1] * a + backdropRgb[1] * (1 - a))
      d[i + 2] = Math.round(d[i + 2] * a + backdropRgb[2] * (1 - a))
      d[i + 3] = 255
    }
  }

  // Smoothly suppress hands, neighboring items, and clutter outside the packaging region
  suppressExteriorClutter(d, outW, outH, localRegion, backdropRgb)
  ctx.putImageData(imgData, 0, 0)

  const inputBlob = await canvasToBlob(canvas, 'image/png', 1)
  return { inputBlob, localRegion }
}

async function runSegmentationWithFallback(removeBackground, inputBlob, onProgress) {
  const buildConfig = (model) => ({
    model,
    rescale: true,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key, current, total) => {
      if (!onProgress) return
      if (key.startsWith('fetch:') && total > 0) {
        const pct = Math.min(99, Math.round((current / total) * 100))
        onProgress(`Caching AI cutout model… ${pct}%`)
      } else if (key.startsWith('compute:')) {
        onProgress('Extracting product packaging…')
      }
    },
  })

  try {
    return await removeBackground(inputBlob, buildConfig('isnet_fp16'))
  } catch {
    onProgress?.('Retrying with lightweight cutout model…')
    return removeBackground(inputBlob, buildConfig('isnet_quint8'))
  }
}

async function composeStudioCard(cutoutBlob, localRegion, size = 720) {
  const img = await loadBitmapFromBlob(cutoutBlob)

  // Draw raw cutout onto temp canvas, then run full matte refinement
  const temp = document.createElement('canvas')
  temp.width = img.naturalWidth || img.width
  temp.height = img.naturalHeight || img.height
  const tempCtx = temp.getContext('2d', { willReadFrequently: true })
  tempCtx.drawImage(img, 0, 0)

  const imgData = tempCtx.getImageData(0, 0, temp.width, temp.height)
  const bounds = refineCutoutMatte(imgData.data, temp.width, temp.height, {
    region: localRegion,
  })
  tempCtx.putImageData(imgData, 0, 0)

  // Compose onto warm Kitchen Shelf cream studio square
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  // Warm radial paper-studio backdrop matching Option 2 recipe cards
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  )
  grad.addColorStop(0, '#FFFDF7')
  grad.addColorStop(1, '#F1E8D6')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  // Fit foreground cleanly with ~9% breathing room on each side
  const padding = size * 0.09
  const maxBox = size - padding * 2
  const scale = Math.min(maxBox / bounds.w, maxBox / bounds.h)
  const drawW = bounds.w * scale
  const drawH = bounds.h * scale
  const drawX = (size - drawW) / 2
  const drawY = (size - drawH) / 2

  // Subtle grounded contact shadow ellipse right under the product base
  ctx.save()
  const shadowCx = size * 0.5
  const shadowCy = drawY + drawH - 2
  const shadowRx = Math.max(24, drawW * 0.4)
  const shadowRy = Math.max(8, Math.min(18, drawH * 0.035))
  const contactGrad = ctx.createRadialGradient(
    shadowCx,
    shadowCy,
    shadowRx * 0.1,
    shadowCx,
    shadowCy,
    shadowRx,
  )
  contactGrad.addColorStop(0, 'rgba(43, 33, 24, 0.16)')
  contactGrad.addColorStop(0.65, 'rgba(43, 33, 24, 0.06)')
  contactGrad.addColorStop(1, 'rgba(43, 33, 24, 0)')
  ctx.translate(shadowCx, shadowCy)
  ctx.scale(1, shadowRy / shadowRx)
  ctx.beginPath()
  ctx.arc(0, 0, shadowRx, 0, Math.PI * 2)
  ctx.fillStyle = contactGrad
  ctx.fill()
  ctx.restore()

  // Crisp natural studio drop shadow beneath the cleaned cut-out product
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.shadowColor = 'rgba(43, 33, 24, 0.16)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 7
  ctx.drawImage(temp, bounds.x, bounds.y, bounds.w, bounds.h, drawX, drawY, drawW, drawH)
  ctx.restore()

  return canvas.toDataURL('image/jpeg', 0.88)
}

/**
 * Instant rectangular crop composited cleanly onto the Kitchen Shelf studio card (no AI wait).
 */
export async function cropPhotoToStudioCard(imageSrc, manualBox, size = 720) {
  if (!imageSrc || !manualBox) throw new Error('Missing photo or crop box')
  const img = await loadImageFromSrc(imageSrc)
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height

  const sx = Math.max(0, Math.round(manualBox.x1 * srcW))
  const sy = Math.max(0, Math.round(manualBox.y1 * srcH))
  const sw = Math.max(16, Math.round((manualBox.x2 - manualBox.x1) * srcW))
  const sh = Math.max(16, Math.round((manualBox.y2 - manualBox.y1) * srcH))

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  )
  grad.addColorStop(0, '#FFFDF7')
  grad.addColorStop(1, '#F1E8D6')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)

  const padding = size * 0.08
  const maxBox = size - padding * 2
  const scale = Math.min(maxBox / sw, maxBox / sh)
  const drawW = sw * scale
  const drawH = sh * scale
  const drawX = (size - drawW) / 2
  const drawY = (size - drawH) / 2

  ctx.save()
  ctx.shadowColor = 'rgba(43, 33, 24, 0.18)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 7
  ctx.beginPath()
  ctx.roundRect(drawX, drawY, drawW, drawH, 12)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.roundRect(drawX, drawY, drawW, drawH, 12)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, drawX, drawY, drawW, drawH)
  ctx.restore()

  return canvas.toDataURL('image/jpeg', 0.88)
}

/**
 * Extract the primary product packaging onto a clean warm studio card.
 * Accepts either `(imageSrc, onProgress)` or `(imageSrc, { settings, manualBox, onProgress })`.
 */
export async function removePhotoBackground(imageSrc, optionsOrCallback) {
  if (!imageSrc) throw new Error('No photo provided')

  const options =
    typeof optionsOrCallback === 'function'
      ? { onProgress: optionsOrCallback }
      : optionsOrCallback || {}
  const { settings = null, manualBox = null, onProgress = null } = options

  let localized = null
  if (manualBox) {
    localized = {
      isManualCrop: true,
      shape: 'contour',
      productBox: [
        Math.round(manualBox.y1 * 1000),
        Math.round(manualBox.x1 * 1000),
        Math.round(manualBox.y2 * 1000),
        Math.round(manualBox.x2 * 1000),
      ],
      corners: [],
      excludeBoxes: [],
    }
  } else if (settings) {
    const provider = settings.aiProvider || 'gemini'
    const hasKey =
      provider === 'openai'
        ? Boolean(settings.openaiApiKey?.trim())
        : Boolean(settings.geminiApiKey?.trim())
    if (hasKey) {
      onProgress?.('Locating product packaging…')
      try {
        localized = await locateProductPackaging({ imageSrc, settings })
      } catch {
        // Non-fatal: gracefully fall back to pure on-device extraction
        localized = null
      }
    }
  }

  onProgress?.('Loading AI cutout engine…')
  const { removeBackground } = await import('@imgly/background-removal')

  let inputBlob
  let localRegion = null

  if (localized?.productBox) {
    onProgress?.('Isolating packaging frame…')
    const sourceImg = await loadImageFromSrc(imageSrc)
    const prepared = await prepareFocusedInput(sourceImg, localized)
    inputBlob = prepared.inputBlob
    localRegion = prepared.localRegion
  } else {
    inputBlob = await sourceToBlob(imageSrc)
  }

  const cutoutBlob = await runSegmentationWithFallback(removeBackground, inputBlob, onProgress)

  onProgress?.('Polishing studio card…')
  return composeStudioCard(cutoutBlob, localRegion, 720)
}

/**
 * Tightly crop an expiry date photo around ONLY the printed date area, preserving its natural
 * wide/compact aspect ratio so the date digits fill the lightbox and detail view crisply.
 * Accepts either a normalized 0..1000 `[ymin, xmin, ymax, xmax]` array (AI-detected, adds small
 * safety margin) or a normalized 0..1 `{ x1, y1, x2, y2 }` object (manual crop, exact frame).
 */
export async function cropExpiryStampPhoto(imageSrc, box, options = {}) {
  if (!imageSrc || !box) throw new Error('Missing photo or date region')
  const img = await loadImageFromSrc(imageSrc)
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height

  let rawX1
  let rawY1
  let rawX2
  let rawY2
  let isManual = Boolean(options.isManualCrop)

  if (Array.isArray(box) && box.length === 4) {
    rawY1 = (box[0] / 1000) * srcH
    rawX1 = (box[1] / 1000) * srcW
    rawY2 = (box[2] / 1000) * srcH
    rawX2 = (box[3] / 1000) * srcW
  } else {
    rawX1 = box.x1 * srcW
    rawY1 = box.y1 * srcH
    rawX2 = box.x2 * srcW
    rawY2 = box.y2 * srcH
    isManual = true
  }

  const bw = Math.max(12, rawX2 - rawX1)
  const bh = Math.max(12, rawY2 - rawY1)

  // Add subtle breathing room around AI-detected date boxes so leading/trailing digits never clip
  const padX = isManual ? 0 : Math.min(srcW * 0.04, Math.max(8, bw * 0.08))
  const padY = isManual ? 0 : Math.min(srcH * 0.04, Math.max(8, bh * 0.14))

  const sx = Math.max(0, Math.round(rawX1 - padX))
  const sy = Math.max(0, Math.round(rawY1 - padY))
  const ex = Math.min(srcW, Math.round(rawX2 + padX))
  const ey = Math.min(srcH, Math.round(rawY2 + padY))
  const sw = Math.max(16, ex - sx)
  const sh = Math.max(16, ey - sy)

  // Scale cleanly for crisp mobile viewing (gently upscale tiny stamps up to 2.2x, cap max at 960px)
  const maxDim = 960
  const targetMinWidth = 720
  let scale = 1
  if (sw < targetMinWidth) {
    scale = Math.min(2.2, targetMinWidth / sw, maxDim / Math.max(sw, sh))
  } else if (Math.max(sw, sh) > maxDim) {
    scale = maxDim / Math.max(sw, sh)
  }

  const outW = Math.max(32, Math.round(sw * scale))
  const outH = Math.max(32, Math.round(sh * scale))

  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)

  return canvas.toDataURL('image/jpeg', 0.9)
}

/**
 * Locate and tightly crop ONLY the printed expiry date stamp from a close-up photo.
 * Returns `{ croppedUrl, found }`. If no AI key is set or no date is detected, returns `{ croppedUrl: null, found: false }`
 * so callers can fall back cleanly to the interactive crop overlay.
 */
export async function extractExpiryStampPhoto(imageSrc, options = {}) {
  if (!imageSrc) throw new Error('No expiry stamp photo provided')
  const { settings = null, manualBox = null, dateBox = null, onProgress = null } = options

  if (manualBox) {
    onProgress?.('Cropping expiry date…')
    const croppedUrl = await cropExpiryStampPhoto(imageSrc, manualBox, { isManualCrop: true })
    return { croppedUrl, found: true }
  }

  if (dateBox) {
    onProgress?.('Cropping to expiry date…')
    const croppedUrl = await cropExpiryStampPhoto(imageSrc, dateBox, { isManualCrop: false })
    return { croppedUrl, found: true }
  }

  if (!settings) {
    return { croppedUrl: null, found: false }
  }

  const provider = settings.aiProvider || 'gemini'
  const hasKey =
    provider === 'openai'
      ? Boolean(settings.openaiApiKey?.trim())
      : Boolean(settings.geminiApiKey?.trim())
  if (!hasKey) {
    return { croppedUrl: null, found: false }
  }

  onProgress?.('Finding expiry date stamp…')
  let localized = null
  try {
    localized = await locateExpiryStamp({ imageSrc, settings })
  } catch {
    localized = null
  }

  if (!localized?.dateBox) {
    return { croppedUrl: null, found: false }
  }

  onProgress?.('Cropping to expiry date…')
  const croppedUrl = await cropExpiryStampPhoto(imageSrc, localized.dateBox, {
    isManualCrop: false,
  })
  return { croppedUrl, found: true }
}

