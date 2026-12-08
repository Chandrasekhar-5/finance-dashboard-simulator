import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { DashboardLayout } from './DashboardLayout'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { api, authToken } from '@/lib/api'
import type { User } from '@/types/api'

vi.mock('@/lib/api', () => ({
  api: {
    me: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
    exchangeOAuthTicket: vi.fn(),
  },
  authToken: { set: vi.fn() },
  refreshAccessToken: vi.fn(),
}))

const mockedApi = vi.mocked(api)
const mockedRefresh = vi.mocked((await import('@/lib/api')).refreshAccessToken)

const USER: User = { id: 'user-1', email: 'a@b.com', firstName: 'Ada', lastName: 'Lovelace' }

function renderLayout(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<div>Overview body</div>} />
            <Route path="/accounts" element={<div>Accounts body</div>} />
            <Route path="/security" element={<div>Security body</div>} />
            <Route path="/somewhere-else" element={<div>Other body</div>} />
          </Route>
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

function breadcrumbText(): string {
  return screen.getByText(/personal banking/i).closest('div')?.textContent ?? ''
}

describe('DashboardLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedRefresh.mockResolvedValue('token-abc')
    mockedApi.me.mockResolvedValue(USER)
    mockedApi.logout.mockResolvedValue(undefined)
  })

  describe('route-aware breadcrumb', () => {
    it('shows the Accounts label on /accounts', async () => {
      renderLayout('/accounts')

      await screen.findByText('Accounts body')
      expect(breadcrumbText()).toContain('Accounts')
    })

    it('shows the Security label on /security', async () => {
      renderLayout('/security')

      await screen.findByText('Security body')
      expect(breadcrumbText()).toContain('Security')
    })

    it('falls back to Overview on an unmapped route', async () => {
      renderLayout('/somewhere-else')

      await screen.findByText('Other body')
      expect(breadcrumbText()).toContain('Overview')
    })
  })

  describe('identity display', () => {
    it('shows the signed-in user name and initials', async () => {
      renderLayout('/dashboard')

      expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument()
      expect(screen.getByText('AL')).toBeInTheDocument()
    })
  })

  describe('sign out', () => {
    it('calls the logout API, clears local auth, and navigates to login', async () => {
      const user = userEvent.setup()
      renderLayout('/dashboard')
      await screen.findByText('Ada Lovelace')

      await user.click(screen.getByRole('button', { name: /sign out/i }))

      await waitFor(() => expect(screen.getByText('Login page')).toBeInTheDocument())
      expect(mockedApi.logout).toHaveBeenCalledTimes(1)
      expect(authToken.set).toHaveBeenCalledWith(null)
    })

    it('still navigates to login when the logout API fails', async () => {
      const user = userEvent.setup()
      mockedApi.logout.mockRejectedValue(new Error('server unreachable'))
      renderLayout('/dashboard')
      await screen.findByText('Ada Lovelace')

      await user.click(screen.getByRole('button', { name: /sign out/i }))

      await waitFor(() => expect(screen.getByText('Login page')).toBeInTheDocument())
      expect(authToken.set).toHaveBeenCalledWith(null)
      // The failure is swallowed — the user is signed out locally regardless.
      expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()
    })
  })
})
