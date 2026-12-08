import { addDaysFromToday, toDateString } from '../utils/dates'

function splitDataUrl(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl || '')
  if (!match) return null
  return { mimeType: match[1], base64: match[2] }
}

function buildVisionPrompt(dateFormat = 'auto') {
  const today = toDateString(new Date())
  const formatHint =
    dateFormat === 'DMY'
      ? 'Assume ambiguous numeric dates like 05/06/26 are DD/MM/YY (Day first).'
      : dateFormat === 'MDY'
        ? 'Assume ambiguous numeric dates like 05/06/26 are MM/DD/YY (Month first).'
        : 'Infer DD/MM vs MM/DD from packaging origin/language; if genuinely ambiguous, set confidence to "medium" or "low".'

  return `You are a helpful kitchen pantry assistant analyzing food product photos.
Today's date is ${today}.
${formatHint}

Inspect the attached photo(s) (front of food product and/or close-up of expiry date stamp).
Return ONLY valid JSON with these exact keys (no markdown fences):
{
  "name": "Short clear product name (2-5 words)",
  "description": "Brief friendly 1-line description (brand, flavor/type, weight if visible)",
  "expiryDate": "YYYY-MM-DD or empty string if unreadable",
  "rawDateText": "Exact printed date text spotted, e.g. 'BB 18 DEC 26' or ''",
  "dateType": "Best Before" | "Use By" | "Expiry" | "Sell By" | "Estimated",
  "confidence": "high" | "medium" | "low",
  "zone": "fridge" | "shelf" | "freezer",
  "spotSuggestion": "Specific kitchen spot, e.g. 'Fridge Door', 'Fridge Crisper', 'Top Pantry Shelf'",
  "openedDays": number of days item typically stays fresh after opening (integer, e.g. 5),
  "useTip": "One short cheerful kitchen tip or meal idea to use this item up before it expires"
}

Important rules:
- Distinguish MFG/Production dates from EXP/Best Before dates. Only put the expiry/best-before date in expiryDate.
- If only month & year appear (e.g. "08/2027"), use the last day of that month ("2027-08-31").
- If no expiry date is visible at all, leave expiryDate as "" and set confidence to "low".`
}

function parseJsonLoose(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim()
  const first = cleaned.indexOf('{')
  const last = cleaned.lastIndexOf('}')
  const slice = first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned
  return JSON.parse(slice)
}

async function analyzeWithGemini({ frontPhoto, stampPhoto, settings }) {
  const apiKey = settings.geminiApiKey.trim()
  const model = settings.geminiModel || 'gemini-2.5-flash'
  const parts = [{ text: buildVisionPrompt(settings.dateFormat) }]

  for (const photo of [frontPhoto, stampPhoto]) {
    const parsed = splitDataUrl(photo)
    if (parsed) {
      parts.push({
        inline_data: {
          mime_type: parsed.mimeType,
          data: parsed.base64,
        },
      })
    }
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`)
  }

  const data = await res.json()
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  return parseJsonLoose(rawText)
}

async function analyzeWithOpenAI({ frontPhoto, stampPhoto, settings }) {
  const apiKey = settings.openaiApiKey.trim()
  const model = settings.openaiModel || 'gpt-4o-mini'
  const content = [{ type: 'text', text: buildVisionPrompt(settings.dateFormat) }]

  for (const photo of [frontPhoto, stampPhoto]) {
    if (photo && photo.startsWith('data:')) {
      content.push({
        type: 'image_url',
        image_url: { url: photo },
      })
    }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content }],
    }),
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 180)}`)
  }

  const data = await res.json()
  const rawText = data?.choices?.[0]?.message?.content || ''
  return parseJsonLoose(rawText)
}

export async function analyzeFoodPhotos({ frontPhoto, stampPhoto, settings }) {
  const provider = settings.aiProvider || 'gemini'
  const hasKey =
    provider === 'openai'
      ? Boolean(settings.openaiApiKey?.trim())
      : Boolean(settings.geminiApiKey?.trim())

  if (!hasKey) {
    // Demo mode simulation so users can test the full scan UI before adding an API key
    await new Promise((r) => setTimeout(r, 900))
    return {
      isDemo: true,
      name: 'Fresh Grocery Item',
      description: 'Demo AI scan — add your free Gemini API key in Settings for real photo reading',
      expiryDate: addDaysFromToday(4),
      rawDateText: 'DEMO STAMP',
      dateType: 'Best Before',
      confidence: 'medium',
      zone: 'fridge',
      spotSuggestion: 'Fridge · Middle shelf',
      openedDays: 5,
      useTip: 'Keep toward the front of the shelf so it stays top of mind!',
    }
  }

  const result =
    provider === 'openai'
      ? await analyzeWithOpenAI({ frontPhoto, stampPhoto, settings })
      : await analyzeWithGemini({ frontPhoto, stampPhoto, settings })

  return {
    isDemo: false,
    name: result.name || '',
    description: result.description || '',
    expiryDate: /^\d{4}-\d{2}-\d{2}$/.test(result.expiryDate || '') ? result.expiryDate : '',
    rawDateText: result.rawDateText || '',
    dateType: result.dateType || 'Best Before',
    confidence: ['high', 'medium', 'low'].includes(result.confidence) ? result.confidence : 'medium',
    zone: ['fridge', 'shelf', 'freezer'].includes(result.zone) ? result.zone : 'fridge',
    spotSuggestion: result.spotSuggestion || 'Fridge',
    openedDays: Number(result.openedDays) || 5,
    useTip: result.useTip || '',
  }
}
