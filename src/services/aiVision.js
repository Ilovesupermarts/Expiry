import { addDaysFromToday, toDateString } from '../utils/dates'
import { isValidWebhookUrl } from './reminders'

export function hasLocalAiKey(settings) {
  if (!settings) return false
  const provider = settings.aiProvider || 'gemini'
  return provider === 'openai'
    ? Boolean(settings.openaiApiKey?.trim())
    : Boolean(settings.geminiApiKey?.trim())
}

export function hasAiAccess(settings) {
  return Boolean(hasLocalAiKey(settings) || isValidWebhookUrl(settings?.reminderWebhookUrl))
}

async function callAppsScriptAiProxy({ task, frontPhoto, stampPhoto, dateFormat = 'auto', settings }) {
  const webhookUrl = String(settings?.reminderWebhookUrl || '').trim()
  if (!isValidWebhookUrl(webhookUrl)) {
    throw new Error('Family AI service is not connected.')
  }

  const payload = {
    action: 'ai_vision',
    secret: String(settings?.reminderSecret || '').trim(),
    task,
    dateFormat,
  }

  if (frontPhoto) {
    payload.frontPhoto = await ensureJpegDataUrl(frontPhoto, 960)
  }
  if (stampPhoto) {
    payload.stampPhoto = await ensureJpegDataUrl(stampPhoto, 960)
  }

  const res = await fetchWithTimeout(
    webhookUrl,
    {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    },
    35000,
  )

  if (!res.ok) {
    throw new Error('Could not reach the family AI scanner right now. Please try again.')
  }

  let data
  try {
    data = await res.json()
  } catch {
    throw new Error('Could not read response from the family AI scanner.')
  }

  if (!data?.ok) {
    const rawErr = String(data?.error || '')
    if (data?.code === 'AI_NOT_CONFIGURED' || /valid email address/i.test(rawErr)) {
      throw new Error(
        settings?.familyMode
          ? 'AI label reader is not turned on yet — ask your family organizer to update the reminder script, or fill in the details below.'
          : 'To enable AI scanning for family members, paste the updated script from Alerts → One-Time Sender Setup into Google Apps Script and redeploy a new version.',
      )
    }
    if (
      data?.code === 'MISSING_EXTERNAL_REQUEST_SCOPE' ||
      /UrlFetchApp\.fetch|script\.external_request/i.test(rawErr)
    ) {
      throw new Error(
        settings?.familyMode
          ? 'AI label reader needs one-time approval in the family script — ask your family organizer to run doGet once in script.google.com and allow permissions, or fill in the details below.'
          : 'Your Google Apps Script needs permission to connect to Gemini (external requests). Open script.google.com, select doGet → Run to approve the new permission, then deploy a new version.',
      )
    }
    throw new Error(rawErr || 'AI scan failed. You can fill in manually.')
  }

  return data.result || {}
}

function splitDataUrl(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '')
  if (!match) return null
  return { mimeType: match[1], base64: match[2] }
}

