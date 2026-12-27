# FinTracker Engineering Study Notebook

## Project architecture, completed concepts, and progressive learning roadmap

**Repository:** `rudrapatirohith/FinTracker`  
**Status:** Reviewed and updated 2026-12-27 against current main documentation and available repository evidence.  
**Current architecture:** Next.js + Java Spring Boot Core API + PostgreSQL. Java currently owns the authenticated AI endpoint and calls Gemini. A Python FastAPI scaffold exists, but it currently provides only basic service/health endpoints; the Phase 7 AI workflow is not implemented.

This notebook is the long-term hands-on learning guide and interview reference for FinTracker. It distinguishes what is implemented from what remains on the roadmap. A topic is not complete just because it appears in the PRD or an architecture diagram.

## How we learn each concept

1. **Understand** — what it is and the real problem it solves.
2. **Design** — architecture, data flow, edge cases, and trade-offs.
3. **Implement** — build it in FinTracker.
4. **Test** — unit, integration, API, and end-to-end evidence as appropriate.
5. **Break** — deliberately exercise invalid inputs, duplicate requests, concurrency, slow queries, and unavailable dependencies.
6. **Defend** — explain the implementation and alternatives as in a senior engineering interview.

### Engineering quality rules

- Every feature gets tests appropriate to its behavior and risk.
- Every bug fix gets a regression test that reproduces the bug.
- Required CI checks pass before merge.
- Never remove or weaken a test just to make CI green without understanding and justifying the change.
- Tests prove the scenarios they exercise; they do not prove that every possible bug is impossible.
- Keep frontend and Core API regression protection intact as future phases add services.

---

# Part I — Current FinTracker architecture

## 1. Product purpose

FinTracker is a multi-user personal-finance application for managing income, expenses, loans, loan payments, international transfers, scheduled payments, financial history, dashboards, analytics, and reports. It also has an AI assistant interface.

The project is both a real application and an engineering laboratory for backend architecture, database engineering, distributed systems, reliability, scalability, and AI.

## 2. Architecture and request flow

```text
Browser
  |
  | HTTPS; same-origin /api/**
  v
Next.js / React / TypeScript
  - UI and page components
  - API client and authentication state
  - CSRF, refresh, and request behavior
  - same-origin API rewrite
  |
  | forwards /api/**
  v
Java Spring Boot Core API
  - Spring Security and authentication
  - session lifecycle and authorization
  - financial domain services
  - owner-scoped data access
  - dashboard, analytics, and reports
  - current AI endpoint/orchestration
  |
  v
PostgreSQL
  - users, identities, sessions
  - financial domain records
  - relationships, constraints, indexes
  - Flyway-managed schema
```

**Current AI flow:** The browser calls authenticated `POST /api/v1/ai/chat`. Java builds financial context using owner-scoped reporting queries and calls Gemini using the server-only `FINTRACKER_AI_GEMINI_API_KEY`. The browser does not call Gemini directly and never receives the provider key.

**Python service baseline (repository inspection, 2026-12-27):** services/ai-service contains a FastAPI application with a root endpoint and /api/v1/health/live plus /api/v1/health/ready. The readiness endpoint currently checks PostgreSQL with SELECT 1; the settings include DATABASE_URL. The inspected application has no chat route, provider adapter, Java-to-Python contract, internal service authentication, financial tools, or AI-specific tests. Its current health test covers the root and liveness routes. Treat this as a starter scaffold, not an operational AI service. Before Phase 7 exposes it to financial workflows, decide whether its database dependency is needed at all; the target design must not give Python direct access to FinTracker's financial tables.

**Future AI boundary:** Phase 7 will define and implement the Java-to-Python contract. Java remains the authority for authentication, authorization, user ownership, and financial data access. Python receives only the minimum authorized context and may request only explicit, typed, read-only financial operations through a Java-controlled boundary. It must not have unrestricted database access or arbitrary SQL capability.

**Not implemented merely because planned:** Redis, Kafka, RabbitMQ, NGINX load balancing, gRPC, WebSockets, sharding, RAG, and fine-tuning remain future learning topics until implemented and tested.

## 3. Component responsibilities

### Next.js frontend

- Renders screens and collects user input.
- Holds the short-lived access JWT in application memory.
- Calls relative same-origin `/api/**` routes.
- Uses a shared API client for auth headers, CSRF, refresh, and retry behavior.
- Does not decide financial record ownership or perform authoritative financial calculations.

