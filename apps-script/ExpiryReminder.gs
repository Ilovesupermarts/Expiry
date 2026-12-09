/**
 * Kitchen Shelf — Automated Daily Expiry Email Reminder (Google Apps Script)
 *
 * Supports multi-user family reminders from one dedicated sender account
 * (e.g. expiryfood@gmail.com): each family member enters their own email in
 * the app, their shelf syncs privately under their email, and every morning
 * this script emails each person ONLY their own expiring food.
 *
 * One-time setup (100% free, runs in your sender Google account):
 * 1. Sign into https://script.google.com with your sender Gmail (e.g. expiryfood@gmail.com)
 *    and click "New project".
 * 2. Paste this script. Set SYNC_SECRET to a shared family passcode (recommended).
 * 3. Click "Deploy" -> "New deployment" -> Type: "Web app":
 *      - Execute as: Me (your sender Gmail)
 *      - Who has access: Anyone
 *    Authorize Drive + Mail when prompted, and copy the Web app URL (.../exec).
 * 4. Open "Triggers" (clock icon on the left) -> "Add Trigger":
 *      - Function: sendExpiryDigest
 *      - Event source: Time-driven
 *      - Type: Day timer -> 8am to 9am
 * 5. Paste the Web app URL and family passcode into the app's Alerts tab,
 *    then share the Family Setup Link with anyone else in your household.
 */

const FOLDER_NAME = 'Expiry Pantry';
const SUBSCRIBERS_FOLDER = 'subscribers';
const INVENTORY_FILE = 'inventory.json'; // Legacy single-user fallback
const RECIPIENT_EMAIL = ''; // Legacy fallback only (blank = sender Google account email)
const SENDER_NAME = 'Kitchen Shelf';
const SYNC_SECRET = ''; // Recommended: set a shared family passcode (e.g. 'kitchen2026')
const ALLOWED_EMAILS = []; // Optional allowlist, e.g. ['you@gmail.com', 'wife@gmail.com']
const DEFAULT_REMIND_DAYS = 5;

function doGet() {
  return jsonResponse({
    ok: true,
    app: 'Kitchen Shelf Reminder Service',
    status: 'ready',
  });
}

function doPost(e) {
  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (SYNC_SECRET && String(payload.secret || '').trim() !== SYNC_SECRET) {
      return jsonResponse({ ok: false, error: 'Invalid family passcode.' });
    }

    const email = normalizeEmail(payload.email);
    if (!email) {
      return jsonResponse({ ok: false, error: 'Please enter a valid email address.' });
    }

    if (ALLOWED_EMAILS.length > 0) {
      const normalizedAllowed = ALLOWED_EMAILS.map(normalizeEmail);
      if (normalizedAllowed.indexOf(email) === -1) {
        return jsonResponse({ ok: false, error: 'This email is not on the allowed family list.' });
      }
    }

    const action = String(payload.action || 'sync').toLowerCase();

    if (action === 'unsubscribe') {
      deleteSubscriberInventory(email);
      return jsonResponse({
        ok: true,
        action: 'unsubscribe',
        email: email,
      });
    }

    const items = Array.isArray(payload.items) ? sanitizeItems(payload.items) : [];
    const leadDays = Number(payload.defaultRemindDays) || DEFAULT_REMIND_DAYS;
    const saved = saveSubscriberInventory(email, items, leadDays);

    if (action === 'test') {
      const urgent = collectUrgentItems(items, leadDays);
      sendDigestEmail(email, urgent, true);
      return jsonResponse({
        ok: true,
        action: 'test',
        email: email,
        itemCount: items.length,
        urgentCount: urgent.length,
        updatedAt: saved.updatedAt,
      });
    }

    return jsonResponse({
      ok: true,
      action: 'sync',
      email: email,
      itemCount: items.length,
      updatedAt: saved.updatedAt,
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : 'Unexpected Apps Script error.',
    });
  }
}

