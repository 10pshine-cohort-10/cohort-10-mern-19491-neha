import DOMPurify from 'dompurify'

// Import limits. The note rules match the backend's Zod rules in note.validator.js.
const MAX_IMPORT_BYTES = 1024 * 1024
const MAX_IMPORT_NOTES = 200
const TITLE_MAX_LENGTH = 150
const CONTENT_MAX_LENGTH = 10000
const MAX_TAGS = 10
const TAG_MAX_LENGTH = 30

// Notes made before the rich text editor are plain text. This turns that text
// into HTML for the editor: blank lines start a new paragraph, single newlines
// become <br>. Special characters are escaped so they show up as text.
export function plainTextToHtml(text) {
  if (text.trim() === '') {
    return ''
  }
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
  return escaped
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('')
}

// The only tags a note preview may contain. Everything else (scripts, links,
// images, styles, event attributes...) is removed by DOMPurify.
const PREVIEW_TAGS = ['p', 'br', 'strong', 'em', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'code']

// Makes note content safe to show as HTML on the dashboard.
// Old plain-text notes are converted to HTML first.
export function sanitizeNoteHtml(html) {
  const asHtml = html.includes('<') ? html : plainTextToHtml(html)
  return DOMPurify.sanitize(asHtml, { ALLOWED_TAGS: PREVIEW_TAGS, ALLOWED_ATTR: [] })
}

// Turns note content (HTML or old plain text) into plain text, cut at maxLength
// if one is given. DOMParser only reads the HTML: it does not run scripts or show anything.
export function htmlToPlainText(html, maxLength) {
  let text = html
  if (html.includes('<')) {
    // Add a space between tags first, so "<p>one</p><p>two</p>" reads "one two".
    const spaced = html.replace(/></g, '> <')
    text = new DOMParser().parseFromString(spaced, 'text/html').body.textContent
  }
  text = text.replace(/\s+/g, ' ').trim()
  if (maxLength && text.length > maxLength) {
    text = text.slice(0, maxLength).trimEnd() + '…'
  }
  return text
}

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
  // Content can be HTML (from the editor) or plain text (older exports).
  // It is stored as it is; the editor converts plain text when the note is opened.
  const content = typeof raw.content === 'string' ? raw.content : ''
  // Same rule as the note editor: content is required, and empty tags don't count.
  if (htmlToPlainText(content) === '' || content.length > CONTENT_MAX_LENGTH) {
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