function buildVisionPrompt(dateFormat = 'auto', hasStampPhoto = false) {
  const today = toDateString(new Date())
  const formatHint =
    dateFormat === 'DMY'
      ? 'Assume ambiguous numeric dates like 05/06/26 are DD/MM/YY (Day first).'
      : dateFormat === 'MDY'
        ? 'Assume ambiguous numeric dates like 05/06/26 are MM/DD/YY (Month first).'
        : 'Infer DD/MM vs MM/DD from packaging origin/language; if genuinely ambiguous, set confidence to "medium" or "low".'

  const stampField = hasStampPhoto
    ? ',\n  "stampDateBox": [ymin, xmin, ymax, xmax] // tight 0-1000 bounding box of ONLY the printed expiry date stamp in the LAST attached photo (or [] if not found)'
    : ''
  const stampRule = hasStampPhoto
    ? '\n- For stampDateBox, use 0-1000 integer coordinates [ymin, xmin, ymax, xmax] on the LAST attached photo (the date close-up) tightly framing ONLY the printed expiry/best-before date and its immediate label (e.g. "EXP", "BB", "賞味期限") — exclude the rest of the product, hands, and background.'
    : ''

  return `You are a helpful kitchen pantry assistant analyzing food product photos.
Today's date is ${today}.
${formatHint}

Inspect the attached photo(s) (front of food product and/or close-up of expiry date stamp).
Return ONLY valid JSON with these exact keys (no markdown fences):
{
  "name": "Short clear product name (2-5 words)",
  "description": "Brief friendly 1-line description (brand, flavor/type, weight if visible)",
  "expiryDate": "YYYY-MM-DD or empty string if unreadable",
  "rawDateText": "Exact printed date text spotted, e.g. 'BB 18 DEC 26' or ''",
  "dateType": "Best Before" | "Use By" | "Expiry" | "Sell By" | "Estimated",
  "confidence": "high" | "medium" | "low",
  "zone": "fridge" | "shelf" | "freezer",
  "openedDays": number of days item typically stays fresh after opening (integer, e.g. 5)${stampField}
}

Important rules:
- Distinguish MFG/Production dates from EXP/Best Before dates. Only put the expiry/best-before date in expiryDate.
- If only month & year appear (e.g. "08/2027"), use the last day of that month ("2027-08-31").
- If no expiry date is visible at all, leave expiryDate as "" and set confidence to "low".${stampRule}`
}

function parseJsonLoose(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()
  const first = cleaned.indexOf('{')
  const last = cleaned.lastIndexOf('}')
  const slice = first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned
  return JSON.parse(slice)
}

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']

function isRetryableGeminiStatus(status) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504
}

function buildGeminiModelChain(primaryModel) {
  const seen = new Set()
  const chain = []
  for (const candidate of [primaryModel, ...GEMINI_FALLBACK_MODELS]) {
    const m = String(candidate || '').trim()
    if (m && !seen.has(m)) {
      seen.add(m)
      chain.push(m)
    }
  }
  return chain
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function callGeminiModel({ apiKey, model, parts, temperature = 0.2, timeoutMs = 18000 }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`

  return fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature,
          responseMimeType: 'application/json',
        },
      }),
    },
    timeoutMs,
  )
}

async function callGeminiWithFallback({ apiKey, model, parts, temperature = 0.2, timeoutMs = 18000 }) {
  const models = buildGeminiModelChain(model || DEFAULT_GEMINI_MODEL)
  let lastRes = null

  for (let i = 0; i < models.length; i += 1) {
    const targetModel = models[i]
    const maxAttempts = i === 0 ? 2 : 1

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) await sleep(900)
      const res = await callGeminiModel({ apiKey, model: targetModel, parts, temperature, timeoutMs })
      lastRes = res
      if (res.ok) return res
      if (res.status === 404) break
      if (!isRetryableGeminiStatus(res.status)) return res
    }

    if (i < models.length - 1) await sleep(350)
  }

  return lastRes
}

async function analyzeWithGemini({ frontPhoto, stampPhoto, settings }) {
  const apiKey = settings.geminiApiKey.trim()
  const model = settings.geminiModel || DEFAULT_GEMINI_MODEL
  const parts = [{ text: buildVisionPrompt(settings.dateFormat, Boolean(stampPhoto)) }]

  for (const photo of [frontPhoto, stampPhoto]) {
    const parsed = splitDataUrl(photo)
    if (parsed) {
      parts.push({
        inline_data: {
          mime_type: parsed.mimeType,
          data: parsed.base64,
        },
      })
    }
  }

  const res = await callGeminiWithFallback({ apiKey, model, parts, temperature: 0.2 })

  if (!res.ok) {
    if (res.status === 503) {
      throw new Error(
        'Google AI is temporarily busy right now (HTTP 503). Please wait a few seconds and try again.',
      )
    }
    const errText = await res.text()
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`)
  }

  const data = await res.json()
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  return parseJsonLoose(rawText)
}

