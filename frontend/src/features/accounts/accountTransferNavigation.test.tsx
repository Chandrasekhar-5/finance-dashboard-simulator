import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { AccountsPage } from './AccountsPage'
import { TransferPage } from '@/features/transfer/TransferPage'
import { api } from '@/lib/api'
import type { Account } from '@/types/api'

vi.mock('@/lib/api', () => ({
  api: { accounts: vi.fn(), account: vi.fn(), transfer: vi.fn() },
}))

const mockedApi = vi.mocked(api)

function makeAccount(id: string, overrides: Partial<Account> = {}): Account {
  return {
    id,
    accountNumber: id === 'acc-a' ? '1111111111' : '2222222222',
    type: id === 'acc-a' ? 'CHECKING' : 'SAVINGS',
    status: 'ACTIVE',
    balance: '500.00',
    currency: 'INR',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const TRANSFER_RESULT = {
  id: 'txn-1',
  reference: 'ref-1',
  amount: '100.00',
  type: 'TRANSFER' as const,
  status: 'COMPLETED' as const,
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

function renderApp(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/accounts" element={<AccountsPage />} />
        <Route path="/transfer" element={<TransferPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('account-to-transfer navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-a'),
      makeAccount('acc-b'),
      makeAccount('acc-closed', { accountNumber: '3333333333', status: 'CLOSED', type: 'CREDIT' }),
    ])
    mockedApi.account.mockImplementation((id: string) => {
      const found = [makeAccount('acc-a'), makeAccount('acc-b'), makeAccount('acc-closed', { accountNumber: '3333333333', status: 'CLOSED', type: 'CREDIT' })]
        .find(a => a.id === id)
      return found ? Promise.resolve(found) : Promise.reject(new Error('Not found'))
    })
    mockedApi.transfer.mockResolvedValue(TRANSFER_RESULT)
  })

  it('passing the selected account id to /transfer via the query parameter', async () => {
    const user = userEvent.setup()
    renderApp('/accounts')

    // Select the savings account, then transfer from it.
    await user.click(await screen.findByRole('button', { name: /SAVINGS/i }))
    await screen.findByText(/Savings/i)

    const detail = screen.getByText(/account details/i).closest('div')
    const transferButton = await screen.findByRole('button', { name: /transfer from this account/i })
    await user.click(transferButton)

    // TransferPage renders with acc-b preselected.
    await waitFor(() => expect(screen.getAllByText(/SAVINGS •••• 2222/i).length).toBeGreaterThan(0))
  })

  it('preselects the account from a valid ?from= parameter', async () => {
    renderApp('/transfer?from=acc-b')

    // SAVINGS (acc-b) is selected rather than the first account.
    await waitFor(() => {
      const selected = screen.getByText(/from account/i).parentElement?.querySelector('[class*="bg-[#252923]"]')
      expect(selected).toBeTruthy()
    })
    expect(screen.getAllByText(/SAVINGS •••• 2222/i).length).toBeGreaterThan(0)
  })

  it('falls back to the first active account when the ?from= parameter is unknown', async () => {
    renderApp('/transfer?from=acc-does-not-exist')

    await waitFor(() => {
      expect(screen.getAllByText(/CHECKING •••• 1111/i).length).toBeGreaterThan(0)
    })
  })

  it('does not preselect an inactive account from the ?from= parameter', async () => {
    renderApp('/transfer?from=acc-closed')

    // Falls back to the first ACTIVE account, never the closed one.
    await waitFor(() => {
      expect(screen.getAllByText(/CHECKING •••• 1111/i).length).toBeGreaterThan(0)
    })
    expect(screen.queryByText(/CREDIT •••• 3333/i)).not.toBeInTheDocument()
  })
})
