# Frontend Audit & Code Review — Design

- **Date:** 2026-12-12
- **Status:** Approved (design), pending implementation plan
- **Scope:** All frontend surfaces of the okkhor app
- **Environment:** Local dev (`http://localhost:3000`) + local Supabase stack
- **Outcome:** Findings report + TestFarm cases. **No code changes** in this workstream.

## 1. Problem

Backend, edge/CDN and security surfaces have each been audited
([backend audit](../../archive/reports/2026-12-12-backend-audit.md),
[UI audit F1–F6](../../archive/reports/2026-12-12-ui-audit.md)). The frontend layer —
page structure, component quality, accessibility, performance and bilingual consistency —
has never been audited as a whole. Earlier external QA runs returned a 0% pass rate driven by
landing-page localization and accessibility failures, which is an unverified signal that needs a
first-party, evidence-backed answer.

This workstream produces that answer: a severity-ranked findings ledger with runtime evidence and
`file:line` references, plus replayable TestFarm cases. Remediation is explicitly out of scope and
gets its own plan.

## 2. Scope

### In scope — all frontend surfaces

- **Consumer** — `app/(site)/[locale]/*` (~35 route files): `page` (root), `home`, `archive` and
  `archive/[id]` / `archive/tag/[tag]` / `archive/discipline/[discipline]`, `content` / `content/[id]`,
  `episodes` / `episodes/[id]`, `learning` / `learning/[level]`, `scholars`, `topics`, `topics/community`,
  `community` / `community/[id]` / `community/new`, `sessions` / `sessions/[id]`, `search`, `library`,
  `inbox`, `account/*` (devices, notifications, plan, preferences, profile, security), `feedback`,
  `scholar-verify`, `u/[id]`, `tags/[tag]`, `categories/[category]`, `error`, `not-found`, `template`.
  Both locales: `en`, `bn`.
- **Staff** — `app/(staff)/*` (~50 route files): `auth/*` (sign-in, `verify`, `step-up`, `admin`,
  `bounce`), `admin-console/*` (~20 screens), `admin/*` (~18 redirect shims), `scholar-os/*` (7),
  `studio/*` (4), plus `loading`, `error`, `not-found`.
- **UI layer** — `src/modules/*/ui/**`: `experience/ui/consumer` (and `consumer/account`,
  `consumer/community`, `consumer/learning`, `consumer/library`, `consumer/search`, `consumer/sessions`),
  `experience/ui/admin-console`, `experience/ui/scholar-os`, and the `ui/` directories of `identity`,
  `community`, `content`, `media`, `membership`, `payments`, `payouts`, `notifications`, `settings`,
  `verification`, `feedback`, `library`, `communications`, `curriculum`, `video`.
- **Styling & metadata** — `app/theme.css`, `app/globals.css`, `postcss.config.mjs`,
  `src/shared/site-metadata.ts`.

### Out of scope

`app/api/**` route handlers, `src/modules/*/infrastructure`, `src/modules/gateway/**` edge filters,
`workers/*`, database/RLS, and all remediation work.

## 3. Method

Two passes. Every finding must reproduce twice before it is recorded.

### 3.1 Static pass (code review)

Read the in-scope source against criteria grounded in current framework documentation pulled via
**Context7** — libraries: `next`, `react`, `tailwindcss`, `playwright`, `axe-core`. This keeps the
review aligned with Next.js 15.5 App Router, React 19 and Tailwind v4 behaviour instead of
remembered conventions.

Produces `CODE`, `A11Y` and `DESIGN`/`I18N` findings with `file:line` references.

### 3.2 Live pass (runtime evidence)

Run against `http://localhost:3000` backed by the local Supabase stack with seeded data.

| Layer | Tool | Captures |
|---|---|---|
| a11y tree, console, network | Chrome DevTools MCP | semantics, ARIA, console errors, hydration mismatches, failed requests |
| Core Web Vitals + performance | Chrome DevTools MCP (Lighthouse) | LCP/INP/CLS, bundle weight, render-blocking resources |
| accessibility breadth | axe-core sweep | automated WCAG 2.2 AA violations across routes |
| flow replay | Playwright (`tests/e2e`) | reproducible interaction evidence; source attaches to TestFarm cases |

The automated layers supply breadth; the review supplies judgement on what automation cannot
assess — design/i18n consistency and React 19 code-quality patterns.

## 4. Dimensions & criteria

| Dimension | Tag | Criteria |
|---|---|---|
| Accessibility | `A11Y` | WCAG 2.2 AA — landmarks/semantics, keyboard reachability and focus order, ARIA correctness, colour contrast, form labelling, `prefers-reduced-motion` |
| Performance | `PERF` | LCP/INP/CLS budgets, server vs client component boundaries, bundle weight, image and font loading, Suspense/streaming, cache behaviour |
| Code quality | `CODE` | React 19 patterns, hook rules, state/effect correctness, `error`/`loading`/`not-found` boundaries, server/client misuse, TypeScript strictness |
| Design & i18n | `DESIGN`, `I18N` | design tokens, spacing/typography scale, `en`/`bn` copy parity, dark mode, stretched-link/card pattern, cross-module consistency |

## 5. Findings model

One ledger; each entry carries:

```
id · category · severity · surface · evidence · file:line · impact · suggested fix (described, not applied)
```

- **Categories:** `A11Y`, `PERF`, `CODE`, `DESIGN`, `I18N`
- **Severity:** `P0` blocker (broken/blocking) · `P1` high · `P2` medium · `P3` low/polish
- **Evidence:** screenshot, console log, Lighthouse JSON, axe result, or Playwright trace
- **Cross-check:** findings are compared against the passing 12-spec Playwright suite so working
  behaviour is not re-reported

## 6. TestFarm integration

TestFarm is the QA orchestration and reporting layer (project `okkhor`, folder "Phase One Launch",
cases O-1…O-12). The audited **public** flows are registered as TestFarm cases with their Playwright
source attached, and a fresh run records the results — so this audit's evidence lives alongside the
rest of the project's QA evidence and is replayable.

The public flows in scope for the new case set are exactly the anonymous-reachable ones already
present in O-1…O-12: landing page, catalogue/archive browsing, free-episode playback, the locked/gated
episode state, the save-to-library gate, search, and locale/404 handling. Member-only flows
(O-6, O-8, O-9, O-10) remain covered by the existing ephemeral-device suite and are out of the new
case set.

## 7. Deliverables

1. **Findings report** — `docs/archive/reports/2026-12-12-frontend-audit.md`, with an evidence appendix.
2. **TestFarm run** — cases for the audited public flows, results recorded.
3. **No code changes.**

## 8. Quality bar

- Every finding reproduces twice and carries at least one piece of runtime or code evidence.
- `npm run typecheck` and `npm run lint` stay green (nothing in this workstream touches source).
- The report cites exact paths and line ranges so each finding is directly actionable.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Live pass visibility bounded by seeded local data | Seed gaps are recorded as coverage limits, not findings |
| Automated a11y/perf tools produce noisy false positives | Every automated hit is manually confirmed before it enters the ledger |
| Overlap with the existing F1–F6 UI audit | F1–F6 are treated as already-fixed; only regressions or new issues are recorded |