### Java Spring Boot Core API

- Authenticates users and authorizes requests.
- Resolves the current user from the verified JWT.
- Applies financial business rules and validates requests.
- Reads/writes financial records and generates reporting data.
- Orchestrates the current AI endpoint.

### PostgreSQL

- Persists user, identity, session, and financial records.
- Enforces relational constraints and transactions.
- Supports reporting queries and indexes.
- Evolves through versioned Flyway migrations.

### Python AI service — future

- Will handle AI/model-facing responsibilities after Phase 7 design.
- Must be called through a controlled internal contract.
- Must not become the source of truth for financial calculations or permissions.

## 4. Useful repository references

| Area | Path / reference |
|---|---|
| Java Core API | `services/core-api` |
| Java package | `com.fintracker.coreapi` |
| Frontend | `frontend/` |
| Migration scripts | `scripts/data-migration/supabase/` |
| Phase 6 cutover notes | `docs/PHASE6_FRONTEND_CUTOVER.md` |
| Product roadmap | `PRD.md` |
| Phase 6 regression work | PR #56 |
| PR #56 merge commit | `c161f30d715f1c7b402529503794124f1699e976` |

---

# Part II — Completed concepts and FinTracker examples

The entries below describe concepts already represented in the application. They are practical implementations, not claims that every advanced aspect of each subject has been mastered.

## 5. Modular monolith

**Plain English:** A monolith is one main deployable application. A modular monolith keeps that deployment simple while separating code into clear business areas. It avoids introducing distributed-system complexity before it is justified.

**FinTracker:** The Java Core API is the central backend. Authentication, financial workflows, and reporting are separated into controllers, services, repositories, DTOs, and domain packages.

**Interview defense:** Why is one Core API currently simpler than independently deploying income, loans, reports, and authentication services? What evidence would justify extracting a service?

## 6. Layered architecture: controller → service → repository

**Plain English:** A controller handles HTTP. A service coordinates business rules and a use case. A repository handles persistence. DTOs define the API data shape. Each layer has one main responsibility.

**FinTracker:** A loan-payment request enters its controller, is handled by the loan-payment service, and reaches persistence through repository code. The controller should not own the full financial workflow or contain unrelated SQL.

**Interview defense:** Trace one request through each layer. Explain why a business rule belongs in the service rather than the controller or frontend.

## 7. Dependency injection and inversion of control

**Plain English:** A class receives its dependencies instead of constructing every collaborator itself. Spring creates and wires managed components, reducing tight coupling and making tests easier to isolate.

**FinTracker:** Spring manages controllers, services, and repositories. Services receive their collaborators through Spring-managed injection.

**Interview defense:** Explain constructor injection, hidden dependencies, and how dependency injection supports unit testing.

## 8. REST API design and HTTP contracts

**Plain English:** A REST-style API exposes resources through URLs and uses HTTP methods to describe operations. Routes, methods, request/response bodies, and status codes form a contract between frontend and backend.

**FinTracker:** Versioned endpoints live under `/api/v1`, including `GET /api/v1/dashboard/summary`, `GET /api/v1/analytics/categories`, `GET /api/v1/analytics/monthly-trends`, and `POST /api/v1/ai/chat`. The frontend calls the API through its same-origin proxy.

**Interview defense:** Explain why the frontend should depend on an API contract rather than database table structure. Verify actual controller mappings before claiming an update endpoint uses PUT or PATCH.

## 9. DTOs and request validation

**Plain English:** A Data Transfer Object defines exactly what data crosses an API boundary. It prevents database entities from becoming public contracts and provides a clear validation boundary.

**FinTracker:** Authentication and financial workflows use request/response DTOs in dedicated packages. The backend validates incoming values before applying business operations.

**Interview defense:** Why is accepting a database entity directly from the browser dangerous? Which fields must the client never control?

## 10. Authentication versus authorization

**Plain English:** Authentication asks “Who are you?” Authorization asks “What may you access?” A successful login does not grant access to another user's records.

**FinTracker:** The Core API verifies the access JWT. `AuthenticatedUserProvider` reads the user UUID from the JWT subject. Financial ownership is resolved by the backend from that trusted identity, not from a client-supplied owner ID.

