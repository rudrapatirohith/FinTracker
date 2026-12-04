# FinTracker workflow regression coverage matrix

This document maps implemented customer workflows to the automated checks that protect them. It is updated with the regression suite in PR #56 and its follow-up. A workflow is marked covered only when the relevant test exists and passes in CI.

The scope is the Next.js frontend and Java Core API backed by PostgreSQL. The separately developed Python AI service is intentionally outside this initiative; its existing independent CI workflow is not a claim of coverage for the application workflows below.

## Workflow coverage

| Customer workflow / boundary | Frontend component tests | Browser E2E with live Core API + PostgreSQL | Core API unit tests | PostgreSQL integration tests |
|---|---|---|---|---|
| Registration and sign-in | Auth form validation, loading, and error presentation | Register, sign in, and reach authenticated dashboard | Password/JWT/session rules and identity validation | Registration persistence/rollback, login, JWT authentication, refresh sessions |
| Google sign-in | Auth-page entry point and error presentation | Provider-specific browser login is not coupled to a real Google account | Google identity policy and OAuth handoff rules | Real Spring Security authorization redirect and OIDC callback against a deterministic local OIDC provider; state, nonce, PKCE, signature, issuer, audience, identity persistence, and fixed frontend redirect |
| Password recovery | Forgot/reset forms, validation, mismatch, success, and API-error presentation | Request reset, receive actual SMTP message in local Mailpit, follow one-time link, reset password, prove the prior refresh session is revoked, old password fails, and new password signs in; a separate short-TTL browser job verifies an expired refresh session returns the customer to the signed-out state | Token hashing, expiry, single-use behavior, and password/session rules | PostgreSQL token lifecycle, expiry cleanup, SMTP failure behavior, password/session rollback |
| Dashboard and summary | Dashboard loading and summary presentation | Authenticated dashboard load and summary | Reporting aggregation/business rules | Real reporting SQL and owner scoping |
| Income | Create/edit/delete interactions, saved conversion and recurrence preservation | Create, edit, and delete through the live API | Income-specific business rules where implemented | Repository/service persistence, constraints, and owner scoping |
| Monthly expenses | Expense form and collection behavior | Create/delete and verify the persisted record in transaction history, search, category filtering, and analytics | Financial validation and shared rules | Financial API persistence and owner scoping |
| Loans and loan payments | Loan create/delete confirmation; nested payment create/edit/delete and principal/interest recalculation | Create loan, reject overpayment, record/edit/delete payment, reconcile balance, and delete loan | Loan-payment calculations and transactional rules | PostgreSQL ownership, nested relationship integrity, concurrency, and rollback |
| International transfers | Create/edit/delete interactions and saved conversion metadata | Create, edit, and delete through the live API | Shared financial validation | Financial API persistence and owner scoping |
| Scheduled payments | Create/edit/delete, recurrence/reminder metadata, and settlement behavior | Create, settle, edit, and delete through the live API | Shared financial validation | Financial API persistence and owner scoping |
| Transaction history | Search/filter behavior and persisted category options | Verify a real expense appears and can be searched/filtered | Reporting and pagination rules | Reporting SQL and owner-scoped queries |
| Analytics and reports | Category/monthly trend rendering, period changes, loading and retry behavior | Verify persisted expense category aggregation and export a report | Reporting aggregation rules | Reporting SQL, date boundaries, currency grouping, and owner isolation |
| Profile and settings | Profile save and password-recovery presentation | Save profile, reload persisted values, and persist display-currency preference without financial mutations | Profile normalization and ownership | Profile persistence and owner scoping |
| Schema lifecycle | Not applicable | Not applicable | Not applicable | Upgrade a populated V1 PostgreSQL schema through every later Flyway migration and verify existing identity/profile rows survive |

## Date-only workflow invariant

Financial event dates are calendar days, not timestamps. The API's `YYYY-MM-DD` values remain unchanged from browser input through Java `LocalDate` and PostgreSQL `DATE`, and are rendered from their calendar components in the user's local timezone. Regression coverage exercises multiple timezone offsets, daylight-saving boundaries, a live income create/read journey in America/Los_Angeles, and inclusive history date filters. Audit timestamps remain instant-based.

## Test execution boundaries

- **Frontend component suite:** Vitest and Testing Library exercise the component's user-visible behavior and API boundary. A mocked API response is not counted as proof of database behavior.
- **Browser functional suite:** Playwright runs against the production Next.js build, a running Java Core API, an isolated PostgreSQL service, and a local Mailpit SMTP capture for the recovery journey. Financial workflows create and read real persisted records. A separate browser job runs with deliberately short access/refresh token lifetimes to verify real refresh-session expiry and sign-out behavior.
- **Core API unit suite:** Maven Surefire covers isolated business rules and service behavior.
- **Core API PostgreSQL integration suite:** Maven Failsafe and Testcontainers run against disposable PostgreSQL instances. Flyway applies the real application migrations.
- **Deterministic external-provider tests:** Google OIDC is exercised against an in-process local provider. The test does not use Google credentials, the public internet, or a real Google account.

## Important boundaries and known non-goals

- The loan workspace does not currently expose an edit-loan action. No test invents a workflow the product does not offer; loan-payment editing is covered separately.
- The OIDC integration test validates the backend authorization-code/OIDC callback and redirect. It does not assert Google's availability or behavior.
- The password recovery E2E proves the full customer-facing email-to-reset flow and that the prior refresh session is revoked. A separate browser E2E uses short-lived real tokens to prove an expired refresh session returns the user to sign-in. Backend unit/integration suites separately cover token expiration and single-use enforcement.
- This matrix is not a claim that every possible input combination, browser engine, concurrency interleaving, or production-scale load scenario has been tested. Continue adding tests whenever a workflow or boundary changes.
- AI assistant/provider behavior is excluded from this frontend/Core API coverage initiative.
- Load testing, mutation testing, and scheduled chaos/fault-injection runs are separate quality initiatives, not represented as completed by these regression suites.

## Required regression discipline

For every new or materially changed customer workflow, add the applicable layers:

1. Component tests for validation, loading, success, empty, and error states.
2. Browser E2E for critical user-visible behavior across the real frontend/API boundary.
3. Unit tests for business rules, edge cases, and failure behavior.
4. PostgreSQL integration tests for SQL, constraints, transactions, migrations, and tenant ownership.
5. Retry, concurrency, and idempotency tests when the operation can be repeated or raced.

Never delete a test solely to make a change pass. Replace obsolete assertions with checks for the intended behavior, and do not mark a row covered until the relevant CI checks pass.
