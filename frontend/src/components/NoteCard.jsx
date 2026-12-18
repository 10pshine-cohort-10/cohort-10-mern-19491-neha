import { htmlToPlainText, sanitizeNoteHtml } from '../utils/notesTransfer.js'

const TAG_COLORS = ['peach', 'mint', 'lavender', 'sky', 'butter', 'rose']

// A simple hash of the tag name, so the same tag always gets the same color.
function tagColor(tag) {
  let hash = 0
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) % 1000
  }
  return TAG_COLORS[hash % TAG_COLORS.length]
}

// A colored tag pill. With onRemove it shows an × button (used in the note modal),
// otherwise the whole pill is a button that calls onClick (used on the cards).
export function TagPill({ tag, onClick, onRemove }) {
  const className = `tag-pill tag-${tagColor(tag)}`

  if (onRemove) {
    return (
      <span className={`${className} tag-editable`}>
        #{tag}
        <button
          type="button"
          className="tag-remove"
          onClick={() => onRemove(tag)}
          aria-label={`Remove tag ${tag}`}
        >
          ×
        </button>
      </span>
    )
  }

  return (
    <button type="button" className={className} onClick={() => onClick(tag)}>
      #{tag}
    </button>
  )
}

function NoteCard({ note, onEdit, onDelete, onTogglePin, onTagClick }) {
  const content = note.content || ''
  const isEmpty = htmlToPlainText(content) === ''

  const date = new Date(note.updatedAt).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <article className={note.isPinned ? 'note-card pinned' : 'note-card'}>
      {/* Clicking the title or preview opens the editor (the Edit button does too). */}
      <div className="note-body" onClick={() => onEdit(note)}>
        <h3 className="note-title">{note.title}</h3>
        {isEmpty ? (
          <p className="note-card-preview note-card-empty">No content</p>
        ) : (
          // Safe: the HTML is sanitized with DOMPurify (only basic formatting tags, no attributes).
          <div
            className="note-card-preview"
            dangerouslySetInnerHTML={{ __html: sanitizeNoteHtml(content) }}
          />
        )}
      </div>

      {note.tags.length > 0 && (
        <div className="tag-list">
          {note.tags.map((tag) => (
            <TagPill key={tag} tag={tag} onClick={onTagClick} />
          ))}
        </div>
      )}

      <div className="note-card-footer">
        <span className="note-date">Updated {date}</span>
        <div className="note-actions">
          <button
            type="button"
            className={note.isPinned ? 'icon-btn pin-btn active' : 'icon-btn pin-btn'}
            onClick={() => onTogglePin(note)}
            aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
            title={note.isPinned ? 'Unpin' : 'Pin'}
          >
            📌
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onEdit(note)}
            aria-label="Edit note"
            title="Edit"
          >
            ✏️
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            onClick={() => onDelete(note)}
            aria-label="Delete note"
            title="Delete"
          >
            🗑️
          </button>
        </div>
      </div>
    </article>
  )
}

export default NoteCard
