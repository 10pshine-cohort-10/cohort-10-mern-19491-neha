import { useEffect, useRef, useState } from 'react'
import { getSessionGeneration, isSessionChangedError, notesApi } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import NoteCard from '../components/NoteCard.jsx'
import NoteModal from '../components/NoteModal.jsx'
import ProfileModal from '../components/ProfileModal.jsx'
import {
  cleanImportedNote,
  downloadJson,
  parseImportFile,
  todayString,
} from '../utils/notesTransfer.js'

const PAGE_SIZE = 9
const SEARCH_DELAY_MS = 400

function getInitials(user) {
  const words = (user.name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return user.email.charAt(0).toUpperCase()
  }
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

function NotesPage() {
  const { user } = useAuth()

  const [notes, setNotes] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Kept apart from `error`, so a successful reload clears only its own error.
  const [listError, setListError] = useState('')
  const [success, setSuccess] = useState('')

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState('')

  // Bumping this number makes the notes list load again.
  const [reloadCount, setReloadCount] = useState(0)

  const [modalOpen, setModalOpen] = useState(false)
  // Goes up every time the note modal opens or closes, so a slow save only
  // closes the modal it was started from.
  const modalSessionRef = useRef(0)
  const [editingNote, setEditingNote] = useState(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const [exporting, setExporting] = useState(false)
  // e.g. "Importing 3 / 20…" while an import runs, otherwise ''.
  const [importProgress, setImportProgress] = useState('')
  const fileInputRef = useRef(null)
  const busy = exporting || importProgress !== ''

  // False after the page unmounts (e.g. logout), so import/export stop quietly.
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Returns a function that tells whether the page and the login session
  // that started a task are both still active.
  function captureSession() {
    const generation = getSessionGeneration()
    return () => mountedRef.current && getSessionGeneration() === generation
  }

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
          setListError('')
        }
      } catch (err) {
        if (!ignore) {
          setListError(err.message)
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
    setReloadCount((count) => count + 1)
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

  function clearFilters() {
    setLoading(true)
    setSearchInput('')
    setSearch('')
    setTag('')
    setPage(1)
  }

  function openNewNote() {
    modalSessionRef.current += 1
    setEditingNote(null)
    setModalOpen(true)
  }

  function openEditNote(note) {
    modalSessionRef.current += 1
    setEditingNote(note)
    setModalOpen(true)
  }

  function closeModal() {
    modalSessionRef.current += 1
    setModalOpen(false)
    setEditingNote(null)
  }

  function clearMessages() {
    setError('')
    setSuccess('')
    setMenuOpen(false)
  }

  // Errors are shown inside the modal, so they are not caught here.
  async function handleSave(payload) {
    const modalSession = modalSessionRef.current
    if (editingNote) {
      await notesApi.update(editingNote._id, payload)
    } else {
      await notesApi.create(payload)
    }
    // Don't close a different modal the user opened while this was saving.
    if (modalSessionRef.current === modalSession) {
      closeModal()
    }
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

  async function handleExport() {
    clearMessages()
    const isSessionActive = captureSession()
    setExporting(true)
    try {
      const allNotes = await notesApi.listAll()
      if (!isSessionActive()) {
        return
      }
      if (allNotes.length === 0) {
        setSuccess('No notes to export')
        return
      }
      const data = allNotes.map((note) => ({
        title: note.title,
        content: note.content,
        tags: note.tags,
        isPinned: note.isPinned,
      }))
      downloadJson(data, `notes-export-${todayString()}.json`)
      setSuccess(`Exported ${plural(data.length, 'note')}`)
    } catch (err) {
      // After a logout or account switch there is nothing to report on this page.
      if (isSessionActive() && !isSessionChangedError(err)) {
        setError(`Export failed: ${err.message}`)
      }
    } finally {
      if (mountedRef.current) {
        setExporting(false)
      }
    }
  }

  async function handleImportFile(event) {
    const file = event.target.files[0]
    // Reset the input so picking the same file again still fires onChange.
    event.target.value = ''
    if (!file) {
      return
    }
    clearMessages()
    // The import belongs to the account that started it. It stops if the page
    // unmounts or the user logs out / switches accounts meanwhile.
    const isSessionActive = captureSession()

    let rawNotes
    try {
      rawNotes = await parseImportFile(file)
    } catch (err) {
      if (isSessionActive()) {
        setError(err.message)
      }
      return
    }
    if (!isSessionActive()) {
      return
    }

    const validNotes = rawNotes.map(cleanImportedNote).filter((note) => note !== null)
    const skipped = rawNotes.length - validNotes.length
    if (validNotes.length === 0) {
      setError('No notes could be imported from this file.')
      return
    }

    let imported = 0
    let failed = 0
    try {
      // One at a time, so the server is not flooded and progress can be shown.
      for (let i = 0; i < validNotes.length; i++) {
        // Checked before every POST, so no note is written into another account.
        if (!isSessionActive()) {
          return
        }
        setImportProgress(`Importing ${i + 1} / ${validNotes.length}…`)
        try {
          await notesApi.create(validNotes[i])
          imported += 1
        } catch (err) {
          // The session expired: the global 401 handler logs the user out.
          if (err.status === 401) {
            return
          }
          failed += 1
        }
      }
    } finally {
      if (mountedRef.current) {
        setImportProgress('')
      }
    }
    if (!isSessionActive()) {
      return
    }

    let summary = `Imported ${plural(imported, 'note')}`
    if (skipped > 0) {
      summary += `, skipped ${skipped} (missing title or content, or too long)`
    }
    if (failed > 0) {
      summary += `, ${failed} failed to save`
    }
    setSuccess(summary)
    setPage(1)
    reloadNotes()
  }

  const isFiltering = search !== '' || tag !== ''

  function renderGrid(list) {
    return (
      <div className="notes-grid">
        {list.map((note) => (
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

  let body
  if (loading) {
    body = (
      <div className="notes-grid" aria-busy="true" aria-label="Loading notes">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className="skeleton-card" />
        ))}
      </div>
    )
  } else if (notes.length === 0 && isFiltering) {
    body = (
      <div className="empty-state">
        <div className="empty-icon">🔍</div>
        <h2>No notes match your search</h2>
        <p>Try a different word or tag.</p>
        <button type="button" className="btn" onClick={clearFilters}>
          Clear filters
        </button>
      </div>
    )
  } else if (notes.length === 0) {
    body = (
      <div className="empty-state">
        <div className="empty-icon">📝</div>
        <h2>No notes yet</h2>
        <p>Capture your first thought — it only takes a second.</p>
        <button type="button" className="btn btn-primary" onClick={openNewNote}>
          + New Note
        </button>
      </div>
    )
  } else {
    // The backend sorts pinned notes first, so this groups the current page only.
    const pinnedNotes = notes.filter((note) => note.isPinned)
    const otherNotes = notes.filter((note) => !note.isPinned)
    body = (
      <>
        {pinnedNotes.length > 0 && <h2 className="section-heading">Pinned</h2>}
        {pinnedNotes.length > 0 && renderGrid(pinnedNotes)}
        {pinnedNotes.length > 0 && otherNotes.length > 0 && (
          <h2 className="section-heading">Others</h2>
        )}
        {otherNotes.length > 0 && renderGrid(otherNotes)}
      </>
    )
  }

  return (
    <div className="notes-page">
      <header className="app-nav">
        <div className="logo">Noted</div>

        <input
          type="search"
          className="search-input nav-search"
          placeholder="Search notes..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search notes"
        />

        <div className="nav-right">
          <button
            type="button"
            className="btn menu-btn"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="More actions"
            aria-expanded={menuOpen}
          >
            ⋯
          </button>
          <div className={menuOpen ? 'nav-tools open' : 'nav-tools'}>
            <button type="button" className="btn" onClick={handleExport} disabled={busy}>
              {exporting ? 'Exporting…' : 'Export'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current.click()}
              disabled={busy}
            >
              {importProgress || 'Import'}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            hidden
          />

          <button
            type="button"
            className="btn btn-primary"
            onClick={openNewNote}
            aria-label="New note"
          >
            + <span className="hide-mobile">New Note</span>
          </button>
          <button
            type="button"
            className="avatar"
            onClick={() => setProfileOpen(true)}
            aria-label="Open profile"
            title={user.name || user.email}
          >
            {getInitials(user)}
          </button>
        </div>
      </header>

      <main className="notes-main">
        {tag && (
          <div className="filter-row">
            <span className="tag-chip">
              Tag: #{tag}
              <button
                type="button"
                className="tag-remove"
                onClick={() => selectTag('')}
                aria-label="Clear tag filter"
              >
                ×
              </button>
            </span>
          </div>
        )}

        {importProgress && <div className="banner banner-info">{importProgress}</div>}

        {success && (
          <div className="banner banner-success banner-dismissible">
            <span>{success}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSuccess('')}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        )}

        {listError && (
          <div className="banner banner-error banner-dismissible">
            <span>Could not load notes: {listError}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setListError('')}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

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
      {profileOpen && (
        <ProfileModal
          initials={getInitials(user)}
          total={isFiltering ? null : total}
          onClose={() => setProfileOpen(false)}
        />
      )}
    </div>
  )
}

export default NotesPage
