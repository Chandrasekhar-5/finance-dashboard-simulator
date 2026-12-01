# Project memory

## Product intent & audience

- Consumer-facing banking/fintech app with account management, transfers, activity history, and security controls.
- Auth supports email/password, password recovery, and OAuth flows.
- Users manage multiple accounts across currencies and can transfer between accounts.

## Brand personality & voice

- UI uses direct, user-friendly labels: "Change password", "This device", "Transfer from this account".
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

- Testing framework runs `.test.tsx` files; 78 frontend tests across the suite.
- Tests cover success and failure paths, edge cases (double submission, stale responses, terminal 409 state).
- Existing coverage is explicitly not duplicated; new tests target gaps.
- Frontend and backend test suites are separate (OAuth ticket exchange covered backend-side, not frontend).
- No production code modified when adding tests.

## Open questions & assumptions

- **Untested frontend flows:** AccountsPage→TransferPage `from` query-param preselection; DashboardLayout breadcrumb heading and sign-out error handling; OAuthCallbackPage/`completeOAuth`; Login/Register form-level behavior.
- Assumption: AuthProvider logout is sufficiently tested indirectly through pages that use it.
- Assumption: backend OAuth ticket exchange coverage is adequate without frontend tests.