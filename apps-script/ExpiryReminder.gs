/**
 * Kitchen Shelf — Automated Daily Pantry Summary Email (Google Apps Script)
 *
 * Supports multi-user family reminders from one dedicated sender account
 * (e.g. expiryfood@gmail.com): each family member enters their own email in
 * the app, their shelf + tiny private product thumbnails sync under their
 * email, and every morning this script emails each person a formatted daily
 * summary of ONLY their own food, grouped by expiry category with inline photos.
 *
 * One-time setup (100% free, runs in your sender Google account):
 * 1. Sign into https://script.google.com with your sender Gmail (e.g. expiryfood@gmail.com)
 *    and click "New project".
 * 2. Paste this script. Set SYNC_SECRET to a shared family passcode (recommended).
 * 3. Click "Deploy" -> "New deployment" -> Type: "Web app":
 *      - Execute as: Me (your sender Gmail)
 *      - Who has access: Anyone
 *    Authorize Drive, Mail, and external requests when prompted, and copy the Web app URL (.../exec).
 *    (If updating an existing deployment: select "doGet" -> click "Run" once to approve any new
 *     permissions such as AI scanning, then Deploy -> Manage deployments -> Edit -> New version.)
 * 4. Open "Triggers" (clock icon on the left) -> "Add Trigger":
 *      - Function: sendExpiryDigest
 *      - Event source: Time-driven
 *      - Type: Day timer -> 8am to 9am
 * 5. Paste the Web app URL and family passcode into the app's Alerts tab,
 *    then share the Family Setup Link with anyone else in your household.
 */

const FOLDER_NAME = 'Expiry Pantry';
const SUBSCRIBERS_FOLDER = 'subscribers';
const THUMBS_FOLDER = 'thumbs';
const INVENTORY_FILE = 'inventory.json'; // Legacy single-user fallback
const RECIPIENT_EMAIL = ''; // Legacy fallback only (blank = sender Google account email)
const SENDER_NAME = 'Kitchen Shelf';
const APP_URL = 'https://ilovesupermarts.github.io/Expiry/';
const SYNC_SECRET = ''; // Recommended: set a shared family passcode (e.g. 'kitchen2026')
const GEMINI_API_KEY = ''; // Optional: lets invited family phones scan labels & expiry dates without entering an API key
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_EMAILS = []; // Optional allowlist, e.g. ['you@gmail.com', 'wife@gmail.com']
const DEFAULT_REMIND_DAYS = 5;
const DEFAULT_SUMMARY_MODE = 'full'; // 'full' (all items grouped) | 'urgent' (expiring soon only)
const MAX_INLINE_IMAGES = 50;

