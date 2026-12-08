/**
 * Pure pixel-level product packaging isolation & alpha matte refinement.
 * No DOM dependencies so every stage is fast, deterministic, and unit-testable.
 */

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value
}

function smoothstep(edge0, edge1, x) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Validate & normalize a 4-corner convex quadrilateral in clockwise pixel order.
 * Returns null if the polygon is degenerate, non-convex, or disagrees wildly with productBox.
 */
export function normalizeConvexQuad(corners, productBox) {
  if (!Array.isArray(corners) || corners.length !== 4) return null
  const pts = corners.map((pt) => ({ x: Number(pt.x), y: Number(pt.y) }))
  if (pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null

  let pos = 0
  let neg = 0
  let signedArea2 = 0
  for (let i = 0; i < 4; i += 1) {
    const a = pts[i]
    const b = pts[(i + 1) % 4]
    const c = pts[(i + 2) % 4]
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
    if (Math.abs(cross) < 1e-3) return null
    if (cross > 0) pos += 1
    else neg += 1
    signedArea2 += a.x * b.y - b.x * a.y
  }

  // Must be strictly convex
  if (pos !== 4 && neg !== 4) return null

  // In screen coordinates (y down), clockwise has positive signedArea2
  const ordered = signedArea2 > 0 ? pts : [pts[0], pts[3], pts[2], pts[1]]
  const quadArea = Math.abs(signedArea2) * 0.5

  if (productBox) {
    const bw = productBox.x2 - productBox.x1
    const bh = productBox.y2 - productBox.y1
    const boxArea = bw * bh
    if (boxArea <= 0 || quadArea < boxArea * 0.52 || quadArea > boxArea * 1.15) return null

    let qMinX = Infinity
    let qMinY = Infinity
    let qMaxX = -Infinity
    let qMaxY = -Infinity
    for (const p of ordered) {
      if (p.x < qMinX) qMinX = p.x
      if (p.y < qMinY) qMinY = p.y
      if (p.x > qMaxX) qMaxX = p.x
      if (p.y > qMaxY) qMaxY = p.y
    }
    const tolX = Math.max(24, bw * 0.14)
    const tolY = Math.max(24, bh * 0.14)
    if (
      Math.abs(qMinX - productBox.x1) > tolX ||
      Math.abs(qMaxX - productBox.x2) > tolX ||
      Math.abs(qMinY - productBox.y1) > tolY ||
      Math.abs(qMaxY - productBox.y2) > tolY
    ) {
      return null
    }
  }

  return ordered
}

/**
 * Signed distance from point (x, y) to a clockwise convex polygon.
 * Negative = inside, 0 = on edge, positive = outside.
 */
function signedDistanceToConvexPoly(x, y, poly) {
  let maxDist = -Infinity
  const n = poly.length
  for (let i = 0; i < n; i += 1) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const len = Math.hypot(ex, ey)
    if (len < 1e-6) continue
    // In screen coords (y down), outward normal for clockwise edge (a -> b) is (ey, -ex) / len
    const nx = ey / len
    const ny = -ex / len
    const dist = (x - a.x) * nx + (y - a.y) * ny
    if (dist > maxDist) maxDist = dist
  }
  return maxDist
}

/**
 * Detect which sides of productBox have touching/nearby excludeBoxes (hands, other snacks).
 */
export function detectClutterAdjacentSides(productBox, excludeBoxes = []) {
  const adjacent = { left: false, right: false, top: false, bottom: false }
  if (!productBox || !excludeBoxes?.length) return adjacent

  const pw = Math.max(1, productBox.x2 - productBox.x1)
  const ph = Math.max(1, productBox.y2 - productBox.y1)

  for (const ex of excludeBoxes) {
    if (!ex) continue
    const overlapY = ex.y2 > productBox.y1 - ph * 0.04 && ex.y1 < productBox.y2 + ph * 0.04
    const overlapX = ex.x2 > productBox.x1 - pw * 0.04 && ex.x1 < productBox.x2 + pw * 0.04

    if (overlapY && ex.x2 > productBox.x2 && ex.x1 < productBox.x2 + pw * 0.16) {
      adjacent.right = true
    }
    if (overlapY && ex.x1 < productBox.x1 && ex.x2 > productBox.x1 - pw * 0.16) {
      adjacent.left = true
    }
    if (overlapX && ex.y2 > productBox.y2 && ex.y1 < productBox.y2 + ph * 0.16) {
      adjacent.bottom = true
    }
    if (overlapX && ex.y1 < productBox.y1 && ex.y2 > productBox.y1 - ph * 0.16) {
      adjacent.top = true
    }
  }

  return adjacent
}

