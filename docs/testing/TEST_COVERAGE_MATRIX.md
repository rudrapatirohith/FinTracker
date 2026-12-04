# FinTracker Test Coverage Matrix

This document is the source of truth for regression-test coverage across the Next.js frontend and Java Core API. The separately developed AI service and its provider-specific test suite are intentionally outside this matrix and this coverage initiative.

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
- **Added** — introduced by the current coverage PR; the latest commit must pass its relevant CI jobs before the row is treated as validated.
- **Existing** — already present on main before this PR.
- **Partial** — some important paths are tested, but the feature is not fully covered.
- **Gap** — explicit follow-up work remains.

| Feature | Frontend component | Backend unit | PostgreSQL/API integration | Browser E2E |
|---|---|---|---|---|
| Auth form | Added: login, signup, mismatch, backend errors, forgot/reset validation and success/failure states | Existing: JWT and refresh-token primitives | Added: forgot/reset token lifecycle, expiry, replay, SMTP failure, and LOCKED/DISABLED login rejection without session creation; existing: registration, login, refresh, OAuth exchange | Added: actual Mailpit email-to-reset journey, old-password rejection, new-password sign-in, and old-session revocation; existing: signup/login journey |
| Auth provider / API transport | Added: session restore, logout, 401 refresh, concurrent refresh coalescing | Existing: token services | Existing: refresh rotation, reuse detection, cookie/CSRF, OAuth handoff; Added: Google OIDC callback state/nonce/PKCE/signature validation against local provider | Added: isolated short-TTL browser journey verifies expired refresh session returns to signed-out state; existing: auth/dashboard journey |
| Income | Added: create/edit/delete, saved FX conversion and recurrence preservation, backend failure | Added: owner/default mapping | Added: HTTP CRUD, validation, CSRF, cross-user item and collection isolation; existing service CRUD | Existing: income CRUD |
| Monthly expenses | Added: create, edit, delete, loading failure and empty state | Added: default/normalization rules | Added: HTTP CRUD, validation, cross-user item and collection isolation; existing ownership/service coverage | Added: create/delete |
| Loans | Added: create/delete confirmation and loading failure | Added: principal/balance/date invariants | Added: nested loan/payment HTTP CRUD, cross-user item and collection isolation, concurrency and rollback; existing ownership and repository tests | Existing: loan/payment lifecycle |
| Loan payments | Added: overpayment prevention, principal/interest edit, recalculated total, metadata preservation, confirmed delete | Added: principal-only adjustment, breakdown, currency, delta update, reversal | Added: nested HTTP create/update/delete, parent-loan ownership and collection isolation, balance assertions | Existing: loan payment journey |
| International transfers | Added: invalid-rate rejection, loading failure, edit preserving saved historical rate, delete and list refresh | Added: conversion and normalization rules | Added: HTTP CRUD, conversion persistence, cross-user item and collection isolation; existing ownership tests | Added: create/edit/delete |
| Scheduled payments | Added: create/edit/delete, recurrence/reminder metadata preservation, settlement | Added: defaults and status normalization | Added: HTTP CRUD, status transition, cross-user item and collection isolation; existing ownership tests | Added: create, settle, edit, delete |
| Transactions/history | Added: multi-source history merge, search, category filter and persisted expense-category options | Added: canonical-reference ownership and preservation | Added: HTTP CRUD and cross-user collection isolation; existing PostgreSQL reference/ownership tests | Added: persisted expense is verified in history search/category filtering and analytics aggregate |
| Dashboard | Added: monthly totals, completed transfer filter, active debt, navigation | Existing: reporting service tests | Added: authenticated dashboard summary HTTP contract, date-range validation and owner scoping; existing: reporting repository SQL tests | Added: expense/transfer/scheduled-payment and reporting/settings browser journeys; existing: dashboard/income/loan customer journey |
| Analytics | Added: API loading, retry and period-change refetch | Existing: reporting service tests | Added: authenticated category/monthly/weekly trend HTTP contracts and owner scoping; existing: PostgreSQL reporting SQL | Added: route navigation smoke |
| Reports | Added: aggregation and CSV download behavior | Existing: reporting service tests | Added: authenticated report-summary HTTP contract and owner scoping; existing: PostgreSQL reporting SQL | Added: report export/download |
| Settings/profile | Added: profile save, password recovery confirmation, failure state | Added: profile normalization/ownership | Added: profile HTTP persistence/validation and password-reset HTTP/PostgreSQL lifecycle | Added: profile persistence and display-currency preference persistence without financial mutations |
| Google OIDC callback | Existing: sign-in entry point and error presentation | Existing: identity and handoff rules | Added: real Spring Security authorization redirect/callback against deterministic local OIDC provider; state, nonce, PKCE, signed ID token, issuer/audience, identity persistence and fixed frontend redirect | Not applicable: backend callback is tested at the Core API boundary; no real Google account or public provider is used |
| Flyway schema lifecycle | Not applicable | Not applicable | Added: PostgreSQL Testcontainers upgrade from populated V1 through V9; verifies identity/profile, income, expense, loan/payment, scheduled payment and OAuth handoff data survive, V8 leaves unknowable historical rates NULL, and V9 removes only the obsolete column | Not applicable |



