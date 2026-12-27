# FinTracker — Product Requirements Document (PRD)
## Production-Oriented Full-Stack, Backend Architecture, Distributed Systems & AI Engineering Project

**Document Version:** 2.0  
**Status:** Active roadmap — Phases 0–6 completed; Phase 7 planned  
**Project:** FinTracker  
**Architecture:** Next.js + Java Spring Boot + Python FastAPI + PostgreSQL  
**Primary Objective:** Build a production-oriented financial management platform while gaining hands-on experience in senior backend engineering, system design, distributed systems, and AI engineering.

---

# 1. Executive Summary

FinTracker is an existing full-stack financial application. Its core backend has transitioned from the initial Supabase/Python experimentation to Java Spring Boot with Neon PostgreSQL as the production database. Phases 0–6 (audit, foundations, architecture/database, authentication, financial APIs, data migration, and frontend integration) are considered complete. The next major product/engineering milestone is a clean, independently designed Python AI service.

The project has two complementary objectives:

1. Deliver a functional, secure, maintainable financial management product.
2. Use the product as a practical engineering environment to master backend development, system design, distributed systems, AI integration, and production engineering.

Product completeness and engineering-learning completeness are tracked separately: a product feature can be usable before its advanced engineering experiments are complete, and a learning exercise does not automatically become production infrastructure. The project must go beyond implementing CRUD operations. It must demonstrate architectural decision-making, database integrity, security, concurrency, scalability, reliability, observability, testing, deployment, and failure recovery.

The existing Next.js frontend must be preserved and integrated incrementally.

# 2. Project Goals

## 2.1 Product Goals

- Maintain the completed migration from the legacy Supabase-backed application to the Java/Spring Boot API and Neon PostgreSQL.
- Implement custom authentication and authorization.
- Support Google OAuth.
- Preserve existing financial records and their identifiers.
- Maintain accurate financial calculations and currency handling.
- Provide consistent dashboards, analytics, reports, and transaction history.
- Integrate AI-assisted financial insights.
- Maintain compatibility with the existing frontend experience.
- Support multiple users with strict financial data isolation.

## 2.2 Engineering and Career Goals

Gain demonstrable hands-on experience in:

- Senior Java backend engineering.
- Spring Boot application architecture.
- Python AI service development.
- REST, gRPC, and WebSocket communication.
- Database design and optimization.
- Distributed systems and event-driven architecture.
- Messaging, caching, and asynchronous processing.
- High availability and fault tolerance.
- Scalability and performance engineering.
- Security and production operations.
- LLM engineering and AI application development.
- Technical design documentation and interview defense.

The outcome should be a portfolio project that can be discussed in depth during senior backend, full-stack, and AI engineering interviews.

# 3. Technology Architecture

## 3.1 Frontend

**Technology:** Next.js, React, TypeScript, Tailwind CSS.

Responsibilities:

- User interface and navigation.
- Authentication screens.
- Financial data visualization.
- Dashboard and reporting interfaces.
- API communication.
- AI assistant interface.
- Form validation and client-side interaction.

Existing components and routes should be preserved wherever possible.

## 3.2 Core Backend

**Technology:** Java, Spring Boot, Maven.

Responsibilities:

- Authentication and authorization.
- User and account management.
- Income management.
- Expense management.
- Loan management.
- Loan payment management.
- International transfers.
- Scheduled payments.
- Transactions and financial history.
- Dashboard calculations.
- Analytics and reporting.
- AI request orchestration.
- Financial business rules.

The initial architecture will be a modular monolith with clearly separated domain modules.

## 3.3 AI Service

**Technology:** Python, FastAPI.

Responsibilities:

- LLM integration.
- Prompt engineering.
- Structured outputs.
- AI provider abstraction.
- Financial categorization.
- Financial summaries.
- Read-only AI tools.
- Document processing.
- Retrieval-augmented generation.
- Embedding generation.
- Model evaluation.
- AI guardrails and safety.

The AI service will not own financial business logic or become an unrestricted database client. Java remains the system of record and policy-enforcement boundary. The Python service receives only the minimum authorized context needed for an AI request; it does not connect directly to the production financial database.

## 3.4 Database

**Technology:** PostgreSQL.

Responsibilities:

- User data.
- Authentication-related records.
- Financial records.
- Relationships and constraints.
- Transactional consistency.
- Reporting data.
- Audit information.

Financial amounts and exchange rates must use precise decimal representations.

## 3.5 Infrastructure and Supporting Technologies

The project will progressively evaluate and incorporate supporting infrastructure when a concrete requirement or learning experiment justifies it:

- Docker and Docker Compose.
- Redis.
- Apache Kafka and/or RabbitMQ.
- NGINX or another reverse proxy/load balancer.
- OpenTelemetry.
- Metrics and centralized logging.
- CI/CD.
- Cloud deployment.
- Database backup and recovery.

These are staged learning and engineering objectives, not a requirement to add every component to the current production deployment.

# 4. High-Level Architecture

```text
                    Next.js Frontend
                           |
                           | HTTPS / REST
                           |
                 HTTPS / API entry point
                           |
                           v
                  Java Spring Boot API
                           |
          +----------------+----------------+
          |                |                |
       Auth            Financial          AI
       Module           Modules       Orchestrator
          |                |                |
          +----------------+                |
                           |                |
                      PostgreSQL            |
                           |                |
                           +----------------+
                                            |
                                            | Internal API
                                            v
                                      Python FastAPI
                                            |
                                      LLM Providers
                                            |
                                   Embeddings / Models


             Optional/staged infrastructure experiments:
             Redis — Cache / Rate Limiting
             Kafka or RabbitMQ — Messaging
             Workers — Background Processing
             NGINX — Reverse Proxy / Load Balancing
             OpenTelemetry — Observability
```

This is the target learning architecture, not a requirement to deploy every component immediately.

# 5. Functional Requirements

## 5.1 Authentication and User Management

- Email and password registration.
- Secure password hashing using Argon2id or an appropriately selected secure alternative.
- Login and logout.
- Google OAuth 2.0 / OpenID Connect.
- Access-token management.
- Secure refresh-token rotation.
- Session revocation.
- Email verification and password recovery.
- Account linking.
- Role-based authorization where appropriate.
- Strict user-level data isolation.

## 5.2 Income Management

- Create, retrieve, update, and delete income records.
- Support recurring income.
- Support multiple currencies.
- Preserve historical exchange-rate information.
- Provide date and category filtering.

## 5.3 Expense Management

- Create and manage expenses.
- Category-based expense tracking.
- Currency handling.
- Date-based filtering.
- Monthly and yearly aggregation.
- Expense analysis.

## 5.4 Loan Management

- Loan creation and updates.
- Outstanding balance tracking.
- Principal and interest tracking.
- Loan payment history.
- Loan payoff calculations.
- Historical payment reconciliation.

## 5.5 International Transfers

- Record sent and received amounts.
- Support multiple currencies.
- Track exchange rates and transfer fees.
- Track transfer status.
- Preserve historical conversion values.

## 5.6 Scheduled Payments

- Create and manage scheduled payments.
- Recurring payment support.
- Due-date tracking.
- Reminder functionality.
- Payment status tracking.
- Background processing where appropriate.

## 5.7 Transactions and Financial History

- Unified transaction history.
- Search and filtering.
- Pagination and sorting.
- Consistent financial event representation.
- Correct currency and transaction-type handling.
- Avoid duplicate transaction representations. Dedicated domain tables are the canonical source for income, expenses, loan payments, transfers, and scheduled payments. A generic `transactions` row that mirrors one of those records must set `reference_id` to that same source row UUID; reporting counts the canonical domain row and excludes the linked generic mirror. A generic transaction with no matching same-owner source reference represents a standalone event and is counted normally. `TransactionService` validates that a non-null `reference_id` identifies one of these source rows owned by the signed-in user before saving or updating a generic history row. A mirror without a valid same-owner reference is rejected; a standalone transaction leaves `reference_id` null. Updates preserve an existing source reference when the request omits it, so an ordinary edit cannot accidentally turn a mirror into a second counted event.

## 5.8 Dashboard and Analytics

- Income and expense summaries.
- Monthly and yearly reports.
- Financial trends.
- Category breakdowns.
- Loan summaries.
- Transfer summaries.
- Consistent calculations across dashboard, analytics, and reports.

Financial calculations must be performed by the backend, not delegated to an LLM.

## 5.9 AI Financial Assistant

- Financial summaries.
- Spending insights.
- Expense categorization.
- Savings recommendations.
- Natural-language questions.
- Read-only access to approved financial tools.
- Context-aware responses.
- Structured and validated outputs.
- AI response evaluation.

Any action that changes financial records must require explicit user approval.

# 6. Backend Engineering Curriculum — Mandatory Practical Track

Every topic below must have an implementation, experiment, test, or documented engineering exercise.

## Track A — Java and Spring Boot Backend Engineering