**Interview defense:** Explain how User A is prevented from reading or changing User B's loan, income, or expense.

## 11. JWT access tokens and refresh sessions

**Plain English:** A short-lived access token authenticates API calls. A refresh credential obtains a new access token after expiry. Refresh credentials need stronger storage, lifecycle, and revocation controls.

**FinTracker:** The frontend keeps the short-lived access JWT in AuthProvider memory. The backend-managed refresh token is in an HttpOnly cookie. The shared API client coordinates refresh, checks the identity through `/api/v1/auth/me`, and retries the original request once. Persistent server-side sessions support lifecycle management and revocation.

**Interview defense:** Explain the different lifetimes and storage strategies, token theft risks, revocation, and what happens when refresh fails.

## 12. OAuth 2.0 and OpenID Connect

**Plain English:** OAuth 2.0 is an authorization framework. OpenID Connect adds an identity layer for authentication through a provider such as Google. The application must validate the provider response and connect it safely to its own account.

**FinTracker:** Google sign-in is handled by Java. A short-lived, hashed, single-use OAuth handoff code is issued after the provider callback. The frontend exchanges the code; atomic consumption prevents replay and creates the application's own refresh session.

**Interview defense:** Distinguish the provider identity/token from FinTracker's own session. Explain why the handoff is short-lived and single-use.

## 13. CSRF protection and secure cookies

**Plain English:** Browsers automatically attach cookies. CSRF protection helps ensure a state-changing cookie-authenticated request was intentionally initiated by the trusted application.

**FinTracker:** The frontend API client obtains and sends a CSRF token for mutations. The backend manages an HttpOnly refresh cookie with production Secure and SameSite settings. Same-origin API forwarding keeps the browser refresh flow first-party.

**Interview defense:** HttpOnly prevents JavaScript from reading a cookie but does not alone prevent CSRF. Explain Secure, SameSite, and CSRF tokens.

## 14. Same-origin proxy and browser cookie behavior

**Plain English:** A same-origin request uses the same scheme, host, and port as the page. A frontend proxy can forward API traffic to a backend while the browser sees a same-origin route.

**FinTracker:** Browser requests use relative `/api/**` URLs on Next.js; Next.js forwards them to Spring Boot and relays cookie headers. `CORE_API_URL` is the server-side rewrite origin. `NEXT_PUBLIC_CORE_API_URL` is used for top-level Google OAuth navigation and as a backward-compatible rewrite fallback, not as the normal browser API-fetch base URL.

**Interview defense:** Explain why both environment variables exist and why direct cross-site browser API calls can complicate refresh-cookie behavior.

## 15. Multi-user ownership and tenant isolation

**Plain English:** Every private-data operation must be scoped to the authenticated owner. A user ID supplied by the browser is not proof of ownership.

**FinTracker:** The backend derives the owner from the verified JWT and uses that context in financial services and reporting queries. Cross-user isolation is part of API-level regression protection.

**Interview defense:** Show an insecure unscoped query versus an owner-scoped query. Explain why hiding data in the UI is not authorization.

## 16. Relational database modeling

**Plain English:** Relational tables store structured records and connect them with keys. Foreign keys and constraints prevent invalid references and help preserve data integrity.

**FinTracker:** PostgreSQL stores users, profiles, OAuth identities, sessions, income, monthly expenses, loans, loan payments, transfers, scheduled payments, and transactions. Loan payments relate to their parent loan.

**Interview defense:** Explain why a loan payment should reference a loan and how relational constraints prevent orphan records.

## 17. Flyway migrations and schema evolution

**Plain English:** A migration is a versioned database change. Versioned migrations let environments evolve in a controlled order and record which changes have been applied.

**FinTracker:** Flyway manages Core API schema changes. V4 introduced the financial domain schema; later migrations added reporting indexes and removed a redundant index. PostgreSQL integration tests exercise an upgrade from an earlier Flyway state.

**Interview defense:** Explain why schema changes belong in version control and why applied migrations should not be casually rewritten.

## 18. SQL reporting and index design

**Plain English:** An index can help PostgreSQL find rows without scanning a whole table. It costs storage and adds work to writes, so indexes should support real query patterns rather than be added indiscriminately.

