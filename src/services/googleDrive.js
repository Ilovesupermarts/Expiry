const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GIS_SRC = 'https://accounts.google.com/gsi/client'

let cachedAccessToken = ''
let cachedTokenExpiry = 0
let gisPromise = null

function loadGisScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  if (gisPromise) return gisPromise
  gisPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Could not load Google Sign-In script'))
    document.head.appendChild(script)
  })
  return gisPromise
}

export function isDriveConnected() {
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiry - 30000)
}

export async function connectGoogleDrive(clientId) {
  if (!clientId?.trim()) {
    throw new Error('Enter your Google OAuth Client ID in Settings first.')
  }
  await loadGisScript()

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || resp.error))
          return
        }
        cachedAccessToken = resp.access_token
        cachedTokenExpiry = Date.now() + (Number(resp.expires_in) || 3500) * 1000
        resolve(cachedAccessToken)
      },
    })
    tokenClient.requestAccessToken({ prompt: isDriveConnected() ? '' : 'consent' })
  })
}

export function disconnectGoogleDrive() {
  if (cachedAccessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(cachedAccessToken, () => {})
  }
  cachedAccessToken = ''
  cachedTokenExpiry = 0
}

async function driveFetch(url, options = {}) {
  if (!isDriveConnected()) {
    throw new Error('Google Drive session expired. Tap Connect Drive again.')
  }
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${cachedAccessToken}`,
      ...(options.headers || {}),
    },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Google Drive error (${res.status}): ${text.slice(0, 160)}`)
  }
  return res.json()
}

async function ensureFolder(name, parentId = null) {
  const safeName = name.replace(/'/g, "\\'")
  const parentFilter = parentId ? ` and '${parentId}' in parents` : " and 'root' in parents"
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${safeName}' and trashed=false${parentFilter}`,
  )
  const found = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
  )
  if (found.files?.length > 0) return found.files[0].id

  const metadata = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  }
  const created = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  })
  return created.id
}

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',')
  const mime = /data:(.*?);base64/.exec(header)?.[1] || 'image/jpeg'
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

export async function uploadPhotoToDrive(dataUrl, fileName, folderName = 'Expiry Pantry') {
  const rootId = await ensureFolder(folderName)
  const photosId = await ensureFolder('photos', rootId)
  const blob = dataUrlToBlob(dataUrl)

  const form = new FormData()
  form.append(
    'metadata',
    new Blob([JSON.stringify({ name: fileName, parents: [photosId] })], {
      type: 'application/json',
    }),
  )
  form.append('file', blob)

  const uploaded = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
    {
      method: 'POST',
      body: form,
    },
  )
  return {
    fileId: uploaded.id,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
  }
}

export async function syncInventoryToDrive(items, folderName = 'Expiry Pantry') {
  const rootId = await ensureFolder(folderName)

  // Upload any unsynced local captured photos first
  const updatedItems = []
  for (const item of items) {
    const next = { ...item }
    if (!next.drivePhotoId && next.photoUrl?.startsWith('data:')) {
      const safeSlug = (next.name || 'food').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)
      const res = await uploadPhotoToDrive(
        next.photoUrl,
        `${safeSlug}-${next.id.slice(-6)}.jpg`,
        folderName,
      )
      next.drivePhotoId = res.fileId
      next.drivePhotoUrl = res.webViewLink
    }
    if (!next.driveStampPhotoId && next.stampPhotoUrl?.startsWith('data:')) {
      const safeSlug = (next.name || 'food').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)
      const res = await uploadPhotoToDrive(
        next.stampPhotoUrl,
        `${safeSlug}-date-${next.id.slice(-6)}.jpg`,
        folderName,
      )
      next.driveStampPhotoId = res.fileId
      next.driveStampPhotoUrl = res.webViewLink
    }
    updatedItems.push(next)
  }

  // Strip base64 strings from inventory.json so the JSON stays tiny and fast for Apps Script
  const payloadItems = updatedItems.map((item) => {
    const clean = { ...item }
    if (clean.photoUrl?.startsWith('data:')) delete clean.photoUrl
    if (clean.originalPhotoUrl?.startsWith('data:')) delete clean.originalPhotoUrl
    if (clean.stampPhotoUrl?.startsWith('data:')) delete clean.stampPhotoUrl
    if (clean.originalStampPhotoUrl?.startsWith('data:')) delete clean.originalStampPhotoUrl
    return clean
  })

  const jsonBody = JSON.stringify(
    {
      updatedAt: new Date().toISOString(),
      app: 'Kitchen Shelf (Expiry)',
      items: payloadItems,
    },
    null,
    2,
  )

  const q = encodeURIComponent(`name='inventory.json' and '${rootId}' in parents and trashed=false`)
  const found = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)

  if (found.files?.length > 0) {
    const fileId = found.files[0].id
    await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: jsonBody,
      },
    )
  } else {
    const form = new FormData()
    form.append(
      'metadata',
      new Blob([JSON.stringify({ name: 'inventory.json', parents: [rootId] })], {
        type: 'application/json',
      }),
    )
    form.append('file', new Blob([jsonBody], { type: 'application/json' }))
    await driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
      method: 'POST',
      body: form,
    })
  }

  return updatedItems
}

export async function pullInventoryFromDrive(folderName = 'Expiry Pantry') {
  const rootId = await ensureFolder(folderName)
  const q = encodeURIComponent(`name='inventory.json' and '${rootId}' in parents and trashed=false`)
  const found = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`)
  if (!found.files?.length) {
    return []
  }
  const fileId = found.files[0].id
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${cachedAccessToken}` },
  })
  if (!res.ok) throw new Error('Could not download inventory.json from Drive')
  const parsed = await res.json()
  return Array.isArray(parsed) ? parsed : parsed.items || []
}