function sendExpiryDigest() {
  const emailed = {};
  const rootFolders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!rootFolders.hasNext()) {
    Logger.log('Folder not found: ' + FOLDER_NAME);
    return;
  }

  const rootFolder = rootFolders.next();

  // 1. Multi-user subscriber files synced via the Web App (Expiry Pantry/subscribers/*.json)
  const subFolders = rootFolder.getFoldersByName(SUBSCRIBERS_FOLDER);
  if (subFolders.hasNext()) {
    const subFolder = subFolders.next();
    const files = subFolder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      if (!file.getName().endsWith('.json')) continue;
      try {
        const data = JSON.parse(file.getBlob().getDataAsString('UTF-8'));
        const email = normalizeEmail(data.email);
        if (!email) continue;
        const items = Array.isArray(data.items) ? data.items : [];
        const leadDays = Number(data.defaultRemindDays) || DEFAULT_REMIND_DAYS;
        const urgent = collectUrgentItems(items, leadDays);
        emailed[email] = true;
        if (urgent.length === 0) {
          Logger.log('No urgent items today for ' + email);
          continue;
        }
        sendDigestEmail(email, urgent, false);
        Logger.log('Sent digest (' + urgent.length + ' items) to ' + email);
      } catch (err) {
        Logger.log('Skipped subscriber file ' + file.getName() + ': ' + err);
      }
    }
  }

  // 2. Legacy single-user fallback (Expiry Pantry/inventory.json)
  const legacyFiles = rootFolder.getFilesByName(INVENTORY_FILE);
  if (legacyFiles.hasNext()) {
    const legacyEmail = normalizeEmail(RECIPIENT_EMAIL || Session.getActiveUser().getEmail());
    if (legacyEmail && !emailed[legacyEmail]) {
      try {
        const raw = legacyFiles.next().getBlob().getDataAsString('UTF-8');
        const data = JSON.parse(raw);
        const items = Array.isArray(data) ? data : data.items || [];
        const urgent = collectUrgentItems(items, DEFAULT_REMIND_DAYS);
        if (urgent.length > 0) {
          sendDigestEmail(legacyEmail, urgent, false);
          Logger.log('Sent legacy digest (' + urgent.length + ' items) to ' + legacyEmail);
        }
      } catch (err) {
        Logger.log('Legacy inventory error: ' + err);
      }
    }
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function normalizeEmail(value) {
  const cleaned = String(value || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) return '';
  return cleaned;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeItems(items) {
  return items.slice(0, 500).map(function (item) {
    return {
      id: String(item.id || ''),
      name: String(item.name || 'Unnamed Food').slice(0, 140),
      description: String(item.description || '').slice(0, 240),
      expiryDate: String(item.expiryDate || '').slice(0, 20),
      zone: String(item.zone || 'fridge').slice(0, 30),
      opened: Boolean(item.opened),
      remindDaysBefore: item.remindDaysBefore ? Number(item.remindDaysBefore) : null,
      status: String(item.status || 'active'),
    };
  });
}

function getOrCreateFolder(name, parent) {
  const iter = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function subscriberFileName(email) {
  return encodeURIComponent(email) + '.json';
}

function saveSubscriberInventory(email, items, defaultRemindDays) {
  const rootFolder = getOrCreateFolder(FOLDER_NAME, null);
  const subFolder = getOrCreateFolder(SUBSCRIBERS_FOLDER, rootFolder);
  const fileName = subscriberFileName(email);

  const record = {
    email: email,
    updatedAt: new Date().toISOString(),
    defaultRemindDays: Number(defaultRemindDays) || DEFAULT_REMIND_DAYS,
    items: items,
  };
  const jsonText = JSON.stringify(record, null, 2);

  const existing = subFolder.getFilesByName(fileName);
  if (existing.hasNext()) {
    existing.next().setContent(jsonText);
  } else {
    subFolder.createFile(fileName, jsonText, MimeType.PLAIN_TEXT);
  }

  return record;
}

function deleteSubscriberInventory(email) {
  const rootFolders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!rootFolders.hasNext()) return;
  const subFolders = rootFolders.next().getFoldersByName(SUBSCRIBERS_FOLDER);
  if (!subFolders.hasNext()) return;
  const files = subFolders.next().getFilesByName(subscriberFileName(email));
  while (files.hasNext()) {
    files.next().setTrashed(true);
  }
}

function collectUrgentItems(items, defaultLeadDays) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const urgent = [];
  items.forEach(function (item) {
    if (!item || item.status === 'consumed' || item.status === 'discarded' || !item.expiryDate) {
      return;
    }
    const parts = String(item.expiryDate).split('-').map(Number);
    if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) {
      return;
    }
    const exp = new Date(parts[0], parts[1] - 1, parts[2]);
    const diffDays = Math.round((exp.getTime() - today.getTime()) / 86400000);
    const leadDays = Number(item.remindDaysBefore || defaultLeadDays || DEFAULT_REMIND_DAYS);

    if (diffDays <= leadDays) {
      const rawZone = String(item.zone || 'kitchen');
      urgent.push({
        name: item.name || 'Unnamed Food',
        description: item.description || '',
        zone: rawZone.charAt(0).toUpperCase() + rawZone.slice(1),
        expiryDate: item.expiryDate,
        diffDays: diffDays,
        opened: Boolean(item.opened),
      });
    }
  });

  urgent.sort(function (a, b) {
    return a.diffDays - b.diffDays;
  });

  return urgent;
}

