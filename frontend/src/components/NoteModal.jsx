import { useEffect, useState } from 'react'
import { TagPill } from './NoteCard.jsx'

// These match the backend's Zod rules in note.validator.js.
const TITLE_MAX_LENGTH = 150
const CONTENT_MAX_LENGTH = 10000
const MAX_TAGS = 10
const TAG_MAX_LENGTH = 30

// note is null when creating a new note.
function NoteModal({ note, onSave, onClose }) {
  const [title, setTitle] = useState(note ? note.title : '')
  const [content, setContent] = useState(note ? note.content : '')
  const [tags, setTags] = useState(note ? note.tags : [])
  const [tagInput, setTagInput] = useState('')
  const [isPinned, setIsPinned] = useState(note ? note.isPinned : false)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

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
    if (content.length > CONTENT_MAX_LENGTH) {
      newErrors.content = `Content must be at most ${CONTENT_MAX_LENGTH} characters`
    }
    if (tagInput.trim() !== '') {
      newErrors.tags = 'Press Enter or comma to add this tag, or clear it'
    }
    return newErrors
  }

  // The backend uses .strict(), so only these four fields may be sent.
  function buildPayload() {
    const fields = { title: title.trim(), content, tags, isPinned }
    if (!note) {
      return fields
    }

    const changes = {}
    if (fields.title !== note.title) {
      changes.title = fields.title
    }
    if (fields.content !== note.content) {
      changes.content = fields.content
    }
    if (JSON.stringify(fields.tags) !== JSON.stringify(note.tags)) {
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

  return (
    // onMouseDown (not onClick), so dragging a text selection out of the modal
    // does not close it and lose what was typed.
    <div
      className="modal-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading">
        <div className="modal-header">
          <h2 id="modal-heading">{note ? 'Edit note' : 'New note'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {serverError && <div className="banner banner-error">{serverError}</div>}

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
              onChange={(e) => setTitle(e.target.value)}
              maxLength={TITLE_MAX_LENGTH}
              autoFocus
            />
            {errors.title && <p className="field-error">{errors.title}</p>}
          </div>

          <div className="field">
            <div className="label-row">
              <label htmlFor="note-content">Content</label>
              <span className="counter">
                {content.length}/{CONTENT_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="note-content"
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={CONTENT_MAX_LENGTH}
            />
            {errors.content && <p className="field-error">{errors.content}</p>}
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
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default NoteModal
