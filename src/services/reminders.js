import expiryScriptTemplate from '../../apps-script/ExpiryReminder.gs?raw'
import { formatReadableDate, formatZoneLabel, getDaysRemaining } from '../utils/dates'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SYNCED_THUMBS_KEY = 'kitchen_shelf_synced_thumbs_v1'
const MAX_EMAIL_THUMBS = 50

export function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim())
}

export function isValidWebhookUrl(url) {
  const trimmed = String(url || '').trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function isReminderServiceConfigured(settings) {
  return Boolean(
    settings &&
      isValidWebhookUrl(settings.reminderWebhookUrl) &&
      isValidEmail(settings.reminderEmail),
  )
}

export function getUrgentItems(items, defaultLeadDays = 5) {
  return items
    .filter((item) => item.status === 'active' && item.expiryDate)
    .map((item) => ({
      ...item,
      daysLeft: getDaysRemaining(item.expiryDate),
    }))
    .filter((item) => item.daysLeft !== null && item.daysLeft <= (item.remindDaysBefore ?? defaultLeadDays))
    .sort((a, b) => a.daysLeft - b.daysLeft)
}

export async function requestNotificationAccess() {
  if (typeof Notification === 'undefined') {
    return { supported: false, permission: 'unsupported' }
  }
  const permission = await Notification.requestPermission()
  return { supported: true, permission }
}

export function triggerBrowserAlert(urgentItems) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false
  }
  if (!urgentItems.length) {
    new Notification('Kitchen Shelf', {
      body: 'Everything on your shelf looks fresh right now!',
    })
    return true
  }
  const first = urgentItems[0]
  const more = urgentItems.length > 1 ? ` + ${urgentItems.length - 1} more` : ''
  new Notification(`Eat soon: ${first.name}${more}`, {
    body: `${formatZoneLabel(first.zone, first.customLocation)} · Expires ${formatReadableDate(first.expiryDate)}`,
  })
  return true
}

