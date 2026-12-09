import expiryScriptTemplate from '../../apps-script/ExpiryReminder.gs?raw'
import { formatReadableDate, formatZoneLabel, getDaysRemaining } from '../utils/dates'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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
    body: `${formatZoneLabel(first.zone)} · Expires ${formatReadableDate(first.expiryDate)}`,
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
        return `- ${item.name} (${when} · ${formatReadableDate(item.expiryDate)}) — ${formatZoneLabel(
          item.zone,
        )}`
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
    zone: item.zone || 'fridge',
    opened: Boolean(item.opened),
    remindDaysBefore: item.remindDaysBefore ?? null,
    status: item.status || 'active',
  }))
}

export async function syncItemsToReminderService({
  webhookUrl,
  secret = '',
  email,
  items = [],
  defaultRemindDays = 5,
  action = 'sync',
}) {
  const cleanUrl = String(webhookUrl || '').trim()
  const cleanEmail = String(email || '').trim().toLowerCase()

  if (!isValidWebhookUrl(cleanUrl)) {
    throw new Error('Paste your Google Apps Script Web App URL under Sender Setup first.')
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error('Enter a valid email address first.')
  }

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
      items: stripItemsForReminderSync(items),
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

  return data
}

export function buildFamilyInviteUrl({ webhookUrl, secret = '' }) {
  const cleanUrl = String(webhookUrl || '').trim()
  if (!isValidWebhookUrl(cleanUrl)) return ''
  const params = new URLSearchParams()
  params.set('url', cleanUrl)
  if (secret && secret.trim()) {
    params.set('pin', secret.trim())
  }
  const base = `${window.location.origin}${window.location.pathname}`
  return `${base}#setup=${params.toString()}`
}

export function parseFamilyInviteFromHash(hash) {
  const raw = String(hash || '')
  if (!raw.startsWith('#setup=')) return null
  const params = new URLSearchParams(raw.slice('#setup='.length))
  const url = (params.get('url') || '').trim()
  if (!isValidWebhookUrl(url)) return null
  const pin = (params.get('pin') || '').trim()
  return {
    reminderWebhookUrl: url,
    reminderSecret: pin,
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
  leadDays = 5,
}) {
  const safeFolder = escapeSingleQuotedJs(folderName || 'Expiry Pantry')
  const safeEmail = escapeSingleQuotedJs(email || '')
  const safeSecret = escapeSingleQuotedJs(secret || '')
  const safeLead = Number(leadDays) || 5

  return expiryScriptTemplate
    .replace(/const FOLDER_NAME = '.*?';/, `const FOLDER_NAME = '${safeFolder}';`)
    .replace(/const RECIPIENT_EMAIL = '.*?';/, `const RECIPIENT_EMAIL = '${safeEmail}';`)
    .replace(/const SYNC_SECRET = '.*?';/, `const SYNC_SECRET = '${safeSecret}';`)
    .replace(/const DEFAULT_REMIND_DAYS = \d+;/, `const DEFAULT_REMIND_DAYS = ${safeLead};`)
}
