# FinTracker CI/CD and regression-test policy

## Lifecycle

FinTracker intentionally has two test gates. The pull-request gate is optimized for fast, deterministic feedback. The post-merge gate runs the expensive end-to-end and real-database regression suites against the exact commit that reached main.

| Layer | Pull request to main | After merge to main |
|---|---|---|
| Frontend component tests (Vitest + Testing Library) | Required | Not repeated |
| Frontend lint, TypeScript, production build | Required | Not repeated |
| Core API unit/slice tests (Maven Surefire) | Required | Re-run as part of full Maven verification |
| Frontend browser functional tests (Playwright) | Not run | Run |
| Core API PostgreSQL integration tests (Maven Failsafe + Testcontainers) | Not run | Run |
| AI service tests | Run | Run; scheduled/manual checks remain available |
| CodeQL and OSV dependency scanning | Run | Run; scheduled scans remain enabled |

## Workflow ownership

- .github/workflows/frontend-ci.yml: PR frontend quality gate and post-merge browser functional suite.
- .github/workflows/core-api-ci.yml: PR unit/slice tests and post-merge PostgreSQL integration suite.
- .github/workflows/ai-service-ci.yml: AI service regression tests.
- .github/workflows/codeql.yml: Java, JavaScript/TypeScript, and Python static security analysis.
- .github/workflows/dependency-review.yml: OSV dependency vulnerability scanning.
- .github/workflows/check-fintracker-database.yml: scheduled/manual production database readiness probe.
- .github/workflows/keep-render-alive.yml: scheduled/manual Render API health probe.

The dependency-remediation workflow was removed because it duplicated frontend checks and pushed regenerated lockfiles directly into pull-request branches. Dependency updates should be reviewed as ordinary code changes; Dependabot, frozen-lockfile installs, and OSV scanning remain the controlled path.

## Maven test separation

- Unit and lightweight Spring test classes run through Maven Surefire.
- Classes named *IntegrationTests are excluded from Surefire.
- The postgres-integration Maven profile enables Maven Failsafe for those integration classes.
- The post-merge workflow invokes ./mvnw -Ppostgres-integration clean verify, which runs the normal unit suite and then the PostgreSQL integration suite.
- Integration tests use Testcontainers and never connect to the production Neon database.

## Required pull-request status checks

Configure the following checks as required in the repository's main branch ruleset:

1. Frontend PR quality gate
2. Core API unit tests (PR)
3. AI service tests (Python 3.12)
4. CodeQL analysis jobs for Java, JavaScript/TypeScript, and Python
5. OSV dependency scan

Require the branch to be up to date before merge if that fits the team's merge cadence. Require at least one approval if this repository is operated by a team. Do not require post-merge checks as PR status checks: they intentionally run only after the commit has landed.

GitHub branch protection/ruleset settings are repository administration, not workflow YAML. The workflows can publish checks, but an administrator must enable the required-check rules in repository settings.

## Failure handling and evidence

- PR checks fail closed: a failed required job blocks merge.
- Post-merge failures are not automatically ignored or retried as if they passed. Inspect the failing step and artifacts; retry only when evidence points to transient infrastructure.
- Playwright traces/screenshots and Maven Surefire/Failsafe reports are retained as workflow artifacts for 14 days.
- Workflow concurrency cancels superseded PR runs but gives each merged commit its own post-merge run.
- CI uses least-privilege contents: read permissions, isolated databases, test credentials, and bounded job timeouts.

## Extending coverage

Every new frontend workflow should add:
1. Component tests for validation, loading, success, empty, and error states.
2. A Playwright customer journey for critical user-visible behavior.
3. A coverage entry in the workflow coverage matrix.

Every new backend workflow should add:
1. Unit tests for business rules and edge cases.
2. PostgreSQL integration tests for repository queries, transactions, constraints, and migrations.
3. Authorization tests proving one user's data cannot be accessed or changed by another user.

Never delete a test solely to make a change pass. Replace obsolete assertions with coverage for the new intended behavior.
