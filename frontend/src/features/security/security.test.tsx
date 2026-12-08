import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'
import { SecurityPage } from './SecurityPage'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { api } from '@/lib/api'
import type { Session } from '@/types/api'

vi.mock('@/lib/api', () => ({
  api: {
    sessions: vi.fn(),
    revokeSession: vi.fn(),
    logoutAll: vi.fn(),
    changePassword: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
  },
  authToken: { set: vi.fn() },
  refreshAccessToken: vi.fn(),
}))

const mockedApi = vi.mocked(api)

const CURRENT_DEVICE_ID = 'device-current'

function makeSession(id: string, deviceId: string, deviceName: string): Session {
  return {
    id,
    deviceId,
    deviceName,
    ipAddress: '10.0.0.1',
    UserAgent: 'Mozilla/5.0 (Macintosh) Chrome/120.0',
    createdAt: '2026-06-01T10:00:00.000Z',
    expiresAt: '2026-07-01T10:00:00.000Z',
  }
}

const SESSIONS: Session[] = [
  makeSession('sess-current', CURRENT_DEVICE_ID, 'This browser'),
  makeSession('sess-other', 'device-other', 'Other laptop'),
]

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{location.pathname}</span>
}

function renderSecurityPage() {
  return render(
    <MemoryRouter initialEntries={['/security']}>
      <AuthProvider>
        <Routes>
          <Route path="/security" element={<SecurityPage />} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>,
  )
}

async function revokeSession(user: ReturnType<typeof userEvent.setup>, name: string) {
  const cards = screen.getAllByText(name)
  // The session name appears once per list; find the revoke button in the same card.
  const card = cards[0]?.closest('li') ?? cards[0]?.closest('div')
  const revokeButton = within(card as HTMLElement).getByRole('button', { name: /revoke/i })
  await user.click(revokeButton)
  await screen.findByText(/revoke this session\?/i)
  await user.click(screen.getByRole('button', { name: /revoke session/i }))
}

async function fillChangePassword(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Current password'), 'OldPass123')
  await user.type(screen.getByLabelText('New password'), 'NewPass123')
  await user.type(screen.getByLabelText('Confirm new password'), 'NewPass123')
  await user.click(screen.getByRole('button', { name: /^change password$/i }))
}

describe('SecurityPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.setItem('banking-device-id', CURRENT_DEVICE_ID)
    mockedApi.sessions.mockResolvedValue(SESSIONS)
    mockedApi.me.mockResolvedValue({ id: 'user-1', email: 'a@b.com', firstName: 'Ada', lastName: 'Lovelace' })
    mockedApi.revokeSession.mockResolvedValue(undefined)
    mockedApi.logoutAll.mockResolvedValue(undefined)
    mockedApi.changePassword.mockResolvedValue(undefined)
    mockedApi.logout.mockResolvedValue(undefined)
  })

  describe('current device identification', () => {
    it('marks only the session matching this device as current', async () => {
      renderSecurityPage()

      await screen.findByText('This browser')
      // Exactly one "This device" badge, attached to the current session.
      expect(screen.getAllByText(/this device/i)).toHaveLength(1)
    })

    it('marks no session as current when device id does not match any session', async () => {
      localStorage.setItem('banking-device-id', 'device-unknown')
      renderSecurityPage()

      await screen.findByText('This browser')
      expect(screen.queryByText(/this device/i)).not.toBeInTheDocument()
    })
  })

  describe('revoking sessions', () => {
    it('revoking another session keeps the current session active', async () => {
      const user = userEvent.setup()
      renderSecurityPage()
      await screen.findByText('Other laptop')

      await revokeSession(user, 'Other laptop')

      await waitFor(() => expect(screen.getByText(/session revoked successfully/i)).toBeInTheDocument())
      // Still on /security, current session still listed and marked current.
      expect(screen.getByTestId('location')).toHaveTextContent('/security')
      expect(screen.getByText('This browser')).toBeInTheDocument()
      expect(screen.getByText(/this device/i)).toBeInTheDocument()
    })

    it('revoking the current session logs the user out and redirects to login', async () => {
      const user = userEvent.setup()
      renderSecurityPage()
      await screen.findByText('This browser')

      await revokeSession(user, 'This browser')

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
      expect(screen.getByText('Login page')).toBeInTheDocument()
      expect(mockedApi.logout).toHaveBeenCalled()
    })

    it('shows an error and stays on the page when revoking fails', async () => {
      const user = userEvent.setup()
      mockedApi.revokeSession.mockRejectedValue(new Error('Revoke failed'))
      renderSecurityPage()
      await screen.findByText('Other laptop')

      await revokeSession(user, 'Other laptop')

      expect(await screen.findByText(/revoke failed/i)).toBeInTheDocument()
      expect(screen.getByTestId('location')).toHaveTextContent('/security')
    })
  })

  describe('logout all devices', () => {
    it('clears authentication state and redirects to login', async () => {
      const user = userEvent.setup()
      renderSecurityPage()
      await screen.findByText('This browser')

      await user.click(screen.getByRole('button', { name: /log out all$/i }))
      await screen.findByText(/log out from all devices\?/i)
      await user.click(screen.getByRole('button', { name: /log out all devices/i }))

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
      expect(mockedApi.logoutAll).toHaveBeenCalledTimes(1)
      expect(mockedApi.logout).toHaveBeenCalled()
    })

    it('stays on the security page when logout-all fails', async () => {
      const user = userEvent.setup()
      mockedApi.logoutAll.mockRejectedValue(new Error('Logout failed'))
      renderSecurityPage()
      await screen.findByText('This browser')

      await user.click(screen.getByRole('button', { name: /log out all$/i }))
      await screen.findByText(/log out from all devices\?/i)
      await user.click(screen.getByRole('button', { name: /log out all devices/i }))

      expect(await screen.findByText(/logout failed/i)).toBeInTheDocument()
      expect(screen.getByTestId('location')).toHaveTextContent('/security')
    })
  })

  describe('change password', () => {
    it('redirects to login after a successful password change', async () => {
      const user = userEvent.setup()
      renderSecurityPage()
      await screen.findByLabelText('Current password')

      await fillChangePassword(user)

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/login'))
      expect(mockedApi.changePassword).toHaveBeenCalledWith('OldPass123', 'NewPass123')
      expect(mockedApi.logout).toHaveBeenCalled()
    })

    it('does not clear the session when the password change fails', async () => {
      const user = userEvent.setup()
      mockedApi.changePassword.mockRejectedValue(new Error('Wrong current password'))
      renderSecurityPage()
      await screen.findByLabelText('Current password')

      await fillChangePassword(user)

      expect(await screen.findByText(/wrong current password/i)).toBeInTheDocument()
      expect(screen.getByTestId('location')).toHaveTextContent('/security')
      expect(mockedApi.logout).not.toHaveBeenCalled()
    })

    it('rejects a new password equal to the current password', async () => {
      const user = userEvent.setup()
      renderSecurityPage()
      await screen.findByLabelText('Current password')

      await user.type(screen.getByLabelText('Current password'), 'SamePass123')
      await user.type(screen.getByLabelText('New password'), 'SamePass123')
      await user.type(screen.getByLabelText('Confirm new password'), 'SamePass123')
      await user.click(screen.getByRole('button', { name: /^change password$/i }))

      expect(await screen.findByText(/must be different from your current password/i)).toBeInTheDocument()
      expect(mockedApi.changePassword).not.toHaveBeenCalled()
    })
  })
})
