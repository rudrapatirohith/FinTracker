# FinTracker frontend verification

FinTracker uses Node.js 22.13+ and pnpm 12.25.1. The committed pnpm-lock.yaml is the authoritative frontend dependency lockfile.

Install exactly the committed dependency graph:

```bash
pnpm install --frozen-lockfile
```

## Pull-request checks (fast feedback)

Run these checks before requesting review:

```bash
pnpm run lint
pnpm test
pnpm exec tsc --noEmit
pnpm run build
```

- Vitest and React Testing Library currently cover the shared Button, Card, and Input primitives. Add page/workflow component tests as recorded in the workflow coverage matrix; do not assume every financial page is already covered.
- ESLint, TypeScript, and the production build catch code-quality, type, and bundling regressions.
- These checks run on every pull request targeting main.
- Browser functional tests are deliberately not part of the PR gate; this keeps PR feedback focused and avoids running the same expensive browser journeys twice.

## Post-merge checks (customer journeys)

Run the browser suite locally when changing a user workflow:

```bash
pnpm exec playwright install chromium
pnpm e2e --workers=1
```

After a change is merged into main, GitHub Actions provisions an isolated PostgreSQL 16 service, starts the Spring Core API, starts the frontend through Playwright's web server, and runs the complete browser suite. This includes API-stubbed UI behavior tests and the @full-stack customer journey.

The full-stack journey exercises registration, sign-in, dashboard access, income create/update/delete, loan creation, payment validation, payment create/update/delete, and loan-balance reconciliation. Test data is generated per run and is isolated from production.

## Safety rules

- Never point destructive or test-account E2E runs at production Neon or the production API.
- CI uses disposable PostgreSQL, test-only OAuth configuration, and a newly generated JWT signing secret.
- Browser traces, screenshots, and API startup logs are uploaded when the post-merge job finishes, so failures can be diagnosed.