**FinTracker:** Reporting queries support dashboard summaries, category analytics, monthly trends, and reports. Dedicated migrations added reporting indexes and later removed a redundant one. Repository comments explain non-obvious SQL.

**Interview defense:** Identify a query's filters and sort order, propose an index, and explain the read/write trade-off. Advanced query-plan tuning remains future work.

## 19. Database transactions and business consistency

**Plain English:** A transaction groups related database changes so they succeed or fail together. It prevents a workflow from leaving partially updated records.

**FinTracker:** A loan-payment workflow and its related loan-balance adjustment are coordinated by the backend service as one business operation. The frontend does not issue a separate authoritative balance update.

**Interview defense:** What happens if the payment row is saved but the balance update fails? Explain the transaction boundary.

## 20. Pagination and collection retrieval

**Plain English:** Pagination splits large result sets into smaller requests. A client loading every page must detect incomplete or inconsistent results rather than silently returning partial financial data.

**FinTracker:** The Phase 6 shared `apiGetAllPages` helper retrieves Spring Data pages sequentially (100 records by default), uses a stable ID tie-breaker in sorting, validates metadata and total counts, and fails visibly above 1,000 pages. Offset pagination is not a database snapshot: concurrent writes can shift rows between requests.

**Interview defense:** Explain stable sorting, page validation, and when cursor pagination or server-side aggregation may be better.

## 21. Data migration, reconciliation, and rollback

**Plain English:** A safe migration preserves identifiers, relationships, values, timestamps, and ownership. Reconciliation compares expected and imported data. A rollback plan allows a controlled undo if validation fails.

**FinTracker:** Phase 5 used an operator-run Supabase-to-PostgreSQL import with a `migration_source` staging schema, reconciliation, and rollback testing in a cloned database. Verified counts: 10 users, 10 profiles, 8 OAuth identities, 19 income rows, 15 monthly expense rows, 1 loan, 13 loan payments, 4 transfers, 1 scheduled payment, and 0 transactions — 53 financial rows. An older PRD note says 62; the reconciled import result is the verified figure.

**Interview defense:** Why use staging? Why are row counts insufficient without ownership, relationship, duplicate, orphan, and value checks?

## 22. Financial precision and currency integrity

**Plain English:** Binary floating-point cannot represent every decimal fraction exactly. Financial data needs precise decimal values and must preserve currency and historical conversion context.

**FinTracker:** Migration requirements preserve exact decimal values, currencies, exchange rates, and historical values. Backend/database calculations are authoritative; the frontend and LLM are not the source of truth for financial totals.

**Interview defense:** Explain floating-point rounding, amount-plus-currency modeling, and why historical exchange rates must not silently become today's rate.

## 23. Backend-owned business rules

**Plain English:** Important business rules should have one authoritative implementation. Duplicating financial logic across frontend and backend can cause disagreement and inconsistent records.

**FinTracker:** Java owns loan-payment balance adjustments, reporting calculations, authenticated ownership, and construction of AI financial context. The frontend requests operations and displays results.

**Interview defense:** Distinguish client-side convenience validation from server-side authoritative validation.

## 24. Current AI integration boundary

**Plain English:** An LLM can explain information but can make mistakes. The application controls which data it receives and what it can do. Access control and financial calculations remain deterministic application responsibilities.

**FinTracker:** Authenticated `POST /api/v1/ai/chat` reaches Java. Java builds owner-scoped financial context and calls Gemini with a server-only key. Provider timeouts and transport failures are mapped to controlled gateway responses.

**Not complete:** The Python AI service, provider abstraction in Python, tool calling, structured-output evaluation, RAG, and production AI operations are future work.

**Interview defense:** Why should a model not connect directly to the financial database? Why must provider credentials stay server-side?

## 25. Testing pyramid and regression protection

**Plain English:** Unit tests isolate small behaviors. Integration tests verify components working together, often against a real database. Browser E2E tests exercise user journeys. Component tests verify UI behavior. These layers catch different failures.

**FinTracker (historical evidence):** PR #56 reported 98 frontend component tests, 83 Core API unit tests, 74 PostgreSQL integration tests, 8 full-stack browser journeys, and 1 dedicated session-expiry journey — 264 passing tests across those named suites at the time of that PR. Browser coverage included password recovery and refresh-session expiry. PostgreSQL integration coverage included deterministic Google OIDC callback and a populated Flyway upgrade path. These are historical PR results, not a claim about the latest main test totals or current production behavior. Re-check the current required CI runs before any merge or release.

