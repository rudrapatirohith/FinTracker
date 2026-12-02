# FinTracker workflow regression coverage matrix

This matrix is the living inventory of customer workflows and the automated checks that protect them. Update it whenever a workflow or route is added, removed, or materially changed.

| Product area / workflow | Frontend component coverage | Browser functional coverage | Core API unit coverage | PostgreSQL integration coverage |
|---|---|---|---|---|
| Registration and sign-in | Auth form tests | authentication.spec.ts, full-stack-auth-dashboard.spec.ts | Identity/token service tests | Registration, login, refresh-session and OAuth exchange integration classes |
| Dashboard and summary | Dashboard component tests | Full-stack dashboard assertions | Reporting/service unit tests | Reporting repository and financial API integration classes |
| Income | Income form/table tests | Full-stack income create/update/delete | Income service/business-rule tests | Income repository and service PostgreSQL integration tests |
| Loans and loan payments | Loan and payment form tests | Full-stack loan/payment lifecycle, overpayment rejection, balance reconciliation | Loan/payment service tests | Financial repositories and API ownership PostgreSQL integration tests |
| Monthly expenses | Expense form/table tests | Add a dedicated browser journey when the workflow is next changed | Expense service tests | Financial API ownership PostgreSQL integration tests |
| International transfers | Transfer form/table tests | Add a dedicated browser journey when the workflow is next changed | Transfer service tests | Financial API ownership PostgreSQL integration tests |
| Scheduled payments | Scheduled-payment form/table tests | Add a dedicated browser journey when the workflow is next changed | Scheduled-payment service tests | Financial API ownership PostgreSQL integration tests |
| Transactions and history | Transaction/history component tests | Add a dedicated browser journey when the workflow is next changed | Transaction service tests | Financial API ownership PostgreSQL integration tests |
| Analytics and reports | Chart/report component tests | Add a dedicated browser journey when the workflow is next changed | Reporting service tests | Financial reporting repository PostgreSQL integration tests |
| Settings and profile | Settings/profile component tests | Add a dedicated browser journey when the workflow is next changed | Profile/account service tests | Identity/profile persistence integration tests |

## Coverage discipline

The matrix distinguishes current broad customer-journey coverage from areas that still need their own dedicated browser scenario. A component test is not a substitute for a browser journey, and a service test is not a substitute for a real PostgreSQL integration test.

When adding a test, prefer observable behavior and meaningful assertions over implementation details. Include success, validation, empty/loading, failure, retry/idempotency where relevant, and tenant-ownership scenarios.
