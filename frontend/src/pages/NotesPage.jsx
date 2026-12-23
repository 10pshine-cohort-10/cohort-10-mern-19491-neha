import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import {
  getSessionGeneration,
  getToken,
  isSessionChangedError,
  notesApi,
} from '../api/client.js'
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
// Many note events in a row (e.g. an import) cause only one refetch.
const REALTIME_REFRESH_DELAY_MS = 300

const CONNECTION_LABELS = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  offline: 'Offline',
}

// With an absolute VITE_API_BASE_URL (e.g. https://api.example.com/api) the socket
// connects to that server's origin. Otherwise it uses the current origin, which
// the Vite dev server proxies to the backend.
function getSocketUrl() {
  const base = import.meta.env.VITE_API_BASE_URL || ''
  try {
    return new URL(base).origin
  } catch {
    return undefined
  }
}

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
  const token = getToken()

  const [notes, setNotes] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // Kept apart from `error`, so a successful reload clears only its own error.
  const [listError, setListError] = useState('')
  const [success, setSuccess] = useState('')
  // e.g. "This note was deleted in another tab."
  const [notice, setNotice] = useState('')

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
  // True when the note open in the editor was saved in another tab.
  const [changedElsewhere, setChangedElsewhere] = useState(false)

  // 'connecting', 'live', 'reconnecting' or 'offline'.
  const [connection, setConnection] = useState(token ? 'connecting' : 'offline')
  // The id of the note open in the editor, for the socket handlers below.
  const editingIdRef = useRef(null)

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
        // Notes were deleted (e.g. in another tab) and this page is now empty:
        // show the page before it instead.
        if (!ignore && data.notes.length === 0 && page > 1) {
          setPage(page - 1)
          return
        }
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

  useEffect(() => {
    editingIdRef.current = modalOpen && editingNote ? editingNote._id : null
  }, [modalOpen, editingNote])

  // Real-time updates: other tabs (and devices) of the same user tell us when
  // notes change. One socket per token; the cleanup closes it again, which also
  // keeps React StrictMode's double mount from leaving a second connection open.
  useEffect(() => {
    if (!token) {
      return
    }

    const socket = io(getSocketUrl(), { auth: { token } })
    let refreshTimer = null
    let hasConnected = false

    // Reload the current page with the current search/tag, without the loading
    // skeleton. The server keeps pinned-first order, pagination and totals right.
    function scheduleRefresh() {
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        setReloadCount((count) => count + 1)
      }, REALTIME_REFRESH_DELAY_MS)
    }

    function handleUpdated(payload) {
      // Don't touch the user's draft; just warn them.
      if (payload?.note && payload.note._id === editingIdRef.current) {
        setChangedElsewhere(true)
      }
      scheduleRefresh()
    }

    function handleDeleted(payload) {
      if (payload?.noteId && payload.noteId === editingIdRef.current) {
        setModalOpen(false)
        setEditingNote(null)
        setChangedElsewhere(false)
        setNotice('This note was deleted in another tab.')
      }
      scheduleRefresh()
    }

    function handleConnect() {
      setConnection('live')
      // After a reconnect, catch up on changes made while we were offline.
      if (hasConnected) {
        scheduleRefresh()
      }
      hasConnected = true
    }

    function handleDisconnect(reason) {
      // The server closed it on purpose (logout or expired token): it won't reconnect.
      setConnection(reason === 'io server disconnect' ? 'offline' : 'reconnecting')
    }

    function handleConnectError(err) {
      // A rejected token is not retried, so this can't loop. If the token is really
      // invalid, the next REST call gets a 401 and logs the user out.
      if (err?.message === 'Unauthorized' || !socket.active) {
        setConnection('offline')
      } else {
        setConnection('reconnecting')
      }
    }

    function handleReconnectAttempt() {
      setConnection('reconnecting')
    }

    socket.on('connect', handleConnect)
    socket.on('disconnect', handleDisconnect)
    socket.on('connect_error', handleConnectError)
    socket.io.on('reconnect_attempt', handleReconnectAttempt)
    socket.on('note:created', scheduleRefresh)
    socket.on('note:updated', handleUpdated)
    socket.on('note:deleted', handleDeleted)

    return () => {
      clearTimeout(refreshTimer)
      socket.removeAllListeners()
      socket.io.off('reconnect_attempt', handleReconnectAttempt)
      socket.disconnect()
    }
  }, [token])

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
    setChangedElsewhere(false)
    setModalOpen(true)
  }

  function openEditNote(note) {
    modalSessionRef.current += 1
    setEditingNote(note)
    setChangedElsewhere(false)
    setModalOpen(true)
  }

  function closeModal() {
    modalSessionRef.current += 1
    setModalOpen(false)
    setEditingNote(null)
    setChangedElsewhere(false)
  }

  function clearMessages() {
    setError('')
    setSuccess('')
    setNotice('')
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
          <span
            className={`status-pill status-${connection}`}
            aria-live="polite"
            title={CONNECTION_LABELS[connection]}
          >
            <span className="status-dot" aria-hidden="true" />
            <span className="status-label">{CONNECTION_LABELS[connection]}</span>
          </span>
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

        {notice && (
          <div className="banner banner-info banner-dismissible">
            <span>{notice}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setNotice('')}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        )}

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

      {modalOpen && (
        <NoteModal
          note={editingNote}
          changedElsewhere={changedElsewhere}
          onSave={handleSave}
          onClose={closeModal}
        />
      )}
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