export function buildMailtoDigestUrl(urgentItems, email = '') {
  const subject = urgentItems.length
    ? `Kitchen Shelf: ${urgentItems.length} item${urgentItems.length === 1 ? '' : 's'} expiring soon`
    : 'Kitchen Shelf Summary'

  const lines = urgentItems.length
    ? urgentItems.map((item) => {
        const when =
          item.daysLeft < 0
            ? `EXPIRED ${Math.abs(item.daysLeft)}d ago`
            : item.daysLeft === 0
              ? 'USE TODAY'
              : `in ${item.daysLeft} day(s)`
        const locationText = formatZoneLabel(item.zone, item.customLocation)
        const detailsSuffix = item.storageDetails ? ` (${item.storageDetails})` : ''
        return `- ${item.name} (${when} · ${formatReadableDate(item.expiryDate)}) — ${locationText}${detailsSuffix}`
      })
    : ['No items expiring soon right now!']

  const body = `Hi!\n\nHere is your Kitchen Shelf reminder:\n\n${lines.join('\n')}\n\n— Sent from Kitchen Shelf`
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`
}

export function stripItemsForReminderSync(items) {
  return (Array.isArray(items) ? items : []).map((item) => ({
    id: item.id || '',
    name: item.name || 'Unnamed Food',
    description: item.description || '',
    expiryDate: item.expiryDate || '',
    zone: item.zone === 'other' ? (item.customLocation?.trim() || 'Others') : item.zone || 'fridge',
    customLocation: item.customLocation || '',
    storageDetails: item.storageDetails || '',
    opened: Boolean(item.opened),
    remindDaysBefore: item.remindDaysBefore ?? null,
    status: item.status || 'active',
  }))
}

function getPhotoFingerprint(src) {
  const s = String(src || '')
  if (!s) return ''
  return `${s.length}:${s.slice(0, 40)}:${s.slice(-24)}`
}

function loadSyncedThumbCache(scopeKey) {
  try {
    const raw = localStorage.getItem(SYNCED_THUMBS_KEY)
    if (!raw) return {}
    const all = JSON.parse(raw)
    return all && typeof all[scopeKey] === 'object' ? all[scopeKey] : {}
  } catch {
    return {}
  }
}

function saveSyncedThumbCache(scopeKey, map) {
  try {
    const raw = localStorage.getItem(SYNCED_THUMBS_KEY)
    const all = raw ? JSON.parse(raw) : {}
    if (map) {
      all[scopeKey] = map
    } else {
      delete all[scopeKey]
    }
    localStorage.setItem(SYNCED_THUMBS_KEY, JSON.stringify(all))
  } catch {
    // Non-fatal cache write failure
  }
}

/**
 * Center-crops a product photo into a crisp 1:1 square JPEG (~4–6 KB)
 * composited onto Kitchen Shelf's warm paper cream so transparent packaging
 * cutouts render cleanly inside Gmail, Apple Mail, and Outlook.
 */
export function createSquareEmailThumbnail(src, size = 140, quality = 0.72) {
  return new Promise((resolve) => {
    if (!src || typeof document === 'undefined') {
      resolve('')
      return
    }
    const img = new Image()
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous'
    }
    img.onerror = () => resolve('')
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width
        const h = img.naturalHeight || img.height
        if (!w || !h) {
          resolve('')
          return
        }
        const side = Math.min(w, h)
        const sx = Math.floor((w - side) / 2)
        const sy = Math.floor((h - side) / 2)

        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve('')
          return
        }
        ctx.fillStyle = '#FAF6EC'
        ctx.fillRect(0, 0, size, size)
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)

        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        const b64 = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : ''
        resolve(b64)
      } catch {
        resolve('')
      }
    }
    img.src = src
  })
}

async function buildThumbnailsPayload(items, scopeKey, forceAll) {
  const cached = forceAll ? {} : loadSyncedThumbCache(scopeKey)
  const activeWithPhotos = (Array.isArray(items) ? items : [])
    .filter((item) => item && item.status !== 'consumed' && item.status !== 'discarded' && item.id && item.photoUrl)
    .sort((a, b) => {
      const da = getDaysRemaining(a.expiryDate) ?? 99999
      const db = getDaysRemaining(b.expiryDate) ?? 99999
      return da - db
    })
    .slice(0, MAX_EMAIL_THUMBS)

  const thumbnails = {}
  const nextFingerprints = {}

  for (const item of activeWithPhotos) {
    const fp = getPhotoFingerprint(item.photoUrl)
    nextFingerprints[item.id] = fp
    if (!forceAll && cached[item.id] === fp) {
      continue
    }
    const b64 = await createSquareEmailThumbnail(item.photoUrl)
    if (b64) {
      thumbnails[item.id] = b64
    }
  }

  return { thumbnails, nextFingerprints }
}

export async function syncItemsToReminderService({
  webhookUrl,
  secret = '',
  email,
  items = [],
  defaultRemindDays = 5,
  summaryMode = 'full',
  action = 'sync',
  forceAllThumbs = false,
}) {
  const cleanUrl = String(webhookUrl || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()

  if (!isValidWebhookUrl(cleanUrl)) {
    throw new Error('Paste your Google Apps Script Web App URL under Sender Setup first.')
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Enter a valid email address first.')
  }

  const scopeKey = `${cleanUrl}|${cleanEmail}`
  const isUnsubscribe = action === 'unsubscribe'
  const shouldForceThumbs = Boolean(forceAllThumbs || action === 'test')

  let thumbnails = undefined
  let nextFingerprints = null

  if (!isUnsubscribe) {
    const built = await buildThumbnailsPayload(items, scopeKey, shouldForceThumbs)
    nextFingerprints = built.nextFingerprints
    if (Object.keys(built.thumbnails).length > 0) {
      thumbnails = built.thumbnails
    }
  }

  const appUrl =
    typeof window !== 'undefined' && window.location?.protocol === 'https:'
      ? `${window.location.origin}${window.location.pathname}`
      : ''

  // Use text/plain so the browser sends a simple CORS request without an OPTIONS preflight
  // (Google Apps Script Web Apps do not respond to CORS preflight requests).
  const res = await fetch(cleanUrl, {
    method: 'POST',
    redirect: 'follow',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      action,
      secret: String(secret || '').trim(),
      email: cleanEmail,
      defaultRemindDays: Number(defaultRemindDays) || 5,
      summaryMode: summaryMode === 'urgent' ? 'urgent' : 'full',
      ...(appUrl ? { appUrl } : {}),
      items: stripItemsForReminderSync(items),
      ...(thumbnails ? { thumbnails } : {}),
    }),
  })

  if (!res.ok) {
    throw new Error(
      `Reminder service returned HTTP ${res.status}. Make sure the Apps Script Web App is deployed with "Who has access: Anyone".`,
    )
  }

  let data
  try {
    data = await res.json()
  } catch {
    throw new Error(
      'Could not read response from Apps Script. Make sure "Who has access" is set to "Anyone" and use the .../exec URL.',
    )
  }

  if (!data?.ok) {
    throw new Error(data?.error || 'Reminder service could not save your shelf.')
  }

  if (isUnsubscribe) {
    saveSyncedThumbCache(scopeKey, null)
  } else if (nextFingerprints) {
    saveSyncedThumbCache(scopeKey, nextFingerprints)
  }

  return data
}

const APPS_SCRIPT_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec\/?$/i
const APPS_SCRIPT_ID_RE = /^[A-Za-z0-9_-]{10,200}$/

export function buildFamilyInviteUrl({ webhookUrl, secret = '' }) {
  const cleanUrl = String(webhookUrl || '').trim()
  if (!isValidWebhookUrl(cleanUrl)) return ''
  const cleanSecret = String(secret || '').trim()
  const base = `${window.location.origin}${window.location.pathname}`

  const scriptMatch = cleanUrl.match(APPS_SCRIPT_URL_RE)
  if (scriptMatch) {
    const scriptId = scriptMatch[1]
    return cleanSecret
      ? `${base}#join/${scriptId}/${encodeURIComponent(cleanSecret)}`
      : `${base}#join/${scriptId}`
  }

  const params = new URLSearchParams()
  params.set('url', cleanUrl)
  if (cleanSecret) {
    params.set('pin', cleanSecret)
  }
  return `${base}#setup=${params.toString()}`
}

