import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import AuthPage from './pages/AuthPage.jsx'
import NotesPage from './pages/NotesPage.jsx'

function ProtectedRoute({ children }) {
  const { user } = useAuth()
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return children
}

function GuestRoute({ children }) {
  const { user } = useAuth()
  if (user) {
    return <Navigate to="/notes" replace />
  }
  return children
}

// Shown when the saved session could not be checked because of a network
// or server error. The saved token is kept, so the user can simply retry.
function SessionErrorScreen() {
  const { sessionError, retrySession, discardSession } = useAuth()
  return (
    <div className="loading-screen session-error" role="alert">
      <p>Could not check your session: {sessionError}</p>
      <div className="session-error-actions">
        <button type="button" className="btn btn-primary" onClick={retrySession}>
          Try again
        </button>
        <button type="button" className="btn" onClick={discardSession}>
          Log in again
        </button>
      </div>
    </div>
  )
}

function App() {
  const { loading, sessionError } = useAuth()

  if (loading) {
    return <div className="loading-screen">Loading...</div>
  }

  if (sessionError) {
    return <SessionErrorScreen />
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <GuestRoute>
            <AuthPage key="login" mode="login" />
          </GuestRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <GuestRoute>
            <AuthPage key="signup" mode="signup" />
          </GuestRoute>
        }
      />
      <Route
        path="/notes"
        element={
          <ProtectedRoute>
            <NotesPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/notes" replace />} />
    </Routes>
  )
}

export default App
