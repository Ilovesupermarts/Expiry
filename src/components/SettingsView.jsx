import { useRef } from 'react'
import {
  Calendar,
  Check,
  Cloud,
  CloudOff,
  Download,
  Eye,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { isValidWebhookUrl } from '../services/reminders'
import { DEFAULT_THEME_ID, THEMES } from '../utils/themes'

export default function SettingsView({
  settings,
  onUpdateSettings,
  onEnterFamilyMode,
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
  const isFamilyMode = Boolean(settings.familyMode)
  const activeTheme = settings.theme || DEFAULT_THEME_ID
  const familyServiceReady = isValidWebhookUrl(settings.reminderWebhookUrl)

  const themePickerCard = (
    <div className="form-section-card">
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
        <Palette size={17} color="var(--sun-color)" />
        <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          Page Color Theme
        </strong>
      </div>

      <p style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
        Pick your favorite stationery palette for your Kitchen Shelf.
      </p>

      <div className="theme-grid" role="radiogroup" aria-label="Page color theme">
        {THEMES.map((theme) => {
          const isSelected = activeTheme === theme.id
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`theme-swatch-card ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onUpdateSettings({ ...settings, theme: theme.id })}
            >
              <div
                className="theme-swatch-preview"
                style={{ background: theme.swatches[0], borderColor: theme.swatches[1] }}
              >
                <div className="theme-swatch-dots">
                  <span style={{ background: theme.swatches[1] }} />
                  <span style={{ background: theme.swatches[2] }} />
                  <span style={{ background: theme.swatches[3] }} />
                </div>
                {isSelected && (
                  <span className="theme-check-badge" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                )}
              </div>
              <span className="theme-swatch-name">{theme.name}</span>
              <span className="theme-swatch-tagline">{theme.tagline}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  if (isFamilyMode) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
        <div>
          <h2 className="section-heading">Preferences</h2>
          <p className="section-sub">
            Personalize your Kitchen Shelf colors and date format.
          </p>
        </div>

        {themePickerCard}

        <div className="form-section-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Calendar size={17} color="var(--sun-color)" />
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Date Stamp Style
            </strong>
          </div>

          <p style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
            Choose how numeric expiry dates on packages should be read (for example, whether{' '}
            <strong>05/06/26</strong> means 5 June or May 6).
          </p>

          <div className="field-group">
            <label className="field-label" htmlFor="family-date-format-select">
              Package Date Order
            </label>
            <select
              id="family-date-format-select"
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

        {familyServiceReady && (
          <div className="family-status-card">
            <ShieldCheck size={18} color="#288255" style={{ flexShrink: 0 }} />
            <div>
              <strong>Family Pantry Connected</strong>
              <span>AI label reading and daily morning email reminders are ready to use.</span>
            </div>
          </div>
        )}
      </section>
    )
  }

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
      <div>
        <h2 className="section-heading">Settings &amp; Connections</h2>
        <p className="section-sub">
          Keys are saved privately on your phone only — never uploaded to GitHub.
        </p>
      </div>

      {themePickerCard}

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
            <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              When you copy the Google Apps Script in <strong>Alerts</strong>, your Gemini key is included privately inside your script so invited family members can scan expiry labels without seeing or entering any key.
            </p>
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
      </div>

      {/* Family Mode Preview & Protection */}
      <div className="form-section-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
          <Eye size={17} color="#288255" />
          <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
            Family View
          </strong>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--ink-soft)' }}>
          Links sent via <strong>Alerts → Share Family Invite</strong> open in clean Family Mode automatically — hiding API keys, Drive setup, and Apps Script tools. Tap the{' '}
          <strong>Kitchen Shelf</strong> title 5 times anytime to unlock Owner Mode
          {settings.reminderSecret ? ' with your Family Passcode.' : '.'}
        </p>

        {!settings.reminderSecret && (
          <p style={{ fontSize: '0.77rem', color: '#9c5b10' }}>
            Tip: Set a Family Passcode in <strong>Alerts → One-Time Sender Setup</strong> so unlocking Owner Mode is protected by your passcode.
          </p>
        )}

        <button type="button" className="btn-secondary" onClick={onEnterFamilyMode}>
          <Eye size={15} />
          <span>Preview Family Mode</span>
        </button>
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
