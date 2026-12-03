# FinTracker Test Coverage Matrix

This document is the source of truth for regression-test coverage across the Next.js frontend and Java Core API.

A test is considered covered only when it asserts the behavior at the correct boundary. Rendering a page does not prove that its API workflow works; calling a repository mock does not prove PostgreSQL behavior.

## Test layers

| Layer | Stack | What it proves |
|---|---|---|
| Frontend unit/component | Vitest, React Testing Library, user-event | Component states, validation, calculations, interactions, and error handling |
| Frontend API/client | Vitest with mocked fetch | Authorization headers, CSRF, session refresh, pagination, error contracts, external provider response handling |
| Frontend browser E2E | Playwright | Real navigation, browser forms, persisted user workflows, downloads, and authentication |
| Backend unit | JUnit 5, Mockito | Business rules and service decisions without Spring context or a database |
| Backend MVC/API integration | Spring Boot, MockMvc, Spring Security test support | HTTP contract, validation, authentication, CSRF, authorization, and error serialization |
| Backend PostgreSQL integration | Testcontainers PostgreSQL 16, Flyway | Real SQL, constraints, migrations, persistence, tenant isolation, locking, and transactions |
| Full-stack E2E | Playwright + Core API + disposable PostgreSQL | Customer journey through browser, API, security, service, repository, and database |

## Current coverage from the application and this PR

Legend:
- **Added** — added by the current coverage PR and passing in the latest verified CI run.
- **Existing** — already present on main before this PR.
- **Partial** — some important paths are tested, but the feature is not fully covered.
- **Gap** — explicit follow-up work remains.

| Feature | Frontend component | Backend unit | PostgreSQL/API integration | Browser E2E |
|---|---|---|---|---|
| Auth form | Added: login, signup, mismatch, backend errors | Existing: JWT and refresh-token primitives | Added: forgot/reset token lifecycle, expiry, replay, SMTP failure, and LOCKED/DISABLED login rejection without session creation; existing: registration, login, refresh, OAuth exchange | Existing: signup/login journey |
| Auth provider / API transport | Added: session restore, logout, 401 refresh, concurrent refresh coalescing | Existing: token services | Existing: refresh rotation, reuse detection, cookie/CSRF, OAuth handoff | Existing: auth/dashboard journey |
| Income | Added: create, exchange-rate validation, backend failure | Added: owner/default mapping | Added: HTTP CRUD, validation, CSRF, cross-user item and collection isolation; existing service CRUD | Existing: income CRUD |
| Monthly expenses | Added: create, edit, delete, loading failure and empty state | Added: default/normalization rules | Added: HTTP CRUD, validation, cross-user item and collection isolation; existing ownership/service coverage | Added: create/delete |
| Loans | Added: create and loading failure | Added: principal/balance/date invariants | Added: nested loan/payment HTTP CRUD, cross-user item and collection isolation, concurrency and rollback; existing ownership and repository tests | Existing: loan/payment lifecycle |
| Loan payments | Added: overpayment prevention | Added: principal-only adjustment, breakdown, currency, delta update, reversal | Added: nested HTTP create/update/delete, parent-loan ownership and collection isolation, balance assertions | Existing: loan payment journey |
| International transfers | Added: invalid-rate rejection, loading failure, edit preserving saved historical rate | Added: conversion and normalization rules | Added: HTTP CRUD, conversion persistence, cross-user item and collection isolation; existing ownership tests | Added: create/edit/delete |
| Scheduled payments | Added: create and settlement preserving recurrence/reminder metadata | Added: defaults and status normalization | Added: HTTP CRUD, status transition, cross-user item and collection isolation; existing ownership tests | Added: create, settle, edit, delete |
| Transactions/history | Added: multi-source history merge, search and category filter | Added: canonical-reference ownership and preservation | Added: HTTP CRUD and cross-user collection isolation; existing PostgreSQL reference/ownership tests | Partial: history route smoke/navigation |
| Dashboard | Added: monthly totals, completed transfer filter, active debt, navigation | Existing: reporting service tests | Added: authenticated dashboard summary HTTP contract, date-range validation and owner scoping; existing: reporting repository SQL tests | Added: expense/transfer/scheduled-payment and reporting/settings browser journeys; existing: dashboard/income/loan customer journey |
| Analytics | Added: API loading, retry and period-change refetch | Existing: reporting service tests | Added: authenticated category/monthly/weekly trend HTTP contracts and owner scoping; existing: PostgreSQL reporting SQL | Added: route navigation smoke |
| Reports | Added: aggregation and CSV download behavior | Existing: reporting service tests | Added: authenticated report-summary HTTP contract and owner scoping; existing: PostgreSQL reporting SQL | Added: report export/download |
| Settings/profile | Added: profile save, password recovery confirmation, failure state | Added: profile normalization/ownership | Added: profile HTTP persistence/validation and password-reset HTTP/PostgreSQL lifecycle | Added: profile persistence and display-currency preference persistence without financial mutations |
| AI assistant | Added: prompt, response, provider failure, voice fallback | Added: provider success, empty response, rate-limit, timeout; existing: server credential guard | Gap: full AI API contract with a deterministic local fake provider | Gap: full browser AI journey |


