import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AuthPage from '../../src/pages/AuthPage.jsx'
import { useAuth } from '../../src/context/AuthContext.jsx'

// Replace the real auth context with a mock, so no real login happens.
jest.mock('../../src/context/AuthContext.jsx', () => ({
  useAuth: jest.fn(),
}))

function renderAuthPage(mode, login = jest.fn()) {
  useAuth.mockReturnValue({ login, notice: '', setNotice: jest.fn() })
  render(
    <MemoryRouter>
      <AuthPage mode={mode} />
    </MemoryRouter>,
  )
  return { login }
}

describe('AuthPage', () => {
  it('shows required-field errors on an empty login form', async () => {
    const user = userEvent.setup()
    const { login } = renderAuthPage('login')

    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(screen.getByText('Email is required')).toBeInTheDocument()
    expect(screen.getByText('Password is required')).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
  })

  it('shows inline errors for an invalid signup form', async () => {
    const user = userEvent.setup()
    renderAuthPage('signup')

    await user.type(screen.getByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Sign up' }))

    expect(screen.getByText('Name is required')).toBeInTheDocument()
    expect(screen.getByText('Email must be a valid email address')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument()
  })

  it('shows and hides the password', async () => {
    const user = userEvent.setup()
    renderAuthPage('login')
    const passwordInput = screen.getByLabelText('Password')

    expect(passwordInput).toHaveAttribute('type', 'password')

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    expect(passwordInput).toHaveAttribute('type', 'text')

    await user.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(passwordInput).toHaveAttribute('type', 'password')
  })

  it('shows the server error in a banner when login fails', async () => {
    const user = userEvent.setup()
    const login = jest.fn().mockRejectedValue(new Error('Invalid email or password'))
    renderAuthPage('login', login)

    await user.type(screen.getByLabelText('Email'), 'neha@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Invalid email or password')).toHaveClass('banner-error')
    expect(login).toHaveBeenCalledWith('neha@example.com', 'wrong-password')
  })
})
