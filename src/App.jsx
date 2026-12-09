import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpDown, ChevronDown, Lock, Search, Sparkles, X } from 'lucide-react'
import './App.css'
import AlertsView from './components/AlertsView'
import BottomNav from './components/BottomNav'
import DetailModal from './components/DetailModal'
import FolderTabs from './components/FolderTabs'
import FoodCard from './components/FoodCard'
import Header from './components/Header'
import PhotoLightbox from './components/PhotoLightbox'
import SavedView from './components/SavedView'
import ScanModal from './components/ScanModal'
import { HandCircle, HandUnderline, SectionDoodle } from './components/SectionDoodle'
import SettingsView from './components/SettingsView'
import {
  connectGoogleDrive,
  disconnectGoogleDrive,
  isDriveConnected,
  pullInventoryFromDrive,
  syncInventoryToDrive,
} from './services/googleDrive'
import {
  getUrgentItems,
  isReminderServiceConfigured,
  parseFamilyInviteFromHash,
  syncItemsToReminderService,
} from './services/reminders'
import {
  addDaysFromToday,
  formatReadableDate,
  getDaysRemaining,
  groupItemsByExpirySection,
} from './utils/dates'
import {
  createSampleItems,
  deleteLocalPhoto,
  hydrateItemsWithPhotos,
  loadItems,
  loadSettings,
  putLocalPhoto,
  saveItems,
  saveSettings,
} from './utils/storage'
import { resolveTheme } from './utils/themes'