The latest PR #55 follow-up also adds real PostgreSQL-backed HTTP collection isolation checks for every financial collection (including nested loan payments) and authenticated owner-scoped checks for all five reporting routes.

## High-risk financial invariants

These invariants must remain protected by both unit tests and real PostgreSQL tests:

1. A loan payment reduces outstanding balance by principal only.
2. Editing a payment applies only the principal difference.
3. Deleting a payment restores the applied principal.
4. Concurrent payments cannot overdraw the same loan.
5. Payment total equals principal plus interest.
6. Payment currency must match its parent loan.
7. A transfer's saved INR equivalent uses the historical rate associated with that transfer, not a silently substituted current quote.
8. Missing historical FX data must remain explicit; do not invent a conversion.
9. Financial records and reporting aggregates are scoped to the authenticated user.
10. A transaction reference must point to a canonical source owned by the same user.
11. A failed multi-step financial operation must not leave partial writes.
12. Report totals must respect currency, date range, and source-type boundaries.

## Required behavior for every new feature

A feature is not complete until the applicable checks exist:

- **Frontend component:** loading, success, empty, validation, backend error, duplicate-submit prevention, and user-visible state transitions.
- **Backend unit:** valid path, invalid inputs, boundary values, missing/foreign ownership, and dependency failures.
- **API/PostgreSQL integration:** real request/response contract, validation, authentication, CSRF for mutations, owner isolation, persistence, and relevant transaction behavior.
- **Browser E2E:** the critical customer journey including persistence after navigation/reload.
- **External dependency:** use a deterministic local fake or mocked HTTP contract in CI. Do not make CI depend on public FX, email, Google, or paid AI availability.

## Explicit remaining gaps

This PR is a coverage expansion, not a declaration that every possible scenario is now tested. Follow-up work remains for:

- Complete remaining component-level edit/delete/error/empty/pagination coverage across all financial screens. Current component tests cover expense edit/delete, loan creation, transfer edit, scheduled-payment creation/settlement, history category filtering and analytics period changes; income edit/delete, loan update/delete/payment editing, transfer delete and scheduled-payment edit/delete still need focused component coverage.
- Add Google OIDC provider callback/redirect integration using a deterministic local OIDC provider. Google identity policy and OAuth handoff/exchange consumption are already unit/integration tested; CI should not depend on a real Google account.
- Extend injected-failure rollback tests to other multi-write workflows, especially registration, OAuth session exchange and password-reset/session revocation, beyond the existing loan-payment rollback.
- Add AI request-size/history/token-budget boundary tests, malformed provider-body handling and an authenticated controller contract with a deterministic local fake provider. Existing service tests cover provider success, empty response, rate-limit and timeout mapping; do not test automatic backoff/retries unless that behavior is implemented.
- Add browser journeys for history/analytics filters with real data, password reset using a local test mail server, session expiry/recovery and the AI assistant with a local provider stub.
- Evaluate a Flyway upgrade-path test that starts from the prior schema with seeded data (current Testcontainers suites prove fresh migrations), plus a scheduled/nightly extended regression run and mutation testing.

## Pull request review policy

For every PR that changes a financial or identity workflow:

1. Update or explicitly justify the corresponding row in this matrix.
2. Add tests at the service, database, and browser boundaries affected by the change.
3. Keep fixtures isolated and independent of test execution order.
4. Never connect destructive tests to Neon production.
5. Review CI logs and test reports; a green status alone is not proof that assertions are meaningful.
6. Do not weaken, skip, or delete a regression test to make a build pass without documenting the reason and replacing its protection.
7. Require the relevant test checks through GitHub branch protection after the CI lifecycle PR is merged and verified.

## CI commands

Frontend:
```bash
pnpm lint
pnpm test
pnpm exec playwright test
pnpm exec tsc --noEmit
pnpm build
```

Core API:
```bash
./mvnw --batch-mode --no-transfer-progress clean test
./mvnw --batch-mode --no-transfer-progress -Ppostgres-integration clean verify
```

The exact CI commands and Maven test separation should follow the repository's CI lifecycle workflow once that workflow PR is merged.