**Interview defense:** Why can't a service unit test prove a browser login journey? Why can PostgreSQL behavior differ from an in-memory database?

## 26. CI quality gates and security scanning

**Plain English:** Continuous integration runs automated checks on code changes before merge. It catches broken builds, failing tests, static-analysis findings, and known dependency vulnerabilities early.

**FinTracker:** Repository workflows provide frontend quality/build checks, Java unit and PostgreSQL-backed integration tests, browser E2E, AI-service checks, and security/dependency scanning. PR #56 was merged after its checks passed. Workflow definitions describe what should run; only the checks attached to the exact commit being reviewed prove that commit's result. Do not treat an older green run as evidence for a newer main SHA.

**Interview defense:** Why is a green CI run evidence rather than a guarantee of defect-free software?

## 27. Password recovery and account enumeration

**Plain English:** A secure reset flow proves control of a recovery channel, uses an expiring one-time secret, and invalidates old sessions after reset. Responses should not reveal whether an email address has an account.

**FinTracker:** The backend stores a SHA-256 digest of the reset token, expires links after 30 minutes, invalidates prior links, and revokes refresh sessions after a successful reset. Unknown addresses receive the same accepted response to reduce account enumeration. Actual email delivery requires SMTP configuration.

**Interview defense:** Why store a token digest? Why expire and consume tokens once? Why revoke sessions after password reset?

## 28. Timeouts and controlled external-service failures

**Plain English:** A network call can hang or fail. Timeouts bound waiting time; controlled error mapping makes failure predictable and avoids leaking low-level provider details.

**FinTracker:** The current Java-to-Gemini HTTP integration uses a 3-second connection timeout and 20-second read timeout. Timeout failures map to HTTP 504 and other transport failures to HTTP 502. The provider key-bearing URL is not logged.

**Interview defense:** Explain connection versus read timeout. Retries, circuit breakers, bulkheads, and fallback policies remain future topics.

---

# Part III — Future concepts (headings only)

These sections intentionally contain no explanations or project examples yet. We will fill them as the corresponding concepts are understood, designed, implemented, tested, broken, and defended.

# 29. Advanced Java and Spring Boot

## Java collections, streams, generics, and exception design
## Java concurrency and multithreading
## JVM memory model, garbage collection, and profiling
## Transaction propagation and isolation
## Optimistic locking
## Pessimistic locking
## Idempotent APIs and duplicate-request protection
## Advanced API versioning and compatibility
## OpenAPI contract design and contract testing
## OWASP API security and threat modeling
## Performance profiling and optimization

# 30. API and communication architecture

## REST semantics, idempotency, and compatibility
## gRPC and Protocol Buffers
## Unary and streaming RPC
## REST versus gRPC trade-offs
## WebSockets and bidirectional communication
## WebSocket authentication and reconnection
## Backpressure and real-time event delivery

# 31. Advanced PostgreSQL engineering

## ACID properties and transaction isolation levels
## Read phenomena and isolation anomalies
## Deadlocks and lock analysis
## EXPLAIN and EXPLAIN ANALYZE
## Query-plan analysis and index selection
## Composite and covering indexes
## Connection pooling and pool sizing
## Normalization and deliberate denormalization
## Table partitioning
## Read replicas and replication lag
## Sharding strategies and trade-offs
## Backup, point-in-time recovery, and restore rehearsal

# 32. Distributed systems foundations

## Modular monolith versus microservices
## Service boundaries and independent deployment
## Horizontal versus vertical scaling
## CAP theorem
## Consistency models
## Strong versus eventual consistency
## Network partitions and partial failure
## Synchronous versus asynchronous communication
## Distributed transactions
## Eventual consistency in business workflows
## Distributed-system failure modes

# 33. Messaging and event-driven architecture

## Event-driven architecture
## Event producers and consumers
## Apache Kafka fundamentals
## Topics, partitions, offsets, and consumer groups
## Kafka ordering and delivery semantics
## RabbitMQ exchanges, queues, and routing keys
## Message acknowledgements and prefetch
## Kafka versus RabbitMQ trade-offs
## At-most-once, at-least-once, and effectively-once processing
## Idempotent consumers
## Retry topics and dead-letter queues
## Transactional outbox pattern
## Inbox and deduplication pattern
## Event schema evolution
## Saga pattern
## Saga choreography
## Saga orchestration
## Compensation actions and workflow recovery
## Background workers

