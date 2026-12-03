# FinTracker frontend verification

FinTracker uses Node.js 22.13+ and pnpm 12.25.1. The committed pnpm-lock.yaml is the authoritative frontend dependency lockfile.

Install exactly the committed dependency graph:

```bash
pnpm install --frozen-lockfile
```

## Pull-request checks

Run these checks before requesting review:

```bash
pnpm run lint
pnpm test
pnpm exec tsc --noEmit
pnpm run build
pnpm e2e --workers=1
```

- Vitest and React Testing Library cover shared UI primitives, auth/session behavior, financial workflow components, dashboard/reporting pages, settings, and API-client behavior. The coverage matrix documents remaining gaps.
- ESLint, TypeScript, and the production build catch code-quality, type, and bundling regressions.
- Playwright full-stack E2E provisions disposable PostgreSQL, starts the real Spring Core API, builds the production frontend, and exercises critical customer journeys on every PR.
- External FX and AI providers are stubbed deterministically; CI does not rely on public API uptime or paid credentials.

## Post-merge checks

After a change is merged into main, GitHub Actions runs the same browser regression suite against the exact main commit. This is an additional regression signal, not the first time critical journeys are tested.

The current main-branch full-stack journeys cover registration/sign-in, dashboard access, income, and loan/payment workflows. The separate coverage-expansion PR adds browser journeys for expenses, transfers, scheduled payments, history/reporting, profile persistence, and display-currency preference persistence; those additions are not considered verified until that PR's full-stack checks pass. Test data is generated per run and isolated from production.

## Safety rules

- Never point destructive or test-account E2E runs at production Neon or the production API.
- CI uses disposable PostgreSQL, test-only OAuth configuration, and a newly generated JWT signing secret.
- External FX, email, Google OAuth, and AI services must be mocked or replaced with deterministic test providers.
- Browser traces, screenshots, and API startup logs are uploaded when the PR/post-merge job finishes, so failures can be diagnosed.