1. Java fundamentals relevant to backend development.
2. Collections, streams, generics, exceptions.
3. Concurrency and multithreading.
4. JVM fundamentals and memory management.
5. Spring Boot application architecture.
6. Dependency injection and inversion of control.
7. Modular monolith design.
8. Layered architecture and domain-driven design.
9. REST API design.
10. API versioning and backward compatibility.
11. Request validation and error handling.
12. Pagination, sorting, filtering.
13. DTOs and mapping.
14. Spring Data JPA and Hibernate.
15. Database transactions.
16. Transaction propagation and isolation.
17. Optimistic and pessimistic locking.
18. Idempotent APIs.
19. Concurrency control.
20. Authentication and authorization.
21. Spring Security.
22. OAuth2 and OpenID Connect.
23. Secure session management.
24. API security and OWASP risks.
25. Unit, integration, and end-to-end testing.
26. Performance optimization.

**Practical outcome:** Build and defend a secure, production-oriented Java backend for FinTracker.

## Track B — API and Communication Architecture

All three communication approaches will be studied and practiced.

### REST

- Resource-oriented design.
- HTTP methods and status codes.
- Idempotency.
- API contracts.
- OpenAPI documentation.
- Versioning.
- Pagination.
- Rate limiting.

### gRPC

- Protocol Buffers.
- Service definitions.
- Unary calls.
- Streaming.
- Inter-service communication.
- REST versus gRPC trade-offs.

### WebSockets

- Persistent connections.
- Bidirectional communication.
- Connection lifecycle.
- Reconnection.
- Authentication.
- Real-time updates.
- Backpressure.

**Practical outcome:** Implement REST as the primary application interface, gRPC as an internal service communication exercise, and WebSockets for a justified real-time feature.

## Track C — Database Engineering

- Relational database design.
- Normalization and denormalization.
- Primary and foreign keys.
- Composite constraints.
- Indexing.
- Composite indexes.
- Query optimization.
- EXPLAIN and EXPLAIN ANALYZE.
- PostgreSQL query plans.
- Transactions.
- ACID properties.
- Isolation levels.
- Deadlocks.
- Optimistic and pessimistic locking.
- Connection pooling.
- Database partitioning.
- Read replicas.
- Replication lag.
- Database backup and restore.
- Sharding strategies.
- Data migration.
- Schema evolution.

**Practical outcome:** Design, optimize, benchmark, and defend the financial database.

## Track D — Distributed Systems

This is a mandatory hands-on learning track, not an optional reading list.

### Fundamental concepts

- Monolith versus modular monolith versus microservices.
- Horizontal and vertical scaling.
- Distributed system communication.
- CAP theorem.
- Consistency models.
- Availability.
- Network partitions.
- Strong versus eventual consistency.
- Synchronous versus asynchronous communication.
- Distributed transactions.
- Eventual consistency.

### Messaging and event-driven architecture

- Event-driven architecture.
- Event producers and consumers.
- Apache Kafka.
- RabbitMQ.
- Topics, partitions, queues, and exchanges.
- Consumer groups.
- Message acknowledgment.
- Delivery guarantees.
- At-most-once, at-least-once, and effectively-once processing.
- Idempotent consumers.
- Dead-letter queues.
- Retry strategies.
- Transactional outbox.
- Event ordering.
- Schema evolution.

### Distributed transaction patterns

- Saga pattern.
- Choreography.
- Orchestration.
- Compensation actions.
- Outbox and inbox patterns.
- Failure recovery.

**Practical outcome:** Implement asynchronous financial workflows and demonstrate how the application behaves when services or message brokers fail.

Kafka and RabbitMQ will both receive hands-on implementation and comparison exercises. We will choose one as the primary broker for the final application where appropriate.

## Track E — Scalability and Performance

- NGINX reverse proxy.
- Load balancing.
- Round-robin and alternative balancing strategies.
- Health checks.
- Horizontal scaling.
- Stateless application design.
- Redis caching.
- Cache-aside pattern.
- Cache invalidation.
- Cache consistency.
- Distributed rate limiting.
- Request throttling.
- Backpressure.
- Database bottleneck analysis.
- Connection pooling.
- Performance testing.
- Capacity estimation.
- Throughput and latency.
- P95 and P99 latency.

**Practical outcome:** Benchmark the application before and after caching and load balancing, and explain the results.

## Track F — Fault Tolerance and Reliability

- Timeouts.
- Retries.
- Exponential backoff.
- Jitter.
- Circuit breakers.
- Bulkheads.
- Fallback strategies.
- Rate limiting.
- Service health checks.
- Graceful degradation.
- Failure isolation.
- Dependency failures.
- Disaster recovery.
- High availability.
- SLI, SLO, and SLA.
- Error budgets.

Resilience4j and other appropriate Java ecosystem tools will be used.

