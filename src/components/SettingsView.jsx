import { useRef } from 'react'
import { Cloud, CloudOff, Download, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react'

export default function SettingsView({
  settings,
  onUpdateSettings,
  driveConnected,
  syncing,
  onConnectDrive,
  onDisconnectDrive,
  onSyncNow,
  onPullFromDrive,
  onExportJson,
  onImportJson,
  onResetSamples,
  onClearAll,
}) {
  const importRef = useRef(null)

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div>
        <h2 className="section-heading">Settings &amp; Connections</h2>
        <p className="section-sub">
          Keys are saved privately on your phone only — never uploaded to GitHub.
        </p>
      </div>

      {/* AI Vision Settings */}
      <div className="form-section-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Sparkles size={17} color="#d68b00" />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            AI Photo &amp; Expiry Reader
          </strong>
        </div>

        <div className="field-row-2">
          <div className="field-group">
            <label className="field-label" htmlFor="ai-provider-select">
              AI Provider
            </label>
            <select
              id="ai-provider-select"
              className="field-select"
              value={settings.aiProvider}
              onChange={(e) => onUpdateSettings({ ...settings, aiProvider: e.target.value })}
            >
              <option value="gemini">Gemini (Free)</option>
              <option value="openai">OpenAI Vision</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="date-format-select">
              Date Stamp Style
            </label>
            <select
              id="date-format-select"
              className="field-select"
              value={settings.dateFormat}
              onChange={(e) => onUpdateSettings({ ...settings, dateFormat: e.target.value })}
            >
              <option value="auto">Auto detect</option>
              <option value="DMY">DD/MM/YY (Day first)</option>
              <option value="MDY">MM/DD/YY (Month first)</option>
            </select>
          </div>
        </div>

        {settings.aiProvider === 'gemini' ? (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="gemini-key-input">
                Gemini API Key
              </label>
              <input
                id="gemini-key-input"
                className="field-input"
                type="password"
                placeholder="AIzaSy..."
                value={settings.geminiApiKey}
                onChange={(e) => onUpdateSettings({ ...settings, geminiApiKey: e.target.value })}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="gemini-model-input">
                Gemini Model
              </label>
              <select
                id="gemini-model-input"
                className="field-select"
                value={settings.geminiModel}
                onChange={(e) => onUpdateSettings({ ...settings, geminiModel: e.target.value })}
              >
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Recommended)</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash</option>
                <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite</option>
              </select>
            </div>
          </>
        ) : (
          <div className="field-group">
            <label className="field-label" htmlFor="openai-key-input">
              OpenAI API Key
            </label>
            <input
              id="openai-key-input"
              className="field-input"
              type="password"
              placeholder="sk-..."
              value={settings.openaiApiKey}
              onChange={(e) => onUpdateSettings({ ...settings, openaiApiKey: e.target.value })}
            />
          </div>
        )}
        <label className="toggle-row" htmlFor="auto-remove-bg-toggle">
          <div>
            <strong>Auto-remove photo background</strong>
            <span>Cuts out products onto a clean studio card (free on-device AI · caches ~40 MB once)</span>
          </div>
          <input
            id="auto-remove-bg-toggle"
            type="checkbox"
            checked={Boolean(settings.autoRemoveBg)}
            onChange={(e) => onUpdateSettings({ ...settings, autoRemoveBg: e.target.checked })}
          />
        </label>
      </div>

      {/* Google Drive Photo Hosting */}
      <div className="form-section-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Cloud size={17} color="#288255" />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            Google Drive Photo Hosting
          </strong>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
          Stores your food photos and <code>inventory.json</code> inside a private{' '}
          <strong>{settings.driveFolderName || 'Expiry Pantry'}</strong> folder in your own Google Drive.
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor="google-client-id-input">
            Google OAuth Web Client ID
          </label>
          <input
            id="google-client-id-input"
            className="field-input"
            type="text"
            placeholder="1234567890-abc.apps.googleusercontent.com"
            value={settings.googleClientId}
            onChange={(e) => onUpdateSettings({ ...settings, googleClientId: e.target.value })}
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="drive-folder-input">
            Google Drive Folder Name
          </label>
          <input
            id="drive-folder-input"
            className="field-input"
            type="text"
            value={settings.driveFolderName}
            onChange={(e) => onUpdateSettings({ ...settings, driveFolderName: e.target.value })}
          />
        </div>

        {driveConnected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div className="field-row-2">
              <button type="button" className="btn-ai-scan" onClick={onSyncNow} disabled={syncing}>
                <RefreshCw size={15} className={syncing ? 'spin' : ''} />
                <span>{syncing ? 'Syncing…' : 'Sync to Drive'}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={onPullFromDrive}
                disabled={syncing}
              >
                <Download size={15} />
                <span>Pull Backup</span>
              </button>
            </div>
            <button type="button" className="btn-secondary" onClick={onDisconnectDrive}>
              <CloudOff size={15} />
              <span>Disconnect Google Drive</span>
            </button>
          </div>
        ) : (
          <button type="button" className="btn-primary" onClick={onConnectDrive}>
            <Cloud size={16} />
            <span>Connect Google Drive</span>
          </button>
        )}
      </div>

      {/* Local Backup & Reset */}
      <div className="form-section-card">
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          Backup &amp; Pantry Data
        </strong>

        <input
          ref={importRef}
          type="file"
          accept="application/json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) onImportJson(file)
          }}
        />

        <div className="field-row-2">
          <button type="button" className="btn-secondary" onClick={onExportJson}>
            <Download size={15} />
            <span>Export JSON</span>
          </button>
          <button type="button" className="btn-secondary" onClick={() => importRef.current?.click()}>
            <Upload size={15} />
            <span>Import JSON</span>
          </button>
        </div>

        <div className="field-row-2">
          <button type="button" className="btn-secondary" onClick={onResetSamples}>
            <span>Reload Samples</span>
          </button>
          <button type="button" className="btn-danger" onClick={onClearAll}>
            <Trash2 size={15} />
            <span>Clear All</span>
          </button>
        </div>
      </div>
    </section>
  )
}
