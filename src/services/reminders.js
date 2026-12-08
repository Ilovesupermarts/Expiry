import { formatReadableDate, formatZoneLabel, getDaysRemaining } from '../utils/dates'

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

export function buildAppsScriptSnippet({ folderName = 'Expiry Pantry', email = '', leadDays = 5 }) {
  const safeFolder = String(folderName || 'Expiry Pantry').replace(/'/g, "\\'")
  const safeEmail = String(email || '').replace(/'/g, "\\'")
  return `const FOLDER_NAME = '${safeFolder}';
const INVENTORY_FILE = 'inventory.json';
const RECIPIENT_EMAIL = '${safeEmail}'; // blank = your Google account email
const DEFAULT_REMIND_DAYS = ${Number(leadDays) || 5};

function sendExpiryDigest() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!folders.hasNext()) return;
  const files = folders.next().getFilesByName(INVENTORY_FILE);
  if (!files.hasNext()) return;

  const data = JSON.parse(files.next().getBlob().getDataAsString('UTF-8'));
  const items = Array.isArray(data) ? data : data.items || [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const urgent = items
    .filter(function(i) { return i && i.status === 'active' && i.expiryDate; })
    .map(function(i) {
      const p = i.expiryDate.split('-').map(Number);
      const diff = Math.round((new Date(p[0], p[1]-1, p[2]) - today) / 86400000);
      return { item: i, diff: diff };
    })
    .filter(function(x) { return x.diff <= (x.item.remindDaysBefore || DEFAULT_REMIND_DAYS); })
    .sort(function(a, b) { return a.diff - b.diff; });

  if (!urgent.length) return;

  const list = urgent.map(function(x) {
    const label = x.diff < 0 ? 'EXPIRED' : x.diff === 0 ? 'USE TODAY' : x.diff + ' DAYS LEFT';
    return '• [' + label + '] ' + x.item.name + ' (' + (x.item.zone || 'Kitchen') + ') — ' + x.item.expiryDate;
  }).join('\\n');

  MailApp.sendEmail(
    RECIPIENT_EMAIL || Session.getActiveUser().getEmail(),
    'Kitchen Shelf: ' + urgent.length + ' food item(s) expiring soon',
    'Eat these first before they go to waste:\\n\\n' + list
  );
}`
}