**Practical outcome:** Deliberately break dependencies and demonstrate controlled recovery instead of relying on assumptions.

## Track G — Production Engineering and Observability

- Docker.
- Docker Compose.
- Multi-stage Docker builds.
- CI/CD pipelines.
- Environment configuration.
- Secret management.
- Deployment environments.
- Cloud networking.
- Reverse proxies.
- Structured logging.
- Centralized logs.
- Metrics.
- Distributed tracing.
- OpenTelemetry.
- Alerting.
- Health and readiness checks.
- Backup and restore testing.
- Security scanning.
- Dependency vulnerability management.

**Practical outcome:** Build, deploy, monitor, troubleshoot, and recover the application.

# 7. AI Engineering Curriculum — Mandatory Practical Track

Python will be used for a separate AI service.

## AI Track A — LLM Foundations

- Transformer architecture.
- Tokens and tokenization.
- Context windows.
- Embeddings.
- Prompt engineering.
- System and user prompts.
- Structured outputs.
- JSON schema validation.
- Model selection.
- Temperature and generation parameters.
- Context management.

## AI Track B — AI Service Architecture

- Python backend development.
- FastAPI.
- Pydantic.
- Provider abstraction.
- Model routing.
- Internal service authentication.
- Request timeouts.
- Retries and fallbacks.
- Streaming responses.
- AI request history.
- Token and cost tracking.

## AI Track C — Tool Calling and Agents

- Function calling.
- Tool schemas.
- Read-only financial tools.
- Tool validation.
- Agent execution.
- Agent state.
- Guardrails.
- Human approval.
- Controlled actions.
- Prompt injection defenses.

## AI Track D — Hugging Face and Open-Source Models

- Hugging Face ecosystem.
- Transformers.
- Model loading.
- Inference.
- Model selection.
- Embedding models.
- Text classification.
- Financial categorization.
- Local versus hosted inference.

## AI Track E — Evaluation

- Model evaluation.
- Accuracy measurement.
- Hallucination detection.
- Structured output validation.
- Regression testing.
- Golden datasets.
- Latency measurement.
- Cost measurement.
- Model comparisons.
- Human evaluation.

## AI Track F — Retrieval-Augmented Generation

- RAG architecture.
- Document ingestion.
- Text chunking.
- Embeddings.
- Vector similarity.
- pgvector.
- Metadata filtering.
- Retrieval evaluation.
- Context construction.
- Source citations.
- Permission-aware retrieval.

## AI Track G — Fine-Tuning

- Fine-tuning fundamentals.
- Dataset preparation.
- Model selection.
- LoRA.
- QLoRA.
- Parameter-efficient fine-tuning.
- Evaluation before and after fine-tuning.
- Cost and performance trade-offs.

Fine-tuning will be implemented only when experiments demonstrate a meaningful reason to use it.

## AI Track H — Production AI Systems

- AI deployment.
- Model versioning.
- Model monitoring.
- Prompt versioning.
- AI observability.
- Privacy.
- Security.
- Cost optimization.
- Latency optimization.
- Provider failure handling.
- Agent guardrails.
- Human-in-the-loop workflows.

# 8. System Design Interview Preparation

System design learning must run alongside implementation.

For every major feature, produce:

1. Requirements and assumptions.
2. Functional and non-functional requirements.
3. High-level architecture.
4. Low-level design.
5. Database schema.
6. API contract.
7. Data flow.
8. Scaling strategy.
9. Reliability strategy.
10. Security considerations.
11. Failure scenarios.
12. Trade-off analysis.

Required design exercises:

- Design a financial tracking platform.
- Design an authentication and session service.
- Design a transaction history service.
- Design an analytics and reporting service.
- Design a scheduled payment and notification service.
- Design a real-time notification system.
- Design an event-driven architecture.
- Design a distributed AI assistant.
- Design a scalable multi-tenant SaaS application.
- Design a highly available backend.

Practice capacity estimation, bottleneck analysis, failure handling, and architectural defense.

# 9. Testing Strategy

Testing is mandatory at every stage.

- Unit tests.
- Integration tests.
- Repository tests.
- API tests.
- Contract tests.
- End-to-end tests.
- Security tests.
- Authorization tests.
- Cross-tenant isolation tests.
- Concurrency tests.
- Idempotency tests.
- Performance tests.
- Load tests.
- Failure injection.
- AI evaluation tests.

Every feature must have acceptance criteria and evidence that it works.

# 10. Data Migration Requirements

The one-time migration from Supabase to Neon PostgreSQL has been completed and the Java/Spring application uses Neon as its production database. Supabase is no longer the active application source of truth. Historical migration backups and reconciliation evidence should be retained according to the project's data-retention and recovery practices.

