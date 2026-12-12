const PREVIEW_LENGTH = 150

function NoteCard({ note, onEdit, onDelete, onTogglePin, onTagClick }) {
  let preview = note.content || ''
  if (preview.length > PREVIEW_LENGTH) {
    preview = preview.slice(0, PREVIEW_LENGTH).trimEnd() + '…'
  }

  return (
    <article className={note.isPinned ? 'note-card pinned' : 'note-card'}>
      <div className="note-card-header">
        <h3 className="note-title">{note.title}</h3>
        <button
          type="button"
          className={note.isPinned ? 'icon-btn pin-btn active' : 'icon-btn pin-btn'}
          onClick={() => onTogglePin(note)}
          aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
          title={note.isPinned ? 'Unpin' : 'Pin'}
        >
          📌
        </button>
      </div>

      {note.isPinned && <span className="pinned-badge">Pinned</span>}

      {preview && <p className="note-preview">{preview}</p>}

      {note.tags.length > 0 && (
        <div className="tag-list">
          {note.tags.map((tag) => (
            <button type="button" key={tag} className="tag-pill" onClick={() => onTagClick(tag)}>
              #{tag}
            </button>
          ))}
        </div>
      )}

      <div className="note-card-footer">
        <span className="note-date">Updated {new Date(note.updatedAt).toLocaleString()}</span>
        <div className="note-actions">
          <button type="button" className="btn btn-small" onClick={() => onEdit(note)}>
            Edit
          </button>
          <button type="button" className="btn btn-small btn-danger" onClick={() => onDelete(note)}>
            Delete
          </button>
        </div>
      </div>
    </article>
  )
}

export default NoteCard
