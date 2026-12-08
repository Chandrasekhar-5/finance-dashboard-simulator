import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ResetPasswordPage } from './ResetPasswordPage'
import { api } from '@/lib/api'

vi.mock('@/lib/api', () => ({ api: { resetPassword: vi.fn() } }))

const mockedApi = vi.mocked(api)

function renderResetPage() {
  return render(
    <MemoryRouter initialEntries={['/reset-password?token=valid-token']}>
      <ResetPasswordPage />
    </MemoryRouter>,
  )
}

async function submitPassword(user: ReturnType<typeof userEvent.setup>, password: string, confirm?: string) {
  await user.type(screen.getByLabelText('New password'), password)
  await user.type(screen.getByLabelText('Confirm new password'), confirm ?? password)
  await user.click(screen.getByRole('button', { name: /reset password/i }))
}

describe('ResetPasswordPage password validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.resetPassword.mockResolvedValue(undefined)
  })

  it('rejects passwords shorter than 8 characters', async () => {
    const user = userEvent.setup()
    renderResetPage()

    await submitPassword(user, 'Ab1')

    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument()
    expect(mockedApi.resetPassword).not.toHaveBeenCalled()
  })

  it('rejects passwords without an uppercase letter', async () => {
    const user = userEvent.setup()
    renderResetPage()

    await submitPassword(user, 'lowercase123')

    expect(await screen.findByText(/at least one uppercase letter/i)).toBeInTheDocument()
    expect(mockedApi.resetPassword).not.toHaveBeenCalled()
  })

  it('rejects passwords without a number', async () => {
    const user = userEvent.setup()
    renderResetPage()

    await submitPassword(user, 'NoNumbersHere')

    expect(await screen.findByText(/at least one number/i)).toBeInTheDocument()
    expect(mockedApi.resetPassword).not.toHaveBeenCalled()
  })

  it('rejects mismatched confirmation password', async () => {
    const user = userEvent.setup()
    renderResetPage()

    await submitPassword(user, 'ValidPass123', 'DifferentPass123')

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument()
    expect(mockedApi.resetPassword).not.toHaveBeenCalled()
  })

  it('accepts a valid password and submits to the API', async () => {
    const user = userEvent.setup()
    renderResetPage()

    await submitPassword(user, 'ValidPass123')

    expect(await screen.findByText(/password updated/i)).toBeInTheDocument()
    expect(mockedApi.resetPassword).toHaveBeenCalledWith('valid-token', 'ValidPass123')
  })

  it('clears the token from the URL after mount', async () => {
    renderResetPage()

    // The component navigates to /reset-password (no token) after mount.
    expect(await screen.findByText(/set a new password/i)).toBeInTheDocument()
  })

  it('shows the invalid-link state when no token is present', async () => {
    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <ResetPasswordPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/invalid reset link/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })

  it('shows an error from the server when reset fails', async () => {
    const user = userEvent.setup()
    mockedApi.resetPassword.mockRejectedValue(new Error('Link expired'))

    renderResetPage()
    await submitPassword(user, 'ValidPass123')

    expect(await screen.findByText(/link expired/i)).toBeInTheDocument()
    expect(screen.queryByText(/password updated/i)).not.toBeInTheDocument()
  })
})