/**
 * Compute per-side safety margins around productBox (in pixels).
 */
export function computeSafetyMargins(productBox, excludeBoxes, isManualCrop = false) {
  const pw = Math.max(1, productBox.x2 - productBox.x1)
  const ph = Math.max(1, productBox.y2 - productBox.y1)

  if (isManualCrop) {
    return {
      left: Math.max(4, pw * 0.018),
      right: Math.max(4, pw * 0.018),
      top: Math.max(4, ph * 0.018),
      bottom: Math.max(4, ph * 0.018),
    }
  }

  const adj = detectClutterAdjacentSides(productBox, excludeBoxes)
  return {
    left: Math.max(4, pw * (adj.left ? 0.012 : 0.05)),
    right: Math.max(4, pw * (adj.right ? 0.012 : 0.05)),
    top: Math.max(4, ph * (adj.top ? 0.012 : 0.05)),
    bottom: Math.max(4, ph * (adj.bottom ? 0.012 : 0.05)),
  }
}

/**
 * Pick a high-contrast uniform studio backdrop color for IS-Net input suppression
 * by measuring the average luminance along the inner perimeter of the product box.
 */
export function pickContrastingBackdropColor(rgba, width, height, productBox) {
  const x1 = clamp(Math.round(productBox.x1), 0, width - 1)
  const y1 = clamp(Math.round(productBox.y1), 0, height - 1)
  const x2 = clamp(Math.round(productBox.x2), 0, width - 1)
  const y2 = clamp(Math.round(productBox.y2), 0, height - 1)

  const insetX = Math.max(2, Math.round((x2 - x1) * 0.04))
  const insetY = Math.max(2, Math.round((y2 - y1) * 0.04))
  const ix1 = clamp(x1 + insetX, 0, width - 1)
  const ix2 = clamp(x2 - insetX, 0, width - 1)
  const iy1 = clamp(y1 + insetY, 0, height - 1)
  const iy2 = clamp(y2 - insetY, 0, height - 1)

  let sumLuma = 0
  let count = 0
  const samples = 20

  const samplePx = (px, py) => {
    const idx = (py * width + px) * 4
    if (rgba[idx + 3] < 128) return
    sumLuma += 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]
    count += 1
  }

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples
    const sx = Math.round(ix1 + (ix2 - ix1) * t)
    const sy = Math.round(iy1 + (iy2 - iy1) * t)
    samplePx(sx, iy1)
    samplePx(sx, iy2)
    samplePx(ix1, sy)
    samplePx(ix2, sy)
  }

  const avgLuma = count > 0 ? sumLuma / count : 128
  // Bright/white packaging gets a cool dark slate backdrop; colored/dark packaging gets clean off-white
  if (avgLuma > 186) {
    return [72, 78, 86]
  }
  return [244, 241, 235]
}

/**
 * Evaluate how strongly pixel (x, y) belongs to the allowed packaging region [0..1].
 * Keeps the interior of productBox at 1.0 while smoothly suppressing clutter & excludeBoxes outside.
 */
function evaluateRegionWeight(x, y, productBox, margins, quad, excludeBoxes, featherPx) {
  // Distance outside the expanded productBox
  const dxLeft = productBox.x1 - margins.left - x
  const dxRight = x - (productBox.x2 + margins.right)
  const dyTop = productBox.y1 - margins.top - y
  const dyBottom = y - (productBox.y2 + margins.bottom)
  const boxOutside = Math.max(dxLeft, dxRight, dyTop, dyBottom)
  let weight = 1 - smoothstep(0, featherPx, boxOutside)
  if (weight <= 0) return 0

  // If a validated 4-corner convex quad is present, respect the angled box edges too
  if (quad) {
    const minMargin = Math.min(margins.left, margins.right, margins.top, margins.bottom)
    const maxMargin = Math.max(margins.left, margins.right, margins.top, margins.bottom)
    const quadExpand = minMargin === maxMargin ? minMargin : (minMargin + maxMargin) * 0.45
    const quadOutside = signedDistanceToConvexPoly(x, y, quad) - quadExpand
    const quadWeight = 1 - smoothstep(0, featherPx, quadOutside)
    if (quadWeight < weight) weight = quadWeight
    if (weight <= 0) return 0
  }

  // Explicitly suppress excludeBoxes (hands, neighboring snacks) wherever they lie outside core productBox
  if (excludeBoxes?.length) {
    const coreOutside = quad
      ? signedDistanceToConvexPoly(x, y, quad)
      : Math.max(productBox.x1 - x, x - productBox.x2, productBox.y1 - y, y - productBox.y2)

    if (coreOutside > 0) {
      for (const ex of excludeBoxes) {
        if (x >= ex.x1 - 2 && x <= ex.x2 + 2 && y >= ex.y1 - 2 && y <= ex.y2 + 2) {
          // Fade out rapidly right beyond the core product boundary
          const exKeep = 1 - smoothstep(0, Math.max(2, featherPx * 0.65), coreOutside)
          if (exKeep < weight) weight = exKeep
          if (weight <= 0) return 0
        }
      }
    }
  }

  return weight
}

