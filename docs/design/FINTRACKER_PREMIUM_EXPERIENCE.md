# FinTracker — Premium Product Experience Art Direction

Status: implementation blueprint for the complete frontend redesign.

## Product intent

FinTracker should feel like a carefully engineered financial product, not a dashboard template and not a marketing-site mockup. The target is Apple-level restraint and clarity combined with the motion craft and spatial experimentation in the references supplied by the product owner.

The app must remain excellent when the user is doing real work: reviewing dense records, editing a loan, exporting a report, navigating between sections, and handling errors. The overview can be cinematic; data workflows must remain fast, calm, and legible.

## Reference study

These are references for distinct disciplines, not visual templates to copy:

- **Apple.com** — editorial hierarchy, generous whitespace, deliberate product storytelling, high-quality visual assets, crisp typography, restrained motion, content-first surfaces.
- **Godly.design** — art direction and distinctive web composition.
- **Navbar.gallery** — navigation patterns, especially compact and responsive sidebars.
- **Deck.gallery** — composition, pacing, and spatial grouping.
- **ReactBits** — custom interactive visual primitives, shader craft, and tactile 3D patterns.
- **Aceternity UI / Magic UI** — selected effects and component interaction patterns, only when adapted to the product.
- **Animate UI / Transitions.dev** — continuity, state transitions, spring/tween discipline, and reduced-motion-aware interaction.
- **Kokonut UI / UI Layouts / Skiper UI** — component composition, layout craft, and useful responsive interaction patterns.
- **Scrolltide** — scroll sequencing and custom 3D scene inspiration without scroll hijacking.
- **Animos.app** — motion timing and presentation craft.

Reference principle: extract the design decision and interaction quality, not the aesthetic surface. Do not paste a collection of unrelated showcase effects into one product.

## Visual identity: precision, warmth, and dimensionality

### Palette

Light theme is porcelain and graphite:
- Canvas: warm near-white, not pure white.
- Main text: deep graphite.
- Supporting text: neutral stone.
- Structural surfaces: paper white with subtle warm-gray boundaries.
- Accent: one precise cobalt blue for primary actions and selection.
- Financial semantics: restrained emerald for positive/inflow, vermilion for outflow/negative, amber only for warnings.

Dark theme is a true designed counterpart:
- Canvas: deep ink, not flat black.
- Surfaces: graphite layers separated by fine neutral borders.
- Text: warm white.
- Accent: cool blue, with the same financial semantic colors.
- No glowing neon outlines or generic purple/teal gradients.

Color is used to encode meaning. Avoid rainbow charts, decorative gradients, and unrelated accent colors.

### Typography and layout

- Use a contemporary product sans with excellent numeral rendering; use tabular numerals for all monetary values.
- Page titles are editorial and confident, not oversized everywhere.
- Large type belongs to the overview focal statement and key balance only.
- Dense workflows use a compact, readable type scale and consistent row rhythm.
- Establish a disciplined spacing grid and clear alignment; use whitespace to create hierarchy, not to leave large empty dead zones.
- Prefer asymmetrical compositions where they improve information relationships. Avoid a wall of identical rounded cards.

### Material and depth

- Structural shell: quiet, anchored, and tactile.
- Primary content: mostly opaque and calm.
- Floating surfaces (menus, drawers, dialogs): subtle translucency, edge definition, and origin-aware transitions.
- Depth is created through real hierarchy, lighting, layered geometry, and carefully chosen shadows—not a generic glass card on every block.
- No decorative 3D orb, spinning coin, floating dashboard icon, or arbitrary particle cloud.

## Signature overview: a real financial instrument, not a decorative icon

The overview should have one custom interactive 3D visualization whose geometry represents the user's actual financial picture. The preferred concept is a **capital-flow instrument**: a sculptural arrangement of machined planes and translucent channels. Inflow and outflow are distinct paths; their relative height/length/volume is driven by real API values. The scene is a data visualization, not a mascot.

