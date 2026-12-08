import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { StrictMode } from 'react'
import { OAuthCallbackPage } from './OAuthCallbackPage'
import { AuthProvider } from './AuthProvider'
import { api, refreshAccessToken } from '@/lib/api'
import type { User } from '@/types/api'

vi.mock('@/lib/api', () => ({
  api: {
    exchangeOAuthTicket: vi.fn(),
    me: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    register: vi.fn(),
  },
  authToken: { set: vi.fn() },
  refreshAccessToken: vi.fn(),
}))

const mockedApi = vi.mocked(api)
const mockedRefresh = vi.mocked(refreshAccessToken)

const USER: User = { id: 'user-1', email: 'a@b.com', firstName: 'Ada', lastName: 'Lovelace' }

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{location.pathname}</span>
}

function renderCallback(search = '?ticket=valid-ticket', strictMode = false) {
  const ui = (
    <MemoryRouter initialEntries={[`/oauth-callback${search}`]}>
      <AuthProvider>
        <Routes>
          <Route path="/oauth-callback" element={<OAuthCallbackPage />} />
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>
  )
  return strictMode ? render(<StrictMode>{ui}</StrictMode>) : render(ui)
}

describe('OAuthCallbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedRefresh.mockResolvedValue(null)
    mockedApi.exchangeOAuthTicket.mockResolvedValue({ userId: 'user-1', accessToken: 'oauth-token' })
    mockedApi.me.mockResolvedValue(USER)
  })

  it('exchanges the ticket and redirects to the dashboard after successful authentication', async () => {
    renderCallback()

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'))
    expect(mockedApi.exchangeOAuthTicket).toHaveBeenCalledWith('valid-ticket')
    expect(screen.getByText('Dashboard')).toBeInTheDocument()
  })

  it('shows an error and does not exchange when the ticket is missing', async () => {
    renderCallback('')

    expect(await screen.findByText(/authorization ticket is missing/i)).toBeInTheDocument()
    expect(mockedApi.exchangeOAuthTicket).not.toHaveBeenCalled()
    expect(screen.getByTestId('location')).toHaveTextContent('/oauth-callback')
  })

  it('shows the failure message with a link back to sign-in when the ticket is rejected', async () => {
    mockedApi.exchangeOAuthTicket.mockRejectedValue(new Error('Ticket expired or already used'))
    renderCallback()

    expect(await screen.findByText(/ticket expired or already used/i)).toBeInTheDocument()
    expect(screen.getByText(/return to sign in/i)).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/oauth-callback')
  })

  it('exchanges the ticket only once when effects re-run under StrictMode', async () => {
    renderCallback('?ticket=strict-ticket', true)

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'))

    await waitFor(() => {
      expect(mockedApi.exchangeOAuthTicket).toHaveBeenCalledTimes(1)
    })
  })
})