Requirements:

- Preserve original UUIDs.
- Preserve exact decimal values.
- Preserve currencies and exchange rates.
- Preserve timestamps and date semantics.
- Validate ownership relationships.
- Validate loan/payment relationships.
- Reconcile row counts.
- Reconcile financial totals.
- Check duplicate and orphan records.
- Do not invent transaction records.
- Preserve historical data.
- Maintain a rollback strategy.

Migration acceptance is based on verified ownership, row counts, financial totals, UUID preservation, date/currency semantics, duplicate/orphan checks, and the recorded migration results. Do not repeat the one-time import as part of routine development or assume the old source snapshot is current.

# 11. Implementation Phases

## Phase 0 — Existing Application Audit
**Status: Completed**

The existing application and initial architecture were reviewed before selecting the current Java core-backend direction.

## Phase 1 — Local Development Foundation
**Status: Completed**

The initial local development foundation included an early Python/FastAPI and PostgreSQL starter scaffold. That scaffold was an initial experiment, not a completed standalone AI service. The core application backend direction subsequently moved to Java Spring Boot. The old Python starter is reference material only; Phase 7 will establish a clean Python AI service rather than extend that scaffold by default.

## Phase 2 — Architecture and Database Foundation
**Status: Completed**

Completed foundation:

- Established the Java/Spring Boot architecture and project structure.
- Configured PostgreSQL connectivity and the database migration strategy.
- Defined domain boundaries and authentication/financial data models.
- Documented the key architectural decisions.

## Phase 3 — Authentication and Authorization
**Status: Completed**


- User registration and login.
- Password security.
- Google OAuth.
- Token/session lifecycle.
- Account linking.
- Tenant isolation.
- Security tests.

## Phase 4 — Financial Backend APIs
**Status: Completed**


- Income.
- Expenses.
- Loans.
- Loan payments.
- Transfers.
- Scheduled payments.
- Transactions.
- Dashboard calculations.
- Reports and analytics.

## Phase 5 — Data Migration
**Status: Completed**


- Backup.
- Migration scripts.
- Data import.
- Reconciliation.
- Validation.
- Rollback testing.

## Phase 6 — Frontend Integration
**Status: Completed**


- Integrate the existing Next.js frontend.
- Keep the completed frontend-to-Java API integration stable.
- Preserve UI behavior.
- Test API compatibility.

## Phase 7 — Fresh Python AI Service Implementation

**Status:** Planned — not started as a production-ready standalone service.

The earlier Python/FastAPI scaffold was created during the initial backend experimentation and is not the foundation for this phase. Phase 7 starts with a clean service design and implementation. Audit the old scaffold and the current Java Gemini integration for requirements and useful reference behavior only; reuse code only after review.

### 7.1 — Architecture, requirements, and boundaries
- Define the Python service's responsibility and explicit non-responsibilities.
- Review the current Java Gemini chat flow and the old Python starter to document existing behavior, gaps, and reusable ideas.
- Define the Java-to-Python API contract, request/response schemas, error model, timeout behavior, and versioning.
- Confirm the ownership boundary: Java owns identity, authorization, financial data, financial calculations, approval workflows, and frontend-facing application APIs; Python owns model-facing orchestration and provider integrations.
- Record architecture decisions before implementation.

### 7.2 — Clean Python service foundation
- Create a clean FastAPI project structure rather than assuming the old scaffold is production-ready.
- Add configuration management, Pydantic request/response models, dependency management, structured logging, health/readiness endpoints, and local development instructions.
- Add unit and API tests from the beginning.
- Keep secrets in server-side environment configuration; never expose provider credentials to the frontend.

### 7.3 — LLM fundamentals and provider integration
- Learn tokens, context windows, model parameters, prompt roles, and model selection as they are applied.
- Integrate one selected provider behind a small provider interface.
- Evaluate low-cost/local and hosted options (for example, Ollama or hosted inference providers) using quality, privacy, availability, latency, and cost rather than assuming a free tier is production-suitable.
- Implement bounded timeouts, controlled retries, provider error mapping, and usage/cost instrumentation where available.

### 7.4 — Prompting and reliable structured responses
- Establish versioned prompts and clear system instructions.
- Use structured outputs with schema validation and safe handling of malformed or incomplete model responses.
- Add deterministic post-validation; never treat model output as authoritative financial data or calculations.

### 7.5 — Controlled read-only financial tools
- Define narrow, typed tool contracts for approved financial questions.
- Java retrieves and authorizes financial context, then supplies only the minimum required context to Python.
- No unrestricted Python-to-Neon connection and no model-generated SQL.
- Any future financial mutation requires explicit user confirmation and Java-side authorization/business-rule validation.