async function analyzeWithOpenAI({ frontPhoto, stampPhoto, settings }) {
  const apiKey = settings.openaiApiKey.trim()
  const model = settings.openaiModel || 'gpt-4o-mini'
  const content = [{ type: 'text', text: buildVisionPrompt(settings.dateFormat, Boolean(stampPhoto)) }]

  for (const photo of [frontPhoto, stampPhoto]) {
    if (photo && photo.startsWith('data:')) {
      content.push({
        type: 'image_url',
        image_url: { url: photo },
      })
    }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 180)}`)
  }

  const data = await res.json()
  const rawText = data?.choices?.[0]?.message?.content || ''
  return parseJsonLoose(rawText)
}

export async function analyzeFoodPhotos({ frontPhoto, stampPhoto, settings }) {
  const provider = settings.aiProvider || 'gemini'
  const localKey = hasLocalAiKey(settings)
  const canProxy = isValidWebhookUrl(settings?.reminderWebhookUrl)

  if (!localKey && !canProxy) {
    // Demo mode simulation so users can test the full scan UI before adding an API key
    await new Promise((r) => setTimeout(r, 900))
    return {
      isDemo: true,
      name: 'Fresh Grocery Item',
      description: settings?.familyMode
        ? 'Demo AI scan — enter your item details below'
        : 'Demo AI scan — add your free Gemini API key in Settings for real photo reading',
      expiryDate: addDaysFromToday(4),
      rawDateText: 'DEMO STAMP',
      dateType: 'Best Before',
      confidence: 'medium',
      zone: 'fridge',
      openedDays: 5,
      stampDateBox: null,
    }
  }

  let result
  if (localKey) {
    result =
      provider === 'openai'
        ? await analyzeWithOpenAI({ frontPhoto, stampPhoto, settings })
        : await analyzeWithGemini({ frontPhoto, stampPhoto, settings })
  } else {
    result = await callAppsScriptAiProxy({
      task: 'analyze',
      frontPhoto,
      stampPhoto,
      dateFormat: settings.dateFormat || 'auto',
      settings,
    })
  }

  return {
    isDemo: false,
    name: result.name || '',
    description: result.description || '',
    expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(result.expiryDate || '') ? result.expiryDate : '',
    rawDateText: result.rawDateText || '',
    dateType: result.dateType || 'Best Before',
    confidence: ['high', 'medium', 'low'].includes(result.confidence) ? result.confidence : 'medium',
    zone: ['fridge', 'shelf', 'freezer'].includes(result.zone) ? result.zone : 'fridge',
    openedDays: Number(result.openedDays) || 5,
    stampDateBox: stampPhoto ? sanitizeStampDateBox(result.stampDateBox) : null,
  }
}

const packagingCache = new Map()

function buildLocalizationPrompt() {
  return `Locate ONLY the single primary food or drink product packaging in this photo.
Return ONLY valid JSON with these exact keys (no markdown fences):
{
  "productBox": [ymin, xmin, ymax, xmax],
  "shape": "rect" | "contour",
  "corners": [[y, x], [y, x], [y, x], [y, x]],
  "excludeBoxes": [[ymin, xmin, ymax, xmax]]
}

