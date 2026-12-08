import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { RegisterPage } from './RegisterPage'
import { AuthProvider } from './AuthProvider'
import { api, refreshAccessToken } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  api: { register: vi.fn(), login: vi.fn(), me: vi.fn(), logout: vi.fn(), exchangeOAuthTicket: vi.fn() },
  authToken: { set: vi.fn() },
  refreshAccessToken: vi.fn(),
}))

const mockedApi = vi.mocked(api)
const mockedRefresh = vi.mocked(refreshAccessToken)

function renderRegisterPage() {
  return render(
    <MemoryRouter initialEntries={['/register']}>
      <AuthProvider>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<div>Verify email page</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

async function submitRegistration(user: ReturnType<typeof userEvent.setup>, password = 'Password123') {
  await user.type(screen.getByLabelText(/first name/i), 'Ada')
  await user.type(screen.getByLabelText(/last name/i), 'Lovelace')
  await user.type(screen.getByLabelText(/email/i), 'a@b.com')
  await user.type(screen.getByLabelText(/^password/i), password)
  await user.click(screen.getByRole('button', { name: /create account/i }))
}

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedRefresh.mockResolvedValue(null)
  })

  it('requires all fields before submitting (HTML5 validation)', async () => {
    const user = userEvent.setup()
    renderRegisterPage()

    await user.click(screen.getByRole('button', { name: /create account/i }))

    expect(screen.getByLabelText(/first name/i)).toBeInvalid()
    expect(mockedApi.register).not.toHaveBeenCalled()
  })

  it('enforces the minimum password length on the input', () => {
    renderRegisterPage()

    // minLength={8} is set on the password input.
    expect(screen.getByLabelText(/^password/i)).toHaveAttribute('minLength', '8')
  })

  it('navigates to email verification after successful registration', async () => {
    const user = userEvent.setup()
    mockedApi.register.mockResolvedValue({ userId: 'user-1', accessToken: '' })
    renderRegisterPage()

    await submitRegistration(user)

    expect(await screen.findByText('Verify email page')).toBeInTheDocument()
    expect(mockedApi.register).toHaveBeenCalledWith('Ada', 'Lovelace', 'a@b.com', 'Password123')
  })

  it('shows a backend error (e.g. email already registered) without navigating', async () => {
    const user = userEvent.setup()
    mockedApi.register.mockRejectedValue(new Error('Email already registered'))
    renderRegisterPage()

    await submitRegistration(user)

    expect(await screen.findByText(/email already registered/i)).toBeInTheDocument()
    expect(screen.queryByText('Verify email page')).not.toBeInTheDocument()
  })
})