function sendDigestEmail(toEmail, urgent, isTest) {
  const rowsHtml = urgent
    .map(function (u) {
      let badge = '';
      let bg = '#FFBE3B';
      if (u.diffDays < 0) {
        badge = 'EXPIRED ' + Math.abs(u.diffDays) + 'D AGO';
        bg = '#FF7A6B';
      } else if (u.diffDays === 0) {
        badge = 'USE TODAY';
        bg = '#FF7A6B';
      } else if (u.diffDays === 1) {
        badge = 'TOMORROW';
        bg = '#FF9F43';
      } else {
        badge = u.diffDays + ' DAYS LEFT';
      }
      return (
        '<div style="background:#FFFFFF;border:1px solid #ECE5D6;border-radius:12px;padding:14px 16px;margin-bottom:10px;">' +
        '<span style="display:inline-block;background:' +
        bg +
        ';color:#2D2318;font-weight:700;font-size:12px;padding:3px 9px;border-radius:6px;">' +
        badge +
        '</span>' +
        (u.opened
          ? ' <span style="font-size:12px;color:#7C5E3C;font-weight:600;">• Opened</span>'
          : '') +
        '<h3 style="margin:8px 0 4px;font-size:16px;color:#2D2318;">' +
        escapeHtml(u.name) +
        '</h3>' +
        (u.description
          ? '<p style="margin:0 0 6px;font-style:italic;color:#5E5243;font-size:14px;">' +
            escapeHtml(u.description) +
            '</p>'
          : '') +
        '<p style="margin:0;font-size:13px;color:#6E6254;">Location: <strong>' +
        escapeHtml(u.zone) +
        '</strong> · Date: ' +
        escapeHtml(u.expiryDate) +
        '</p>' +
        '</div>'
      );
    })
    .join('');

  const introHtml =
    urgent.length > 0
      ? urgent.length +
        ' item' +
        (urgent.length === 1 ? '' : 's') +
        ' on your shelf need attention before going to waste:'
      : 'Your Kitchen Shelf email reminders are connected and active! Everything on your shelf looks fresh right now — you will only receive morning emails when items are close to expiring.';

  const htmlBody =
    '<div style="font-family:Georgia,serif;background:#FAF6EC;padding:24px;border-radius:16px;max-width:520px;margin:0 auto;">' +
    '<h2 style="margin:0 0 6px;color:#2D2318;">' +
    (isTest ? 'Kitchen Shelf — Test Reminder' : 'Kitchen Shelf Reminder') +
    '</h2>' +
    '<p style="margin:0 0 18px;font-family:sans-serif;color:#5E5243;font-size:14px;">' +
    introHtml +
    '</p>' +
    (rowsHtml ? '<div style="font-family:sans-serif;">' + rowsHtml + '</div>' : '') +
    '<p style="margin:16px 0 0;font-family:sans-serif;font-size:12px;color:#8B7E6A;">Sent automatically by Kitchen Shelf for ' +
    escapeHtml(toEmail) +
    '.</p>' +
    '</div>';

  const subject =
    isTest && urgent.length === 0
      ? 'Kitchen Shelf: Daily email reminders are connected!'
      : (isTest ? '[Test] ' : '') +
        'Kitchen Shelf: ' +
        urgent.length +
        ' food item' +
        (urgent.length === 1 ? '' : 's') +
        ' expiring soon';

  MailApp.sendEmail({
    to: toEmail,
    name: SENDER_NAME,
    subject: subject,
    htmlBody: htmlBody,
  });
}
