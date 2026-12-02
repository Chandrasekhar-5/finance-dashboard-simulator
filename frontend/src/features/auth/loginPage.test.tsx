import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { LoginPage } from './LoginPage'
import { AuthProvider } from './AuthProvider'
import { api, refreshAccessToken, ApiError } from '@/lib/api'
import type { User } from '@/types/api'

vi.mock('@/lib/api', () => {
  class MockApiError extends Error {
    status: number
    constructor(message: string, status: number) {
      super(message)
      this.status = status
    }
  }
  return {
    api: { login: vi.fn(), register: vi.fn(), me: vi.fn(), logout: vi.fn(), exchangeOAuthTicket: vi.fn() },
    authToken: { set: vi.fn() },
    refreshAccessToken: vi.fn(),
    ApiError: MockApiError,
  }
})

const mockedApi = vi.mocked(api)
const mockedRefresh = vi.mocked(refreshAccessToken)

const USER: User = { id: 'user-1', email: 'a@b.com', firstName: 'Ada', lastName: 'Lovelace' }

function renderLoginPage(initialEntry = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
          <Route path="/forgot-password" element={<div>Forgot password</div>} />
          <Route path="/register" element={<div>Register page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

async function submitLogin(user: ReturnType<typeof userEvent.setup>, email: string, password: string) {
  await user.type(screen.getByLabelText(/email/i), email)
  await user.type(screen.getByLabelText(/password/i), password)
  await user.click(screen.getByRole('button', { name: /sign in/i }))
}

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedRefresh.mockResolvedValue(null)
  })

  it('requires email and password before submitting (HTML5 validation)', async () => {
    const user = userEvent.setup()
    renderLoginPage()

    await user.click(screen.getByRole('button', { name: /sign in/i }))

    // jsdom enforces required attributes; the form never reaches the API.
    expect(screen.getByLabelText(/email/i)).toBeInvalid()
    expect(mockedApi.login).not.toHaveBeenCalled()
  })

  it('navigates to the dashboard after a successful login', async () => {
    const user = userEvent.setup()
    mockedApi.login.mockResolvedValue({ userId: 'user-1', accessToken: 'token-1' })
    mockedApi.me.mockResolvedValue(USER)
    renderLoginPage()

    await submitLogin(user, 'a@b.com', 'Password123')

    expect(await screen.findByText('Dashboard')).toBeInTheDocument()
    expect(mockedApi.login).toHaveBeenCalledWith('a@b.com', 'Password123')
  })

  it('shows a backend authentication error without navigating', async () => {
    const user = userEvent.setup()
    mockedApi.login.mockRejectedValue(new ApiError('Invalid email or password', 401))
    renderLoginPage()

    await submitLogin(user, 'a@b.com', 'WrongPass1')

    expect(await screen.findByText(/invalid email or password/i)).toBeInTheDocument()
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument()
  })

  it('offers a resend-verification link when the email is unverified (403)', async () => {
    const user = userEvent.setup()
    mockedApi.login.mockRejectedValue(new ApiError('Email not verified', 403))
    renderLoginPage()

    await submitLogin(user, 'a@b.com', 'Password123')

    expect(await screen.findByText(/resend verification email/i)).toBeInTheDocument()
    expect(screen.queryByText('Dashboard')).not.toBeInTheDocument()
  })

  it('shows the verified-email confirmation banner when verified=true', async () => {
    renderLoginPage('/login?verified=true')

    expect(await screen.findByText(/email verified/i)).toBeInTheDocument()
  })
})
