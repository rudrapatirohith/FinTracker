# FinTracker workflow regression coverage matrix

This matrix records the current automated coverage and the next gaps to close. Update it whenever a customer workflow or API changes. A planned test is not considered covered until the test exists and passes in CI.

| Product area / workflow | Current frontend component tests | Current browser functional tests | Current Core API unit tests | Current PostgreSQL integration tests |
|---|---|---|---|---|
| Shared UI primitives | Button, Card, and Input (7 test cases across 3 test files) | Not applicable | Not applicable | Not applicable |
| Registration and sign-in | Auth page-level component tests: gap | Password-mismatch and API-error presentation; full-stack registration/sign-in | JWT, refresh-token, password-recovery, and authenticated-user unit tests | Registration, login, JWT authentication, refresh-session, and OAuth exchange integration classes |
| Dashboard and summary | Dashboard component tests: gap | Dashboard load and summary assertions in the full-stack journey | Financial reporting service tests | Financial reporting repository and financial API PostgreSQL integration tests |
| Income | Income form/table component tests: gap | Full-stack income create/update/delete | Income-specific unit tests: gap to assess | Income repository and service PostgreSQL integration tests |
| Loans and loan payments | Loan/payment component tests: gap | Full-stack loan creation, overpayment rejection, payment create/update/delete, and balance reconciliation | Loan/payment-specific unit tests: gap to assess | Financial repository and API ownership PostgreSQL integration tests |
| Monthly expenses | Expense component tests: gap | Dedicated browser CRUD journey: gap | Expense-specific unit tests: gap to assess | Financial API ownership PostgreSQL integration tests |
| International transfers | Transfer component tests: gap | Dedicated browser CRUD journey: gap | Transfer-specific unit tests: gap to assess | Financial API ownership PostgreSQL integration tests |
| Scheduled payments | Scheduled-payment component tests: gap | Dedicated browser CRUD journey: gap | Scheduled-payment-specific unit tests: gap to assess | Financial API ownership PostgreSQL integration tests |
| Transactions and history | Transaction/history component tests: gap | Dedicated browser CRUD journey: gap | Transaction-specific unit tests: gap to assess | Financial API ownership PostgreSQL integration tests |
| Analytics and reports | Chart/report component tests: gap | Dedicated analytics/report journey: gap | Financial reporting service tests | Financial reporting repository PostgreSQL integration tests |
| Settings and profile | Settings/profile component tests: gap | Dedicated profile/settings journey: gap | Profile/account service unit tests: gap to assess | Identity/profile persistence integration tests: gap to assess |

## Existing backend test classes

The Maven Surefire unit/fast suite includes classes such as JwtTokenServiceTest, RefreshTokenServiceTest, PasswordRecoveryServiceTest, AuthenticatedUserProviderTests, FinancialReportingServiceTests, FinancialPageableValidatorTests, and AI assistant service tests.

The Maven Failsafe integration suite selects classes named *IntegrationTests. The current suite includes identity/authentication integration tests and PostgreSQL-backed income, financial repository, ownership, and reporting tests.

## Coverage discipline

The current browser suite protects the most critical identity, dashboard, income, and loan-payment customer journey. It does not yet provide an independent browser CRUD journey for every financial page. The current component suite tests shared UI primitives; it does not yet test each financial form or page component.

A component test is not a substitute for a browser journey, and a service unit test is not a substitute for a real PostgreSQL integration test. Prioritize the gaps above as the corresponding workflows are next changed.

For each new or materially changed workflow, add:
- Component tests for validation, loading, success, empty, and error states.
- A browser journey for critical user-visible behavior.
- Unit tests for business rules and edge cases.
- PostgreSQL integration tests for queries, transactions, constraints, and user ownership.
- Retry/idempotency tests where requests can be repeated or external services can fail.

Never delete a test solely to make a change pass. Replace obsolete assertions with coverage for the new intended behavior.