# 34. Scalability and performance engineering

## NGINX reverse proxy
## Load-balancing algorithms
## Health checks and load-balancer behavior
## Stateless application design
## Redis fundamentals
## Cache-aside pattern
## Cache invalidation
## Cache consistency
## Distributed rate limiting
## Request throttling
## Backpressure
## Capacity estimation
## Throughput and latency
## P50, P95, and P99 latency
## Load and stress testing
## Soak testing
## Bottleneck analysis

# 35. Reliability and fault tolerance

## Timeout design across service boundaries
## Retry policies
## Exponential backoff and jitter
## Circuit breaker pattern
## Bulkhead isolation
## Fallback strategies
## Graceful degradation
## Dependency health and readiness
## High availability
## Failure injection and chaos experiments
## SLI, SLO, and SLA
## Error budgets
## Disaster recovery
## Resilience4j

# 36. Production engineering and observability

## Docker fundamentals
## Docker Compose and local multi-service environments
## Multi-stage Docker builds
## CI/CD pipeline design
## Deployment environments and configuration
## Secret management and rotation
## NGINX and cloud networking
## Structured logging
## Centralized log search
## Metrics and dashboards
## Distributed tracing
## OpenTelemetry
## Alerting and incident response
## Production deployment
## Blue/green and rolling deployments
## Database backup and restore operations

# 37. Python AI service engineering — Phase 7

## FastAPI service architecture and service lifecycle
## Pydantic request and response models
## Java-to-Python service contract and versioning
## Internal service authentication and secret rotation
## AI provider abstraction and configuration
## Low-cost provider selection and model routing
## Structured model responses and schema validation
## AI request validation and error handling
## Java-owned identity, authorization, and financial context
## Typed read-only financial tools; no arbitrary SQL
## Prompt-injection and untrusted-input defenses
## AI service timeouts, bounded retries, and fallbacks
## Token, latency, and cost tracking
## AI evaluation dataset and regression tests
## AI service CI, deployment, and observability

# 38. LLM foundations

## Transformer architecture
## Tokens and tokenization
## Context windows
## Embeddings
## Prompt engineering
## System prompts and user prompts
## Structured generation and JSON schema validation
## Model selection and generation parameters
## Context construction and management

# 39. Tool calling, agents, and AI safety

## Function calling
## Tool schemas and validation
## Read-only financial tools
## Agent execution and state
## Prompt injection defenses
## Guardrails
## Human approval
## Controlled actions
## Permission-aware AI context

# 40. Hugging Face and open-source models

## Hugging Face ecosystem
## Transformers library
## Model loading and inference
## Model selection
## Embedding models
## Text classification
## Financial categorization
## Local versus hosted inference

# 41. AI evaluation and testing

## Golden evaluation datasets
## Accuracy and task-specific metrics
## Hallucination detection
## Structured-output validation
## AI regression testing
## Human evaluation
## Latency and cost evaluation
## Model comparison
## Prompt and model versioning

# 42. Retrieval-augmented generation (RAG)

## RAG architecture
## Document ingestion
## Text chunking
## Embedding generation
## Vector similarity search
## pgvector
## Metadata filtering
## Permission-aware retrieval
## Retrieval evaluation
## Context construction
## Source citations

# 43. Fine-tuning and model adaptation

## Fine-tuning fundamentals
## Dataset preparation
## Model selection
## LoRA
## QLoRA
## Parameter-efficient fine-tuning
## Evaluation before and after fine-tuning
## Cost and performance trade-offs

# 44. Production AI systems

## AI deployment
## Model versioning
## Model monitoring
## Prompt versioning
## AI observability
## Privacy and data minimization
## AI security
## Cost optimization
## Latency optimization
## Provider failure handling
## Agent guardrails
## Human-in-the-loop workflows

---

# Part IV — System design interview notebook

## 45. Reusable case-study template

