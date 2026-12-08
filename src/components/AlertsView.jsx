import { useState } from 'react'
import { Bell, CalendarPlus, Check, Copy, Mail } from 'lucide-react'
import {
  buildAppsScriptSnippet,
  buildMailtoDigestUrl,
  requestNotificationAccess,
  triggerBrowserAlert,
} from '../services/reminders'
import { buildGoogleCalendarUrl, formatReadableDate, formatZoneLabel, getStampInfo } from '../utils/dates'

export default function AlertsView({ urgentItems, settings, onUpdateSettings, onToast }) {
  const [copied, setCopied] = useState(false)

  const scriptCode = buildAppsScriptSnippet({
    folderName: settings.driveFolderName || 'Expiry Pantry',
    email: settings.reminderEmail || '',
    leadDays: settings.defaultRemindDays || 5,
  })

  async function handleEnableNotifications() {
    const res = await requestNotificationAccess()
    if (!res.supported) {
      onToast('Browser notifications are not supported on this device.')
      return
    }
    if (res.permission === 'granted') {
      onUpdateSettings({ ...settings, browserNotifications: true })
      triggerBrowserAlert(urgentItems)
      onToast('Phone notifications enabled!')
    } else {
      onToast('Notification permission was declined in browser settings.')
    }
  }

  async function handleCopyScript() {
    try {
      await navigator.clipboard.writeText(scriptCode)
      setCopied(true)
      onToast('Google Apps Script copied to clipboard!')
      setTimeout(() => setCopied(false), 2400)
    } catch {
      onToast('Could not copy automatically — select the script box to copy.')
    }
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div>
        <h2 className="section-heading">Reminders &amp; Email Alerts</h2>
        <p className="section-sub">
          Never forget what is hiding in the back of the fridge.
        </p>
      </div>

      {/* Expiring Soon Digest Preview */}
      <div className="form-section-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            Expiring Soon ({urgentItems.length})
          </strong>
          <a
            href={buildMailtoDigestUrl(urgentItems, settings.reminderEmail)}
            className="btn-secondary"
            style={{ padding: '6px 10px', fontSize: '0.76rem', textDecoration: 'none' }}
          >
            <Mail size={14} />
            <span>Email Now</span>
          </a>
        </div>

        {urgentItems.length === 0 ? (
          <p style={{ fontSize: '0.86rem', color: 'var(--ink-soft)' }}>
            Nothing expiring within your reminder window right now. Everything looks fresh!
          </p>
        ) : (
          urgentItems.map((item) => {
            const stamp = getStampInfo(item.expiryDate)
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid #f0e8d9',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <span
                    className={`expiry-stamp tier-${stamp.tier}`}
                    style={{ fontSize: '0.66rem', padding: '2px 7px', marginBottom: '4px' }}
                  >
                    {stamp.label}
                  </span>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{item.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                    {formatZoneLabel(item.zone)} · {formatReadableDate(item.expiryDate)}
                  </div>
                </div>
                <a
                  href={buildGoogleCalendarUrl(item)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary"
                  style={{ padding: '7px 9px', fontSize: '0.75rem', textDecoration: 'none', flexShrink: 0 }}
                  title="Add reminder to Google Calendar"
                >
                  <CalendarPlus size={14} />
                  <span>Cal</span>
                </a>
              </div>
            )
          })
        )}
      </div>

      {/* In-App / Browser Notifications */}
      <div className="form-section-card">
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          In-App Phone Alerts
        </strong>
        <p style={{ fontSize: '0.83rem', color: 'var(--ink-soft)' }}>
          Show a notification alert when you open Kitchen Shelf with items near expiry.
        </p>
        <div className="field-row-2">
          <button type="button" className="btn-ai-scan" onClick={handleEnableNotifications}>
            <Bell size={16} />
            <span>{settings.browserNotifications ? 'Test Alert' : 'Enable Alerts'}</span>
          </button>
          <select
            className="field-select"
            value={settings.defaultRemindDays}
            onChange={(e) =>
              onUpdateSettings({ ...settings, defaultRemindDays: Number(e.target.value) })
            }
            aria-label="Default reminder lead time"
          >
            <option value={2}>2 days before</option>
            <option value={3}>3 days before</option>
            <option value={5}>5 days before</option>
            <option value={7}>7 days before</option>
          </select>
        </div>
      </div>

      {/* Free Automated Daily Email via Google Apps Script */}
      <div className="form-section-card">
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          Automated Daily Email (Free, No Server)
        </strong>
        <p style={{ fontSize: '0.83rem', color: 'var(--ink-soft)' }}>
          Because GitHub Pages has no background server, paste this free script into{' '}
          <strong>script.google.com</strong> to check your synced Google Drive folder every morning at 8 AM and email you automatically.
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor="alert-email-input">
            Recipient Email (optional — blank sends to your Google email)
          </label>
          <input
            id="alert-email-input"
            className="field-input"
            type="email"
            placeholder="you@gmail.com"
            value={settings.reminderEmail}
            onChange={(e) => onUpdateSettings({ ...settings, reminderEmail: e.target.value })}
          />
        </div>

        <pre className="code-snippet-box">{scriptCode}</pre>

        <button type="button" className="btn-primary" onClick={handleCopyScript}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span>{copied ? 'Copied Apps Script!' : 'Copy Google Apps Script'}</span>
        </button>

        <ol className="steps-list">
          <li>Open <strong>script.google.com</strong> → New Project → paste &amp; save.</li>
          <li>Click <strong>Run</strong> once to authorize Google Drive &amp; Gmail.</li>
          <li>Open <strong>Triggers</strong> (clock icon) → Add Trigger → Day timer (8am–9am).</li>
        </ol>
      </div>
    </section>
  )
}
