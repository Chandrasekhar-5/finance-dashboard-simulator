import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ForgotPasswordPage } from './ForgotPasswordPage'
import { api } from '@/lib/api'

vi.mock('@/lib/api', () => ({
  api: { forgotPassword: vi.fn() },
}))

const mockedApi = vi.mocked(api)

function renderForgotPage() {
  return render(
    <MemoryRouter initialEntries={['/forgot-password']}>
      <ForgotPasswordPage />
    </MemoryRouter>,
  )
}

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.forgotPassword.mockResolvedValue(undefined)
  })

  it('requires an email before submitting (HTML5 validation)', async () => {
    const user = userEvent.setup()
    renderForgotPage()

    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    expect(screen.getByLabelText(/email/i)).toBeInvalid()
    expect(mockedApi.forgotPassword).not.toHaveBeenCalled()
  })

  it('submits the email and shows the generic success screen', async () => {
    const user = userEvent.setup()
    renderForgotPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    expect(await screen.findByText(/check your email/i)).toBeInTheDocument()
    expect(screen.getByText(/a@b\.com/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to sign in/i })).toBeInTheDocument()
    expect(mockedApi.forgotPassword).toHaveBeenCalledWith('a@b.com')
  })

  it('shows the same success screen even when the backend request fails', async () => {
    const user = userEvent.setup()
    mockedApi.forgotPassword.mockRejectedValue(new Error('Something specific about the account'))
    renderForgotPage()

    await user.type(screen.getByLabelText(/email/i), 'a@b.com')
    await user.click(screen.getByRole('button', { name: /send reset link/i }))

    expect(await screen.findByText(/check your email/i)).toBeInTheDocument()
    // The API error is deliberately never surfaced (anti-enumeration).
    expect(screen.queryByText(/something specific about the account/i)).not.toBeInTheDocument()
  })
})