Requirements:
- The object has a coherent physical material language (brushed metal, satin ceramic, optical glass used sparingly).
- Lighting is directional and restrained; surfaces catch highlights as the object moves.
- Pointer drag/tilt is subtle and optional; the object never spins continuously for decoration.
- Scene motion responds to a meaningful change in the selected period or actual data, not an endless loop.
- A static, accessible 2D equivalent communicates the same data when WebGL is unavailable or reduced motion is enabled.
- Financial values and labels remain normal DOM text, selectable and accessible; never bake text into the canvas.
- No financial figure may be fabricated to make the scene look fuller.

The dashboard composition pairs the scene with a clear editorial headline, one primary financial takeaway, period context, and a small set of useful secondary indicators. Quick actions and recent activity remain discoverable and functional.

## Application shell and navigation

Preserve and improve every current shell behavior:
- Desktop sidebar collapse/expand to icon rail.
- Persisted sidebar preference across navigation and reload.
- Mobile slide-in drawer with backdrop, close behavior, and focus management.
- Current route indication and tooltips when collapsed.
- Navigation groups and all existing destinations.
- Keyboard shortcut for sidebar toggle.
- Account menu, avatar, sign-out request, and loading/error handling.
- Light / dark / system theme selection and persistence.
- AI assistant launcher and its existing authenticated workflow.
- Existing route protection and Spring Boot AuthProvider behavior.

The shell gets a slim utility header with page context and contextual actions. It must not replace the sidebar with a new navigation model or hide existing destinations.

## Page system

Every current route remains present and functional. Each page receives a tailored composition within the same product language:

- **Overview:** flagship financial instrument, actual headline metrics, trend story, quick actions, recent records.
- **Income:** source mix and actual totals above a high-density, easy-to-scan ledger; preserve add/edit/delete and exchange-rate context.
- **Expenses:** month navigation, actual spending and category context, filters, complete record management; never invent a budget.
- **Loans:** debt overview grouped by currency, payoff progress only when derivable from stored data, clear loan detail and payment actions.
- **Payments:** upcoming/scheduled payment timeline and status, with existing create/edit/delete behavior.
- **Transfers:** transfer flow context, currency and fee clarity, exchange-rate details, record management.
- **Activity/history:** a clear chronological ledger with filters and pagination.
- **Analytics:** meaningful chart hierarchy, period selection, category analysis, accessible summaries.
- **Reports:** report configuration and export states, preserving current behavior and clearly labelling unavailable export formats rather than pretending they work.
- **Settings/profile:** account information and settings in calm, focused forms.
- **Authentication/recovery:** focused and trustworthy forms, no distracting animation, preserve OAuth and password recovery.

Do not delete existing controls, routes, data fields, actions, validations, or workflow states as a shortcut to a cleaner screenshot.

## Motion system

Motion communicates hierarchy, cause/effect, continuity, progress, and state change.

- Navigation: fast, spring-like but controlled; no delay before route usability.
- Sidebar: width and content transition smoothly without jitter; mobile drawer uses a coherent backdrop and panel transition.
- Page entry: short, low-distance reveal; avoid animating every card separately.
- Data updates: values transition only when actual values change; preserve tabular alignment.
- 3D: pointer/drag input is bounded and settles naturally; no endless spin.
- Menus/dialogs: animate from their origin; exit slightly faster than entrance.
- Scroll: native scroll stays native. No wheel hijacking or mandatory scroll storytelling.
- Reduced motion: all nonessential movement becomes immediate or static.
- Keyboard and touch users receive the same controls and information.

## Accessibility and performance

- Preserve Radix semantics and focus management.
- Visible focus indicators, correct heading order, labels, accessible chart summaries, sufficient contrast.
- Do not require hover or pointer for any action.
- Honor prefers-reduced-motion and device capability.
- Lazy-load 3D code; provide static fallback; pause render loop when offscreen or tab-hidden.
- Keep the rest of the app usable if WebGL fails.
- Avoid large dependencies until a proof of concept demonstrates a clear quality/performance advantage.
- No animation that shifts layout or blocks form submission/navigation.

## Delivery sequence and non-regression gates

