import { htmlToPlainText } from '../utils/notesTransfer.js'

const PREVIEW_LENGTH = 150
const TAG_COLORS = ['peach', 'mint', 'lavender', 'sky', 'butter', 'rose']

// A simple hash of the tag name, so the same tag always gets the same color.
function tagColor(tag) {
  let hash = 0
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) % 1000
  }
  return TAG_COLORS[hash % TAG_COLORS.length]
}

// True if the note uses rich text formatting (bold, lists, headings...).
function hasFormatting(html) {
  return /<(strong|em|u|s|code|ul|ol|h2|blockquote)[\s>]/i.test(html)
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
  // The card shows plain text only; the HTML is only rendered by the editor.
  const preview = htmlToPlainText(content, PREVIEW_LENGTH)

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
        {preview && <p className="note-preview">{preview}</p>}
      </div>

      {note.tags.length > 0 && (
        <div className="tag-list">
          {note.tags.map((tag) => (
            <TagPill key={tag} tag={tag} onClick={onTagClick} />
          ))}
        </div>
      )}

      <div className="note-card-footer">
        <span className="note-meta">
          <span className="note-date">Updated {date}</span>
          {hasFormatting(content) && <span className="note-badge">Formatted</span>}
        </span>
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