/**
 * Suppress background clutter & hands outside the target packaging region on the focused-crop buffer
 * before passing it to IS-Net so the neural cutout sees a single unambiguous product.
 */
export function suppressExteriorClutter(rgba, width, height, region, backdropRgb) {
  if (!region?.productBox) return
  const { productBox, excludeBoxes = [], isManualCrop = false } = region
  const quad = normalizeConvexQuad(region.corners, productBox)
  const margins = computeSafetyMargins(productBox, excludeBoxes, isManualCrop)
  const featherPx = Math.max(4, Math.round(Math.min(width, height) * 0.008))
  const [br, bg, bb] = backdropRgb

  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4
    for (let x = 0; x < width; x += 1) {
      const w = evaluateRegionWeight(x, y, productBox, margins, quad, excludeBoxes, featherPx)
      if (w >= 0.999) continue
      const idx = row + x * 4
      if (w <= 0.001) {
        rgba[idx] = br
        rgba[idx + 1] = bg
        rgba[idx + 2] = bb
        rgba[idx + 3] = 255
      } else {
        rgba[idx] = Math.round(rgba[idx] * w + br * (1 - w))
        rgba[idx + 1] = Math.round(rgba[idx + 1] * w + bg * (1 - w))
        rgba[idx + 2] = Math.round(rgba[idx + 2] * w + bb * (1 - w))
        rgba[idx + 3] = 255
      }
    }
  }
}

/**
 * 1px morphological erosion on a binary mask (0 or 1).
 */
function erodeBinary1px(src, width, height) {
  const dst = new Uint8Array(width * height)
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x
      if (
        src[i] &&
        src[i - 1] &&
        src[i + 1] &&
        src[i - width] &&
        src[i + width]
      ) {
        dst[i] = 1
      }
    }
  }
  return dst
}

/**
 * Morphological dilation by `radius` pixels (4-connected iterative) on a binary mask.
 */
function dilateBinary(src, width, height, radius = 1) {
  let cur = src
  for (let step = 0; step < radius; step += 1) {
    const next = new Uint8Array(width * height)
    for (let y = 0; y < height; y += 1) {
      const row = y * width
      for (let x = 0; x < width; x += 1) {
        const i = row + x
        if (
          cur[i] ||
          (x > 0 && cur[i - 1]) ||
          (x + 1 < width && cur[i + 1]) ||
          (y > 0 && cur[i - width]) ||
          (y + 1 < height && cur[i + width])
        ) {
          next[i] = 1
        }
      }
    }
    cur = next
  }
  return cur
}

/**
 * Isolate the primary product connected component and remove disconnected background clutter/specks.
 * Mutates `alpha` in place.
 */