### 7.6 — Authenticated Java–Python integration
- Implement service-to-service authentication and request correlation.
- Add contract tests for valid requests, unauthorized calls, invalid payloads, timeouts, provider failures, and unavailable Python service.
- Keep the existing Java Gemini implementation as a temporary compatibility fallback/reference while the new service is built; do not remove working behavior prematurely.

### 7.7 — AI quality, safety, and resilience
- Build a small representative evaluation dataset and baseline.
- Test factuality, tool selection, structured-output validity, prompt-injection resistance, tenant isolation, latency, and cost.
- Add bounded context, input/output validation, safe error handling, and observability.
- Demonstrate graceful behavior when the model provider or Python service is unavailable.

### 7.8 — Frontend cutover and verification
- Route the existing assistant experience through the Java API and the new Python service only after contract and end-to-end tests pass.
- Compare required behavior against the existing Java Gemini flow.
- Use a controlled configuration/feature switch for rollout and rollback where practical.
- Deprecate the old Java Gemini path only after the new path is verified and an explicit cleanup review is completed.

**Phase 7 exit criteria:** a separately runnable and tested Python AI service; documented Java/Python boundary; authenticated integration; validated structured responses; controlled read-only financial tools; evaluation evidence; failure handling; and verified frontend end-to-end behavior.

**Out of scope for Phase 7:** production RAG/pgvector, advanced agent memory, MCP integration, fine-tuning, LoRA/QLoRA, complex multi-agent workflows, and premature Kafka/RabbitMQ adoption. These remain later learning objectives unless a concrete Phase 7 requirement proves otherwise.

## Phase 8 — Distributed Systems

- Identify a real asynchronous workflow and its delivery requirements.
- Compare Redis-backed queues, Kafka, and RabbitMQ for appropriate use cases.
- Select and implement a justified primary messaging approach; use the alternative for a focused comparison rather than deploying both without need.
- Outbox.
- Background workers.
- Saga patterns.
- Event-driven workflows.

## Phase 9 — Scalability and Reliability

- NGINX.
- Load balancing.
- Horizontal scaling.
- Caching.
- Rate limiting.
- Circuit breakers.
- Retries.
- Performance tests.
- Failure simulations.

## Phase 10 — Advanced Database Engineering

- Index optimization.
- Query plans.
- Replication.
- Partitioning.
- Sharding experiments.
- Backup and recovery.

## Phase 11 — Advanced AI Engineering

- Hugging Face and open-source model experiments.
- Deeper evaluation, golden datasets, and regression measurement.
- RAG architecture, ingestion, chunking, embeddings, and retrieval evaluation.
- pgvector and permission-aware retrieval.
- MCP concepts and integration where justified.
- Agent state and memory with explicit privacy boundaries.
- Fine-tuning, LoRA, and QLoRA experiments only when evaluation shows a need.
- AI deployment, monitoring, and cost/latency optimization.

## Phase 12 — Production Deployment and Interview Readiness

- CI/CD.
- Cloud deployment.
- Observability.
- Security audits.
- Disaster recovery.
- Load testing.
- Architecture documentation.
- System design presentations.
- Interview preparation.

# 12. Learning Resources and Study Mapping

The project uses the following resources alongside implementation:

- **Udemy — LLM Engineering: Master AI and Large Language Models:** https://www.udemy.com/course/llm-engineering-master-ai-and-large-language-models/
- **AI Atlas:** https://aiatlas.codefirsttech.ai/
- Guided architecture, implementation, testing, and interview practice within the FinTracker project.
- `docs/FINTRACKER_ENGINEERING_STUDY_NOTEBOOK.md` as the record of concepts actually understood and applied.

The resources support the roadmap; they do not override it. A course lesson being watched does not mark a project milestone complete. Add a concept to the study notebook as completed only after the learner can explain it, apply it in FinTracker or a deliberate experiment, test it, and defend the trade-offs. Keep future topics as headings until they are studied and implemented.

# 13. Mandatory Learning Methodology

Every feature follows this sequence:

1. **Understand:** Learn the concept and why production systems use it.
2. **Design:** Make architecture decisions and document trade-offs.
3. **Implement:** Build working code and understand its components.
4. **Test:** Verify expected behavior and edge cases.
5. **Break:** Simulate failures, concurrency, network problems, invalid inputs, and dependency outages.
6. **Defend:** Explain the implementation and alternatives as if answering a senior engineering interview question.

