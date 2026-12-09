import { Cloud, Mail, RefreshCw, Sun } from 'lucide-react'

export default function Header({
  urgentCount,
  driveConnected,
  reminderConnected,
  syncing,
  onSyncClick,
  onAlertsClick,
  onTitleClick,
}) {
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

  return (
    <header className="top-header">
      <button
        id="header-sun-btn"
        type="button"
        className="header-icon-btn header-sun"
        onClick={onSyncClick}
        aria-label={anyConnected ? 'Sync pantry now' : 'Sync status'}
        title={anyConnected ? 'Sync pantry now' : 'Set up Drive or email reminders'}
      >
        {syncing ? <RefreshCw size={22} className="spin" /> : <Sun size={24} strokeWidth={2.2} />}
      </button>

      <div className="header-title-wrap">
        <button type="button" onClick={onTitleClick}>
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
