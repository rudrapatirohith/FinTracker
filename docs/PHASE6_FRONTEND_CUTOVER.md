# Phase 6 — Frontend cutover

## Runtime configuration

Frontend:

- `CORE_API_URL`: server-only absolute origin of the Spring Boot API used by the Next.js same-origin rewrite (for local development, `http://localhost:8080`).
- `NEXT_PUBLIC_CORE_API_URL`: public Spring Boot origin used to start the top-level Google OAuth redirect and as a backwards-compatible fallback for the Next.js rewrite if `CORE_API_URL` is not configured. Browser API fetches use relative `/api/**` URLs.

Backend:

- `FRONTEND_ORIGIN`: exact frontend origin allowed by the API CORS policy (for local development, `http://localhost:3000`).
- `FINTRACKER_AI_GEMINI_API_KEY`: optional server-only Gemini credential. Do not use a `NEXT_PUBLIC_*` variable for this secret. If it is not configured, the assistant endpoint returns HTTP 503 and the frontend displays the backend message.
- `fintracker.ai.connect-timeout` and `fintracker.ai.read-timeout`: outbound Gemini connection/read timeouts (defaults: 3 seconds and 20 seconds). Timeout failures return HTTP 504; other transport failures return HTTP 502.
- Keep refresh-cookie settings appropriate for the deployment. Production must use HTTPS and `REFRESH_COOKIE_SECURE=true`.

## Production environment configuration

Set the following in the hosting provider's secret/environment-variable manager; do not commit production values:

Frontend deployment:
- `CORE_API_URL`: server-only public HTTPS origin of the deployed Spring Boot API. The Next.js `/api/**` rewrite forwards browser requests to this origin and relays `Set-Cookie` headers.
- `NEXT_PUBLIC_CORE_API_URL`: same public HTTPS API origin, used for the browser's top-level navigation to `/oauth2/authorization/google`. It is not used for API fetches.

The browser must call only the frontend's `/api/**` routes. Do not change API clients back to direct Render URLs: doing so would reintroduce cross-site refresh-cookie restrictions.

Backend deployment:
- `SPRING_PROFILES_ACTIVE=prod`: enables secure refresh-cookie settings from `application-prod.properties`.
- `SPRING_DATASOURCE_URL`: JDBC URL for the managed PostgreSQL database (use the provider's SSL-required connection string, for example `jdbc:postgresql://HOST:5432/DATABASE?sslmode=require`). This overrides the local Docker URL in `application.properties`.
- `SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD`: database credentials.
- `JWT_SECRET`: a high-entropy secret suitable for the configured HMAC signing algorithm; keep it stable across restarts and rotate it deliberately.
- `FRONTEND_ORIGIN`: exact deployed frontend origin, with no wildcard.
- `FRONTEND_OAUTH_CALLBACK_URL`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`: configure the Google OAuth application and ensure its authorized redirect URI points to the backend's `/login/oauth2/code/google` callback.
- `REFRESH_COOKIE_SECURE=true`: production cookies are HTTPS-only. The `prod` profile uses `SameSite=Lax` because the frontend API proxy makes refresh cookies first-party.
- SMTP variables listed below are required before enabling password recovery.
- `FINTRACKER_AI_GEMINI_API_KEY` is optional and must remain server-side.

Before opening production traffic, verify the deployed OAuth redirect/callback URLs, CORS origin, database SSL connection, migration permissions, SMTP delivery, and refresh-cookie behavior in the actual HTTPS browser environment. Run a backup and restore rehearsal for the managed database. Do not use the local `localhost:5433` datasource setting in a hosted deployment.

## Authentication and API contract

- The frontend keeps the short-lived access JWT in AuthProvider memory only.
- The refresh token remains in the backend-managed HttpOnly cookie. The Next.js same-origin rewrite relays this cookie to the frontend site, so browsers do not need third-party cookies.
- Google OAuth returns a one-minute, hashed, single-use handoff code. The frontend exchanges it through `/api/**`; that transaction creates the persistent refresh session and returns its cookie through the frontend origin. The code is atomically consumed and cannot be replayed.
- The shared API client attaches bearer authentication and obtains a CSRF token for mutations.
- On an expired access token, concurrent requests share one refresh operation; the refreshed token is validated against `/api/v1/auth/me`, then the original request is retried once.
- Financial record ownership is always resolved from the authenticated JWT. The browser must not send a trusted owner/user ID.
- Spring Data collections that require complete local filtering, summary calculations, or exports are retrieved through `apiGetAllPages`. It requests pages sequentially (100 records by default), adds a stable ID tie-breaker to the requested sort, validates each page's metadata and consistent total count, and fails visibly above 1,000 pages rather than silently truncating results. This is appropriate for current personal-finance collection sizes; very large datasets should move to server-side filters, cursor pagination, and server-side aggregates.

## Financial screens

The dashboard, income, expenses, monthly expenses, loans, loan payments, transfers, scheduled payments, analytics, history, and reports now use Spring Boot endpoints.

Loan payments remain nested under a loan. The backend service owns the transaction that records a payment and adjusts the parent loan balance; the frontend must not issue a second balance update.

The standalone expenses screen is backed by the existing `monthly_expenses` resource because the Phase 5 migration did not include a separate legacy `expenses` table. Both expense views therefore operate on the same canonical records.

## AI assistant

The browser no longer calls Gemini directly or receives a provider key. It calls the authenticated `POST /api/v1/ai/chat` endpoint. The backend builds the financial context from owner-scoped reporting queries and calls Gemini using the server-only `FINTRACKER_AI_GEMINI_API_KEY`. The outbound HTTP client has explicit 3-second connection and 20-second response timeouts; timeout and provider HTTP failures are mapped to controlled gateway responses without logging the API-key-bearing URL.

## Password recovery after the migration

Supabase password hashes and active sessions were not migrated. Google-authenticated users can continue through Google OAuth. Email/password users can set a new password through the one-time recovery flow. The backend stores only a SHA-256 token digest, expires links after 30 minutes, invalidates previous links, and revokes all active refresh sessions after a successful reset. The reset endpoints return the same accepted response for unknown email addresses to reduce account enumeration.

Configure SMTP before enabling this flow in a deployment: `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`, `MAIL_SMTP_AUTH`, `MAIL_SMTP_STARTTLS`, and `FRONTEND_PASSWORD_RESET_URL`. Without SMTP configuration the API returns HTTP 503 and does not claim an email was sent.

## Verification

Collection retrieval note: list/history/report screens currently materialize the full matching collection in browser memory because their existing UX performs local filtering and aggregation. The shared helper removes the previous 100/1,000-row truncation and detects pagination metadata/count changes while fetching. Offset pagination is not a database snapshot: simultaneous writes can still shift rows between requests, so the UI should ask the user to refresh if page metadata changes. It is not a substitute for server-side pagination at very large scale. Before scaling beyond the helper's documented ceiling, add date/category filters and cursor-based pagination to the API and UI.

CI runs:

- Core API: Java 21, PostgreSQL-backed Maven verification.
- Frontend: `npm ci`, ESLint, TypeScript, and Next.js production build.

A passing CI build does not replace local browser/API verification against the user's PostgreSQL database. Confirm CRUD, cross-user isolation, refresh rotation, CSRF, and empty/loading/error states before production cutover.