export default function App() {
  const [initialInvite] = useState(() => parseFamilyInviteFromHash(window.location.hash))
  const [settings, setSettings] = useState(() => {
    const loaded = loadSettings()
    if (!initialInvite) return loaded
    const merged = {
      ...loaded,
      reminderWebhookUrl: initialInvite.reminderWebhookUrl,
      reminderSecret: initialInvite.reminderSecret,
      familyMode: true,
      autoRemoveBg: false,
      lastReminderSyncAt: '',
    }
    saveSettings(merged)
    return merged
  })
  const [items, setItems] = useState(() =>
    loadItems({ skipSamples: Boolean(settings.familyMode) }),
  )
  const [activeTab, setActiveTab] = useState(() => (initialInvite ? 'alerts' : 'shelf')) // 'shelf' | 'saved' | 'alerts' | 'settings'
  const [activeZone, setActiveZone] = useState('all') // 'all' | 'fridge' | 'shelf' | 'freezer'
  const [searchQuery, setSearchQuery] = useState('')
  const [sortBy, setSortBy] = useState('expiry') // 'expiry' | 'recent'
  const [collapsedSections, setCollapsedSections] = useState(() => ({}))

  function toggleSection(sectionId) {
    setCollapsedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }))
  }

  const [scanOpen, setScanOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [selectedItemId, setSelectedItemId] = useState(null)
  const [lightboxItemId, setLightboxItemId] = useState(null)
  const [openedPromptItem, setOpenedPromptItem] = useState(null)
  const [ownerUnlockOpen, setOwnerUnlockOpen] = useState(false)
  const [ownerPasscodeInput, setOwnerPasscodeInput] = useState('')
  const [ownerUnlockError, setOwnerUnlockError] = useState('')

  const [driveConnected, setDriveConnected] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [reminderSyncing, setReminderSyncing] = useState(false)
  const [toast, setToast] = useState(() =>
    initialInvite
      ? 'Welcome to Kitchen Shelf! Enter your email below and tap Save & Test Email.'
      : '',
  )
  const toastTimerRef = useRef(null)

  function showToast(msg) {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3400)
  }

  function patchSettings(patch) {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      saveSettings(next)
      return next
    })
  }

  function handleEnterFamilyMode() {
    patchSettings({ familyMode: true })
    showToast('Switched to Family Mode — tap Kitchen Shelf 5× anytime to unlock.')
  }

  function handleSecretAdminTap() {
    if (settings.familyMode) {
      setOwnerPasscodeInput('')
      setOwnerUnlockError('')
      setOwnerUnlockOpen(true)
    } else {
      handleEnterFamilyMode()
    }
  }

  function handleOwnerUnlockSubmit(e) {
    e.preventDefault()
    const expected = String(settings.reminderSecret || '').trim()
    if (expected && ownerPasscodeInput.trim() !== expected) {
      setOwnerUnlockError('Incorrect passcode. Please try again.')
      return
    }
    patchSettings({ familyMode: false })
    setOwnerUnlockOpen(false)
    setOwnerPasscodeInput('')
    setOwnerUnlockError('')
    showToast('Owner settings unlocked!')
  }

  // Apply chosen stationery color theme to document & mobile browser chrome
  useEffect(() => {
    const resolved = resolveTheme(settings.theme)
    document.documentElement.dataset.theme = resolved.id
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', resolved.themeColor)
    }
  }, [settings.theme])

  // Hydrate full-res captured photos from IndexedDB on initial load
  useEffect(() => {
    let active = true
    const skipSamples = Boolean(loadSettings().familyMode)
    hydrateItemsWithPhotos(loadItems({ skipSamples })).then((hydrated) => {
      if (active) setItems(hydrated)
    })
    return () => {
      active = false
    }
  }, [])

  // Clear #join/... or legacy #setup=... hash from the address bar after importing Family Invite
  useEffect(() => {
    if (!initialInvite) return
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    toastTimerRef.current = setTimeout(() => setToast(''), 4500)
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [initialInvite])

  // Also handle tapping a Family Invite link when the app is already open in a tab
  useEffect(() => {
    function handleHashInvite() {
      const invite = parseFamilyInviteFromHash(window.location.hash)
      if (!invite) return
      patchSettings({
        reminderWebhookUrl: invite.reminderWebhookUrl,
        reminderSecret: invite.reminderSecret,
        familyMode: true,
        autoRemoveBg: false,
        lastReminderSyncAt: '',
      })
      setItems((prev) => {
        if (!prev.some((item) => item?.isSample)) return prev
        const cleaned = prev.filter((item) => !item?.isSample)
        saveItems(cleaned)
        return cleaned
      })
      setActiveTab('alerts')
      showToast('Welcome to Kitchen Shelf! Enter your email below and tap Save & Test Email.')
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    }
    window.addEventListener('hashchange', handleHashInvite)
    return () => window.removeEventListener('hashchange', handleHashInvite)
  }, [])

  // Persist items & settings
  function commitItems(nextItems) {
    setItems(nextItems)
    saveItems(nextItems)
  }

  function handleUpdateSettings(nextSettings) {
    setSettings(nextSettings)
    saveSettings(nextSettings)
  }

  async function autoSyncDrive(nextItems) {
    if (!isDriveConnected()) return
    setSyncing(true)
    try {
      const synced = await syncInventoryToDrive(nextItems, settings.driveFolderName)
      commitItems(synced)
    } catch {
      // Non-fatal; user can manually retry sync
    } finally {
      setSyncing(false)
    }
  }

  async function autoSyncReminders(nextItems, overrideSettings = null) {
    const cfg = overrideSettings || settings
    if (!isReminderServiceConfigured(cfg)) return
    try {
      const res = await syncItemsToReminderService({
        webhookUrl: cfg.reminderWebhookUrl,
        secret: cfg.reminderSecret,
        email: cfg.reminderEmail,
        items: nextItems,
        defaultRemindDays: cfg.defaultRemindDays,
        summaryMode: cfg.reminderSummaryMode || 'full',
        action: 'sync',
      })
      patchSettings({ lastReminderSyncAt: res.updatedAt || new Date().toISOString() })
    } catch {
      // Non-fatal background sync; user can tap Sync List or Save & Test Email in Alerts
    }
  }

  async function handleSyncReminders(action = 'sync', overrideSettings = null, silent = false) {
    const cfg = overrideSettings || settings
    setReminderSyncing(true)
    try {
      const res = await syncItemsToReminderService({
        webhookUrl: cfg.reminderWebhookUrl,
        secret: cfg.reminderSecret,
        email: cfg.reminderEmail,
        items,
        defaultRemindDays: cfg.defaultRemindDays,
        summaryMode: cfg.reminderSummaryMode || 'full',
        action,
      })
      if (action === 'unsubscribe') {
        patchSettings({ lastReminderSyncAt: '' })
        if (!silent) showToast(`Paused daily email reminders for ${cfg.reminderEmail.trim()}.`)
      } else {
        patchSettings({ lastReminderSyncAt: res.updatedAt || new Date().toISOString() })
        if (!silent) {
          showToast(
            action === 'test'
              ? `Test email sent to ${cfg.reminderEmail.trim()}! Check your inbox.`
              : 'Synced your shelf to daily email reminders!',
          )
        }
      }
    } catch (err) {
      if (!silent) {
        showToast(err.message || 'Could not reach the reminder service')
      }
    } finally {
      setReminderSyncing(false)
    }
  }

  function autoSyncAll(nextItems) {
    autoSyncDrive(nextItems)
    autoSyncReminders(nextItems)
  }

  async function handleSaveFood(food) {
    const nextFood = { ...food }
    if (nextFood.photoUrl?.startsWith('data:')) {
      nextFood.photoId = nextFood.photoId || `photo_${nextFood.id}`
      await putLocalPhoto(nextFood.photoId, nextFood.photoUrl)
    }
    if (nextFood.originalPhotoUrl?.startsWith('data:')) {
      nextFood.originalPhotoId = nextFood.originalPhotoId || `orig_${nextFood.id}`
      await putLocalPhoto(nextFood.originalPhotoId, nextFood.originalPhotoUrl)
    } else if (!nextFood.originalPhotoUrl && nextFood.originalPhotoId) {
      await deleteLocalPhoto(nextFood.originalPhotoId)
      nextFood.originalPhotoId = ''
    }
    if (nextFood.stampPhotoUrl?.startsWith('data:')) {
      nextFood.stampPhotoId = nextFood.stampPhotoId || `stamp_${nextFood.id}`
      await putLocalPhoto(nextFood.stampPhotoId, nextFood.stampPhotoUrl)
    }
    if (nextFood.originalStampPhotoUrl?.startsWith('data:')) {
      nextFood.originalStampPhotoId = nextFood.originalStampPhotoId || `orig_stamp_${nextFood.id}`
      await putLocalPhoto(nextFood.originalStampPhotoId, nextFood.originalStampPhotoUrl)
    } else if (!nextFood.originalStampPhotoUrl && nextFood.originalStampPhotoId) {
      await deleteLocalPhoto(nextFood.originalStampPhotoId)
      nextFood.originalStampPhotoId = ''
    }

    const exists = items.some((i) => i.id === nextFood.id)
    const nextItems = exists
      ? items.map((i) => (i.id === nextFood.id ? nextFood : i))
      : [nextFood, ...items]

    commitItems(nextItems)
    setScanOpen(false)
    setEditingItem(null)
    showToast(exists ? `Updated ${nextFood.name}` : `Saved ${nextFood.name} to your shelf!`)
    autoSyncAll(nextItems)
  }

  function handleMarkEaten(item) {
    const nextItems = items.map((i) =>
      i.id === item.id ? { ...i, status: 'consumed', finishedAt: new Date().toISOString() } : i,
    )
    commitItems(nextItems)
    if (openedPromptItem?.id === item.id) setOpenedPromptItem(null)
    showToast(`Nice! Marked "${item.name}" as eaten.`)
    autoSyncAll(nextItems)
  }

  function handleMarkDiscarded(item) {
    const nextItems = items.map((i) =>
      i.id === item.id ? { ...i, status: 'discarded', finishedAt: new Date().toISOString() } : i,
    )
    commitItems(nextItems)
    showToast(`Moved "${item.name}" to history.`)
    autoSyncAll(nextItems)
  }

  function handleToggleOpened(item) {
    const nowOpened = !item.opened
    const nextItems = items.map((i) =>
      i.id === item.id
        ? {
            ...i,
            opened: nowOpened,
            openedAt: nowOpened ? new Date().toISOString() : null,
          }
        : i,
    )
    commitItems(nextItems)

    const daysLeft = getDaysRemaining(item.expiryDate)
    const openedDays = item.openedDays || 5
    if (nowOpened && daysLeft !== null && daysLeft > openedDays) {
      setOpenedPromptItem({ ...item, opened: true })
    } else {
      setOpenedPromptItem(null)
      showToast(nowOpened ? `Marked "${item.name}" as opened` : `Marked "${item.name}" as unopened`)
    }
    autoSyncAll(nextItems)
  }

  function handleShortenExpiry(item, newDate) {
    const nextItems = items.map((i) => (i.id === item.id ? { ...i, expiryDate: newDate } : i))
    commitItems(nextItems)
    setOpenedPromptItem(null)
    showToast(`Updated "${item.name}" expiry to ${formatReadableDate(newDate)}`)
    autoSyncAll(nextItems)
  }

  function handleRestoreItem(item) {
    const nextItems = items.map((i) => (i.id === item.id ? { ...i, status: 'active' } : i))
    commitItems(nextItems)
    showToast(`Restored "${item.name}" to your shelf`)
    autoSyncAll(nextItems)
  }

  async function handleUpdateItemPhoto(item, newPhotoUrl, originalPhotoUrl, target = 'front') {
    if (target === 'stamp') {
      const stampPhotoId = item.stampPhotoId || `stamp_${item.id}`
      if (newPhotoUrl?.startsWith('data:')) {
        await putLocalPhoto(stampPhotoId, newPhotoUrl)
      }

      let originalStampPhotoId = item.originalStampPhotoId || ''
      let nextOriginalStampUrl = item.originalStampPhotoUrl || ''
      if (originalPhotoUrl !== undefined) {
        nextOriginalStampUrl = originalPhotoUrl
        if (originalPhotoUrl?.startsWith('data:')) {
          originalStampPhotoId = originalStampPhotoId || `orig_stamp_${item.id}`
          await putLocalPhoto(originalStampPhotoId, originalPhotoUrl)
        } else if (!originalPhotoUrl && originalStampPhotoId) {
          await deleteLocalPhoto(originalStampPhotoId)
          originalStampPhotoId = ''
        }
      }

      const nextItems = items.map((i) =>
        i.id === item.id
          ? {
              ...i,
              stampPhotoId,
              stampPhotoUrl: newPhotoUrl,
              originalStampPhotoId,
              originalStampPhotoUrl: nextOriginalStampUrl,
              driveStampPhotoId: '',
              driveStampPhotoUrl: '',
            }
          : i,
      )
      commitItems(nextItems)
      showToast(`Updated expiry date photo for "${item.name}"`)
      autoSyncDrive(nextItems)
      return
    }

    const photoId = item.photoId || `photo_${item.id}`
    if (newPhotoUrl?.startsWith('data:')) {
      await putLocalPhoto(photoId, newPhotoUrl)
    }

    let originalPhotoId = item.originalPhotoId || ''
    let nextOriginalUrl = item.originalPhotoUrl || ''
    if (originalPhotoUrl !== undefined) {
      nextOriginalUrl = originalPhotoUrl
      if (originalPhotoUrl?.startsWith('data:')) {
        originalPhotoId = originalPhotoId || `orig_${item.id}`
        await putLocalPhoto(originalPhotoId, originalPhotoUrl)
      } else if (!originalPhotoUrl && originalPhotoId) {
        await deleteLocalPhoto(originalPhotoId)
        originalPhotoId = ''
      }
    }

    const nextItems = items.map((i) =>
      i.id === item.id
        ? {
            ...i,
            photoId,
            photoUrl: newPhotoUrl,
            originalPhotoId,
            originalPhotoUrl: nextOriginalUrl,
            drivePhotoId: '',
            drivePhotoUrl: '',
          }
        : i,
    )
    commitItems(nextItems)
    showToast(`Updated photo for "${item.name}"`)
    autoSyncAll(nextItems)
  }

  async function handleDeleteItem(item) {
    if (item.photoId) await deleteLocalPhoto(item.photoId)
    if (item.originalPhotoId) await deleteLocalPhoto(item.originalPhotoId)
    if (item.stampPhotoId) await deleteLocalPhoto(item.stampPhotoId)
    if (item.originalStampPhotoId) await deleteLocalPhoto(item.originalStampPhotoId)
    const nextItems = items.filter((i) => i.id !== item.id)
    commitItems(nextItems)
    showToast(`Deleted "${item.name}"`)
    autoSyncAll(nextItems)
  }

  async function handleConnectDrive() {
    try {
      await connectGoogleDrive(settings.googleClientId)
      setDriveConnected(true)
      showToast('Connected to Google Drive!')
      await handleSyncNow()
    } catch (err) {
      showToast(err.message || 'Could not connect to Google Drive')
    }
  }

  function handleDisconnectDrive() {
    disconnectGoogleDrive()
    setDriveConnected(false)
    showToast('Disconnected from Google Drive')
  }

  async function handleSyncNow() {
    const hasDrive = isDriveConnected()
    const hasReminders = isReminderServiceConfigured(settings)

    if (!hasDrive && !hasReminders) {
      setActiveTab('alerts')
      showToast(
        settings.familyMode
          ? 'Enter your email in Alerts to turn on daily morning reminders.'
          : 'Set up daily email reminders in Alerts or Google Drive in Settings',
      )
      return
    }

    if (hasDrive) {
      setSyncing(true)
      try {
        const synced = await syncInventoryToDrive(items, settings.driveFolderName)
        commitItems(synced)
        if (!hasReminders) {
          showToast('Synced photos & shelf to Google Drive!')
        }
      } catch (err) {
        showToast(err.message || 'Google Drive sync failed')
      } finally {
        setSyncing(false)
      }
    }

    if (hasReminders) {
      await handleSyncReminders('sync')
    }
  }

  async function handlePullFromDrive() {
    setSyncing(true)
    try {
      const remoteItems = await pullInventoryFromDrive(settings.driveFolderName)
      if (!remoteItems.length) {
        showToast('No inventory.json found in Google Drive yet.')
      } else {
        const hydrated = await hydrateItemsWithPhotos(remoteItems)
        commitItems(hydrated)
        showToast(`Loaded ${hydrated.length} items from Google Drive!`)
        autoSyncReminders(hydrated)
      }
    } catch (err) {
      showToast(err.message || 'Could not pull backup from Drive')
    } finally {
      setSyncing(false)
    }
  }

  function handleExportJson() {
    const clean = items.map((i) => {
      const copy = { ...i }
      if (copy.photoUrl?.startsWith('data:')) delete copy.photoUrl
      if (copy.originalPhotoUrl?.startsWith('data:')) delete copy.originalPhotoUrl
      if (copy.stampPhotoUrl?.startsWith('data:')) delete copy.stampPhotoUrl
      if (copy.originalStampPhotoUrl?.startsWith('data:')) delete copy.originalStampPhotoUrl
      return copy
    })
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), items: clean }, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kitchen-shelf-backup-${addDaysFromToday(0)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    showToast('Exported pantry JSON backup!')
  }

  async function handleImportJson(file) {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : parsed.items
      if (!Array.isArray(list)) throw new Error('Invalid JSON format')
      const hydrated = await hydrateItemsWithPhotos(list)
      commitItems(hydrated)
      showToast(`Imported ${hydrated.length} items!`)
      autoSyncAll(hydrated)
    } catch {
      showToast('Could not import that JSON file.')
    }
  }

  function handleClearSamples() {
    const next = items.filter((i) => !i.isSample)
    commitItems(next)
    showToast('Cleared sample cards — ready for your own groceries!')
    autoSyncAll(next)
  }

  const activeItems = useMemo(() => items.filter((i) => i.status === 'active'), [items])
  const hasSamples = useMemo(() => activeItems.some((i) => i.isSample), [activeItems])

  const counts = useMemo(
    () => ({
      all: activeItems.length,
      fridge: activeItems.filter((i) => i.zone === 'fridge').length,
      shelf: activeItems.filter((i) => i.zone === 'shelf').length,
      freezer: activeItems.filter((i) => i.zone === 'freezer').length,
      other: activeItems.filter((i) => i.zone === 'other').length,
    }),
    [activeItems],
  )

  const urgentItems = useMemo(
    () => getUrgentItems(items, settings.defaultRemindDays),
    [items, settings.defaultRemindDays],
  )

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = activeItems.filter((item) => {
      if (activeZone !== 'all' && item.zone !== activeZone) return false
      if (!q) return true
      return (
        item.name?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q) ||
        item.zone?.toLowerCase().includes(q) ||
        item.customLocation?.toLowerCase().includes(q) ||
        item.storageDetails?.toLowerCase().includes(q)
      )
    })

    return [...filtered].sort((a, b) => {
      if (sortBy === 'recent') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      }
      const da = getDaysRemaining(a.expiryDate) ?? 99999
      const db = getDaysRemaining(b.expiryDate) ?? 99999
      return da - db
    })
  }, [activeItems, activeZone, searchQuery, sortBy])

  const groupedSections = useMemo(() => groupItemsByExpirySection(visibleItems), [visibleItems])

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || null,
    [items, selectedItemId],
  )

  const lightboxItem = useMemo(
    () => items.find((i) => i.id === lightboxItemId) || null,
    [items, lightboxItemId],
  )

  return (
    <div className="app-stage">
      <div className="phone-shell">
        <Header
          urgentCount={urgentItems.length}
          driveConnected={driveConnected}
          reminderConnected={isReminderServiceConfigured(settings)}
          syncing={syncing || reminderSyncing}
          onSyncClick={handleSyncNow}
          onAlertsClick={() => setActiveTab('alerts')}
          onTitleClick={() => setActiveTab('shelf')}
          onSecretAdminTap={handleSecretAdminTap}
        />

        {activeTab === 'shelf' && (
          <FolderTabs activeZone={activeZone} onSelectZone={setActiveZone} counts={counts} />
        )}

        <main className="main-content">
          {activeTab === 'shelf' && (
            <>
              <div className="shelf-toolbar">
                <div className="search-box">
                  <Search size={16} color="#8a7c6b" />
                  <input
                    id="shelf-search-input"
                    type="search"
                    placeholder="Search fridge or shelf…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      style={{ color: '#8a7c6b', display: 'grid', placeItems: 'center' }}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                <button
                  id="shelf-sort-btn"
                  type="button"
                  className="sort-pill-btn"
                  onClick={() => setSortBy((s) => (s === 'expiry' ? 'recent' : 'expiry'))}
                >
                  <ArrowUpDown size={14} />
                  <span>{sortBy === 'expiry' ? 'Soonest' : 'Newest'}</span>
                </button>
              </div>

              {openedPromptItem && (
                <div className="opened-prompt">
                  <span>
                    Opened <strong>{openedPromptItem.name}</strong>! Shorten expiry to{' '}
                    <strong>+{openedPromptItem.openedDays || 5} days</strong> so you remember to finish it?
                  </span>
                  <div className="opened-prompt-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                      onClick={() =>
                        handleShortenExpiry(
                          openedPromptItem,
                          addDaysFromToday(openedPromptItem.openedDays || 5),
                        )
                      }
                    >
                      Yes, update date
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                      onClick={() => setOpenedPromptItem(null)}
                    >
                      Keep original
                    </button>
                  </div>
                </div>
              )}

              {hasSamples && (
                <div className="sample-banner">
                  <span>Showing sample recipe cards to preview your shelf.</span>
                  <button type="button" className="sample-clear-btn" onClick={handleClearSamples}>
                    Clear samples
                  </button>
                </div>
              )}

              {visibleItems.length === 0 ? (
                <div className="empty-shelf-card">
                  <Sparkles size={28} color="#d9a11e" />
                  <h3>{searchQuery ? 'No matching food found' : 'This shelf is spotless!'}</h3>
                  <p>
                    {searchQuery
                      ? 'Try a different search word or switch to the All tab.'
                      : 'Tap the camera button below to snap a product and let AI log its expiry date.'}
                  </p>
                </div>
              ) : (
                <div className="expiry-sections-list">
                  {groupedSections.map((section) => {
                    const isCollapsed = Boolean(collapsedSections[section.id])
                    const isTomorrow = section.id === 'tomorrow'
                    const isWeek1 = section.id === 'week1'
                    return (
                      <section
                        key={section.id}
                        className={`expiry-section ${isCollapsed ? 'is-collapsed' : ''}`}
                        aria-labelledby={`expiry-section-heading-${section.id}`}
                      >
                        <div className={`expiry-section-banner-wrap section-${section.id}`}>
                          <button
                            type="button"
                            className={`expiry-section-banner section-${section.id}`}
                            aria-expanded={!isCollapsed}
                            aria-controls={`expiry-section-cards-${section.id}`}
                            onClick={() => toggleSection(section.id)}
                          >
                            <span className="expiry-section-left">
                              <SectionDoodle sectionId={section.id} />
                              <h2
                                id={`expiry-section-heading-${section.id}`}
                                className="expiry-section-title"
                              >
                                <span
                                  className={`expiry-section-title-text ${isTomorrow ? 'is-circled' : ''}`}
                                >
                                  {section.label}
                                  {isTomorrow && <HandCircle />}
                                  {isWeek1 && <HandUnderline />}
                                </span>
                              </h2>
                            </span>
                            <span className="expiry-section-stub">
                              <span className="expiry-section-count">
                                {section.items.length}{' '}
                                {section.items.length === 1 ? 'item' : 'items'}
                              </span>
                              <ChevronDown
                                size={15}
                                strokeWidth={2.5}
                                className={`expiry-section-caret ${isCollapsed ? 'is-collapsed' : ''}`}
                                aria-hidden="true"
                              />
                            </span>
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div
                            id={`expiry-section-cards-${section.id}`}
                            className="cards-stack"
                          >
                            {section.items.map((item) => (
                              <FoodCard
                                key={item.id}
                                item={item}
                                onSelect={(card) => setSelectedItemId(card.id)}
                                onPhotoClick={(card) => setLightboxItemId(card.id)}
                                onMarkEaten={handleMarkEaten}
                                onToggleOpened={handleToggleOpened}
                              />
                            ))}
                          </div>
                        )}
                      </section>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'saved' && (
            <SavedView items={items} onRestoreItem={handleRestoreItem} />
          )}

          {activeTab === 'alerts' && (
            <AlertsView
              urgentItems={urgentItems}
              settings={settings}
              reminderSyncing={reminderSyncing}
              onUpdateSettings={handleUpdateSettings}
              onSyncReminders={handleSyncReminders}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              onEnterFamilyMode={handleEnterFamilyMode}
              driveConnected={driveConnected}
              syncing={syncing}
              onConnectDrive={handleConnectDrive}
              onDisconnectDrive={handleDisconnectDrive}
              onSyncNow={handleSyncNow}
              onPullFromDrive={handlePullFromDrive}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onResetSamples={() => {
                const samples = createSampleItems()
                commitItems(samples)
                showToast('Reloaded sample kitchen cards!')
                autoSyncAll(samples)
              }}
              onClearAll={() => {
                commitItems([])
                showToast('Cleared all items from your shelf.')
                autoSyncAll([])
              }}
            />
          )}
        </main>

        <BottomNav
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          onTakePhoto={() => {
            setEditingItem(null)
            setScanOpen(true)
          }}
          urgentCount={urgentItems.length}
        />

        {scanOpen && (
          <ScanModal
            settings={settings}
            editingItem={editingItem}
            onClose={() => {
              setScanOpen(false)
              setEditingItem(null)
            }}
            onSave={handleSaveFood}
          />
        )}

        {selectedItem && (
          <DetailModal
            item={selectedItem}
            settings={settings}
            onClose={() => setSelectedItemId(null)}
            onEdit={(card) => {
              setEditingItem(card)
              setScanOpen(true)
            }}
            onMarkEaten={handleMarkEaten}
            onMarkDiscarded={handleMarkDiscarded}
            onToggleOpened={handleToggleOpened}
            onShortenExpiry={handleShortenExpiry}
            onUpdatePhoto={handleUpdateItemPhoto}
            onDelete={handleDeleteItem}
          />
        )}

        {lightboxItem && (
          <PhotoLightbox item={lightboxItem} onClose={() => setLightboxItemId(null)} />
        )}

        {ownerUnlockOpen && (
          <div
            className="owner-unlock-backdrop"
            onClick={() => setOwnerUnlockOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="owner-unlock-title"
          >
            <form
              className="owner-unlock-card"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleOwnerUnlockSubmit}
            >
              <div className="owner-unlock-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Lock size={17} color="var(--sun-color)" />
                  <h3 id="owner-unlock-title">Owner Settings</h3>
                </div>
                <button
                  type="button"
                  className="sheet-close-btn"
                  onClick={() => setOwnerUnlockOpen(false)}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              {String(settings.reminderSecret || '').trim() ? (
                <>
                  <p className="owner-unlock-copy">
                    Enter your Family Passcode to unlock full Owner settings and sender setup.
                  </p>
                  <input
                    type="password"
                    className="field-input"
                    placeholder="Family passcode"
                    autoFocus
                    value={ownerPasscodeInput}
                    onChange={(e) => {
                      setOwnerPasscodeInput(e.target.value)
                      setOwnerUnlockError('')
                    }}
                  />
                  {ownerUnlockError && <p className="owner-unlock-error">{ownerUnlockError}</p>}
                </>
              ) : (
                <p className="owner-unlock-copy">
                  Switch out of Family Mode to view full Owner settings and sender setup?
                </p>
              )}

              <div className="field-row-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setOwnerUnlockOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Unlock
                </button>
              </div>
            </form>
          </div>
        )}

        {toast && (
          <div className="toast-pill" role="status" aria-live="polite">
            {toast}
          </div>
        )}
      </div>
    </div>
  )
}
