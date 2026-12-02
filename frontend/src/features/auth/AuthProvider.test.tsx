import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthProvider, useAuth } from './AuthProvider'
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

function StatusProbe() {
  const { user, isLoading, logout } = useAuth()
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="user">{user ? user.firstName : 'none'}</span>
      <button onClick={() => void logout()}>sign-out</button>
    </div>
  )
}

function renderProvider() {
  return render(
    <AuthProvider>
      <StatusProbe />
    </AuthProvider>,
  )
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockedRefresh.mockResolvedValue('token-abc')
  })

  it('loads the user on mount when a refresh token is valid', async () => {
    mockedApi.me.mockResolvedValue(USER)

    renderProvider()

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))
  })

  it('sets user to null when refresh fails', async () => {
    mockedApi.me.mockRejectedValue(new Error('not authenticated'))

    renderProvider()

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
  })

  describe('logout', () => {
    it('clears user and token when the server logout succeeds', async () => {
      mockedApi.me.mockResolvedValue(USER)
      mockedApi.logout.mockResolvedValue(undefined)

      renderProvider()
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))

      await userEvent.click(screen.getByText('sign-out'))

      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
      expect(authToken.set).toHaveBeenCalledWith(null)
      expect(mockedApi.logout).toHaveBeenCalledTimes(1)
    })

    it('clears user and token even when the server logout fails', async () => {
      mockedApi.me.mockResolvedValue(USER)
      mockedApi.logout.mockRejectedValue(new Error('server unreachable'))

      renderProvider()
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))

      await userEvent.click(screen.getByText('sign-out'))

      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
      expect(authToken.set).toHaveBeenCalledWith(null)
    })

    it('does not throw when the logout request rejects', async () => {
      mockedApi.me.mockResolvedValue(USER)
      mockedApi.logout.mockRejectedValue(new Error('server unreachable'))

      renderProvider()
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))

      await expect(userEvent.click(screen.getByText('sign-out'))).resolves.not.toThrow()
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
    })
  })

  describe('login', () => {
    it('stores the access token and loads the user', async () => {
      mockedApi.login.mockResolvedValue({ userId: 'user-1', accessToken: 'token-123' })
      mockedApi.me.mockResolvedValue(USER)

      function LoginProbe() {
        const { login } = useAuth()
        return (
          <div>
            <span data-testid="user">{useAuth().user?.firstName ?? 'none'}</span>
            <button onClick={() => void login('a@b.com', 'pw')}>do-login</button>
          </div>
        )
      }

      render(
        <AuthProvider>
          <LoginProbe />
        </AuthProvider>,
      )

      await userEvent.click(screen.getByText('do-login'))

      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))
      expect(authToken.set).toHaveBeenCalledWith('token-123')
    })
  })

  describe('completeOAuth', () => {
    it('sets the access token and loads the user after a successful exchange', async () => {
      mockedApi.exchangeOAuthTicket.mockResolvedValue({ userId: 'user-1', accessToken: 'oauth-token' })
      mockedApi.me.mockResolvedValue(USER)

      function OAuthProbe() {
        const { completeOAuth, user } = useAuth()
        return (
          <div>
            <span data-testid="user">{user?.firstName ?? 'none'}</span>
            <button onClick={() => void completeOAuth('ticket-1')}>do-oauth</button>
          </div>
        )
      }

      render(
        <AuthProvider>
          <OAuthProbe />
        </AuthProvider>,
      )

      await userEvent.click(screen.getByText('do-oauth'))

      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Ada'))
      expect(mockedApi.exchangeOAuthTicket).toHaveBeenCalledWith('ticket-1')
      expect(authToken.set).toHaveBeenCalledWith('oauth-token')
    })

    it('does not authenticate the user when the exchange fails', async () => {
      mockedApi.exchangeOAuthTicket.mockRejectedValue(new Error('Ticket expired'))

      function OAuthProbe() {
        const { completeOAuth, user } = useAuth()
        return (
          <div>
            <span data-testid="user">{user?.firstName ?? 'none'}</span>
            <button onClick={() => completeOAuth('ticket-1').catch(() => {})}>do-oauth</button>
          </div>
        )
      }

      render(
        <AuthProvider>
          <OAuthProbe />
        </AuthProvider>,
      )

      await userEvent.click(screen.getByText('do-oauth'))

      await waitFor(() => expect(mockedApi.exchangeOAuthTicket).toHaveBeenCalled())
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
      expect(authToken.set).not.toHaveBeenCalled()
    })
  })

  describe('register', () => {
    it('does not authenticate after registration and clears any token', async () => {
      mockedApi.register.mockResolvedValue({ userId: 'user-1', accessToken: '' })

      function RegisterProbe() {
        const { register, user } = useAuth()
        return (
          <div>
            <span data-testid="user">{user?.firstName ?? 'none'}</span>
            <button onClick={() => void register('Ada', 'Lovelace', 'a@b.com', 'Password123')}>do-register</button>
          </div>
        )
      }

      render(
        <AuthProvider>
          <RegisterProbe />
        </AuthProvider>,
      )

      await userEvent.click(screen.getByText('do-register'))

      await waitFor(() => expect(mockedApi.register).toHaveBeenCalled())
      await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'))
      expect(authToken.set).toHaveBeenCalledWith(null)
    })
  })
})
