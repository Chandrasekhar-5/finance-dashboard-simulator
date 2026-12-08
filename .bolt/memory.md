# Project memory

## Product intent & audience

- Consumer-facing banking/fintech app: account management, transfers, activity history, and security controls.
- Auth supports email/password, password recovery, and OAuth flows.
- Users manage multiple accounts across currencies and can transfer between accounts.

## Brand personality & voice

- Direct, user-friendly labels: "Change password", "This device", "Transfer from this account".
- Security messaging is clear and state-aware (invalid-link state, error messages without jargon).

## Visual design & UX direction

- React + TypeScript frontend (`.tsx` components and tests).
- Dashboard has a balance visibility toggle (masked placeholder ↔ real balances).
- Transfer flow supports deep-linking via `from` query param from AccountsPage.
- Session management UI distinguishes current device from foreign devices.
- Password change redirects to login on success; failed password change preserves session.
- Password reset page conditionally renders based on token presence.
- Activity list supports filters, pagination, load-more, and stale-request guards.

## Decisions, constraints & rationale

- **Frontend testing phase complete:** 113 passing tests across 15 files; production build succeeds.
- **Backend stack:** Node.js + Express 4 + Prisma 7 (PostgreSQL), Zod validation, JWT + refresh-token auth, Passport Google OAuth, Resend email.
- **Backend tests:** Vitest 4.1.11 (`forks` pool), `src/tests/setup.ts` mocks the entire Prisma client — no real DB. Scripts: `npm test`, `npm run test:watch`, `npm run typecheck` (`tsc --noEmit`); no build script — typecheck is the production gate.
- **Backend env blockers:** suite requires `npx prisma generate` plus env vars (`DATABASE_URL`, token secrets, `RESEND_API_KEY`, Google OAuth keys); `src/config/env.ts` calls `process.exit(1)` when absent. No `.env.test` exists; suggested to add one without modifying code.
- **Backend suite result:** 186 tests — 173 passed, 13 failed (2 of 9 files), plus 1 typecheck error in a test file (`account.service.test.ts` TS2532). Failures are stale tests lagging deliberate production hardening (status-code changes, serialized-transaction mock mismatch, Zod UUID normalization); left untouched per no-modification rules.
- Transfers are heavily covered backend-side (118 tests: limits, currencies, status matrix, Decimal precision, idempotency/duplicate-reference 409, rollback); OAuth ticket exchange, login enumeration prevention, email-verification enforcement, audit logging, and account-number generation are covered.
- No production code modified; no tests weakened/deleted; new work targets gaps only.

## Open questions & assumptions

- **Untested frontend flows:** AccountsPage→TransferPage `from` query-param preselection; DashboardLayout breadcrumb heading and sign-out error handling; OAuthCallbackPage/`completeOAuth`; Login/Register form-level behavior.
- **Untested backend gaps (prioritized):** rate limiting (5 limiters, zero tests — highest value); session management (`getSessions`, `revokeSession`, `logoutAllDevices`, tokenStorage rotation); `requireAuth` middleware paths; login/refresh/logout route-level tests (supertest installed but mostly unused); `validate.ts` middleware.
- Assumption: AuthProvider logout is sufficiently tested indirectly through pages that use it.
- Question: whether to add `.env.test` / test-script env setup for the backend (team decision; nothing changed yet).