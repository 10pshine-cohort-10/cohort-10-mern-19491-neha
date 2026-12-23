import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TagPill } from './NoteCard.jsx'
import RichTextEditor from './RichTextEditor.jsx'
import { useModalFocus } from '../hooks/useModalFocus.js'
import { htmlToPlainText, plainTextToHtml } from '../utils/notesTransfer.js'

// These match the backend's Zod rules in note.validator.js.
const TITLE_MAX_LENGTH = 150
const CONTENT_MAX_LENGTH = 10000
const MAX_TAGS = 10
const TAG_MAX_LENGTH = 30
// The content counter turns amber above 90% of the limit.
const CONTENT_WARNING_LENGTH = CONTENT_MAX_LENGTH * 0.9

// The HTML the editor starts with. Old plain-text notes (no "<" in them)
// are converted first, so their line breaks are kept.
function getStartingHtml(note) {
  if (!note || !note.content) {
    return ''
  }
  if (!note.content.includes('<')) {
    return plainTextToHtml(note.content)
  }
  return note.content
}

// Asks before throwing away unsaved changes.
function closeIfConfirmed(hasChanges, onClose) {
  if (!hasChanges || window.confirm('Discard your changes?')) {
    onClose()
  }
}

// note is null when creating a new note.
// changedElsewhere is true when this note was saved in another tab while open here.
function NoteModal({ note, changedElsewhere, onSave, onClose }) {
  const startTitle = note ? note.title : ''
  const startTags = note ? note.tags : []
  const startPinned = note ? note.isPinned : false

  const [title, setTitle] = useState(startTitle)
  const [startingHtml] = useState(() => getStartingHtml(note))
  const [content, setContent] = useState(startingHtml)
  // The editor's HTML right after it loaded the note. Content only counts as
  // changed when it differs from this, so just opening a note changes nothing.
  const [baseline, setBaseline] = useState(null)
  const [tags, setTags] = useState(startTags)
  const [tagInput, setTagInput] = useState('')
  const [isPinned, setIsPinned] = useState(startPinned)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)
  // Used to focus the first field with an error.
  const titleRef = useRef(null)
  const editorWrapRef = useRef(null)
  const dialogRef = useRef(null)
  useModalFocus(dialogRef)

  const contentChanged = baseline !== null && content !== baseline
  const tagsChanged = JSON.stringify(tags) !== JSON.stringify(startTags)
  const hasChanges =
    title !== startTitle ||
    contentChanged ||
    tagsChanged ||
    isPinned !== startPinned ||
    tagInput.trim() !== ''

  const contentLength = content.length
  const overLimit = contentLength > CONTENT_MAX_LENGTH
  let counterClass = 'counter'
  if (overLimit) {
    counterClass = 'counter counter-over'
  } else if (contentLength > CONTENT_WARNING_LENGTH) {
    counterClass = 'counter counter-warn'
  }

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeIfConfirmed(hasChanges, onClose)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [hasChanges, onClose])

  function requestClose() {
    closeIfConfirmed(hasChanges, onClose)
  }

  function handleContentChange(html) {
    setContent(html)
    // The first call comes right after the editor loads: remember it as the baseline.
    setBaseline((current) => (current === null ? html : current))
    // Clear "content is required" as soon as there is some text.
    if (htmlToPlainText(html) !== '') {
      setErrors((current) => ({ ...current, content: '' }))
    }
  }

  function handleTitleChange(event) {
    const value = event.target.value
    setTitle(value)
    // Clear "title is required" as soon as there is a title.
    if (value.trim() !== '') {
      setErrors((current) => ({ ...current, title: '' }))
    }
  }

  function focusFirstError(newErrors) {
    if (newErrors.title) {
      titleRef.current.focus()
    } else if (newErrors.content) {
      editorWrapRef.current.querySelector('.ProseMirror').focus()
    }
  }

  function addTag() {
    const tag = tagInput.trim().toLowerCase()
    if (tag === '') {
      setTagInput('')
      return
    }
    if (tag.length > TAG_MAX_LENGTH) {
      setErrors({ ...errors, tags: `Each tag must be at most ${TAG_MAX_LENGTH} characters` })
      return
    }
    if (tags.includes(tag)) {
      setTagInput('')
      return
    }
    if (tags.length >= MAX_TAGS) {
      setErrors({ ...errors, tags: `A note can have at most ${MAX_TAGS} tags` })
      return
    }
    setTags([...tags, tag])
    setTagInput('')
    setErrors({ ...errors, tags: '' })
  }

  function removeTag(tagToRemove) {
    setTags(tags.filter((tag) => tag !== tagToRemove))
    setErrors({ ...errors, tags: '' })
  }

  function handleTagKeyDown(event) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addTag()
    }
  }

  function validate() {
    const newErrors = {}
    if (title.trim() === '') {
      newErrors.title = 'Title is required'
    } else if (title.trim().length > TITLE_MAX_LENGTH) {
      newErrors.title = `Title must be at most ${TITLE_MAX_LENGTH} characters`
    }
    // Empty paragraphs or only spaces count as no content.
    if (htmlToPlainText(content) === '') {
      newErrors.content = 'Note content is required'
    } else if (overLimit) {
      newErrors.content = `Content must be at most ${CONTENT_MAX_LENGTH.toLocaleString()} characters`
    }
    if (tagInput.trim() !== '') {
      newErrors.tags = 'Press Enter or comma to add this tag, or clear it'
    }
    return newErrors
  }

  // The backend uses .strict(), so only these four fields may be sent.
  // When editing, only the fields that changed are sent.
  function buildPayload() {
    const fields = { title: title.trim(), content, tags, isPinned }
    if (!note) {
      return fields
    }

    const changes = {}
    if (fields.title !== note.title) {
      changes.title = fields.title
    }
    if (contentChanged) {
      changes.content = fields.content
    }
    if (tagsChanged) {
      changes.tags = fields.tags
    }
    if (fields.isPinned !== note.isPinned) {
      changes.isPinned = fields.isPinned
    }
    return changes
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setServerError('')

    const newErrors = validate()
    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0) {
      focusFirstError(newErrors)
      return
    }

    const payload = buildPayload()
    if (Object.keys(payload).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    try {
      await onSave(payload)
    } catch (err) {
      setServerError(err.message)
      const errorsFromServer = {}
      for (const detail of err.details || []) {
        // Tag errors come back as "tags.0", so group them under "tags".
        const field = detail.field.split('.')[0]
        errorsFromServer[field] = detail.message
      }
      setErrors(errorsFromServer)
    } finally {
      setSaving(false)
    }
  }

  // Rendered outside #root, so the page behind can be made inert while it is open.
  return createPortal(
    // onMouseDown (not onClick), so dragging a text selection out of the modal
    // does not close it and lose what was typed.
    <div
      className="modal-overlay modal-overlay-editor"
      onMouseDown={(event) => event.target === event.currentTarget && requestClose()}
    >
      <div
        className="modal modal-editor"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-heading"
      >
        <div className="modal-header">
          <h2 id="modal-heading">{note ? 'Edit note' : 'New note'}</h2>
          <button type="button" className="icon-btn" onClick={requestClose} aria-label="Close">
            ×
          </button>
        </div>

        {serverError && <div className="banner banner-error">{serverError}</div>}
        {/* Hidden while saving: our own save also sends a "changed" event. */}
        {changedElsewhere && !saving && (
          <div className="banner banner-info" role="status">
            This note was changed in another tab. Saving will overwrite those changes.
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="field">
            <div className="label-row">
              <label htmlFor="note-title">Title</label>
              <span className="counter">
                {title.length}/{TITLE_MAX_LENGTH}
              </span>
            </div>
            <input
              id="note-title"
              type="text"
              value={title}
              ref={titleRef}
              onChange={handleTitleChange}
              maxLength={TITLE_MAX_LENGTH}
              aria-invalid={errors.title ? 'true' : undefined}
              data-autofocus
            />
            {errors.title && <p className="field-error">{errors.title}</p>}
          </div>

          <div className="field" ref={editorWrapRef}>
            <div className="label-row">
              <span className="field-label">Content</span>
              <span className={counterClass} aria-live="polite">
                {contentLength.toLocaleString()} / {CONTENT_MAX_LENGTH.toLocaleString()} characters
                (incl. formatting)
              </span>
            </div>
            <RichTextEditor
              value={startingHtml}
              onChange={handleContentChange}
              placeholder="Start writing…"
              disabled={saving}
            />
            {overLimit && (
              <p className="field-error">
                This note is too long to save. Remove{' '}
                {(contentLength - CONTENT_MAX_LENGTH).toLocaleString()} characters (formatting
                counts too).
              </p>
            )}
            {errors.content && !overLimit && <p className="field-error">{errors.content}</p>}
          </div>

          <div className="field">
            <div className="label-row">
              <label htmlFor="note-tags">Tags</label>
              <span className="counter">
                {tags.length}/{MAX_TAGS}
              </span>
            </div>
            {tags.length > 0 && (
              <div className="tag-list">
                {tags.map((tag) => (
                  <TagPill key={tag} tag={tag} onRemove={removeTag} />
                ))}
              </div>
            )}
            <input
              id="note-tags"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="Type a tag and press Enter"
            />
            {errors.tags && <p className="field-error">{errors.tags}</p>}
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
            />
            Pin this note
          </label>

          <div className="modal-actions">
            <button type="button" className="btn" onClick={requestClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || overLimit}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}

export default NoteModal
