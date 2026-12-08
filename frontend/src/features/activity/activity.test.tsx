import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityPage } from './ActivityPage'
import { api } from '@/lib/api'
import type { Account, Transaction, TransactionHistoryResponse } from '@/types/api'

vi.mock('@/lib/api', () => ({ api: { accounts: vi.fn(), transactionHistoryPage: vi.fn() } }))

const mockedApi = vi.mocked(api)

const ACCOUNTS: Account[] = [
  {
    id: 'acc-a',
    accountNumber: '1111111111',
    type: 'CHECKING',
    status: 'ACTIVE',
    balance: '500.00',
    currency: 'INR',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'acc-b',
    accountNumber: '2222222222',
    type: 'SAVINGS',
    status: 'ACTIVE',
    balance: '1200.00',
    currency: 'INR',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

function makeTxn(id: string, overrides: Partial<Transaction> = {}): Transaction {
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
    ...overrides,
  }
}

function page(data: Transaction[], nextCursor?: string): TransactionHistoryResponse {
  return { data, nextCursor }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function renderAndWaitForAccounts() {
  render(<ActivityPage />)
  await screen.findByText(/CHECKING •••• 1111/i)
}

describe('ActivityPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedApi.accounts.mockResolvedValue(ACCOUNTS)
    mockedApi.transactionHistoryPage.mockResolvedValue(page([]))
  })

  it('renders transactions for the default account', async () => {
    mockedApi.transactionHistoryPage.mockResolvedValue(page([makeTxn('t1')]))

    await renderAndWaitForAccounts()

    expect(await screen.findByText('Txn t1')).toBeInTheDocument()
  })

  it('passes the selected direction filter to the API', async () => {
    await renderAndWaitForAccounts()
    await screen.findByText(/no transactions/i)

    await userEvent.click(screen.getByRole('button', { name: 'Incoming' }))

    await waitFor(() => {
      const lastCall = mockedApi.transactionHistoryPage.mock.calls.at(-1)
      expect(lastCall?.[1]?.direction).toBe('INCOMING')
      expect(lastCall?.[0]).toBe('acc-a')
    })
  })

  it('clears stale errors when the filter changes', async () => {
    // Initial mount load fails; the Incoming filter load succeeds.
    mockedApi.transactionHistoryPage
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue(page([makeTxn('t1')]))

    await renderAndWaitForAccounts()
    expect(await screen.findByText('boom')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Incoming' }))

    // The filter change cleared the error and loaded the new filter's data.
    expect(await screen.findByText('Txn t1')).toBeInTheDocument()
    expect(screen.queryByText('boom')).not.toBeInTheDocument()
  })

  it('shows an error banner above existing transactions when load-more fails', async () => {
    const secondPage = deferred<TransactionHistoryResponse>()
    mockedApi.transactionHistoryPage
      .mockResolvedValueOnce(page([makeTxn('t1')], 'cursor-1'))
      .mockImplementationOnce(() => secondPage.promise)

    await renderAndWaitForAccounts()
    expect(await screen.findByText('Txn t1')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /load more/i }))
    secondPage.reject(new Error('load more failed'))

    expect(await screen.findByText(/load more failed/i)).toBeInTheDocument()
    // Existing transactions remain visible.
    expect(screen.getByText('Txn t1')).toBeInTheDocument()
  })

  it('appends the next page when load-more succeeds and keeps the new cursor', async () => {
    mockedApi.transactionHistoryPage
      .mockResolvedValueOnce(page([makeTxn('t1')], 'cursor-1'))
      .mockResolvedValueOnce(page([makeTxn('t2')], 'cursor-2'))

    await renderAndWaitForAccounts()
    expect(await screen.findByText('Txn t1')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /load more/i }))

    expect(await screen.findByText('Txn t2')).toBeInTheDocument()
    expect(screen.getByText('Txn t1')).toBeInTheDocument()
    const lastCall = mockedApi.transactionHistoryPage.mock.calls.at(-1)
    expect(lastCall?.[1]?.cursor).toBe('cursor-1')
  })

  it('ignores stale responses when filters change quickly', async () => {
    const slowAll = deferred<TransactionHistoryResponse>()
    const fastIncoming = deferred<TransactionHistoryResponse>()

    // Initial mount load resolves empty so the empty state renders.
    mockedApi.transactionHistoryPage.mockResolvedValue(page([]))

    await renderAndWaitForAccounts()
    await screen.findByText(/no transactions for this account yet/i)

    // Re-wire the mocks with deferred promises for the two filter loads.
    mockedApi.transactionHistoryPage.mockReset()
    mockedApi.transactionHistoryPage.mockImplementation((_accountId: string, params) => {
      if (params?.direction === 'INCOMING') return fastIncoming.promise
      return slowAll.promise
    })

    // Click Incoming, then quickly click All — the ALL request starts last.
    await userEvent.click(screen.getByRole('button', { name: 'Incoming' }))
    await userEvent.click(screen.getByRole('button', { name: 'All' }))

    // The ALL response (last request) resolves first, then the stale INCOMING response.
    slowAll.resolve(page([makeTxn('all-page')]))
    await screen.findByText('Txn all-page')
    fastIncoming.resolve(page([makeTxn('incoming-page')]))

    // The stale INCOMING response must NOT overwrite the newer ALL results.
    await waitFor(() => {
      expect(screen.getByText('Txn all-page')).toBeInTheDocument()
      expect(screen.queryByText('Txn incoming-page')).not.toBeInTheDocument()
    })
  })

  it('ignores stale responses when switching accounts quickly', async () => {
    const slowA = deferred<TransactionHistoryResponse>()
    const fastB = deferred<TransactionHistoryResponse>()

    mockedApi.transactionHistoryPage.mockReset()
    mockedApi.transactionHistoryPage.mockImplementation((accountId: string) => {
      void accountId
      if (accountId === 'acc-b') return fastB.promise
      return slowA.promise
    })

    await renderAndWaitForAccounts()
    await userEvent.click(screen.getByRole('button', { name: /SAVINGS •••• 2222/i }))

    // acc-b (current) resolves first, then stale acc-a.
    fastB.resolve(page([makeTxn('b-page')]))
    await screen.findByText('Txn b-page')
    slowA.resolve(page([makeTxn('a-page')]))

    await waitFor(() => {
      expect(screen.getByText('Txn b-page')).toBeInTheDocument()
      expect(screen.queryByText('Txn a-page')).not.toBeInTheDocument()
    })
  })

  it('shows the empty state when an account has no transactions', async () => {
    mockedApi.transactionHistoryPage.mockResolvedValue(page([]))

    await renderAndWaitForAccounts()

    expect(await screen.findByText(/no transactions for this account yet/i)).toBeInTheDocument()
  })
})