The merged PR #55 adds real PostgreSQL-backed HTTP collection isolation checks for every financial collection (including nested loan payments) and authenticated owner-scoped checks for all five reporting routes. PR #56 adds financial workflow component coverage, persisted-record browser assertions, auth failure-injection tests, deterministic OIDC callback coverage, password recovery/session-expiry journeys, and populated Flyway upgrade coverage.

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

## Date-only financial data contract

Financial event dates (income date, expense date, transfer date, payment date, and scheduled due date) are calendar days, not instants. The Java API uses `LocalDate` and PostgreSQL uses `DATE`; the frontend must preserve the API's `YYYY-MM-DD` value without parsing it as midnight UTC.

- Use `formatDate` for date-only API strings; it parses the calendar components into a local date before formatting.
- Use `parseDateOnly` and `formatDateOnly` at calendar-picker boundaries.
- Use `getTodayDateString` for local-date defaults; never derive a user's calendar day by slicing `toISOString()`.
- Compare normalized date-only strings for inclusive date-range filters and overdue calculations.
- Keep instant-based timestamps (for example, `createdAt` and `updatedAt`) on the timestamp formatting path.

Regression coverage includes utility tests under America/Los_Angeles, America/New_York, Asia/Kolkata, and UTC; malformed/impossible dates; daylight-saving transitions; timestamp behavior; an income request assertion that the selected value is sent unchanged; and a live browser/API/PostgreSQL journey that creates September 30 in America/Los_Angeles, verifies the API response and both income/history displays, and checks inclusive history-filter boundaries.

## Required behavior for every new feature

A feature is not complete until the applicable checks exist:

- **Frontend component:** loading, success, empty, validation, backend error, duplicate-submit prevention, and user-visible state transitions.
- **Backend unit:** valid path, invalid inputs, boundary values, missing/foreign ownership, and dependency failures.
- **API/PostgreSQL integration:** real request/response contract, validation, authentication, CSRF for mutations, owner isolation, persistence, and relevant transaction behavior.
- **Browser E2E:** the critical customer journey including persistence after navigation/reload.
- **External dependency:** use a deterministic local fake or mocked HTTP contract in CI. Do not make CI depend on public FX, email, Google, or paid AI availability.

## Remaining quality initiatives and product boundaries

The previously identified workflow gaps are now represented by tests on this branch:

- Google OIDC callback/redirect is exercised through Spring Security with a deterministic local provider; CI does not call Google.
- Password recovery is exercised end to end through a real local SMTP capture, one-time reset link, password replacement, old-password rejection, and refresh-session revocation.
- Refresh-session expiry is exercised in a separate browser job using short-lived access and refresh tokens; a full reload must return the customer to the signed-out sign-in screen.
- Flyway is exercised from a populated V1 database through V9, including seeded financial and OAuth handoff records and assertions for V8/V9 schema behavior.
- The remaining component-level edit/delete cases added by this branch are mapped above. The loan workspace has no edit-loan action, so no test invents a nonexistent UI workflow.

These tests protect the mapped customer workflows; they do not prove every possible input combination or production condition. Separate quality initiatives remain appropriate:

- Scheduled/nightly extended regression beyond the PR gate.
- Mutation testing to evaluate assertion quality.
- Load/performance testing, long-running soak tests, and broader fault/chaos experiments.
- Additional browser-engine coverage if the supported-browser policy expands.
- AI assistant/provider workflows remain explicitly outside this frontend/Core API initiative.

A test is considered covered only after the relevant checks pass for the latest PR commit. A planned test or a test that passed on an earlier commit is not sufficient evidence.
 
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

The GitHub Actions workflows execute the frontend quality gate, full-stack browser journeys (including the dedicated short-TTL session-expiry job), Core API unit suite, and PostgreSQL-backed integration suite on pull requests. The commands above are the corresponding local checks.
