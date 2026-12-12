import { useEffect, useState } from 'react'
import { notesApi } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import NoteCard from '../components/NoteCard.jsx'
import NoteModal from '../components/NoteModal.jsx'

const PAGE_SIZE = 9
const SEARCH_DELAY_MS = 400

function NotesPage() {
  const { user, logout } = useAuth()

  const [notes, setNotes] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState('')

  // Bumping this number makes the notes list load again.
  const [reloadCount, setReloadCount] = useState(0)

  const [modalOpen, setModalOpen] = useState(false)
  const [editingNote, setEditingNote] = useState(null)

  // Wait until the user stops typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim()
      if (trimmed !== search) {
        setLoading(true)
        setSearch(trimmed)
        setPage(1)
      }
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    // Ignore the answer of an older request if the filters changed meanwhile.
    let ignore = false

    async function loadNotes() {
      try {
        const data = await notesApi.list({ page, limit: PAGE_SIZE, search, tag })
        if (!ignore) {
          setNotes(data.notes)
          setTotalPages(data.pagination.totalPages)
          setTotal(data.pagination.total)
        }
      } catch (err) {
        if (!ignore) {
          setError(err.message)
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    loadNotes()
    return () => {
      ignore = true
    }
  }, [page, search, tag, reloadCount])

  function reloadNotes() {
    setLoading(true)
    setReloadCount(reloadCount + 1)
  }

  function goToPage(newPage) {
    setLoading(true)
    setPage(newPage)
  }

  function selectTag(newTag) {
    if (newTag === tag) {
      return
    }
    setLoading(true)
    setTag(newTag)
    setPage(1)
  }

  function openNewNote() {
    setEditingNote(null)
    setModalOpen(true)
  }

  function openEditNote(note) {
    setEditingNote(note)
    setModalOpen(true)
  }

  function closeModal() {
    setModalOpen(false)
    setEditingNote(null)
  }

  // Errors are shown inside the modal, so they are not caught here.
  async function handleSave(payload) {
    if (editingNote) {
      await notesApi.update(editingNote._id, payload)
    } else {
      await notesApi.create(payload)
    }
    closeModal()
    reloadNotes()
  }

  async function handleTogglePin(note) {
    setError('')
    try {
      await notesApi.update(note._id, { isPinned: !note.isPinned })
      reloadNotes()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDelete(note) {
    if (!window.confirm(`Delete "${note.title}"? This cannot be undone.`)) {
      return
    }
    setError('')
    try {
      await notesApi.remove(note._id)
      // If that was the last note on this page, show the page before it.
      if (notes.length === 1 && page > 1) {
        goToPage(page - 1)
      } else {
        reloadNotes()
      }
    } catch (err) {
      setError(err.message)
    }
  }

  const isFiltering = search !== '' || tag !== ''

  let body
  if (loading) {
    body = <p className="status-text">Loading notes...</p>
  } else if (notes.length === 0 && isFiltering) {
    body = <p className="status-text">No notes match your search.</p>
  } else if (notes.length === 0) {
    body = <p className="status-text">No notes yet — create your first one.</p>
  } else {
    body = (
      <div className="notes-grid">
        {notes.map((note) => (
          <NoteCard
            key={note._id}
            note={note}
            onEdit={openEditNote}
            onDelete={handleDelete}
            onTogglePin={handleTogglePin}
            onTagClick={selectTag}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="notes-page">
      <header className="app-header">
        <div className="logo">Noted</div>
        <div className="header-user">
          <span className="user-name">{user.name || user.email}</span>
          {user.name && <span className="user-email">{user.email}</span>}
        </div>
        <button type="button" className="btn" onClick={logout}>
          Logout
        </button>
      </header>

      <main className="notes-main">
        <div className="toolbar">
          <input
            type="search"
            className="search-input"
            placeholder="Search notes..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search notes"
          />
          {tag && (
            <span className="tag-chip">
              #{tag}
              <button
                type="button"
                className="tag-remove"
                onClick={() => selectTag('')}
                aria-label="Clear tag filter"
              >
                ×
              </button>
            </span>
          )}
          <button type="button" className="btn btn-primary" onClick={openNewNote}>
            + New Note
          </button>
        </div>

        {error && (
          <div className="banner banner-error banner-dismissible">
            <span>{error}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setError('')}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {body}

        {!loading && total > 0 && (
          <div className="pagination">
            <button
              type="button"
              className="btn"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1}
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              className="btn"
              onClick={() => goToPage(page + 1)}
              disabled={page >= totalPages}
            >
              Next
            </button>
          </div>
        )}
      </main>

      {modalOpen && <NoteModal note={editingNote} onSave={handleSave} onClose={closeModal} />}
    </div>
  )
}

export default NotesPage
