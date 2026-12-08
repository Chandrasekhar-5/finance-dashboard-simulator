import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { VerifyEmailPage } from './VerifyEmailPage'
import { ApiError, api } from '@/lib/api'

vi.mock('@/lib/api', () => {
  class MockApiError extends Error {
    status: number
    constructor(message: string, status: number) {
      super(message)
      this.status = status
    }
  }
  return {
    api: { resendVerification: vi.fn() },
    ApiError: MockApiError,
  }
})

const mockedApi = vi.mocked(api)

function renderVerifyPage(state?: { email: string }) {
  return render(
    <MemoryRouter
      initialEntries={[state ? { pathname: '/verify-email', state } : '/verify-email']}
    >
      <VerifyEmailPage />
    </MemoryRouter>,
  )
}

describe('VerifyEmailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.resendVerification.mockResolvedValue(undefined)
  })

  it('disables resend until an email address is provided', () => {
    renderVerifyPage()

    const resendButton = screen.getByRole('button', { name: /resend verification email/i })
    expect(resendButton).toBeDisabled()
  })

  it('prefills the email from the navigation state', () => {
    renderVerifyPage({ email: 'a@b.com' })

    expect(screen.getByLabelText(/email/i)).toHaveValue('a@b.com')
  })

  it('sends the verification email and shows the generic success message', async () => {
    const user = userEvent.setup()
    renderVerifyPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /resend verification email/i }))

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent(/a new link is on its way/i)
    expect(mockedApi.resendVerification).toHaveBeenCalledWith('a@b.com')
  })

  it('starts the cooldown after a successful resend', async () => {
    const user = userEvent.setup()
    renderVerifyPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /resend verification email/i }))

    const cooldownButton = await screen.findByRole('button', { name: /resend in 60s/i })
    expect(cooldownButton).toBeDisabled()
  })

  it('reports an already-verified account (400) as a normal successful send', async () => {
    const user = userEvent.setup()
    mockedApi.resendVerification.mockRejectedValue(new ApiError('Already verified', 400))
    renderVerifyPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /resend verification email/i }))

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent(/a new link is on its way/i)
    expect(status).toHaveTextContent(/check your spam folder/i)
  })

  it('shows the generic failure message on a backend error without leaking details', async () => {
    const user = userEvent.setup()
    mockedApi.resendVerification.mockRejectedValue(new ApiError('SMTP relay unreachable', 500))
    renderVerifyPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /resend verification email/i }))

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent(/we could not send the email right now/i)
    expect(status).not.toHaveTextContent(/SMTP relay unreachable/i)
  })
})
