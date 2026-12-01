import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DashboardPage } from './DashboardPage'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { api } from '@/lib/api'
import type { Account, Transaction } from '@/types/api'

vi.mock('@/lib/api', () => ({
  api: { accounts: vi.fn(), transactionHistory: vi.fn(), me: vi.fn(), logout: vi.fn() },
  authToken: { set: vi.fn() },
  refreshAccessToken: vi.fn(),
}))

const mockedApi = vi.mocked(api)

function makeAccount(id: string, balance: string, currency: string, status: Account['status'] = 'ACTIVE'): Account {
  return {
    id,
    accountNumber: id === 'acc-inr' ? '1111111111' : '2222222222',
    type: id === 'acc-inr' ? 'CHECKING' : 'SAVINGS',
    status,
    balance,
    currency,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function makeTxn(id: string): Transaction {
  return {
    id,
    reference: `ref-${id}`,
    amount: '100.00',
    type: 'TRANSFER',
    direction: 'IN',
    status: 'COMPLETED',
    description: `Txn ${id}`,
    createdAt: '2026-06-01T10:00:00.000Z',
    counterparty: '9999999999',
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => {
    resolve = res
  })
  return { promise, resolve }
}

function renderDashboard() {
  return render(
    <AuthProvider>
      <DashboardPage />
    </AuthProvider>,
  )
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.accounts.mockResolvedValue([])
    mockedApi.transactionHistory.mockResolvedValue({ data: [] })
  })

  it('aggregates same-currency balances and never adds across currencies', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '1000.50', 'INR'),
      makeAccount('acc-usd', '250.25', 'USD'),
    ])

    renderDashboard()

    // INR total shows as its own line, USD as another — no combined total.
    await waitFor(() => expect(screen.getAllByText(/₹1,000.50/).length).toBeGreaterThan(0))
    expect(screen.getAllByText(/\$250\.25/).length).toBeGreaterThan(0)
  })

  it('excludes non-active accounts from the balance total', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '1000.00', 'INR'),
      makeAccount('acc-closed', '9999.00', 'INR', 'CLOSED'),
    ])

    renderDashboard()

    await waitFor(() => expect(screen.getAllByText(/₹1,000.00/).length).toBeGreaterThan(0))
    expect(screen.queryByText(/₹10,999/)).not.toBeInTheDocument()
  })

  it('counts active accounts correctly', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '100.00', 'INR'),
      makeAccount('acc-closed', '200.00', 'INR', 'CLOSED'),
    ])

    renderDashboard()

    expect(await screen.findByText('1')).toBeInTheDocument()
  })

  it('shows the selected account balance in the activity card', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '1000.00', 'INR'),
      makeAccount('acc-usd', '250.00', 'USD'),
    ])

    renderDashboard()

    // Default selection is the first account; balance appears in both the
    // activity card header and possibly the total.
    await waitFor(() => expect(screen.getAllByText(/₹1,000.00/).length).toBeGreaterThan(0))
  })

  it('hides balances when the visibility toggle is off and shows them again when on', async () => {
    mockedApi.accounts.mockResolvedValue([makeAccount('acc-inr', '1000.00', 'INR')])

    renderDashboard()
    await screen.findAllByText(/CHECKING •••• 1111/i)
    expect(screen.getAllByText(/₹1,000\.00/).length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole('button', { name: 'Hide balance' }))

    // Masked placeholder replaces every rendered balance.
    expect(screen.queryByText(/₹1,000\.00/)).not.toBeInTheDocument()
    expect(screen.getAllByText(/••••••/).length).toBeGreaterThan(0)

    await userEvent.click(screen.getByRole('button', { name: 'Show balance' }))
    expect(screen.getAllByText(/₹1,000\.00/).length).toBeGreaterThan(0)
  })

  it('shows transactions for the currently selected account only', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '1000.00', 'INR'),
      makeAccount('acc-usd', '250.00', 'USD'),
    ])
    mockedApi.transactionHistory.mockImplementation((accountId: string) =>
      Promise.resolve(accountId === 'acc-inr' ? { data: [makeTxn('inr-txn')] } : { data: [makeTxn('usd-txn')] }),
    )

    renderDashboard()

    expect(await screen.findByText('Txn inr-txn')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /SAVINGS •••• 2222/i }))

    expect(await screen.findByText('Txn usd-txn')).toBeInTheDocument()
    expect(screen.queryByText('Txn inr-txn')).not.toBeInTheDocument()
  })

  it('ignores stale transaction responses when switching accounts quickly', async () => {
    mockedApi.accounts.mockResolvedValue([
      makeAccount('acc-inr', '1000.00', 'INR'),
      makeAccount('acc-usd', '250.00', 'USD'),
    ])

    const slowInr = deferred<{ data: Transaction[] }>()
    const fastUsd = deferred<{ data: Transaction[] }>()

    mockedApi.transactionHistory.mockReset()
    mockedApi.transactionHistory.mockImplementation((accountId: string) => {
      if (accountId === 'acc-usd') return fastUsd.promise
      return slowInr.promise
    })

    renderDashboard()

    // Wait for accounts to render first (before any transaction promise settles).
    await screen.findAllByText(/CHECKING •••• 1111/i)
    await userEvent.click(screen.getByRole('button', { name: /SAVINGS •••• 2222/i }))

    // Current account (usd) resolves first; stale INR resolves later.
    fastUsd.resolve({ data: [makeTxn('usd-txn')] })
    await screen.findByText('Txn usd-txn')
    slowInr.resolve({ data: [makeTxn('inr-txn')] })

    await waitFor(() => {
      expect(screen.getByText('Txn usd-txn')).toBeInTheDocument()
      expect(screen.queryByText('Txn inr-txn')).not.toBeInTheDocument()
    })
  })
})
