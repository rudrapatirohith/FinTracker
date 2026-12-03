# FinTracker CI/CD and regression-test policy

## Lifecycle

FinTracker uses a layered gate. Fast component/unit feedback and the critical real-database/browser regression suites run on every pull request. The same deep suites run again after merge to verify the exact main-branch commit.

**Post-merge-only tests are not a merge safety gate.** Critical financial and identity behavior must be tested before it reaches main.

| Layer | Pull request to main | After merge to main |
|---|---|---|
| Frontend component/API tests (Vitest + Testing Library) | Required | Not repeated |
| Frontend lint, TypeScript, production build | Required | Not repeated |
| Core API unit/slice tests (Maven Surefire) | Required | Re-run as part of integration verification |
| Frontend browser functional tests (Playwright + real Core API + disposable PostgreSQL) | Required | Run again |
| Core API PostgreSQL integration tests (Maven Failsafe + Testcontainers) | Required | Run again |
| AI service tests | Run | Run; scheduled/manual checks remain available |
| CodeQL and OSV dependency scanning | Run | Run; scheduled scans remain enabled |

## Workflow ownership

- .github/workflows/frontend-ci.yml: PR frontend quality gate plus full-stack browser E2E on PRs and main.
- .github/workflows/core-api-ci.yml: PR unit/slice tests plus PostgreSQL integration suite on PRs and main.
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
- The PR and post-merge workflows invoke ./mvnw -Ppostgres-integration clean verify. This runs the normal unit suite and then the PostgreSQL integration suite.
- Integration tests use Testcontainers and never connect to the production Neon database.

## Required pull-request status checks

Configure the following checks as required in the repository's main branch ruleset:

1. Frontend PR quality gate
2. Frontend functional E2E (PR + post-merge)
3. Core API unit tests (PR)
4. Core API PostgreSQL integration tests (PR + post-merge)
5. AI service tests (Python 3.12)
6. CodeQL analysis jobs for Java, JavaScript/TypeScript, and Python
7. OSV dependency scan

Require the branch to be up to date before merge if that fits the team's merge cadence. Require at least one approval if this repository is operated by a team.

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