Coordinate rules (integers 0 to 1000, where 0 is top/left edge and 1000 is bottom/right edge):
- productBox: tight bounding box around ONLY the main food/drink packaging itself. Strictly EXCLUDE human hands, thumbs, fingers, wrists holding it, other neighboring or background products, loose caps, bowls, utensils, table surfaces, and cast shadows.
- shape: "rect" ONLY if the packaging silhouette is a clean 4-sided rectangle/quadrilateral (such as a front-facing snack box, tea box, flat packet, or bar). Use "contour" for jars, bottles, cans, yogurt tubs, crinkled pouches, bags, 3D angled cartons with protruding caps, or irregular shapes.
- corners: when shape is "rect", return the 4 outer corners of the packaging in clockwise order [topLeft, topRight, bottomRight, bottomLeft] as [y, x] integers (0-1000). If a finger slightly overlaps one corner, follow the true straight edge of the packaging. When shape is "contour", return [].
- excludeBoxes: list tight [ymin, xmin, ymax, xmax] boxes for any hands, fingers, or separate nearby/background objects that are near or touching the main product packaging (empty array [] if the background is already clean).`
}

async function ensureJpegDataUrl(imageSrc, maxDim = 768) {
  if (!imageSrc) return ''
  let srcToLoad = imageSrc
  let objectUrl = ''

  if (!imageSrc.startsWith('data:') && !imageSrc.startsWith('blob:')) {
    try {
      const res = await fetch(imageSrc)
      if (res.ok) {
        objectUrl = URL.createObjectURL(await res.blob())
        srcToLoad = objectUrl
      }
    } catch {
      // Fall back to direct image load
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      let width = img.naturalWidth || img.width
      let height = img.naturalHeight || img.height
      if (!width || !height) {
        reject(new Error('Invalid image dimensions'))
        return
      }
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width)
          width = maxDim
        } else {
          width = Math.round((width * maxDim) / height)
          height = maxDim
        }
      }
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, width, height)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      reject(new Error('Could not decode photo for packaging detection'))
    }
    img.src = srcToLoad
  })
}

function normalizeBox1000(raw) {
  if (!Array.isArray(raw) || raw.length !== 4) return null
  const nums = raw.map(Number)
  if (nums.some((n) => !Number.isFinite(n))) return null
  const maxVal = Math.max(...nums)
  const scale = maxVal > 0 && maxVal <= 1.05 ? 1000 : 1
  const ymin = Math.max(0, Math.min(1000, Math.round(nums[0] * scale)))
  const xmin = Math.max(0, Math.min(1000, Math.round(nums[1] * scale)))
  const ymax = Math.max(0, Math.min(1000, Math.round(nums[2] * scale)))
  const xmax = Math.max(0, Math.min(1000, Math.round(nums[3] * scale)))
  if (xmax <= xmin || ymax <= ymin) return null
  return [ymin, xmin, ymax, xmax]
}

function sanitizeLocalizationResult(raw) {
  if (!raw || typeof raw !== 'object') return null
  const productBox = normalizeBox1000(raw.productBox)
  if (!productBox) return null
  const [ymin, xmin, ymax, xmax] = productBox
  const bw = xmax - xmin
  const bh = ymax - ymin
  // Reject implausibly tiny boxes (< 8% of frame)
  if (bw < 80 || bh < 80) return null

  const shape = raw.shape === 'rect' ? 'rect' : 'contour'
  let corners = []
  if (shape === 'rect' && Array.isArray(raw.corners) && raw.corners.length === 4) {
    const flat = raw.corners.flat().map(Number)
    if (flat.length === 8 && flat.every(Number.isFinite)) {
      const maxVal = Math.max(...flat)
      const scale = maxVal > 0 && maxVal <= 1.05 ? 1000 : 1
      corners = raw.corners.map(([y, x]) => [
        Math.max(0, Math.min(1000, Math.round(Number(y) * scale))),
        Math.max(0, Math.min(1000, Math.round(Number(x) * scale))),
      ])
    }
  }

  const excludeBoxes = Array.isArray(raw.excludeBoxes)
    ? raw.excludeBoxes
        .map(normalizeBox1000)
        .filter((box) => box && box[2] - box[0] >= 18 && box[3] - box[1] >= 18)
    : []

  return { productBox, shape, corners, excludeBoxes }
}

function sanitizeStampDateBox(rawBox) {
  const box = normalizeBox1000(rawBox)
  if (!box) return null
  const [ymin, xmin, ymax, xmax] = box
  const bw = xmax - xmin
  const bh = ymax - ymin
  // Reject implausibly tiny boxes (< 2.5% wide or < 1.5% tall) or whole-frame boxes (> 95% both axes)
  if (bw < 25 || bh < 15) return null
  if (bw > 950 && bh > 950) return null
  return box
}

async function fetchWithTimeout(url, options, timeoutMs = 12000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function callSingleImageVisionJson({ imageSrc, settings, prompt, maxDim = 768 }) {
  if (!imageSrc || !settings) return null
  const provider = settings.aiProvider || 'gemini'
  const hasKey =
    provider === 'openai'
      ? Boolean(settings.openaiApiKey?.trim())
      : Boolean(settings.geminiApiKey?.trim())
  if (!hasKey) return null

  const model =
    provider === 'openai'
      ? settings.openaiModel || 'gpt-4o-mini'
      : settings.geminiModel || DEFAULT_GEMINI_MODEL

  const dataUrl = await ensureJpegDataUrl(imageSrc, maxDim)

  if (provider === 'openai') {
    const apiKey = settings.openaiApiKey.trim()
    const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    })
    if (!res.ok) return null
    const data = await res.json()
    return parseJsonLoose(data?.choices?.[0]?.message?.content || '')
  }

  const apiKey = settings.geminiApiKey.trim()
  const imgPart = splitDataUrl(dataUrl)
  if (!imgPart) return null
  const parts = [
    { text: prompt },
    { inline_data: { mime_type: imgPart.mimeType, data: imgPart.base64 } },
  ]
  const res = await callGeminiWithFallback({
    apiKey,
    model,
    parts,
    temperature: 0.1,
    timeoutMs: 12000,
  })
  if (!res?.ok) return null
  const data = await res.json()
  return parseJsonLoose(data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
}

function makeImageCacheKey(prefix, imageSrc, settings) {
  const provider = settings?.aiProvider || 'gemini'
  const model =
    provider === 'openai'
      ? settings?.openaiModel || 'gpt-4o-mini'
      : settings?.geminiModel || DEFAULT_GEMINI_MODEL
  return `${prefix}:${provider}:${model}:${imageSrc.length}:${imageSrc.slice(0, 64)}:${imageSrc.slice(-48)}`
}

export async function locateProductPackaging({ imageSrc, settings }) {
  if (!imageSrc || !settings) return null
  const cacheKey = makeImageCacheKey('pkg', imageSrc, settings)
  if (packagingCache.has(cacheKey)) {
    return packagingCache.get(cacheKey)
  }

  const parsed = await callSingleImageVisionJson({
    imageSrc,
    settings,
    prompt: buildLocalizationPrompt(),
    maxDim: 768,
  })
  const sanitized = sanitizeLocalizationResult(parsed)
  if (sanitized) {
    if (packagingCache.size >= 16) {
      const oldestKey = packagingCache.keys().next().value
      packagingCache.delete(oldestKey)
    }
    packagingCache.set(cacheKey, sanitized)
  }
  return sanitized
}

function buildExpiryStampPrompt() {
  return `Locate ONLY the printed expiry / best-before / use-by date stamp area in this photo.
