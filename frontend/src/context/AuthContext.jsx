import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi, clearToken, getToken, saveToken, setUnauthorizedHandler } from '../api/client.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  // Only wait for /me when there is a saved token to check.
  const [loading, setLoading] = useState(() => getToken() !== null)
  // A message for the login page, e.g. "Your session has expired".
  const [notice, setNotice] = useState('')
  // Set when the saved session could not be checked (network error or 5xx).
  // The token is kept so the check can be retried; the user is not logged in meanwhile.
  const [sessionError, setSessionError] = useState('')

  // Checks the saved token with /me. Only a 401 means the token is bad.
  const checkSession = useCallback(async () => {
    try {
      const data = await authApi.me()
      setUser(data.user)
      setSessionError('')
    } catch (err) {
      setUser(null)
      if (err.status === 401) {
        // request() already cleared the token and showed "session expired".
        clearToken()
        setSessionError('')
      } else if (err.status) {
        setSessionError('The server had a problem checking your session.')
      } else {
        setSessionError(err.message)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setNotice('Your session has expired. Please log in again.')
    })

    async function loadUser() {
      await checkSession()
    }

    if (getToken()) {
      loadUser()
    }

    return () => setUnauthorizedHandler(null)
  }, [checkSession])

  function retrySession() {
    setLoading(true)
    setSessionError('')
    checkSession()
  }

  // Gives up on the saved session and goes to the login page.
  function discardSession() {
    clearToken()
    setSessionError('')
    setNotice('')
    navigate('/login', { replace: true })
  }

  // Errors are shown by the caller (AuthPage), so they are not caught here.
  async function login(email, password) {
    const data = await authApi.login(email, password)
    saveToken(data.token)
    setUser(data.user)
    setNotice('')
    setSessionError('')
  }

  async function logout() {
    try {
      await authApi.logout()
    } catch {
      // Even if the server call fails, the user is still logged out locally.
    } finally {
      clearToken()
      setUser(null)
      setNotice('')
      navigate('/login', { replace: true })
    }
  }

  const value = {
    user,
    loading,
    notice,
    setNotice,
    sessionError,
    retrySession,
    discardSession,
    login,
    logout,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs next to its provider
export function useAuth() {
  return useContext(AuthContext)
}
