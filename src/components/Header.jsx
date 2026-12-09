import { useRef } from 'react'
import { Cloud, Mail, RefreshCw, Sun } from 'lucide-react'

const ADMIN_TAP_COUNT = 5
const ADMIN_TAP_WINDOW_MS = 2500

export default function Header({
  urgentCount,
  driveConnected,
  reminderConnected,
  syncing,
  onSyncClick,
  onAlertsClick,
  onTitleClick,
  onSecretAdminTap,
}) {
  const tapHistoryRef = useRef([])
  const anyConnected = Boolean(driveConnected || reminderConnected)
  const pillLabel = syncing
    ? 'Syncing…'
    : driveConnected && reminderConnected
      ? 'Drive + Email'
      : driveConnected
        ? 'Drive Synced'
        : reminderConnected
          ? 'Email Alerts On'
          : 'Local Mode'

  function handleTitleTap() {
    const now = Date.now()
    const recent = tapHistoryRef.current.filter((t) => now - t < ADMIN_TAP_WINDOW_MS)
    recent.push(now)
    if (recent.length >= ADMIN_TAP_COUNT) {
      tapHistoryRef.current = []
      onSecretAdminTap?.()
      return
    }
    tapHistoryRef.current = recent
    onTitleClick?.()
  }

  return (
    <header className="top-header">
      <button
        id="header-sun-btn"
        type="button"
        className="header-icon-btn header-sun"
        onClick={onSyncClick}
        aria-label={anyConnected ? 'Sync pantry now' : 'Sync status'}
        title={anyConnected ? 'Sync pantry now' : 'Check reminder status'}
      >
        {syncing ? <RefreshCw size={22} className="spin" /> : <Sun size={24} strokeWidth={2.2} />}
      </button>

      <div className="header-title-wrap">
        <button type="button" onClick={handleTitleTap}>
          <h1 className="header-title">Kitchen Shelf</h1>
        </button>
        <button
          id="header-drive-pill"
          type="button"
          className={`header-drive-pill ${anyConnected ? 'connected' : ''}`}
          onClick={onSyncClick}
        >
          <span className="drive-dot" />
          <Cloud size={11} />
          <span>{pillLabel}</span>
        </button>
      </div>

      <button
        id="header-alerts-btn"
        type="button"
        className="header-icon-btn"
        onClick={onAlertsClick}
        aria-label="Open expiry reminders"
        title="Reminders & Email Digest"
      >
        <Mail size={23} strokeWidth={2} />
        {urgentCount > 0 && <span className="alert-badge-dot">{urgentCount}</span>}
      </button>
    </header>
  )
}
