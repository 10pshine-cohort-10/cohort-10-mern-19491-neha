import { createContext, useContext, useEffect, useState } from 'react'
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

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setNotice('Your session has expired. Please log in again.')
    })

    async function loadUser() {
      try {
        const data = await authApi.me()
        setUser(data.user)
      } catch (err) {
        clearToken()
        setUser(null)
        if (err.status !== 401) {
          setNotice('Could not restore your session. Please log in again.')
        }
      } finally {
        setLoading(false)
      }
    }

    if (getToken()) {
      loadUser()
    }

    return () => setUnauthorizedHandler(null)
  }, [])

  // Errors are shown by the caller (AuthPage), so they are not caught here.
  async function login(email, password) {
    const data = await authApi.login(email, password)
    saveToken(data.token)
    setUser(data.user)
    setNotice('')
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

  const value = { user, loading, notice, setNotice, login, logout }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs next to its provider
export function useAuth() {
  return useContext(AuthContext)
}
