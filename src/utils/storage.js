import { addDaysFromToday } from './dates'

const ITEMS_KEY = 'kitchen_shelf_items_v1'
const SETTINGS_KEY = 'kitchen_shelf_settings_v1'
const DB_NAME = 'kitchen_shelf_photos_db'
const STORE_NAME = 'photos'

export const DEFAULT_SETTINGS = {
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  dateFormat: 'auto', // 'auto' | 'DMY' | 'MDY'
  googleClientId: '',
  driveFolderName: 'Expiry Pantry',
  reminderEmail: '',
  reminderWebhookUrl: '',
  reminderSecret: '',
  reminderSummaryMode: 'full', // 'full' | 'urgent'
  lastReminderSyncAt: '',
  defaultRemindDays: 3,
  browserNotifications: false,
  autoRemoveBg: false,
  theme: 'cream',
  familyMode: false,
}

export function createSampleItems() {
  return [
    {
      id: 'sample-yogurt',
      name: 'Strained Greek Yogurt',
      description: 'Thick & creamy 5% natural Greek yogurt tub (450g)',
      expiryDate: addDaysFromToday(0),
      rawDateText: 'EXP TODAY',
      dateType: 'Use By',
      confidence: 'high',
      zone: 'fridge',
      opened: true,
      openedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      openedDays: 4,
      remindDaysBefore: 2,
      status: 'active',
      photoUrl: './samples/greek-yogurt.jpg',
      stampPhotoUrl: '',
      drivePhotoUrl: '',
      isSample: true,
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      id: 'sample-oat-milk',
      name: 'Organic Oat Milk',
      description: 'Unsweetened plant-based oat milk, 1L carton',
      expiryDate: addDaysFromToday(3),
      rawDateText: 'BB +3 DAYS',
      dateType: 'Best Before',
      confidence: 'high',
      zone: 'fridge',
      opened: true,
      openedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      openedDays: 5,
      remindDaysBefore: 3,
      status: 'active',
      photoUrl: './samples/oat-milk.jpg',
      stampPhotoUrl: '',
      drivePhotoUrl: '',
      isSample: true,
      createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
    },
    {
      id: 'sample-pesto',
      name: 'Basil Pesto Genovese',
      description: 'Fresh basil, pine nuts, parmesan & olive oil jar (200g)',
      expiryDate: addDaysFromToday(6),
      rawDateText: 'EXP +6 DAYS',
      dateType: 'Best Before',
      confidence: 'medium',
      zone: 'fridge',
      opened: false,
      openedDays: 5,
      remindDaysBefore: 3,
      status: 'active',
      photoUrl: './samples/pesto-jar.jpg',
      stampPhotoUrl: '',
      drivePhotoUrl: '',
      isSample: true,
      createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    },
    {
      id: 'sample-pasta',
      name: 'Artisan Rigatoni Pasta',
      description: 'Bronze-die durum wheat dry pasta, 500g kraft bag',
      expiryDate: addDaysFromToday(120),
      rawDateText: 'BB +4 MONTHS',
      dateType: 'Best Before',
      confidence: 'high',
      zone: 'shelf',
      opened: false,
      openedDays: 180,
      remindDaysBefore: 7,
      status: 'active',
      photoUrl: './samples/artisan-pasta.jpg',
      stampPhotoUrl: '',
      drivePhotoUrl: '',
      isSample: true,
      createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
    },
  ]
}

export function loadItems({ skipSamples = false } = {}) {
  try {
    const raw = localStorage.getItem(ITEMS_KEY)
    if (!raw) {
      const starter = skipSamples ? [] : createSampleItems()
      localStorage.setItem(ITEMS_KEY, JSON.stringify(starter))
      return starter
    }
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    if (skipSamples && parsed.some((item) => item?.isSample)) {
      const cleaned = parsed.filter((item) => !item?.isSample)
      localStorage.setItem(ITEMS_KEY, JSON.stringify(cleaned))
      return cleaned
    }
    return parsed
  } catch {
    return skipSamples ? [] : createSampleItems()
  }
}

export function saveItems(items) {
  // Store lightweight item records in localStorage; large data URLs go to IndexedDB
  const slim = items.map((item) => {
    const copy = { ...item }
    if (copy.photoUrl && copy.photoUrl.startsWith('data:')) {
      copy.photoId = copy.photoId || `photo_${copy.id}`
      delete copy.photoUrl
    }
    if (copy.originalPhotoUrl && copy.originalPhotoUrl.startsWith('data:')) {
      copy.originalPhotoId = copy.originalPhotoId || `orig_${copy.id}`
      delete copy.originalPhotoUrl
    }
    if (copy.stampPhotoUrl && copy.stampPhotoUrl.startsWith('data:')) {
      copy.stampPhotoId = copy.stampPhotoId || `stamp_${copy.id}`
      delete copy.stampPhotoUrl
    }
    if (copy.originalStampPhotoUrl && copy.originalStampPhotoUrl.startsWith('data:')) {
      copy.originalStampPhotoId = copy.originalStampPhotoId || `orig_stamp_${copy.id}`
      delete copy.originalStampPhotoUrl
    }
    return copy
  })
  localStorage.setItem(ITEMS_KEY, JSON.stringify(slim))
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
    if (merged.geminiModel === 'gemini-2.5-flash' || merged.geminiModel === 'gemini-2.0-flash') {
      merged.geminiModel = 'gemini-3.5-flash-lite'
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged))
    }
    return merged
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
}

// IndexedDB for local full-resolution captured photos
function openPhotoDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      resolve(null)
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function putLocalPhoto(key, dataUrl) {
  if (!key || !dataUrl) return
  try {
    const db = await openPhotoDb()
    if (!db) return
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(dataUrl, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Non-fatal fallback
  }
}

export async function getLocalPhoto(key) {
  if (!key) return ''
  try {
    const db = await openPhotoDb()
    if (!db) return ''
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(key)
      req.onsuccess = () => resolve(req.result || '')
      req.onerror = () => resolve('')
    })
  } catch {
    return ''
  }
}

export async function deleteLocalPhoto(key) {
  if (!key) return
  try {
    const db = await openPhotoDb()
    if (!db) return
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {
    // ignore
  }
}

export async function hydrateItemsWithPhotos(items) {
  return Promise.all(
    items.map(async (item) => {
      const hydrated = { ...item }
      if (!hydrated.photoUrl && hydrated.photoId) {
        hydrated.photoUrl = (await getLocalPhoto(hydrated.photoId)) || ''
      }
      if (!hydrated.originalPhotoUrl && hydrated.originalPhotoId) {
        hydrated.originalPhotoUrl = (await getLocalPhoto(hydrated.originalPhotoId)) || ''
      }
      if (!hydrated.stampPhotoUrl && hydrated.stampPhotoId) {
        hydrated.stampPhotoUrl = (await getLocalPhoto(hydrated.stampPhotoId)) || ''
      }
      if (!hydrated.originalStampPhotoUrl && hydrated.originalStampPhotoId) {
        hydrated.originalStampPhotoUrl = (await getLocalPhoto(hydrated.originalStampPhotoId)) || ''
      }
      return hydrated
    }),
  )
}