Copying code without understanding it does not count as completing a milestone.

The learner must be able to modify the implementation, debug it, test it, and defend the design.

# 14. Definition of Done

A feature is not complete merely because the endpoint returns HTTP 200.

Each milestone must have:

- Working implementation.
- Documented architecture.
- Database design where applicable.
- Automated tests.
- Security and authorization validation.
- Failure handling.
- Performance considerations.
- API documentation.
- Architectural decision records where meaningful.
- A practical explanation of trade-offs.
- Relevant interview questions and answers.

# 15. Architectural Guardrails

- Start with a modular monolith for the Java core backend.
- Introduce separate services when a genuine boundary or learning objective justifies them.
- Keep Neon PostgreSQL authoritative for production financial data.
- Keep Java authoritative for financial business rules, calculations, identity, authorization, and data access.
- Treat Python as a model-facing service with no direct unrestricted financial database access.
- Validate every model response before it influences application behavior.
- Require explicit user approval and Java-side validation for any future financial mutation.
- Keep AI calculations separate from authoritative financial computations.
- Do not expose API keys in the frontend.
- Never trust client-supplied user IDs for authorization.
- Never silently alter historical financial data.
- Avoid unnecessary microservices.
- Do not introduce infrastructure without understanding its operational cost.
- Preserve frontend compatibility.
- Use measured performance evidence when making scaling decisions.
- Preserve migration backups and reconciliation evidence; do not rerun one-time imports casually.

# 16. Final Deliverables

The completed project should include:

1. Working Next.js frontend.
2. Java Spring Boot core backend.
3. Python FastAPI AI service.
4. PostgreSQL database.
5. Secure authentication and Google OAuth.
6. Complete financial domain APIs.
7. Verified data migration.
8. Automated test suites.
9. Redis caching implementation.
10. Kafka and RabbitMQ practical implementations and comparisons.
11. NGINX and load-balancing configuration.
12. Resilience and failure-testing demonstrations.
13. Database performance and scaling experiments.
14. AI assistant with evaluation.
15. RAG implementation.
16. AI model experimentation and fine-tuning exercises.
17. Docker-based local development.
18. CI/CD pipeline.
19. Deployed application.
20. Architecture diagrams and ADRs.
21. API and database documentation.
22. System design case studies.
23. Interview preparation notes and implementation explanations.

# 17. Success Criteria

The project is successful when the developer can independently:

- Design and implement a secure Spring Boot backend.
- Build and integrate a Python AI service.
- Design and optimize PostgreSQL schemas.
- Explain transaction isolation and concurrency.
- Design event-driven workflows.
- Explain Kafka and RabbitMQ trade-offs.
- Implement caching and cache invalidation.
- Design reliable distributed communication.
- Implement retries, timeouts, circuit breakers, and idempotency.
- Explain CAP theorem and consistency models.
- Design scalable services and databases.
- Troubleshoot production-style failures.
- Implement and evaluate RAG and LLM applications.
- Defend architectural choices during senior-level interviews.

**Final project principle:** FinTracker is both a real application and a structured engineering laboratory. Product quality and engineering depth must advance together.

# 18. Current Project Status and Roadmap Rules

- Phases 0–6 are treated as completed based on the current project state and prior verification.
- Phase 7 is the next planned engineering phase and has not yet started as a completed standalone Python AI service.
- The existing Java Gemini integration remains the current compatibility path until the new Python service is verified; it is not evidence that Phase 7 is complete.
- PRD.md defines product requirements and phase scope. The engineering study notebook records learning concepts and explanations. They should complement, not duplicate, each other.
- Styling-only polish and optional product enhancements should not silently block the engineering roadmap; critical correctness, security, data integrity, and reliability issues take priority.
- No phase is complete solely because code was generated or a lesson was watched. Completion requires agreed acceptance criteria and verification evidence.


---

# 19. Mid-Level Role Calibration and Adaptive Learning

## 19.1 Target role

The primary near-term target is **Mid-Level Software Engineer** with approximately 1–3 years of professional software development experience. Position the project toward Java Backend Software Engineer, Backend Software Engineer, Full Stack Software Engineer (Java + React/Next.js), Java Full Stack Developer, and selectively Applied AI / GenAI Software Engineer roles where backend engineering is central.

Applied AI is a differentiator, not a reason to neglect core software engineering. Do not position the learner as a Senior/Staff engineer or pure ML researcher based only on this curriculum.

## 19.2 Core competency expectations