### Feature / problem
### Functional requirements
### Non-functional requirements
### Assumptions and capacity estimates
### High-level architecture
### Low-level design and component responsibilities
### Database schema and constraints
### API contract
### End-to-end data flow
### Authentication and authorization
### Consistency and transaction boundaries
### Scaling strategy
### Reliability and failure handling
### Observability
### Security and privacy
### Alternatives considered
### Trade-offs and design rationale
### What changes at 10x or 100x traffic?
### Interview questions and defended answers

## 46. Required system-design exercises

## Design a multi-user financial tracking platform
## Design an authentication and session service
## Design a transaction-history service
## Design an analytics and reporting service
## Design a scheduled-payment and notification service
## Design a real-time notification system
## Design an event-driven financial workflow
## Design a distributed AI assistant
## Design a scalable multi-tenant SaaS application
## Design a highly available backend

---

# Part V — Project phase tracker

| Phase | Scope | Status |
|---|---|---|
| 0 | Existing application audit | Completed |
| 1 | Local development foundation / starter environment | Completed as initial foundation |
| 2 | Architecture and database foundation | Completed for current Java/PostgreSQL direction |
| 3 | Authentication and authorization | Completed |
| 4 | Financial backend APIs, dashboard, analytics, and reporting | Completed |
| 5 | Supabase-to-PostgreSQL data migration | Completed and reconciled |
| 6 | Frontend integration and Supabase cutover | Completed for the Phase 6 cutover scope; PR #56 merged |
| 7 | Python AI service | Not started; health-check scaffold only |
| 8 | Distributed systems | Not started |
| 9 | Scalability and reliability | Not started |
| 10 | Advanced database engineering | Not started |
| 11 | Advanced AI engineering | Not started |
| 12 | Production deployment and interview readiness | Not started |

**Phase 6 evidence (historical):** PR #56 (test: complete frontend and core API regression coverage) was merged to main. Its reported suite totals were 98 frontend component tests, 83 Core API unit tests, 74 PostgreSQL integration tests, 8 full-stack browser journeys, and 1 session-expiry browser journey: 264 passing tests across those suites. This is regression evidence for the tested behaviors at that commit, not a guarantee that every possible defect is covered or that the same totals describe today's main.

**Separate open work:** PR #79, “Complete the application-wide FinTracker redesign,” is still draft/open and unmerged as of this review. Its scope includes reporting aggregation and USD/INR historical-conversion behavior as well as UI/theme work. It is therefore not accurately described as styling-only. Do not count its changes as merged Phase 6 behavior or use its test claims as evidence for main. Keep it separate from Phase 7 until its financial/reporting changes receive a focused review and its branch is reconciled with current main.

## Phase 0–6 release-readiness sign-off

The Phase 0–6 implementation milestones can be marked complete while operational release readiness remains a separate evidence-based checklist. The repository documents the cutover design, but the items below must be verified against the live deployment and current production data before calling the system fully production-ready. “Needs verification” does not mean a failure has been observed; it means this review did not find sufficient current evidence to sign it off.

| Area | Current status | Evidence required / next action |
|---|---|---|
| Financial data reconciliation | Needs explicit sign-off | Reconcile the previously observed approximately $18.80 difference between the displayed/reported net amount and the expected amount. Record the exact scope, source rows, accepted calculation, and final result; do not silently adjust financial records. |
| Neon backup and restore | Needs verification | Confirm a recent managed-database backup and complete a restore rehearsal in an isolated target. Record restore steps, duration, and validation results. |
| Production authentication | Needs verification | Exercise Google OAuth callback, refresh rotation, logout/revocation, CSRF-protected mutations, secure cookie behavior, and session expiry in the deployed HTTPS browser. |
| Cross-user authorization | Needs verification | Use two distinct accounts to prove that reads, writes, deletes, reports, and AI context cannot cross user boundaries. |
| Password recovery / SMTP | Needs verification or explicitly disabled | If password recovery is enabled, verify real SMTP delivery and one-time reset behavior. If SMTP is not configured, keep the feature disabled and verify the API does not claim an email was sent. |
| Database and deployment configuration | Needs verification | Confirm hosted JDBC SSL settings, production profile, migration permissions, OAuth redirect URI, exact CORS/frontend origin, and that no local datasource is used in production. |
| Monitoring and alerting | Needs verification | Identify where backend/frontend/DB errors are observed, configure actionable alerts for service and database failures, and document who responds. |
| Pagination and large-history behavior | Known documented limitation; revisit before scale | Current client-side all-pages loading is bounded and validates page metadata, but offset pagination is not a consistent snapshot. Test the documented ceiling and plan server-side filtering/cursor pagination before data volume requires it. |
| Current CI evidence | Must be checked per commit | Confirm all required checks are green on the exact main SHA and on each PR head; historical PR results are not current evidence. |

