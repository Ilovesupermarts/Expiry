/**
 * Kitchen Shelf — Automated Daily Expiry Email Reminder (Google Apps Script)
 *
 * How to set up (100% free, runs in your own Google account):
 * 1. Go to https://script.google.com and click "New project".
 * 2. Paste this script and set RECIPIENT_EMAIL (or leave blank to email yourself).
 * 3. Click Save, then run `sendExpiryDigest` once to grant Drive + Mail permission.
 * 4. Open "Triggers" (clock icon on the left) -> "Add Trigger":
 *    - Function: sendExpiryDigest
 *    - Event source: Time-driven
 *    - Type: Day timer -> 8am to 9am
 */

const FOLDER_NAME = 'Expiry Pantry';
const INVENTORY_FILE = 'inventory.json';
const RECIPIENT_EMAIL = ''; // Leave blank to send to your own Google account email
const DEFAULT_REMIND_DAYS = 5;

function sendExpiryDigest() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (!folders.hasNext()) {
    Logger.log('Folder not found: ' + FOLDER_NAME);
    return;
  }

  const folder = folders.next();
  const files = folder.getFilesByName(INVENTORY_FILE);
  if (!files.hasNext()) {
    Logger.log('Inventory file not found: ' + INVENTORY_FILE);
    return;
  }

  const raw = files.next().getBlob().getDataAsString('UTF-8');
  const data = JSON.parse(raw);
  const items = Array.isArray(data) ? data : data.items || [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const urgent = [];
  items.forEach(function (item) {
    if (!item || item.status === 'consumed' || item.status === 'discarded' || !item.expiryDate) {
      return;
    }
    const parts = item.expiryDate.split('-').map(Number);
    const exp = new Date(parts[0], parts[1] - 1, parts[2]);
    const diffDays = Math.round((exp.getTime() - today.getTime()) / 86400000);
    const leadDays = Number(item.remindDaysBefore || DEFAULT_REMIND_DAYS);

    if (diffDays <= leadDays) {
      urgent.push({
        name: item.name || 'Unnamed Food',
        description: item.description || '',
        spot: item.spot || item.zone || 'Kitchen',
        expiryDate: item.expiryDate,
        diffDays: diffDays,
        opened: !!item.opened,
        useTip: item.useTip || '',
      });
    }
  });

  if (urgent.length === 0) {
    Logger.log('No items expiring soon today.');
    return;
  }

  urgent.sort(function (a, b) {
    return a.diffDays - b.diffDays;
  });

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
        u.name +
        '</h3>' +
        (u.description
          ? '<p style="margin:0 0 6px;font-style:italic;color:#5E5243;font-size:14px;">' +
            u.description +
            '</p>'
          : '') +
        '<p style="margin:0;font-size:13px;color:#6E6254;">Location: <strong>' +
        u.spot +
        '</strong> · Date: ' +
        u.expiryDate +
        '</p>' +
        (u.useTip
          ? '<p style="margin:6px 0 0;font-size:13px;color:#2E6F4E;">Idea: ' + u.useTip + '</p>'
          : '') +
        '</div>'
      );
    })
    .join('');

  const htmlBody =
    '<div style="font-family:Georgia,serif;background:#FAF6EC;padding:24px;border-radius:16px;max-width:520px;margin:0 auto;">' +
    '<h2 style="margin:0 0 6px;color:#2D2318;">Kitchen Shelf Reminder</h2>' +
    '<p style="margin:0 0 18px;font-family:sans-serif;color:#5E5243;font-size:14px;">' +
    urgent.length +
    ' item' +
    (urgent.length === 1 ? '' : 's') +
    ' need attention before going to waste:</p>' +
    '<div style="font-family:sans-serif;">' +
    rowsHtml +
    '</div>' +
    '<p style="margin:16px 0 0;font-family:sans-serif;font-size:12px;color:#8B7E6A;">Sent automatically from your Google Drive (Expiry Pantry).</p>' +
    '</div>';

  const to = RECIPIENT_EMAIL || Session.getActiveUser().getEmail();
  const subject =
    'Kitchen Shelf: ' +
    urgent.length +
    ' food item' +
    (urgent.length === 1 ? '' : 's') +
    ' expiring soon';

  MailApp.sendEmail({
    to: to,
    subject: subject,
    htmlBody: htmlBody,
  });
}
