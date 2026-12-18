import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { authApi } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'

// These match the backend's Zod rules in auth.validator.js.
const NAME_MAX_LENGTH = 50
const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_LENGTH = 72
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(mode, name, email, password) {
  const errors = {}

  if (mode === 'signup') {
    if (name.trim() === '') {
      errors.name = 'Name is required'
    } else if (name.trim().length > NAME_MAX_LENGTH) {
      errors.name = `Name must be at most ${NAME_MAX_LENGTH} characters`
    }
  }

  if (email.trim() === '') {
    errors.email = 'Email is required'
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Email must be a valid email address'
  }

  if (password === '') {
    errors.password = 'Password is required'
  } else if (mode === 'signup') {
    if (password.length < PASSWORD_MIN_LENGTH) {
      errors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters`
    } else if (password.length > PASSWORD_MAX_LENGTH) {
      errors.password = `Password must be at most ${PASSWORD_MAX_LENGTH} characters`
    } else if (new TextEncoder().encode(password).length > PASSWORD_MAX_LENGTH) {
      // bcrypt only uses 72 bytes, and characters like emoji take several bytes each.
      errors.password = `Password must be at most ${PASSWORD_MAX_LENGTH} bytes`
    }
  }

  return errors
}

function AuthPage({ mode }) {
  const navigate = useNavigate()
  const { login, notice, setNotice } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const isSignup = mode === 'signup'

  async function handleSubmit(event) {
    event.preventDefault()
    setServerError('')
    setNotice('')

    const errors = validate(mode, name, email, password)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      if (isSignup) {
        await authApi.signup(name.trim(), email.trim(), password)
        try {
          await login(email.trim(), password)
        } catch {
          setNotice('Account created, please log in.')
          navigate('/login', { replace: true })
          return
        }
      } else {
        await login(email.trim(), password)
      }
      navigate('/notes', { replace: true })
    } catch (err) {
      setServerError(err.message)
      const errorsFromServer = {}
      for (const detail of err.details || []) {
        errorsFromServer[detail.field] = detail.message
      }
      setFieldErrors(errorsFromServer)
    } finally {
      setSubmitting(false)
    }
  }

  let buttonText = isSignup ? 'Sign up' : 'Log in'
  if (submitting) {
    buttonText = isSignup ? 'Signing up...' : 'Signing in...'
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="logo auth-logo">Noted</div>
        <p className="auth-tagline">A calm, cozy place for all your notes.</p>
        <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>

        <div className="auth-tabs">
          <Link to="/login" className={isSignup ? 'auth-tab' : 'auth-tab active'}>
            Log in
          </Link>
          <Link to="/signup" className={isSignup ? 'auth-tab active' : 'auth-tab'}>
            Sign up
          </Link>
        </div>

        {notice && <div className="banner banner-info">{notice}</div>}
        {serverError && <div className="banner banner-error">{serverError}</div>}

        <form onSubmit={handleSubmit} noValidate>
          {isSignup && (
            <div className="field">
              <label htmlFor="name">Name</label>
              <input
                id="name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
              {fieldErrors.name && <p className="field-error">{fieldErrors.name}</p>}
            </div>
          )}

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-wrap">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            {buttonText}
          </button>
        </form>
      </div>
    </div>
  )
}

export default AuthPage
