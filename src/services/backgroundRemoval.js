/**
 * On-device AI background removal + warm studio card compositing.
 * Uses @imgly/background-removal lazily so the initial bundle stays tiny.
 */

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

function findOpaqueBounds(ctx, width, height) {
  const { data } = ctx.getImageData(0, 0, width, height)
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  let found = false

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4
    for (let x = 0; x < width; x += 1) {
      const alpha = data[rowOffset + x * 4 + 3]
      if (alpha > 24) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        found = true
      }
    }
  }

  if (!found || maxX <= minX || maxY <= minY) {
    return { x: 0, y: 0, w: width, h: height }
  }

  return {
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
  }
}

async function composeStudioCard(cutoutBlob, size = 720) {
  const img = await loadBitmapFromBlob(cutoutBlob)

  // Draw cutout onto temp canvas to measure tight foreground bounds
  const temp = document.createElement('canvas')
  temp.width = img.naturalWidth || img.width
  temp.height = img.naturalHeight || img.height
  const tempCtx = temp.getContext('2d', { willReadFrequently: true })
  tempCtx.drawImage(img, 0, 0)

  const bounds = findOpaqueBounds(tempCtx, temp.width, temp.height)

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

  // Fit foreground nicely with ~9% breathing room on each side
  const padding = size * 0.09
  const maxBox = size - padding * 2
  const scale = Math.min(maxBox / bounds.w, maxBox / bounds.h)
  const drawW = bounds.w * scale
  const drawH = bounds.h * scale
  const drawX = (size - drawW) / 2
  const drawY = (size - drawH) / 2

  // Gentle natural drop shadow beneath the cut-out product
  ctx.save()
  ctx.shadowColor = 'rgba(43, 33, 24, 0.2)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 9
  ctx.drawImage(temp, bounds.x, bounds.y, bounds.w, bounds.h, drawX, drawY, drawW, drawH)
  ctx.restore()

  return canvas.toDataURL('image/jpeg', 0.86)
}

export async function removePhotoBackground(imageSrc, onProgress) {
  if (!imageSrc) throw new Error('No photo provided')

  onProgress?.('Loading AI cutout engine…')
  const { removeBackground } = await import('@imgly/background-removal')
  const inputBlob = await sourceToBlob(imageSrc)

  const cutoutBlob = await removeBackground(inputBlob, {
    model: 'isnet_quint8',
    output: {
      format: 'image/png',
      quality: 0.9,
    },
    progress: (key, current, total) => {
      if (!onProgress) return
      if (key.startsWith('fetch:') && total > 0) {
        const pct = Math.min(99, Math.round((current / total) * 100))
        onProgress(`Caching AI cutout model… ${pct}%`)
      } else if (key.startsWith('compute:')) {
        onProgress('Cutting out product…')
      }
    },
  })

  onProgress?.('Polishing studio card…')
  return composeStudioCard(cutoutBlob, 720)
}