function isolatePrimaryComponent(alpha, width, height, hasRegion, targetCx, targetCy) {
  const total = width * height
  const rawBinary = new Uint8Array(total)
  let fgCount = 0
  for (let i = 0; i < total; i += 1) {
    if (alpha[i] >= 128) {
      rawBinary[i] = 1
      fgCount += 1
    }
  }
  if (fgCount < 64) return { keptArea: fgCount }

  // Morphological opening (erode 1px -> dilate 1px) severs 1-2px noise bridges to nearby clutter
  const opened = dilateBinary(erodeBinary1px(rawBinary, width, height), width, height, 1)

  // Check that opening didn't wipe out a super-thin product
  let openedCount = 0
  for (let i = 0; i < total; i += 1) openedCount += opened[i]
  const workingMask = openedCount >= fgCount * 0.4 ? opened : rawBinary

  // 4-connected component labeling with flat typed BFS queue
  const labels = new Int32Array(total)
  const queue = new Int32Array(total)
  const components = []
  let nextLabel = 1

  for (let i = 0; i < total; i += 1) {
    if (!workingMask[i] || labels[i]) continue
    const label = nextLabel
    nextLabel += 1

    let head = 0
    let tail = 0
    queue[tail] = i
    tail += 1
    labels[i] = label

    let area = 0
    let sumX = 0
    let sumY = 0
    let minX = width
    let minY = height
    let maxX = 0
    let maxY = 0
    let touchLeft = false
    let touchRight = false
    let touchTop = false
    let touchBottom = false

    while (head < tail) {
      const idx = queue[head]
      head += 1
      const y = (idx / width) | 0
      const x = idx - y * width

      area += 1
      sumX += x
      sumY += y
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x <= 1) touchLeft = true
      if (x >= width - 2) touchRight = true
      if (y <= 1) touchTop = true
      if (y >= height - 2) touchBottom = true

      if (x > 0 && workingMask[idx - 1] && !labels[idx - 1]) {
        labels[idx - 1] = label
        queue[tail] = idx - 1
        tail += 1
      }
      if (x + 1 < width && workingMask[idx + 1] && !labels[idx + 1]) {
        labels[idx + 1] = label
        queue[tail] = idx + 1
        tail += 1
      }
      if (y > 0 && workingMask[idx - width] && !labels[idx - width]) {
        labels[idx - width] = label
        queue[tail] = idx - width
        tail += 1
      }
      if (y + 1 < height && workingMask[idx + width] && !labels[idx + width]) {
        labels[idx + width] = label
        queue[tail] = idx + width
        tail += 1
      }
    }

    const cx = sumX / area
    const cy = sumY / area
    const maxDist = Math.hypot(width * 0.5, height * 0.5) || 1
    const distNorm = Math.hypot(cx - targetCx, cy - targetCy) / maxDist
    const edgeTouches = (touchLeft ? 1 : 0) + (touchRight ? 1 : 0) + (touchTop ? 1 : 0) + (touchBottom ? 1 : 0)

    // Prefer large, centered components; slightly penalize uncropped border-hugging hands/tables
    const centerWeight = Math.max(0.25, 1 - 0.55 * distNorm)
    const borderPenalty = !hasRegion && edgeTouches >= 2 ? 0.65 : 1.0
    const score = area * centerWeight * borderPenalty

    components.push({ label, area, minX, minY, maxX, maxY, cx, cy, score })
  }

  if (!components.length) return { keptArea: 0 }

  components.sort((a, b) => b.score - a.score)
  const primary = components[0]
  const keptLabels = new Set([primary.label])
  let keptArea = primary.area

  // Only allow a small secondary piece (e.g. a separated bottle cap highlight) if it sits directly
  // adjacent to the primary silhouette inside a known focused packaging region
  const pW = primary.maxX - primary.minX + 1
  const pH = primary.maxY - primary.minY + 1
  const gapX = Math.max(6, pW * 0.03)
  const gapY = Math.max(6, pH * 0.03)

  for (let k = 1; k < components.length; k += 1) {
    const comp = components[k]
    if (comp.area < primary.area * 0.012) continue

    const nearPrimary =
      comp.maxX >= primary.minX - gapX &&
      comp.minX <= primary.maxX + gapX &&
      comp.maxY >= primary.minY - gapY &&
      comp.minY <= primary.maxY + gapY

    if (hasRegion && nearPrimary && comp.area >= primary.area * 0.02) {
      keptLabels.add(comp.label)
      keptArea += comp.area
    } else if (!hasRegion && nearPrimary) {
      // On uncropped photos, only keep a small cap directly centered above/below the primary body
      const horizontallyCentered =
        comp.cx >= primary.minX + pW * 0.15 &&
        comp.cx <= primary.maxX - pW * 0.15 &&
        comp.area <= primary.area * 0.12
      if (horizontallyCentered) {
        keptLabels.add(comp.label)
        keptArea += comp.area
      }
    }
  }

  // Reconstruct keep-gate mask dilated by 1px so crisp corners & anti-aliased edges stay intact
  // without regrowing severed 1-2px noise bridges
  const keepCore = new Uint8Array(total)
  for (let i = 0; i < total; i += 1) {
    if (labels[i] && keptLabels.has(labels[i])) {
      keepCore[i] = 1
    }
  }
  const keepGate = dilateBinary(keepCore, width, height, 1)

  for (let i = 0; i < total; i += 1) {
    if (!keepGate[i]) {
      alpha[i] = 0
    }
  }

  return { keptArea }
}

