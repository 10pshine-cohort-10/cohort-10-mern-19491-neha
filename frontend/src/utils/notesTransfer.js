// Import limits. The note rules match the backend's Zod rules in note.validator.js.
const MAX_IMPORT_BYTES = 1024 * 1024
const MAX_IMPORT_NOTES = 200
const TITLE_MAX_LENGTH = 150
const CONTENT_MAX_LENGTH = 10000
const MAX_TAGS = 10
const TAG_MAX_LENGTH = 30

// Today's local date as YYYY-MM-DD.
export function todayString() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function downloadJson(data, fileName) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // Give the browser a moment to start the download before freeing the file.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Turns one note from an import file into exactly the 4 fields the backend's
// .strict() schema accepts. Returns null if the note must be skipped.
export function cleanImportedNote(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string') {
    return null
  }
  const title = raw.title.trim()
  if (title === '' || title.length > TITLE_MAX_LENGTH) {
    return null
  }
  const content = typeof raw.content === 'string' ? raw.content : ''
  if (content.length > CONTENT_MAX_LENGTH) {
    return null
  }

  const tags = []
  if (Array.isArray(raw.tags)) {
    for (const tag of raw.tags) {
      if (typeof tag !== 'string') {
        continue
      }
      const cleaned = tag.trim().toLowerCase()
      if (cleaned === '' || cleaned.length > TAG_MAX_LENGTH || tags.includes(cleaned)) {
        continue
      }
      tags.push(cleaned)
      if (tags.length === MAX_TAGS) {
        break
      }
    }
  }

  return { title, content, tags, isPinned: raw.isPinned === true }
}

// Reads and checks an import file. Returns the raw notes array, or throws an
// Error whose message can be shown to the user.
export async function parseImportFile(file) {
  if (file.size > MAX_IMPORT_BYTES) {
    throw new Error('This file is too large. The limit is 1 MB.')
  }

  let parsed
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new Error('This file is not valid JSON.')
  }

  let rawNotes = null
  if (Array.isArray(parsed)) {
    rawNotes = parsed
  } else if (parsed && Array.isArray(parsed.notes)) {
    rawNotes = parsed.notes
  }
  if (!rawNotes) {
    throw new Error("This file doesn't look like a Noted export.")
  }
  if (rawNotes.length > MAX_IMPORT_NOTES) {
    throw new Error(`You can import at most ${MAX_IMPORT_NOTES} notes at a time.`)
  }
  return rawNotes
}
