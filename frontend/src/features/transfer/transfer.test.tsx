import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { TransferPage } from './TransferPage'
import { api, ApiError } from '@/lib/api'
import type { Account, TransferResult } from '@/types/api'

vi.mock('@/lib/api', () => {
  class MockApiError extends Error {
    status: number
    constructor(message: string, status: number) {
      super(message)
      this.status = status
    }
  }
  return { api: { accounts: vi.fn(), transfer: vi.fn() }, ApiError: MockApiError }
})

const mockedApi = vi.mocked(api)

const ACCOUNT_A: Account = {
  id: 'acc-a',
  accountNumber: '1111111111',
  type: 'CHECKING',
  status: 'ACTIVE',
  balance: '500.00',
  currency: 'INR',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const ACCOUNT_B: Account = {
  id: 'acc-b',
  accountNumber: '2222222222',
  type: 'SAVINGS',
  status: 'ACTIVE',
  balance: '100.00',
  currency: 'INR',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const TRANSFER_RESULT: TransferResult = {
  id: 'txn-1',
  reference: 'ref-1',
  amount: '100.00',
  type: 'TRANSFER',
  status: 'COMPLETED',
  description: null,
  fromAccountId: 'acc-a',
  toAccountId: 'acc-x',
  senderBalanceBefore: '500.00',
  senderBalanceAfter: '400.00',
  receiverBalanceBefore: '0.00',
  receiverBalanceAfter: '100.00',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function renderTransferPage() {
  return render(
    <MemoryRouter initialEntries={['/transfer']}>
      <Routes>
        <Route path="/transfer" element={<TransferPage />} />
        <Route path="/activity" element={<div>Activity page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText(/CHECKING •••• 1111/i)
  await user.type(screen.getByLabelText(/recipient account number/i), '9999999999')
  await user.type(screen.getByLabelText(/^amount$/i), '100')
  await user.click(screen.getByRole('button', { name: /review transfer/i }))
  await screen.findByRole('dialog')
}

describe('TransferPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.accounts.mockResolvedValue([ACCOUNT_A, ACCOUNT_B])
    mockedApi.transfer.mockResolvedValue(TRANSFER_RESULT)
  })

  it('shows validation error when submitting with no recipient and amount', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await screen.findByText(/CHECKING •••• 1111/i)
    await user.click(screen.getByRole('button', { name: /review transfer/i }))

    expect(await screen.findByText('Enter the recipient account number.')).toBeInTheDocument()
    expect(mockedApi.transfer).not.toHaveBeenCalled()
  })

  it('rejects a recipient account number that is not 10 digits', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await screen.findByText(/CHECKING •••• 1111/i)
    await user.type(screen.getByLabelText(/recipient account number/i), '12345')
    await user.type(screen.getByLabelText(/^amount$/i), '50')
    await user.click(screen.getByRole('button', { name: /review transfer/i }))

    expect(await screen.findByText(/account number must be exactly 10 digits/i)).toBeInTheDocument()
    expect(mockedApi.transfer).not.toHaveBeenCalled()
  })

  it('rejects amount exceeding available balance', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await screen.findByText(/CHECKING •••• 1111/i)
    await user.type(screen.getByLabelText(/recipient account number/i), '9999999999')
    await user.type(screen.getByLabelText(/^amount$/i), '999')
    await user.click(screen.getByRole('button', { name: /review transfer/i }))

    expect(await screen.findByText(/amount exceeds available balance/i)).toBeInTheDocument()
    expect(mockedApi.transfer).not.toHaveBeenCalled()
  })

  it('blocks self-transfer (own account number as recipient)', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await screen.findByText(/CHECKING •••• 1111/i)
    await user.type(screen.getByLabelText(/recipient account number/i), '1111111111')
    await user.type(screen.getByLabelText(/^amount$/i), '10')
    await user.click(screen.getByRole('button', { name: /review transfer/i }))

    expect(await screen.findByText(/cannot transfer to your own account/i)).toBeInTheDocument()
  })

  it('proceeds to confirmation and submits a valid transfer with a reference', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    expect(mockedApi.transfer).toHaveBeenCalledTimes(1)
    const payload = mockedApi.transfer.mock.calls[0]?.[0]
    expect(payload?.reference).toBeTruthy()
    expect(payload?.amount).toBe('100')
    expect(payload?.toAccountNumber).toBe('9999999999')
  })

  it('reuses the same reference when a transfer fails and is retried (idempotency)', async () => {
    const user = userEvent.setup()
    mockedApi.transfer.mockRejectedValueOnce(new Error('Network error'))
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    expect(await screen.findByText(/network error/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    expect(mockedApi.transfer).toHaveBeenCalledTimes(2)
    const first = mockedApi.transfer.mock.calls[0]?.[0]?.reference
    const second = mockedApi.transfer.mock.calls[1]?.[0]?.reference
    expect(first).toBeTruthy()
    expect(second).toBe(first)
  })

  it('regenerates the reference after a completed transfer (new transfer)', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))
    expect(await screen.findByText(/transfer complete/i)).toBeInTheDocument()
    const firstReference = mockedApi.transfer.mock.calls[0]?.[0]?.reference

    await user.click(screen.getByRole('button', { name: /new transfer/i }))
    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    const secondReference = mockedApi.transfer.mock.calls[1]?.[0]?.reference
    expect(secondReference).toBeTruthy()
    expect(secondReference).not.toBe(firstReference)
  })

  it('shows the terminal error state on a 409 duplicate reference', async () => {
    const user = userEvent.setup()
    mockedApi.transfer.mockRejectedValue(new ApiError('Duplicate reference', 409))
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    expect(await screen.findByText(/transfer not completed/i)).toBeInTheDocument()
  })

  it('regenerates the reference when transfer details change after a failed attempt', async () => {
    const user = userEvent.setup()
    mockedApi.transfer.mockRejectedValueOnce(new Error('Network error'))
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))
    expect(await screen.findByText(/network error/i)).toBeInTheDocument()

    // Go back and change the amount — this is now a different logical transfer.
    await user.click(screen.getByRole('button', { name: /go back/i }))
    await user.clear(screen.getByLabelText(/^amount$/i))
    await user.type(screen.getByLabelText(/^amount$/i), '5')
    await user.click(screen.getByRole('button', { name: /review transfer/i }))
    await screen.findByRole('dialog')
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))

    const first = mockedApi.transfer.mock.calls[0]?.[0]?.reference
    const second = mockedApi.transfer.mock.calls[1]?.[0]?.reference
    expect(second).toBeTruthy()
    expect(second).not.toBe(first)
  })

  it('prevents double submission while a transfer is in flight', async () => {
    const user = userEvent.setup({ delay: null })
    let resolveTransfer!: (value: TransferResult) => void
    mockedApi.transfer.mockImplementation(
      () => new Promise<TransferResult>(resolve => { resolveTransfer = resolve }),
    )
    renderTransferPage()

    await fillValidForm(user)
    const sendButton = screen.getByRole('button', { name: /confirm & send/i })
    await user.click(sendButton)
    await user.click(sendButton)
    resolveTransfer(TRANSFER_RESULT)

    await screen.findByText(/transfer complete/i)
    expect(mockedApi.transfer).toHaveBeenCalledTimes(1)
  })

  it('refreshes account balances after a successful transfer', async () => {
    const user = userEvent.setup()
    renderTransferPage()

    await fillValidForm(user)
    await user.click(screen.getByRole('button', { name: /confirm & send/i }))
    await screen.findByText(/transfer complete/i)

    await waitFor(() => expect(mockedApi.accounts).toHaveBeenCalledTimes(2))
  })
})