Prioritize evidence that the learner can independently implement and maintain features across API, service, persistence, and frontend boundaries; design REST contracts, validation, error handling, and backward-compatible changes; reason about SQL, relational models, indexes, transactions, isolation, locking, and concurrency; apply authentication, authorization, and tenant isolation; write and debug unit, integration, API, contract, and E2E tests; diagnose defects and prevent regressions; explain design choices and operational risks; use Git, pull requests, CI, code review, and documentation; and communicate technical decisions clearly.

## 19.3 Coding interview preparation

DSA and practical coding are required alongside project implementation. Use Java as the primary interview language. Cover arrays/strings, hash maps/sets, two pointers, sliding windows, stacks/queues, linked lists, binary search, sorting, trees, graphs, heaps, recursion/backtracking, intervals/greedy algorithms, and dynamic programming fundamentals.

For each exercise, explain the baseline approach, optimize it, state time/space complexity, implement readable code, test edge cases, and explain the reasoning aloud. Measure pattern understanding and independent problem-solving—not just the number of problems solved.

## 19.4 Adaptive pace and April 2027 application target

April 2027 is the target to begin applying, not a deadline to finish all phases. The learner's demonstrated pace determines weekly scope. Reassess based on independent implementation, debugging, tests, retention, and mock-interview performance. Accelerate when concepts are understood and applied independently; slow down and add practice when they are not.

Do not defer applications until all advanced phases are complete. Begin applying to suitable roles when core readiness evidence is credible and continue learning alongside the job search. The possible May 31, 2027 contract end date is uncertain and must not be treated as confirmed.

## 19.5 Evidence-based learning status

Track each concept as Planned, Studying, Implemented, Verified, Explainable, or Needs revision. A topic reaches Explainable only when the learner can describe it without notes, modify the implementation, debug a relevant failure, test it, and defend trade-offs. Course completion, generated code, or a merged PR alone does not establish mastery.

For each milestone, retain the FinTracker example, code/PR reference, independent contribution, tests, failure/debugging notes, trade-offs, recall result, and next review action.

## 19.6 Recurring interview preparation

Maintain recurring practice in Java/Spring and backend fundamentals, SQL and database design, DSA and practical coding, backend/system design, debugging and testing, and behavioral examples covering ownership, ambiguity, mistakes, and learning.

Use spaced recall: explain immediately after implementation, revisit in the next study session, repeat roughly a week later, and later solve a new scenario using the same concept. Update the notebook only with learning evidence, not aspirational claims.

## 19.7 Advanced topics explicitly retained

These topics remain in the curriculum and must not be silently removed, but are sequenced after the core mid-level foundations:
- **Phase 11 (Advanced AI):** LangGraph; build a hands-on MCP server with typed, authenticated, permission-aware tools; hybrid lexical + vector retrieval; retrieval fusion and reranking; LLM-as-judge; and practical LLM tracing/evaluation with LangSmith or Langfuse (learn one deeply, compare the other).
- **Phase 12 (Production/Platform):** Kubernetes and Terraform through a bounded deployment lab covering orchestration, configuration/secrets, health probes, networking, scaling, rollout/rollback, infrastructure as code, and cost/operational trade-offs.
- **RAG progression:** first build and evaluate basic permission-aware RAG; then add hybrid search, fusion, reranking, and judge-based evaluation. Advanced retrieval is not a Phase 7 prerequisite.
- **MCP progression:** build a narrow server with explicit authentication, authorization, tenant isolation, schema validation, auditability, and tests. Do not expose unrestricted financial operations.
- **Platform progression:** Kubernetes and Terraform are learning outcomes, not prerequisites for starting the April job search or deploying the current application.

## 19.8 Job-readiness gates

Review evidence for: independently implementing and testing a Java/Spring feature; designing and explaining a relational schema and non-trivial SQL query; explaining transaction boundaries, integrity, and concurrency risks; demonstrating authenticated APIs and tenant isolation; debugging a failure and adding regression protection; solving common DSA patterns in Java with complexity analysis; designing a moderately complex backend system and discussing reliability/scaling trade-offs; explaining FinTracker accurately while separating implemented work from proposals; and demonstrating the Python AI service only if Phase 7 is verified. These gates guide preparation and do not guarantee hiring outcomes.

# 20. Adaptive Weekly Operating Cycle

At the end of each study week, review planned versus completed work, independent implementation, blockers and their causes, debugging lessons, tests/CI evidence, concepts recalled without notes, DSA practice, and mock-interview feedback. Use this evidence to set the next week's scope. Keep Java/Spring, SQL, testing/debugging, DSA, and system design recurring throughout the roadmap.

The roadmap defines breadth and order of learning; demonstrated understanding determines pace. Do not accelerate merely to finish a phase, and do not delay applying solely to finish advanced topics.