1. Re-audit all existing routes, controls, API calls, and state transitions before editing.
2. Implement tokens, typography, theme behavior, and the application shell while preserving the existing sidebar primitive and behavior.
3. Build the overview visual as a custom, data-driven 3D prototype; get the composition and geometry right before propagating style.
4. Apply shared page framing, tables, forms, dialogs, filters, feedback, loading, empty, and error states.
5. Redesign each financial route without removing or simplifying existing capabilities.
6. Finish analytics, reports, settings, authentication, and AI assistant integration.
7. Verify dark/light themes, desktop/tablet/mobile, collapsed/expanded sidebar, keyboard, touch, reduced motion, WebGL fallback, and realistic data density.
8. Run lint, TypeScript, production build, route smoke tests, and CRUD/auth regression tests before opening a PR.

Definition of done: the result feels like one intentional, premium financial product; every existing feature still works; the overview's 3D visualization explains real financial data; and the design remains beautiful and usable when all motion is turned off.


## Current implementation notes

The overview proof of concept uses a custom WebGL renderer and hand-built box/tube geometry rather than a stock orb, third-party scene, or animated icon. The monthly income, expense, and transfer values share the same calendar window; outstanding debt is explicitly presented as a current balance. A static isometric SVG is used when WebGL is unavailable or reduced motion is requested. The renderer pauses while offscreen or when the browser tab is hidden.

The app shell keeps the existing sidebar component and interaction contract. Styling and layout changes are layered around it, with saved collapse state restored from the existing cookie and the mobile drawer closed after route selection.


## November 2026 refinement pass

### Financial analysis semantics
Analytics now treats the reporting repository's metric names as domain concepts rather than treating every non-income row as an expense:

- Income: `INCOME`, `TRANSACTION_INCOME`
- Everyday spending: `MONTHLY_EXPENSE`, `TRANSACTION_EXPENSE`
- Debt service / paid bills: `LOAN_PAYMENT`, `SCHEDULED_PAYMENT`
- Transfers: `TRANSFER`
- Current loan balance snapshot: `LOAN_OUTSTANDING`

The page offers a currency selector and calculates cash flow only within one currency at a time. It does not silently add USD and INR or apply a guessed exchange rate. Current outstanding debt is displayed separately from period activity because it is a current snapshot, not historical cash flow.

The existing reporting endpoints already provide these source-level rows, date windows, counts, and currency codes under authenticated owner scoping. This iteration therefore improves the frontend's interpretation without duplicating reporting SQL or changing the database schema.

### Dashboard activity and calendar boundaries
The overview's recent-record feed is built from the canonical income, monthly expense, and international transfer APIs. It is explicitly labelled to identify those record types rather than implying that it contains every possible event. Current-month date boundaries are constructed in local calendar time to avoid UTC date shifts.

### Motion system
The dashboard WebGL scene now maps scroll progress into a damped spring model (stiffness 42, damping 13) and uses that spring position for a bounded camera tilt. The scene still pauses while offscreen or while the document is hidden. Reduced-motion users receive the static isometric fallback.

Dashboard and analytics sections use browser view timelines for scroll-linked entry reveals with a subtle spring-like settle. The page keeps native scrolling; no wheel interception or forced scroll position is used.

### Financial copilot
The assistant is now a responsive contextual workspace with route-aware starter prompts, conversation reset, copy actions, accessible focus/escape behavior, voice-input status, and clear loading/error states. It continues to call the same authenticated Spring AI endpoint and preserves the existing role/content history contract.


### Realized transfer semantics
The shared reporting CTE now includes only transfers whose status is `completed` in the `TRANSFER` metric. Pending transfers have not left the account and failed transfers did not complete, so neither is counted as realized cash outflow. The PostgreSQL repository integration test inserts completed, pending, and failed transfers and verifies that only the completed amount and record count reach the report. No schema change or new endpoint is required.


### Dashboard currency integrity
The dashboard now groups current-month income, expenses, and completed transfers by their original currency, and groups active loan balances by loan currency. A single display-currency control drives the four snapshot measures and the 3D instrument. It never adds unlike currencies or converts historical records using a fixed guessed rate. Recent activity continues to show each individual record in its own currency.


### Income-source analysis
Analytics also aggregates the existing income category/source rows into a ranked contribution view. This complements the spending mix and shows which recorded income sources contribute most in the selected currency and period; it does not invent recurring income or forecast future earnings.