/**
 * Fill small enclosed transparent holes inside the product packaging (e.g. glossy white highlights
 * mistakenly punctured by IS-Net) while preserving large real openings like jug handles.
 */
function fillSmallInteriorHoles(alpha, width, height, productArea) {
  if (productArea <= 0) return
  const total = width * height
  const visited = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0

  const enqueueBorder = (idx) => {
    if (alpha[idx] < 128 && !visited[idx]) {
      visited[idx] = 1
      queue[tail] = idx
      tail += 1
    }
  }

  // Flood-fill exterior background from all 4 outer edges
  for (let x = 0; x < width; x += 1) {
    enqueueBorder(x)
    enqueueBorder((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueueBorder(y * width)
    enqueueBorder(y * width + (width - 1))
  }

  while (head < tail) {
    const idx = queue[head]
    head += 1
    const y = (idx / width) | 0
    const x = idx - y * width

    if (x > 0 && alpha[idx - 1] < 128 && !visited[idx - 1]) {
      visited[idx - 1] = 1
      queue[tail] = idx - 1
      tail += 1
    }
    if (x + 1 < width && alpha[idx + 1] < 128 && !visited[idx + 1]) {
      visited[idx + 1] = 1
      queue[tail] = idx + 1
      tail += 1
    }
    if (y > 0 && alpha[idx - width] < 128 && !visited[idx - width]) {
      visited[idx - width] = 1
      queue[tail] = idx - width
      tail += 1
    }
    if (y + 1 < height && alpha[idx + width] < 128 && !visited[idx + width]) {
      visited[idx + width] = 1
      queue[tail] = idx + width
      tail += 1
    }
  }

  // Label remaining unvisited transparent pixels (interior holes) and fill small ones
  const maxHoleArea = Math.max(48, Math.round(productArea * 0.035))
  const holeQueue = new Int32Array(total)

  for (let i = 0; i < total; i += 1) {
    if (alpha[i] >= 128 || visited[i]) continue
    let hHead = 0
    let hTail = 0
    holeQueue[hTail] = i
    hTail += 1
    visited[i] = 1

    while (hHead < hTail) {
      const idx = holeQueue[hHead]
      hHead += 1
      const y = (idx / width) | 0
      const x = idx - y * width

      if (x > 0 && alpha[idx - 1] < 128 && !visited[idx - 1]) {
        visited[idx - 1] = 1
        holeQueue[hTail] = idx - 1
        hTail += 1
      }
      if (x + 1 < width && alpha[idx + 1] < 128 && !visited[idx + 1]) {
        visited[idx + 1] = 1
        holeQueue[hTail] = idx + 1
        hTail += 1
      }
      if (y > 0 && alpha[idx - width] < 128 && !visited[idx - width]) {
        visited[idx - width] = 1
        holeQueue[hTail] = idx - width
        hTail += 1
      }
      if (y + 1 < height && alpha[idx + width] < 128 && !visited[idx + width]) {
        visited[idx + width] = 1
        holeQueue[hTail] = idx + width
        hTail += 1
      }
    }

    if (hTail <= maxHoleArea) {
      for (let k = 0; k < hTail; k += 1) {
        alpha[holeQueue[k]] = 255
      }
    }
  }
}

/**
 * Decontaminate semi-transparent edge pixels (0 < alpha < 245) by propagating RGB from
 * solid opaque interior pixels outward. Eliminates white/gray tabletop fringe halos and
 * prevents dark bilinear bleed during canvas scaling.
 */
function decontaminateEdgeColors(rgba, alpha, width, height) {
  const total = width * height
  const valid = new Uint8Array(total)
  for (let i = 0; i < total; i += 1) {
    if (alpha[i] >= 242) valid[i] = 1
  }

  const nextValid = new Uint8Array(total)
  const offsets = [-1, 1, -width, width, -width - 1, -width + 1, width - 1, width + 1]

  // 3 outward propagation passes cover both anti-aliased edge pixels AND a 1px transparent bleed buffer
  for (let pass = 0; pass < 3; pass += 1) {
    nextValid.set(valid)
    for (let y = 1; y < height - 1; y += 1) {
      const row = y * width
      for (let x = 1; x < width - 1; x += 1) {
        const i = row + x
        if (valid[i]) continue
        // Pass 0-1: fix semi-transparent edge pixels; Pass 2: also prime 1px adjacent transparent pixels
        if (pass < 2 && alpha[i] === 0) continue

        let rSum = 0
        let gSum = 0
        let bSum = 0
        let nCount = 0

        for (let k = 0; k < 8; k += 1) {
          const ni = i + offsets[k]
          if (valid[ni]) {
            const p = ni * 4
            rSum += rgba[p]
            gSum += rgba[p + 1]
            bSum += rgba[p + 2]
            nCount += 1
          }
        }

        if (nCount > 0) {
          const p = i * 4
          rgba[p] = Math.round(rSum / nCount)
          rgba[p + 1] = Math.round(gSum / nCount)
          rgba[p + 2] = Math.round(bSum / nCount)
          nextValid[i] = 1
        }
      }
    }
    valid.set(nextValid)
  }

  // Write final alpha back into RGBA buffer
  for (let i = 0; i < total; i += 1) {
    rgba[i * 4 + 3] = alpha[i]
  }
}

/**
 * Full deterministic matte refinement pipeline applied after neural background removal.
 * Mutates `rgba` in place and returns tight foreground bounds `{ x, y, w, h }`.
 */
export function refineCutoutMatte(rgba, width, height, options = {}) {
  const { region = null } = options
  const total = width * height
  const alpha = new Uint8Array(total)

  // 1. Copy alpha and apply optional outer spatial gate when packaging region is known
  const hasRegion = Boolean(region?.productBox)
  const productBox = region?.productBox || null
  const excludeBoxes = region?.excludeBoxes || []
  const quad = hasRegion ? normalizeConvexQuad(region.corners, productBox) : null
  const margins = hasRegion
    ? computeSafetyMargins(productBox, excludeBoxes, Boolean(region.isManualCrop))
    : null

  if (hasRegion) {
    const gateFeather = 2.5
    for (let y = 0; y < height; y += 1) {
      const row = y * width
      for (let x = 0; x < width; x += 1) {
        const i = row + x
        const rawA = rgba[i * 4 + 3]
        if (rawA === 0) continue
        const w = evaluateRegionWeight(x, y, productBox, margins, quad, excludeBoxes, gateFeather)
        alpha[i] = Math.round(rawA * w)
      }
    }
  } else {
    for (let i = 0; i < total; i += 1) {
      alpha[i] = rgba[i * 4 + 3]
    }
  }

  // 2. Adaptive alpha contrast cleanup (eliminates low-alpha misty veil/haze)
  let strongPixels = 0
  for (let i = 0; i < total; i += 1) {
    if (alpha[i] >= 180) strongPixels += 1
  }
  const isFaintGlass = strongPixels < total * 0.01
  const lowCut = isFaintGlass ? 48 : 96
  const highCut = isFaintGlass ? 176 : 216
  const span = highCut - lowCut

  for (let i = 0; i < total; i += 1) {
    const a = alpha[i]
    if (a <= lowCut) {
      alpha[i] = 0
    } else if (a >= highCut) {
      alpha[i] = 255
    } else {
      const t = (a - lowCut) / span
      alpha[i] = Math.round(t * t * (3 - 2 * t) * 255)
    }
  }

  // 3. Primary connected-component isolation (removes hands, neighboring snacks, specks)
  const targetCx = productBox ? (productBox.x1 + productBox.x2) * 0.5 : width * 0.5
  const targetCy = productBox ? (productBox.y1 + productBox.y2) * 0.5 : height * 0.5
  const { keptArea } = isolatePrimaryComponent(alpha, width, height, hasRegion, targetCx, targetCy)

  // 4. Fill small interior holes (glossy highlights on labels/bottles)
  fillSmallInteriorHoles(alpha, width, height, keptArea)

  // 5. Edge color decontamination (removes white/gray tabletop fringe)
  decontaminateEdgeColors(rgba, alpha, width, height)

  // 6. Compute tight confident bounds (alpha >= 140) + 2px anti-aliased rim padding
  return findTightAlphaBounds(alpha, width, height, 140)
}

export function findTightAlphaBounds(alpha, width, height, threshold = 140) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    const row = y * width
    for (let x = 0; x < width; x += 1) {
      if (alpha[row + x] >= threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: width, h: height }
  }

  const x = Math.max(0, minX - 2)
  const y = Math.max(0, minY - 2)
  const x2 = Math.min(width - 1, maxX + 2)
  const y2 = Math.min(height - 1, maxY + 2)

  return {
    x,
    y,
    w: x2 - x + 1,
    h: y2 - y + 1,
  }
}