**Phase 7 entry gate:** Before implementing the Python AI service against real financial workflows, close or explicitly accept the financial reconciliation item, verify production identity/tenant isolation, and establish the backup/restore recovery path. Confirm the password-recovery and monitoring decisions as part of the same release-readiness review. This is a readiness gate, not a demand to change production data or deploy anything during Phase 7 design.

## Finalized Phase 7 execution approach

Phase 7 is an incremental extraction of the AI/model-facing work from the existing Java Gemini integration into the Python FastAPI service. It is not a rewrite of the Core API, a migration of financial data, or permission for the model/service to query Neon directly.

1. **7.0 — Baseline and boundaries:** Preserve the working Java /api/v1/ai/chat path while auditing the existing FastAPI scaffold. Record current behavior, configuration, tests, and deployment assumptions. Decide whether the scaffold's current DATABASE_URL/SQLAlchemy dependency should be removed; Python must not receive credentials or direct access to financial tables.
2. **7.1 — Contract-first design:** Define versioned Java-to-Python request/response schemas, correlation/request IDs, validation, size limits, error mapping, and compatibility behavior before writing the integration. Java authenticates the user and constructs the minimum owner-scoped context.
3. **7.2 — Internal trust boundary:** Keep Python private to service-to-service traffic. Add explicit service authentication, secret rotation, least-privilege configuration, and request validation. The browser must continue calling Java only; CORS is not a substitute for service authentication.
4. **7.3 — Provider abstraction:** Add a provider interface and configuration-driven model selection. Prioritize low-cost/free options where their availability, limits, privacy terms, and quality are acceptable; keep provider keys server-side and avoid coupling application contracts to one provider.
5. **7.4 — Safe financial capabilities:** Start with read-only, typed tools. Java remains the authority that validates the authenticated owner and executes allowlisted financial reads. Python/model output may request a declared tool; it may not submit SQL, choose arbitrary tables, supply a trusted owner ID, or perform writes/transfers/payments.
6. **7.5 — Structured answers and failure behavior:** Validate model output against schemas; define safe fallback behavior, bounded timeouts, and retries only where the operation is safe. Keep the existing Java path available until the Python path passes acceptance tests and a deliberate cutover decision is made.
7. **7.6 — Security and quality gates:** Add unit/contract/integration tests, two-user isolation tests, prompt-injection tests, tool-argument validation, malformed-output handling, provider outage/timeout tests, and a small golden evaluation set. Add CI coverage before production integration.
8. **7.7 — Operations and controlled rollout:** Add structured logs without secrets or unnecessary financial payloads, request tracing, latency/token/cost metrics, budget limits, health/readiness checks, and deployment configuration. Roll out only after test evidence and an explicit cutover/rollback plan.

**Phase 7 completion criteria:** Java-to-Python contract is versioned and authenticated; Java remains the source of truth for identity and financial reads; no direct model/database access or arbitrary SQL exists; provider switching does not change the public frontend contract; structured outputs are validated; user isolation and failure paths are tested; cost/latency are observable; CI and rollback are documented. Installing FastAPI or returning a health response alone does not complete Phase 7.

---

# Part VI — Interview defense checklist

Before calling a concept learned, be able to:

- Explain the problem it solves in plain English.
- Point to the exact FinTracker component or workflow that uses it.
- Draw the browser-to-backend-to-database data flow.
- Explain invalid input and unauthorized-access behavior.
- Explain what happens if a dependency fails halfway through.
- Describe an alternative design and why it was not selected.
- Identify trade-offs and limits of the current implementation.
- Identify which automated tests exercise the behavior.
- Make a small code change, run tests, and diagnose a failure.
- Explain how the design changes as traffic and data volume grow.

## Final principle

**FinTracker is both a real application and a structured engineering laboratory.** A future technology is not complete because a dependency was installed or a diagram was drawn. A concept becomes completed in this notebook only after we understand it, make a justified design decision, implement it, test it, deliberately exercise failure cases, and can defend the trade-offs.
