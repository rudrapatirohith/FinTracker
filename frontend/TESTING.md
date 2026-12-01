# Frontend verification

FinTracker uses **Node.js 22.13+** and **pnpm 12.25.1**. The committed `pnpm-lock.yaml` is the single authoritative frontend dependency lockfile.

Install dependencies from the lockfile:

```bash
pnpm install --frozen-lockfile
```

Run the local checks:

```bash
pnpm run lint
pnpm test
pnpm exec playwright install chromium
pnpm e2e --grep-invert @full-stack
pnpm exec tsc --noEmit
pnpm run build
```

- Vitest and React Testing Library cover reusable UI component behavior.
- The default Playwright browser tests stub the API and verify authentication validation/error presentation.
- The `@full-stack` Playwright test performs real registration, login, and dashboard reads against the Spring Core API and an isolated PostgreSQL database. The GitHub Actions `full-stack-e2e` job provisions those services automatically.
- Never point destructive or test-account E2E runs at the production Neon database or production API.