export function buildFamilyInviteShareData({ webhookUrl, secret = '' }) {
  const url = buildFamilyInviteUrl({ webhookUrl, secret })
  if (!url) return null
  const title = 'Kitchen Shelf — Family Setup'
  const text =
    'Join Kitchen Shelf for daily food expiry reminders! Tap the link, enter your email, and press Save & Test Email.'
  return {
    title,
    text,
    url,
    fullMessage: `${text}\n${url}`,
  }
}

export function parseFamilyInviteFromHash(hash) {
  const raw = String(hash || '').trim()

  if (raw.startsWith('#join/')) {
    const [rawId = '', ...rest] = raw.slice('#join/'.length).split('/')
    const scriptId = rawId.trim()
    if (!APPS_SCRIPT_ID_RE.test(scriptId)) return null
    const encodedPin = rest.join('/').trim()
    let pin = ''
    if (encodedPin) {
      try {
        pin = decodeURIComponent(encodedPin).trim()
      } catch {
        pin = encodedPin
      }
    }
    return {
      reminderWebhookUrl: `https://script.google.com/macros/s/${scriptId}/exec`,
      reminderSecret: pin,
      familyMode: true,
    }
  }

  if (!raw.startsWith('#setup=')) return null
  const params = new URLSearchParams(raw.slice('#setup='.length))
  const url = (params.get('url') || '').trim()
  if (!isValidWebhookUrl(url)) return null
  const pin = (params.get('pin') || '').trim()
  return {
    reminderWebhookUrl: url,
    reminderSecret: pin,
    familyMode: true,
  }
}

function escapeSingleQuotedJs(val) {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
}

export function buildAppsScriptSnippet({
  folderName = 'Expiry Pantry',
  email = '',
  secret = '',
  geminiApiKey = '',
  geminiModel = 'gemini-3.5-flash-lite',
  leadDays = 5,
  summaryMode = 'full',
}) {
  const safeFolder = escapeSingleQuotedJs(folderName || 'Expiry Pantry')
  const safeEmail = escapeSingleQuotedJs(email || '')
  const safeSecret = escapeSingleQuotedJs(secret || '')
  const safeGeminiKey = escapeSingleQuotedJs(geminiApiKey || '')
  const safeGeminiModel = escapeSingleQuotedJs(geminiModel || 'gemini-3.5-flash-lite')
  const safeLead = Number(leadDays) || 5
  const safeMode = summaryMode === 'urgent' ? 'urgent' : 'full'

  return expiryScriptTemplate
    .replace(/const FOLDER_NAME = '.*?';/, `const FOLDER_NAME = '${safeFolder}';`)
    .replace(/const RECIPIENT_EMAIL = '.*?';/, `const RECIPIENT_EMAIL = '${safeEmail}';`)
    .replace(/const SYNC_SECRET = '.*?';/, `const SYNC_SECRET = '${safeSecret}';`)
    .replace(/const GEMINI_API_KEY = '.*?';/, `const GEMINI_API_KEY = '${safeGeminiKey}';`)
    .replace(/const GEMINI_MODEL = '.*?';/, `const GEMINI_MODEL = '${safeGeminiModel}';`)
    .replace(/const DEFAULT_REMIND_DAYS = \d+;/, `const DEFAULT_REMIND_DAYS = ${safeLead};`)
    .replace(/const DEFAULT_SUMMARY_MODE = '.*?';/, `const DEFAULT_SUMMARY_MODE = '${safeMode}';`)
}
