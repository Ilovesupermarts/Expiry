export function toDateString(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysFromToday(days) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return toDateString(d)
}

export function getDaysRemaining(expiryDateStr) {
  if (!expiryDateStr) return null
  const parts = expiryDateStr.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const exp = new Date(parts[0], parts[1] - 1, parts[2])
  exp.setHours(0, 0, 0, 0)
  return Math.round((exp.getTime() - today.getTime()) / 86400000)
}

export function getStampInfo(expiryDateStr) {
  const days = getDaysRemaining(expiryDateStr)
  if (days === null) {
    return { label: 'NO DATE', tier: 'neutral', days: 9999 }
  }
  if (days < 0) {
    const abs = Math.abs(days)
    return {
      label: abs === 1 ? 'EXPIRED 1D AGO' : `EXPIRED ${abs}D AGO`,
      tier: 'expired',
      days,
    }
  }
  if (days === 0) {
    return { label: 'USE TODAY', tier: 'urgent', days }
  }
  if (days === 1) {
    return { label: 'USE TOMORROW', tier: 'urgent', days }
  }
  if (days <= 7) {
    return { label: `${days} DAYS LEFT`, tier: 'soon', days }
  }
  if (days <= 30) {
    return { label: `${days} DAYS`, tier: 'fresh', days }
  }
  const months = Math.max(1, Math.round(days / 30))
  return {
    label: months === 1 ? '1 MONTH' : `${months} MONTHS`,
    tier: 'fresh',
    days,
  }
}

export function formatReadableDate(expiryDateStr) {
  if (!expiryDateStr) return 'No date set'
  const parts = expiryDateStr.split('-').map(Number)
  if (parts.length !== 3) return expiryDateStr
  const d = new Date(parts[0], parts[1] - 1, parts[2])
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function compressImageFile(file, maxDim = 960, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Could not decode image'))
      img.onload = () => {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          } else {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

function getReminderDateStr(item) {
  const lead = Math.max(0, Number(item.remindDaysBefore ?? 2))
  const parts = (item.expiryDate || toDateString(new Date())).split('-').map(Number)
  const exp = new Date(parts[0], parts[1] - 1, parts[2])
  exp.setDate(exp.getDate() - lead)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const chosen = exp < today ? today : exp
  return toDateString(chosen).replace(/-/g, '')
}

export function formatZoneLabel(zone) {
  if (zone === 'fridge') return 'Fridge'
  if (zone === 'shelf') return 'Shelf'
  if (zone === 'freezer') return 'Freezer'
  return 'Kitchen'
}

export function buildGoogleCalendarUrl(item) {
  const dateCompact = getReminderDateStr(item)
  const nextDay = (() => {
    const y = Number(dateCompact.slice(0, 4))
    const m = Number(dateCompact.slice(4, 6)) - 1
    const d = Number(dateCompact.slice(6, 8)) + 1
    return toDateString(new Date(y, m, d)).replace(/-/g, '')
  })()

  const title = `Use soon: ${item.name}`
  const details = [
    item.description ? `Notes: ${item.description}` : '',
    `Expires: ${formatReadableDate(item.expiryDate)}`,
    `Location: ${formatZoneLabel(item.zone)}`,
  ]
    .filter(Boolean)
    .join('\n')

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${dateCompact}/${nextDay}`,
    details,
  })
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

export function downloadIcsReminder(item) {
  const dateCompact = getReminderDateStr(item)
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const esc = (str) => String(str || '').replace(/\n/g, '\\n').replace(/,/g, '\\,')
  const desc = [
    item.description || '',
    `Expires on ${formatReadableDate(item.expiryDate)}`,
    `Location: ${formatZoneLabel(item.zone)}`,
  ]
    .filter(Boolean)
    .join('\n')

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kitchen Shelf//Expiry Tracker//EN',
    'BEGIN:VEVENT',
    `UID:${item.id}@kitchenshelf`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dateCompact}`,
    `SUMMARY:${esc(`Eat soon: ${item.name}`)}`,
    `DESCRIPTION:${esc(desc)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT9H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(`${item.name} expires soon`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${(item.name || 'food-reminder').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
