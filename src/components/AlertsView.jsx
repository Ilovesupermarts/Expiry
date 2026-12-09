import { useState } from 'react'
import {
  Bell,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Mail,
  PauseCircle,
  RefreshCw,
  Send,
  Share2,
} from 'lucide-react'
import {
  buildAppsScriptSnippet,
  buildFamilyInviteShareData,
  buildMailtoDigestUrl,
  isValidEmail,
  isValidWebhookUrl,
  requestNotificationAccess,
  triggerBrowserAlert,
} from '../services/reminders'
import { buildGoogleCalendarUrl, formatReadableDate, formatZoneLabel, getStampInfo } from '../utils/dates'

function formatSyncTime(iso) {
  if (!iso) return ''
  try {
    const dt = new Date(iso)
    if (Number.isNaN(dt.getTime())) return ''
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export default function AlertsView({
  urgentItems,
  settings,
  reminderSyncing,
  onUpdateSettings,
  onSyncReminders,
  onToast,
}) {
  const [copiedScript, setCopiedScript] = useState(false)
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [setupOpen, setSetupOpen] = useState(() => !isValidWebhookUrl(settings.reminderWebhookUrl))

  const isFamilyMode = Boolean(settings.familyMode)
  const hasWebhook = isValidWebhookUrl(settings.reminderWebhookUrl)
  const hasEmail = isValidEmail(settings.reminderEmail)
  const canSync = hasWebhook && hasEmail
  const lastSyncLabel = formatSyncTime(settings.lastReminderSyncAt)

  const scriptCode = buildAppsScriptSnippet({
    folderName: settings.driveFolderName || 'Expiry Pantry',
    email: settings.reminderEmail || '',
    secret: settings.reminderSecret || '',
    geminiApiKey: settings.geminiApiKey || '',
    geminiModel: settings.geminiModel || 'gemini-3.5-flash-lite',
    leadDays: settings.defaultRemindDays || 5,
    summaryMode: settings.reminderSummaryMode || 'full',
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
      setCopiedScript(true)
      onToast('Google Apps Script copied to clipboard!')
      setTimeout(() => setCopiedScript(false), 2400)
    } catch {
      onToast('Could not copy automatically — select the script box to copy.')
    }
  }

  async function handleShareFamilyInvite() {
    const shareData = buildFamilyInviteShareData({
      webhookUrl: settings.reminderWebhookUrl,
      secret: settings.reminderSecret,
    })
    if (!shareData) {
      onToast('Paste your Web App URL under One-Time Sender Setup first.')
      return
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareData.title,
          text: shareData.text,
          url: shareData.url,
        })
        setCopiedInvite(true)
        onToast('Family invite shared!')
        setTimeout(() => setCopiedInvite(false), 2600)
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
        // Fall through to clipboard copy if Web Share is blocked or unavailable
      }
    }

    try {
      await navigator.clipboard.writeText(shareData.fullMessage)
      setCopiedInvite(true)
      onToast('Family invite copied! Paste it in Messages or WhatsApp so they only have to enter their email.')
      setTimeout(() => setCopiedInvite(false), 2800)
    } catch {
      onToast('Could not share or copy invite automatically.')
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
                    {formatZoneLabel(item.zone, item.customLocation)} · {formatReadableDate(item.expiryDate)}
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

      {/* Multi-User Automated Daily Email (Hosted Apps Script Web App) */}
      <div className="form-section-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            Automated Daily Email
          </strong>
          {canSync && (
            <span className="reminder-status-badge is-active">
              {reminderSyncing ? 'Syncing…' : lastSyncLabel ? 'Active' : 'Ready'}
            </span>
          )}
        </div>

        <p style={{ fontSize: '0.83rem', color: 'var(--ink-soft)' }}>
          {isFamilyMode ? (
            <>
              Enter your email to get a morning summary of <strong>only the food on this phone</strong>, grouped by expiry date with product photos.
            </>
          ) : (
            <>
              Enter your own email to receive a morning summary of <strong>only the food on this phone</strong> (grouped by expiry with product photos), sent from your shared sender Gmail (e.g. <code>expiryfood@gmail.com</code>).
            </>
          )}
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor="alert-email-input">
            Your Email Address
          </label>
          <input
            id="alert-email-input"
            className="field-input"
            type="email"
            placeholder="you@example.com"
            value={settings.reminderEmail}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                reminderEmail: e.target.value,
                lastReminderSyncAt: '',
              })
            }
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="alert-summary-mode">
            Daily Email Format
          </label>
          <select
            id="alert-summary-mode"
            className="field-select"
            value={settings.reminderSummaryMode || 'full'}
            onChange={(e) => {
              const nextSettings = { ...settings, reminderSummaryMode: e.target.value }
              onUpdateSettings(nextSettings)
              if (hasWebhook && hasEmail) {
                onSyncReminders('sync', nextSettings, true)
              }
            }}
          >
            <option value="full">Full daily summary (all items grouped by expiry + photos)</option>
            <option value="urgent">Expiring soon only (within reminder window + photos)</option>
          </select>
        </div>

        {lastSyncLabel && canSync && (
          <p style={{ fontSize: '0.77rem', color: '#2a7b4f', fontWeight: 600 }}>
            Last synced for {settings.reminderEmail.trim()} on {lastSyncLabel}. Changes on your shelf auto-sync automatically.
          </p>
        )}

        {!hasWebhook && (
          <p style={{ fontSize: '0.78rem', color: '#9c5b10' }}>
            {isFamilyMode
              ? 'Open your Family Invite link to turn on daily morning emails.'
              : 'Complete the one-time sender setup below (or open a Family Setup Link) to turn on daily emails.'}
          </p>
        )}

        <div className="field-row-2">
          <button
            type="button"
            className="btn-primary"
            disabled={!canSync || reminderSyncing}
            onClick={() => onSyncReminders('test')}
          >
            <Send size={15} />
            <span>{reminderSyncing ? 'Sending…' : 'Save & Test Email'}</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={!canSync || reminderSyncing}
            onClick={() => onSyncReminders('sync')}
          >
            <RefreshCw size={15} className={reminderSyncing ? 'spin' : ''} />
            <span>Sync List</span>
          </button>
        </div>

        {((!isFamilyMode && hasWebhook) || (canSync && lastSyncLabel)) && (
          <div className={(!isFamilyMode && hasWebhook) && (canSync && lastSyncLabel) ? 'field-row-2' : undefined}>
            {!isFamilyMode && hasWebhook && (
              <button type="button" className="btn-ai-scan" onClick={handleShareFamilyInvite}>
                {copiedInvite ? <Check size={15} /> : <Share2 size={15} />}
                <span>{copiedInvite ? 'Invite Ready!' : 'Share Family Invite'}</span>
              </button>
            )}
            {canSync && lastSyncLabel && (
              <button
                type="button"
                className="btn-secondary"
                style={{ width: isFamilyMode || !hasWebhook ? '100%' : undefined }}
                disabled={reminderSyncing}
                onClick={() => onSyncReminders('unsubscribe')}
              >
                <PauseCircle size={15} />
                <span>Pause Emails</span>
              </button>
            )}
          </div>
        )}

        {/* Collapsible One-Time Sender Setup (Owner Only) */}
        {!isFamilyMode && (
          <div className="setup-drawer">
            <button
              type="button"
              className="setup-drawer-toggle"
              aria-expanded={setupOpen}
              onClick={() => setSetupOpen((open) => !open)}
            >
              <span>One-Time Sender Setup (e.g. expiryfood@gmail.com)</span>
              <ChevronDown size={16} className={setupOpen ? 'is-open' : ''} />
            </button>

            {setupOpen && (
              <div className="setup-drawer-body">
                <div className="field-group">
                  <label className="field-label" htmlFor="reminder-webhook-input">
                    Apps Script Web App URL (ends in /exec)
                  </label>
                  <input
                    id="reminder-webhook-input"
                    className="field-input"
                    type="url"
                    placeholder="https://script.google.com/macros/s/.../exec"
                    value={settings.reminderWebhookUrl}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        reminderWebhookUrl: e.target.value,
                        lastReminderSyncAt: '',
                      })
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="reminder-secret-input">
                    Family Passcode (recommended — matches SYNC_SECRET in script)
                  </label>
                  <input
                    id="reminder-secret-input"
                    className="field-input"
                    type="text"
                    placeholder="e.g. kitchen2026"
                    value={settings.reminderSecret}
                    onChange={(e) =>
                      onUpdateSettings({
                        ...settings,
                        reminderSecret: e.target.value,
                      })
                    }
                  />
                </div>

                <pre className="code-snippet-box">{scriptCode}</pre>

                <button type="button" className="btn-primary" onClick={handleCopyScript}>
                  {copiedScript ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copiedScript ? 'Copied Apps Script!' : 'Copy Google Apps Script'}</span>
                </button>

                <ol className="steps-list">
                  <li>
                    Sign into <strong>script.google.com</strong> with your sender Gmail (e.g.{' '}
                    <code>expiryfood@gmail.com</code>) → <strong>New Project</strong> → paste &amp; save.
                    <em> (Includes your Gemini key privately so invited family can scan expiry dates without entering any API key.)</em>
                  </li>
                  <li>
                    Click <strong>Deploy → New deployment → Web app</strong>: set <em>Execute as</em> to{' '}
                    <strong>Me</strong> and <em>Who has access</em> to <strong>Anyone</strong>, then authorize
                    Drive, Mail, and external requests.{' '}
                    <em>
                      (Updating an existing script? Select <code>doGet</code> → click <strong>Run</strong> once to approve new permissions like AI scanning, then use Deploy → Manage deployments → Edit → New version so your URL stays the same.)
                    </em>
                  </li>
                  <li>
                    Paste the generated <strong>Web app URL</strong> (<code>.../exec</code>) into the field above.
                  </li>
                  <li>
                    Open <strong>Triggers</strong> (clock icon) → <strong>Add Trigger</strong> →{' '}
                    <code>sendExpiryDigest</code> → <strong>Time-driven → Day timer (8am–9am)</strong>.
                  </li>
                  <li>
                    Tap <strong>Share Family Invite</strong> above and send it to your household — their link opens in clean Family Mode automatically!
                  </li>
                </ol>
              </div>
            )}
          </div>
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
            onChange={(e) => {
              const nextSettings = { ...settings, defaultRemindDays: Number(e.target.value) }
              onUpdateSettings(nextSettings)
              if (hasWebhook && hasEmail) {
                onSyncReminders('sync', nextSettings, true)
              }
            }}
            aria-label="Default reminder lead time"
          >
            <option value={2}>2 days before</option>
            <option value={3}>3 days before</option>
            <option value={5}>5 days before</option>
            <option value={7}>7 days before</option>
          </select>
        </div>
      </div>
    </section>
  )
}