const EXPIRY_SECTIONS = [
  {
    id: 'tomorrow',
    label: 'Tomorrow',
    icon: '🔥',
    maxDays: 1,
    bg: '#FF7A6B',
    border: '#DC4A3A',
    ink: '#2A0E0A',
    badgeBg: '#FFE2DF',
    badgeInk: '#9E2418',
  },
  {
    id: 'week1',
    label: '1 Week',
    icon: '⏳',
    maxDays: 7,
    bg: '#FFA95C',
    border: '#DD7C26',
    ink: '#2E1704',
    badgeBg: '#FFF1DC',
    badgeInk: '#9A4E07',
  },
  {
    id: 'week2',
    label: '2 Weeks',
    icon: '🗓️',
    maxDays: 14,
    bg: '#FFD447',
    border: '#D9A00C',
    ink: '#2B1F04',
    badgeBg: '#FFF7D6',
    badgeInk: '#7E5A00',
  },
  {
    id: 'month1',
    label: '1 Month',
    icon: '🌿',
    maxDays: 30,
    bg: '#C9E865',
    border: '#8FB526',
    ink: '#1E2B06',
    badgeBg: '#EFF8D1',
    badgeInk: '#3F590A',
  },
  {
    id: 'month2',
    label: '2 Months',
    icon: '🍃',
    maxDays: 90,
    bg: '#9BE8BE',
    border: '#4FB57D',
    ink: '#103622',
    badgeBg: '#E3F8EC',
    badgeInk: '#145C36',
  },
  {
    id: 'month3plus',
    label: 'More than 3 Months',
    icon: '📦',
    maxDays: Infinity,
    bg: '#9AD5F8',
    border: '#4EA0D4',
    ink: '#0F2B40',
    badgeBg: '#E3F3FD',
    badgeInk: '#154B6E',
  },
];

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

    const action = String(payload.action || 'sync').toLowerCase();

    if (action === 'ai_vision') {
      return jsonResponse(handleAiVisionProxy(payload));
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
    const summaryMode = payload.summaryMode === 'urgent' ? 'urgent' : 'full';
    const appUrl = sanitizeAppUrl(payload.appUrl) || APP_URL;

    const saved = saveSubscriberInventory(email, items, leadDays, summaryMode, appUrl);

    if (payload.thumbnails && typeof payload.thumbnails === 'object') {
      saveSubscriberThumbnails(email, payload.thumbnails, items);
    } else {
      cleanupSubscriberThumbnails(email, items);
    }

    if (action === 'test') {
      const result = sendSummaryForSubscriber(
        email,
        items,
        leadDays,
        summaryMode,
        appUrl,
        true
      );
      return jsonResponse({
        ok: true,
        action: 'test',
        email: email,
        itemCount: items.length,
        includedCount: result.includedCount,
        embeddedImages: result.embeddedImages,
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
    const message = err && err.message ? String(err.message) : 'Unexpected Apps Script error.';
    if (/UrlFetchApp\.fetch|script\.external_request/i.test(message)) {
      return jsonResponse({
        ok: false,
        code: 'MISSING_EXTERNAL_REQUEST_SCOPE',
        error:
          'Apps Script needs external request permission for AI scanning. In script.google.com, select doGet -> Run to approve permissions, then deploy a new version.',
      });
    }
    return jsonResponse({
      ok: false,
      error: message,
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
        const summaryMode = data.summaryMode === 'urgent' ? 'urgent' : DEFAULT_SUMMARY_MODE;
        const appUrl = sanitizeAppUrl(data.appUrl) || APP_URL;
        emailed[email] = true;

        const result = sendSummaryForSubscriber(
          email,
          items,
          leadDays,
          summaryMode,
          appUrl,
          false
        );
        if (result.sent) {
          Logger.log(
            'Sent ' +
              summaryMode +
              ' summary (' +
              result.includedCount +
              ' items, ' +
              result.embeddedImages +
              ' photos) to ' +
              email
          );
        } else {
          Logger.log('No items to email today for ' + email);
        }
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
        const result = sendSummaryForSubscriber(
          legacyEmail,
          items,
          DEFAULT_REMIND_DAYS,
          DEFAULT_SUMMARY_MODE,
          APP_URL,
          false
        );
        if (result.sent) {
          Logger.log('Sent legacy summary (' + result.includedCount + ' items) to ' + legacyEmail);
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

function sanitizeAppUrl(value) {
  const cleaned = String(value || '').trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(cleaned)) return cleaned;
  return '';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeThumbFileName(itemId) {
  const cleaned = String(itemId || '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 90);
  return (cleaned || 'item') + '.jpg';
}

function sanitizeItems(items) {
  return items.slice(0, 500).map(function (item) {
    return {
      id: String(item.id || ''),
      name: String(item.name || 'Unnamed Food').slice(0, 140),
      description: String(item.description || '').slice(0, 240),
      expiryDate: String(item.expiryDate || '').slice(0, 20),
      zone: String(item.zone || 'fridge').slice(0, 60),
      storageDetails: String(item.storageDetails || '').slice(0, 240),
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

function subscriberThumbFolderName(email) {
  return encodeURIComponent(email);
}

function saveSubscriberInventory(email, items, defaultRemindDays, summaryMode, appUrl) {
  const rootFolder = getOrCreateFolder(FOLDER_NAME, null);
  const subFolder = getOrCreateFolder(SUBSCRIBERS_FOLDER, rootFolder);
  const fileName = subscriberFileName(email);

  const record = {
    email: email,
    updatedAt: new Date().toISOString(),
    defaultRemindDays: Number(defaultRemindDays) || DEFAULT_REMIND_DAYS,
    summaryMode: summaryMode === 'urgent' ? 'urgent' : 'full',
    appUrl: appUrl || APP_URL,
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

function getSubscriberThumbsFolder(email, createIfMissing) {
  const rootFolders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!rootFolders.hasNext()) {
    if (!createIfMissing) return null;
  }
  const rootFolder = createIfMissing ? getOrCreateFolder(FOLDER_NAME, null) : rootFolders.next();

  const subIter = rootFolder.getFoldersByName(SUBSCRIBERS_FOLDER);
  if (!subIter.hasNext() && !createIfMissing) return null;
  const subFolder = createIfMissing
    ? getOrCreateFolder(SUBSCRIBERS_FOLDER, rootFolder)
    : subIter.next();

  const thumbsRootIter = subFolder.getFoldersByName(THUMBS_FOLDER);
  if (!thumbsRootIter.hasNext() && !createIfMissing) return null;
  const thumbsRoot = createIfMissing
    ? getOrCreateFolder(THUMBS_FOLDER, subFolder)
    : thumbsRootIter.next();

  const userFolderName = subscriberThumbFolderName(email);
  const userIter = thumbsRoot.getFoldersByName(userFolderName);
  if (!userIter.hasNext() && !createIfMissing) return null;
  return createIfMissing ? getOrCreateFolder(userFolderName, thumbsRoot) : userIter.next();
}

function saveSubscriberThumbnails(email, thumbnailsObj, items) {
  const keys = Object.keys(thumbnailsObj || {});
  if (keys.length === 0) {
    cleanupSubscriberThumbnails(email, items);
    return;
  }

  const userThumbsFolder = getSubscriberThumbsFolder(email, true);
  keys.slice(0, MAX_INLINE_IMAGES + 10).forEach(function (itemId) {
    const raw = String(thumbnailsObj[itemId] || '').trim();
    if (!raw || raw.length > 120000) return;
    try {
      const b64 = raw.indexOf('base64,') !== -1 ? raw.split('base64,')[1] : raw;
      const bytes = Utilities.base64Decode(b64);
      const fileName = safeThumbFileName(itemId);
      const existing = userThumbsFolder.getFilesByName(fileName);
      while (existing.hasNext()) {
        existing.next().setTrashed(true);
      }
      const blob = Utilities.newBlob(bytes, 'image/jpeg', fileName);
      userThumbsFolder.createFile(blob);
    } catch (err) {
      Logger.log('Skipped thumbnail for ' + itemId + ': ' + err);
    }
  });

  cleanupSubscriberThumbnails(email, items);
}

function cleanupSubscriberThumbnails(email, items) {
  const userThumbsFolder = getSubscriberThumbsFolder(email, false);
  if (!userThumbsFolder) return;

  const activeNames = {};
  (items || []).forEach(function (item) {
    if (item && item.status !== 'consumed' && item.status !== 'discarded' && item.id) {
      activeNames[safeThumbFileName(item.id)] = true;
    }
  });

  const files = userThumbsFolder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (!activeNames[file.getName()]) {
      file.setTrashed(true);
    }
  }
}

function loadSubscriberInlineImages(email, orderedItems) {
  const cidByItemId = {};
  const inlineImages = {};
  let embeddedCount = 0;

  const userThumbsFolder = getSubscriberThumbsFolder(email, false);
  if (!userThumbsFolder) {
    return { cidByItemId: cidByItemId, inlineImages: inlineImages, embeddedCount: 0 };
  }

  const fileMap = {};
  const files = userThumbsFolder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    fileMap[f.getName()] = f;
  }

  for (let i = 0; i < orderedItems.length && embeddedCount < MAX_INLINE_IMAGES; i += 1) {
    const item = orderedItems[i];
    if (!item || !item.id) continue;
    const fileName = safeThumbFileName(item.id);
    const file = fileMap[fileName];
    if (!file) continue;
    try {
      const cid = 'thumb_' + embeddedCount;
      const blob = file.getBlob().setName(cid + '.jpg');
      inlineImages[cid] = blob;
      cidByItemId[item.id] = cid;
      embeddedCount += 1;
    } catch (err) {
      Logger.log('Could not read thumbnail ' + fileName + ': ' + err);
    }
  }

  return {
    cidByItemId: cidByItemId,
    inlineImages: inlineImages,
    embeddedCount: embeddedCount,
  };
}

function deleteSubscriberInventory(email) {
  const rootFolders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!rootFolders.hasNext()) return;
  const subFolders = rootFolders.next().getFoldersByName(SUBSCRIBERS_FOLDER);
  if (!subFolders.hasNext()) return;
  const subFolder = subFolders.next();

  const files = subFolder.getFilesByName(subscriberFileName(email));
  while (files.hasNext()) {
    files.next().setTrashed(true);
  }

  const userThumbsFolder = getSubscriberThumbsFolder(email, false);
  if (userThumbsFolder) {
    userThumbsFolder.setTrashed(true);
  }
}

function computeDiffDays(expiryDateStr, today) {
  if (!expiryDateStr) return null;
  const parts = String(expiryDateStr).split('-').map(Number);
  if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) {
    return null;
  }
  const exp = new Date(parts[0], parts[1] - 1, parts[2]);
  exp.setHours(0, 0, 0, 0);
  return Math.round((exp.getTime() - today.getTime()) / 86400000);
}

function formatShortDate(expiryDateStr, todayYear) {
  if (!expiryDateStr) return 'No date';
  const parts = String(expiryDateStr).split('-').map(Number);
  if (parts.length !== 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) {
    return expiryDateStr;
  }
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const mName = months[parts[1] - 1] || '';
  if (parts[0] !== todayYear) {
    return mName + ' ' + parts[2] + ', ' + parts[0];
  }
  return mName + ' ' + parts[2];
}

function formatBadgeLabel(diffDays) {
  if (diffDays === null) return 'NO DATE';
  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return abs === 1 ? 'EXPIRED 1D AGO' : 'EXPIRED ' + abs + 'D AGO';
  }
  if (diffDays === 0) return 'USE TODAY';
  if (diffDays === 1) return 'TOMORROW';
  if (diffDays <= 7) return diffDays + ' DAYS LEFT';
  if (diffDays <= 30) return diffDays + ' DAYS';
  const months = Math.max(1, Math.round(diffDays / 30));
  return months === 1 ? '1 MONTH' : months + ' MONTHS';
}

function getZoneStyle(zone) {
  const raw = String(zone || 'fridge').trim();
  const z = raw.toLowerCase();
  if (z === 'shelf') return { label: 'Shelf', bg: '#FFF2E3', ink: '#7A3F06' };
  if (z === 'freezer') return { label: 'Freezer', bg: '#E7F9F0', ink: '#15573A' };
  if (z === 'fridge') return { label: 'Fridge', bg: '#E6F5FE', ink: '#145075' };
  if (z === 'other') return { label: 'Others', bg: '#F2ECFE', ink: '#513787' };
  return {
    label: raw || 'Kitchen',
    bg: '#F2ECFE',
    ink: '#513787',
  };
}

function getSectionForDays(diffDays) {
  if (diffDays === null) return EXPIRY_SECTIONS[EXPIRY_SECTIONS.length - 1];
  for (let i = 0; i < EXPIRY_SECTIONS.length; i += 1) {
    if (diffDays <= EXPIRY_SECTIONS[i].maxDays) return EXPIRY_SECTIONS[i];
  }
  return EXPIRY_SECTIONS[EXPIRY_SECTIONS.length - 1];
}

function prepareActiveItems(items, defaultLeadDays, summaryMode) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayYear = today.getFullYear();

  const active = [];
  (items || []).forEach(function (item) {
    if (!item || item.status === 'consumed' || item.status === 'discarded') return;
    const diffDays = computeDiffDays(item.expiryDate, today);
    const leadDays = Number(item.remindDaysBefore || defaultLeadDays || DEFAULT_REMIND_DAYS);
    const isUrgent = diffDays !== null && diffDays <= leadDays;
    active.push({
      id: item.id || '',
      name: item.name || 'Unnamed Food',
      description: item.description || '',
      zone: item.zone || 'fridge',
      storageDetails: item.storageDetails || '',
      expiryDate: item.expiryDate || '',
      shortDate: formatShortDate(item.expiryDate, todayYear),
      diffDays: diffDays,
      sortDays: diffDays === null ? 99999 : diffDays,
      opened: Boolean(item.opened),
      isUrgent: isUrgent,
      badge: formatBadgeLabel(diffDays),
      section: getSectionForDays(diffDays),
    });
  });

  active.sort(function (a, b) {
    return a.sortDays - b.sortDays;
  });

  const tomorrowCount = active.filter(function (x) {
    return x.diffDays !== null && x.diffDays <= 1;
  }).length;
  const weekCount = active.filter(function (x) {
    return x.diffDays !== null && x.diffDays > 1 && x.diffDays <= 7;
  }).length;

  const included =
    summaryMode === 'urgent'
      ? active.filter(function (x) {
          return x.isUrgent;
        })
      : active;

  return {
    allActiveCount: active.length,
    tomorrowCount: tomorrowCount,
    weekCount: weekCount,
    included: included,
  };
}

function sendSummaryForSubscriber(toEmail, items, defaultLeadDays, summaryMode, appUrl, isTest) {
  const stats = prepareActiveItems(items, defaultLeadDays, summaryMode);

  if (!isTest && stats.included.length === 0) {
    return { sent: false, includedCount: 0, embeddedImages: 0 };
  }

  const imageBundle = loadSubscriberInlineImages(toEmail, stats.included);

  // Group included items into the 6 ordered EXPIRY_SECTIONS
  const buckets = {};
  EXPIRY_SECTIONS.forEach(function (sec) {
    buckets[sec.id] = [];
  });
  stats.included.forEach(function (item) {
    buckets[item.section.id].push(item);
  });

  const sectionsHtml = EXPIRY_SECTIONS.filter(function (sec) {
    return buckets[sec.id].length > 0;
  })
    .map(function (sec) {
      const list = buckets[sec.id];
      const rowsHtml = list
        .map(function (item, idx) {
          const isLast = idx === list.length - 1;
          const zoneStyle = getZoneStyle(item.zone);
          const cid = imageBundle.cidByItemId[item.id];
          const photoHtml = cid
            ? '<img src="cid:' +
              cid +
              '" width="66" height="66" alt="' +
              escapeHtml(item.name) +
              '" style="display:block;width:66px;height:66px;border-radius:12px;border:2px solid #F3ECD9;background:#FAF6EC;" />'
            : '<div style="width:66px;height:66px;border-radius:12px;border:2px solid #F3ECD9;background:#FAF6EC;text-align:center;line-height:66px;font-size:24px;">🍽️</div>';

          const badgeBg = item.diffDays !== null && item.diffDays <= 1 ? '#FFE2DF' : sec.badgeBg;
          const badgeInk = item.diffDays !== null && item.diffDays <= 1 ? '#9E2418' : sec.badgeInk;

          return (
            '<tr>' +
            '<td style="padding:' +
            (isLast ? '10px 12px 12px' : '10px 12px') +
            ';border-bottom:' +
            (isLast ? 'none' : '1px solid #F1EAD9') +
            ';">' +
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
            '<tr>' +
            '<td width="76" valign="top" style="padding-right:12px;">' +
            photoHtml +
            '</td>' +
            '<td valign="top">' +
            '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
            '<tr>' +
            '<td style="font-family:Georgia,serif;font-size:15px;font-weight:700;color:#2B2118;line-height:1.25;padding-bottom:3px;">' +
            escapeHtml(item.name) +
            '</td>' +
            '<td align="right" valign="top" style="white-space:nowrap;padding-left:8px;">' +
            '<span style="display:inline-block;background:' +
            badgeBg +
            ';color:' +
            badgeInk +
            ';font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.03em;padding:3px 7px;border-radius:6px;">' +
            escapeHtml(item.badge) +
            '</span>' +
            '</td>' +
            '</tr>' +
            '</table>' +
            (item.description
              ? '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:12.5px;color:#6E6254;line-height:1.35;margin-bottom:7px;">' +
                escapeHtml(item.description) +
                '</div>'
              : '<div style="height:4px;"></div>') +
            '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:11.5px;line-height:1.3;">' +
            '<span style="display:inline-block;background:' +
            zoneStyle.bg +
            ';color:' +
            zoneStyle.ink +
            ';font-weight:700;padding:3px 8px;border-radius:999px;margin-right:5px;">' +
            escapeHtml(zoneStyle.label) +
            '</span>' +
            (item.opened
              ? '<span style="display:inline-block;background:#FFF4DC;color:#8A520B;font-weight:700;padding:3px 8px;border-radius:999px;margin-right:5px;">Opened</span>'
              : '') +
            '<span style="color:#8A7C6B;font-weight:600;">Exp ' +
            escapeHtml(item.shortDate) +
            '</span>' +
            '</div>' +
            '</td>' +
            '</tr>' +
            '</table>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');

      return (
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">' +
        '<tr>' +
        '<td style="background:' +
        sec.bg +
        ';border:1.5px solid ' +
        sec.border +
        ';border-radius:12px 12px 0 0;padding:8px 14px;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
        '<tr>' +
        '<td style="font-family:Georgia,serif;font-size:15px;font-weight:700;color:' +
        sec.ink +
        ';">' +
        sec.icon +
        '&nbsp;&nbsp;' +
        escapeHtml(sec.label) +
        '</td>' +
        '<td align="right" style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:11px;font-weight:800;color:' +
        sec.ink +
        ';">' +
        list.length +
        ' ' +
        (list.length === 1 ? 'item' : 'items') +
        '</td>' +
        '</tr>' +
        '</table>' +
        '</td>' +
        '</tr>' +
        '<tr>' +
        '<td style="background:#FFFFFF;border-left:1.5px solid #ECE4D3;border-right:1.5px solid #ECE4D3;border-bottom:1.5px solid #ECE4D3;border-radius:0 0 14px 14px;">' +
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
        rowsHtml +
        '</table>' +
        '</td>' +
        '</tr>' +
        '</table>'
      );
    })
    .join('');

  const emptyCardHtml =
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">' +
    '<tr>' +
    '<td style="background:#FFFFFF;border:1.5px solid #ECE4D3;border-radius:14px;padding:18px 16px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:14px;color:#5C4F41;line-height:1.5;">' +
    '<strong>Your Kitchen Shelf daily emails are connected!</strong><br/>' +
    (summaryMode === 'urgent'
      ? 'Nothing on your shelf is close to expiring right now — you will automatically receive a morning digest whenever items enter your reminder window.'
      : 'Your shelf is empty right now — as soon as you snap your groceries in the app, your morning summary will appear right here with photos and expiry categories.') +
    '</td>' +
    '</tr>' +
    '</table>';

  let dateLabel = '';
  try {
    dateLabel = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'EEEE, MMM d'
    );
  } catch (err) {
    dateLabel = new Date().toDateString();
  }

  const safeLink = sanitizeAppUrl(appUrl) || APP_URL;
  const subtitle =
    (summaryMode === 'urgent' ? 'Expiring Soon Digest' : 'Daily Pantry Summary') +
    ' · ' +
    dateLabel;

  const htmlBody =
    '<div style="background:#FAF6EC;padding:22px 14px 20px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;margin:0 auto;">' +
    '<tr>' +
    '<td style="padding-bottom:14px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' +
    '<tr>' +
    '<td>' +
    '<div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#2B2118;letter-spacing:-0.01em;">☀️ Kitchen Shelf</div>' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:12.5px;color:#7A6C5B;margin-top:2px;">' +
    escapeHtml(subtitle) +
    '</div>' +
    '</td>' +
    '<td align="right" valign="middle">' +
    '<a href="' +
    escapeHtml(safeLink) +
    '" style="display:inline-block;background:#FFE033;color:#2B2118;border:1.5px solid #DFB700;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:12px;font-weight:800;text-decoration:none;padding:8px 13px;border-radius:999px;">Open App &rarr;</a>' +
    '</td>' +
    '</tr>' +
    '</table>' +
    '</td>' +
    '</tr>' +
    '<tr>' +
    '<td style="padding-bottom:16px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1.5px solid #ECE4D3;border-radius:14px;">' +
    '<tr>' +
    '<td width="33.3%" align="center" style="padding:10px 6px;border-right:1px solid #F1EAD9;">' +
    '<div style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:' +
    (stats.tomorrowCount > 0 ? '#D94141' : '#2B2118') +
    ';">' +
    stats.tomorrowCount +
    '</div>' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:10.5px;font-weight:700;color:#7A6C5B;text-transform:uppercase;letter-spacing:0.04em;">Tomorrow</div>' +
    '</td>' +
    '<td width="33.3%" align="center" style="padding:10px 6px;border-right:1px solid #F1EAD9;">' +
    '<div style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:' +
    (stats.weekCount > 0 ? '#D97706' : '#2B2118') +
    ';">' +
    stats.weekCount +
    '</div>' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:10.5px;font-weight:700;color:#7A6C5B;text-transform:uppercase;letter-spacing:0.04em;">This Week</div>' +
    '</td>' +
    '<td width="33.3%" align="center" style="padding:10px 6px;">' +
    '<div style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:#2B2118;">' +
    stats.allActiveCount +
    '</div>' +
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:10.5px;font-weight:700;color:#7A6C5B;text-transform:uppercase;letter-spacing:0.04em;">Total Active</div>' +
    '</td>' +
    '</tr>' +
    '</table>' +
    '</td>' +
    '</tr>' +
    '<tr><td>' +
    (sectionsHtml || emptyCardHtml) +
    '</td></tr>' +
    '<tr>' +
    '<td align="center" style="padding-top:6px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:11.5px;color:#8A7C6B;line-height:1.5;">' +
    'Sent automatically by <strong>Kitchen Shelf</strong> for ' +
    escapeHtml(toEmail) +
    '<br/>Photos are embedded privately &mdash; never shared publicly.' +
    '</td>' +
    '</tr>' +
    '</table>' +
    '</div>';

  const soonCount = stats.tomorrowCount + stats.weekCount;
  let subject = '';
  if (isTest && stats.included.length === 0) {
    subject = 'Kitchen Shelf: Daily email reminders are connected!';
  } else if (summaryMode === 'urgent') {
    subject =
      (isTest ? '[Test] ' : '') +
      'Kitchen Shelf: ' +
      stats.included.length +
      ' food item' +
      (stats.included.length === 1 ? '' : 's') +
      ' expiring soon';
  } else if (soonCount > 0) {
    subject =
      (isTest ? '[Test] ' : '') +
      'Kitchen Shelf Daily Summary — ' +
      soonCount +
      ' item' +
      (soonCount === 1 ? '' : 's') +
      ' expiring within a week';
  } else {
    subject =
      (isTest ? '[Test] ' : '') +
      'Kitchen Shelf Daily Summary — ' +
      stats.allActiveCount +
      ' active item' +
      (stats.allActiveCount === 1 ? '' : 's');
  }

  const mailOptions = {
    to: toEmail,
    name: SENDER_NAME,
    subject: subject,
    htmlBody: htmlBody,
  };
  if (imageBundle.embeddedCount > 0) {
    mailOptions.inlineImages = imageBundle.inlineImages;
  }

  MailApp.sendEmail(mailOptions);

  return {
    sent: true,
    includedCount: stats.included.length,
    embeddedImages: imageBundle.embeddedCount,
  };
}

function splitDataUrlForGemini(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

function parseGeminiJsonLoose(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  const slice = first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned;
  return JSON.parse(slice);
}

function buildFamilyVisionPrompt(dateFormat, hasStampPhoto) {
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  const formatHint =
    dateFormat === 'DMY'
      ? 'Assume ambiguous numeric dates like 05/06/26 are DD/MM/YY (Day first).'
      : dateFormat === 'MDY'
        ? 'Assume ambiguous numeric dates like 05/06/26 are MM/DD/YY (Month first).'
        : 'Infer DD/MM vs MM/DD from packaging origin/language; if genuinely ambiguous, set confidence to "medium" or "low".';

  const stampField = hasStampPhoto
    ? ',\n  "stampDateBox": [ymin, xmin, ymax, xmax] // tight 0-1000 bounding box of ONLY the printed expiry date stamp in the LAST attached photo (or [] if not found)'
    : '';
  const stampRule = hasStampPhoto
    ? '\n- For stampDateBox, use 0-1000 integer coordinates [ymin, xmin, ymax, xmax] on the LAST attached photo (the date close-up) tightly framing ONLY the printed expiry/best-before date and its immediate label (e.g. "EXP", "BB", "賞味期限") — exclude the rest of the product, hands, and background.'
    : '';

  return (
    'You are a helpful kitchen pantry assistant analyzing food product photos.\n' +
    "Today's date is " +
    today +
    '.\n' +
    formatHint +
    '\n\n' +
    'Inspect the attached photo(s) (front of food product and/or close-up of expiry date stamp).\n' +
    'Return ONLY valid JSON with these exact keys (no markdown fences):\n' +
    '{\n' +
    '  "name": "Short clear product name (2-5 words)",\n' +
    '  "description": "Brief friendly 1-line description (brand, flavor/type, weight if visible)",\n' +
    '  "expiryDate": "YYYY-MM-DD or empty string if unreadable",\n' +
    '  "rawDateText": "Exact printed date text spotted, e.g. \'BB 18 DEC 26\' or \'\'",\n' +
    '  "dateType": "Best Before" | "Use By" | "Expiry" | "Sell By" | "Estimated",\n' +
    '  "confidence": "high" | "medium" | "low",\n' +
    '  "zone": "fridge" | "shelf" | "freezer",\n' +
    '  "openedDays": number of days item typically stays fresh after opening (integer, e.g. 5)' +
    stampField +
    '\n}\n\n' +
    'Important rules:\n' +
    '- Distinguish MFG/Production dates from EXP/Best Before dates. Only put the expiry/best-before date in expiryDate.\n' +
    '- If only month & year appear (e.g. "08/2027"), use the last day of that month ("2027-08-31").\n' +
    '- If no expiry date is visible at all, leave expiryDate as "" and set confidence to "low".' +
    stampRule
  );
}

function buildFamilyStampPrompt() {
  return (
    'Locate ONLY the printed expiry / best-before / use-by date stamp area in this photo.\n' +
    'Return ONLY valid JSON with these exact keys (no markdown fences):\n' +
    '{\n' +
    '  "dateBox": [ymin, xmin, ymax, xmax],\n' +
    '  "found": true | false\n' +
    '}\n\n' +
    'Coordinate rules (integers 0 to 1000, where 0 is top/left edge and 1000 is bottom/right edge):\n' +
    '- dateBox: tight bounding box enclosing ONLY the printed expiry / best-before date and its immediate label (such as "EXP", "BB", "BEST BEFORE", "USE BY", "賞味期限", "消費期限", or the small dedicated white/contrast date strip containing the date).\n' +
    '- Strictly EXCLUDE surrounding product packaging artwork, brand logos, nutrition tables, hands/fingers, and background outside the date strip.\n' +
    '- If both MFG/production date and EXP/best-before date appear, frame ONLY the expiry/best-before date.\n' +
    '- If no expiry date text is visible, set "found": false and "dateBox": [].'
  );
}

const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

function isRetryableGeminiStatus(statusCode) {
  return (
    statusCode === 429 ||
    statusCode === 500 ||
    statusCode === 502 ||
    statusCode === 503 ||
    statusCode === 504
  );
}

function buildGeminiModelChain(primaryModel) {
  const candidates = [primaryModel].concat(GEMINI_FALLBACK_MODELS);
  const seen = {};
  const chain = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const m = String(candidates[i] || '').trim();
    if (m && !seen[m]) {
      seen[m] = true;
      chain.push(m);
    }
  }
  return chain;
}

function callGeminiFromAppsScript(apiKey, model, parts, temperature) {
  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent?key=' +
    encodeURIComponent(apiKey);

  return UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: parts }],
      generationConfig: {
        temperature: temperature,
        responseMimeType: 'application/json',
      },
    }),
  });
}

function callGeminiWithFallback(apiKey, primaryModel, parts, temperature) {
  const models = buildGeminiModelChain(primaryModel);
  let lastRes = null;

  for (let i = 0; i < models.length; i += 1) {
    const targetModel = models[i];
    const maxAttempts = i === 0 ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) {
        Utilities.sleep(900);
      }
      const res = callGeminiFromAppsScript(apiKey, targetModel, parts, temperature);
      const code = res.getResponseCode();
      lastRes = res;

      if (code >= 200 && code < 300) {
        return res;
      }
      if (code === 404) {
        break;
      }
      if (!isRetryableGeminiStatus(code)) {
        return res;
      }
    }

    if (i < models.length - 1) {
      Utilities.sleep(350);
    }
  }

  return lastRes;
}

