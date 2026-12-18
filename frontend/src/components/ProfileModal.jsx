import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { authApi, notesApi } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useModalFocus } from '../hooks/useModalFocus.js'

// initials are shown in the avatar.
// total is the note count from the dashboard, or null if the dashboard is filtered.
function ProfileModal({ initials, total, onClose }) {
  const { logout } = useAuth()
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState('')
  const [allNotes, setAllNotes] = useState(null)
  const [statsError, setStatsError] = useState('')
  const dialogRef = useRef(null)
  useModalFocus(dialogRef)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    let ignore = false

    async function loadProfile() {
      try {
        const data = await authApi.me()
        if (!ignore) {
          setProfile(data.user)
        }
      } catch (err) {
        if (!ignore) {
          setProfileError(err.message)
        }
      }
    }

    async function loadStats() {
      try {
        const notes = await notesApi.listAll()
        if (!ignore) {
          setAllNotes(notes)
        }
      } catch (err) {
        if (!ignore) {
          setStatsError(err.message)
        }
      }
    }

    loadProfile()
    loadStats()
    return () => {
      ignore = true
    }
  }, [])

  // "…" while loading, "–" if loading failed.
  let pinnedCount = '…'
  let allCount = '…'
  if (allNotes) {
    pinnedCount = allNotes.filter((note) => note.isPinned).length
    allCount = allNotes.length
  } else if (statsError) {
    pinnedCount = '–'
    allCount = '–'
  }

  let details
  if (profileError) {
    details = <div className="banner banner-error">{profileError}</div>
  } else if (!profile) {
    details = <p className="status-text">Loading profile…</p>
  } else {
    details = (
      <div className="profile-info">
        <p className="profile-name">{profile.name}</p>
        <p className="profile-email">{profile.email}</p>
        {profile.createdAt && (
          <p className="profile-joined">
            Joined {new Date(profile.createdAt).toLocaleDateString()}
          </p>
        )}
      </div>
    )
  }

  // Rendered outside #root, so the page behind can be made inert while it is open.
  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        className="modal modal-small"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-heading"
      >
        <div className="modal-header">
          <h2 id="profile-heading">Your profile</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close" data-autofocus>
            ×
          </button>
        </div>

        <div className="avatar avatar-large" aria-hidden="true">
          {initials}
        </div>
        {details}

        <div className="profile-stats">
          <div className="stat">
            <span className="stat-number">{total !== null ? total : allCount}</span>
            <span className="stat-label">Total notes</span>
          </div>
          <div className="stat">
            <span className="stat-number">{pinnedCount}</span>
            <span className="stat-label">Pinned notes</span>
          </div>
        </div>
        {statsError && <p className="field-error">Could not load stats: {statsError}</p>}

        <button type="button" className="btn btn-primary btn-full btn-large" onClick={logout}>
          Log out
        </button>
      </div>
    </div>,
    document.body,
  )
}

export default ProfileModal