Return ONLY valid JSON with these exact keys (no markdown fences):
{
  "dateBox": [ymin, xmin, ymax, xmax],
  "found": true | false
}

Coordinate rules (integers 0 to 1000, where 0 is top/left edge and 1000 is bottom/right edge):
- dateBox: tight bounding box enclosing ONLY the printed expiry / best-before date and its immediate label (such as "EXP", "BB", "BEST BEFORE", "USE BY", "賞味期限", "消費期限", or the small dedicated white/contrast date strip containing the date).
- Strictly EXCLUDE surrounding product packaging artwork, brand logos, nutrition tables, hands/fingers, and background outside the date strip.
- If both MFG/production date and EXP/best-before date appear, frame ONLY the expiry/best-before date.
- If no expiry date text is visible, set "found": false and "dateBox": [].`
}

export async function locateExpiryStamp({ imageSrc, settings }) {
  if (!imageSrc || !settings) return null
  const cacheKey = makeImageCacheKey('stamp', imageSrc, settings)
  if (packagingCache.has(cacheKey)) {
    return packagingCache.get(cacheKey)
  }

  let parsed = null
  if (hasLocalAiKey(settings)) {
    parsed = await callSingleImageVisionJson({
      imageSrc,
      settings,
      prompt: buildExpiryStampPrompt(),
      maxDim: 960,
    })
  } else if (isValidWebhookUrl(settings?.reminderWebhookUrl)) {
    try {
      parsed = await callAppsScriptAiProxy({
        task: 'locate_stamp',
        stampPhoto: imageSrc,
        settings,
      })
    } catch {
      parsed = null
    }
  }

  if (!parsed || parsed.found === false) return null
  const dateBox = sanitizeStampDateBox(parsed.dateBox)
  if (!dateBox) return null

  const result = { dateBox }
  if (packagingCache.size >= 16) {
    const oldestKey = packagingCache.keys().next().value
    packagingCache.delete(oldestKey)
  }
  packagingCache.set(cacheKey, result)
  return result
}