function handleAiVisionProxy(payload) {
  const apiKey = String(GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'AI label scanner is not enabled in the family reminder script yet.',
    };
  }

  const task = String(payload.task || 'analyze').toLowerCase();
  const model = String(GEMINI_MODEL || 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite';
  const parts = [];
  let temperature = 0.2;

  if (task === 'locate_stamp') {
    const stampImg = splitDataUrlForGemini(payload.stampPhoto || payload.image);
    if (!stampImg) {
      return { ok: false, error: 'Missing date photo.' };
    }
    temperature = 0.1;
    parts.push({ text: buildFamilyStampPrompt() });
    parts.push({ inline_data: { mime_type: stampImg.mimeType, data: stampImg.base64 } });
  } else {
    const frontImg = splitDataUrlForGemini(payload.frontPhoto);
    const stampImg = splitDataUrlForGemini(payload.stampPhoto);
    if (!frontImg && !stampImg) {
      return { ok: false, error: 'Please snap or pick at least one photo first.' };
    }
    const dateFormat = String(payload.dateFormat || 'auto');
    parts.push({ text: buildFamilyVisionPrompt(dateFormat, Boolean(stampImg)) });
    if (frontImg) {
      parts.push({ inline_data: { mime_type: frontImg.mimeType, data: frontImg.base64 } });
    }
    if (stampImg) {
      parts.push({ inline_data: { mime_type: stampImg.mimeType, data: stampImg.base64 } });
    }
  }

  const res = callGeminiWithFallback(apiKey, model, parts, temperature);
  const statusCode = res.getResponseCode();
  const textBody = res.getContentText();
  if (statusCode < 200 || statusCode >= 300) {
    if (statusCode === 503) {
      return {
        ok: false,
        code: 'AI_OVERLOADED',
        error:
          'Google AI is temporarily busy right now (HTTP 503). Please wait a few seconds and tap Scan again.',
      };
    }
    if (statusCode === 429) {
      return {
        ok: false,
        code: 'AI_RATE_LIMITED',
        error: 'AI scan limit reached for the moment (HTTP 429). Please try again in a minute.',
      };
    }
    return {
      ok: false,
      error: 'AI service returned HTTP ' + statusCode + '. Please try again in a moment.',
    };
  }

  const data = JSON.parse(textBody);
  const rawText =
    data &&
    data.candidates &&
    data.candidates[0] &&
    data.candidates[0].content &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text
      ? data.candidates[0].content.parts[0].text
      : '';

  if (!rawText) {
    return { ok: false, error: 'AI did not return a readable result. Please try again.' };
  }

  return {
    ok: true,
    result: parseGeminiJsonLoose(rawText),
  };
}

