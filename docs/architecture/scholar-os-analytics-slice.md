# Scholar OS Analytics Slice

- Status: `Implemented` (`ADR-010` rollout step 5 — the first workspace screen ported into the shell)
- Related ADRs: `ADR-010` (Tailwind 4 Scoped Design Foundation), `ADR-002` (Server-First Rendering), `ADR-001` (Modular Monolith)
- Related slice notes: `scholar-os-shell-slice.md` (the chrome this screen renders inside), `bangla-localization-slice.md` (the catalog + `t()` every label resolves through), `server-vs-client-components.md` (the client-island inventory this slice joins)
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [scholar-os-shell-slice.md](scholar-os-shell-slice.md)

## 1. Purpose

`scholar-os-shell-slice.md` ported the okhor-new Scholar OS chrome and gave the six workspace
screens real `/scholar-os/*` routes, but each route rendered the interim
`ScholarOsScreenPlaceholder`. `ADR-010` rollout step 5 says the screens migrate "one by one", each
replacing its placeholder.

This slice ports the **first** screen — the Analytics dashboard (okhor-new
`ScholarAnalyticsDashboardScreen`) — into `app/(staff)/scholar-os/analytics`, re-split per `ADR-002`
into a server page and a client island. The goal is **visual parity**: the class strings and the
mock figures are carried over verbatim from the prototype, so the screen renders identically to
okhor-new. What changes is the plumbing, because the prototype is a client-state SPA:

- **Copy.** The prototype's in-file literals become plain-string props resolved server-side at the
  composition root, so the message catalog never crosses the boundary (`ADR-002`).
- **Navigation.** `AppContext.navigate('explore')` becomes a `next/navigation` push onto the
  existing `/search?q=` route.
- **Toasts.** `AppContext.showToast` becomes the shell's chrome context, so the screen island raises
  the export toast without the layout threading callbacks through the server tree.

Everything in this document is `Implemented` as of the merge that carries it.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Problem is stated | The shell renders placeholders; `ADR-010` step 5 requires the screens to migrate one at a time. |
| Outcome is measurable | `/scholar-os/analytics` renders the okhor-new dashboard (KPI bento, trends chart, heatmap, cohorts, funnel, vitality) with a working range switch, CSV export toast, and topic→search jump; the gate is green. |
| Design is decided | `ADR-002` (server page + label-prop island) is `Accepted`; the visual source is the in-repo okhor-new reference. |
| Dependencies exist | The shell + chrome context (`scholar-os-shell-slice.md`), the catalog + `t()`, and the existing `/search` route. |
| Rollback is understood | The change replaces one placeholder page and is additive; reverting the branch restores the placeholder with no effect elsewhere. |

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A signed-in member opening the Analytics workspace sees the approved okhor-new
dashboard, in their own locale, with a range switch that re-figures the KPIs and the chart, an
"Export Report" that downloads a CSV and raises a shell toast, and an "Explore" jump that lands on
the archive search for the selected topic.

Acceptance criteria:

1. `/scholar-os/analytics` renders the ported dashboard inside the shell (the header copy, the four
   KPI cards, the engagement chart, the heatmap, the cohorts table, the funnel, and the vitality
   footer).
2. The default range is `30d`; switching a preset re-figures every KPI and the chart series.
3. "Export Report" downloads an `okkhor-analytics-<range>-<date>.csv` and raises the export toast
   through the shell's chrome.
4. "Explore Selected Topic in Archive" navigates to `/search?q=<topic query>`.
5. The screen's copy renders in the active locale (English default, Bangla via the locale cookie),
   resolved server-side and passed to the island as plain strings.

## 4. Scope

**In scope**

- The ported screen: `src/modules/experience/ui/scholar-os/analytics-screen.tsx` and its CSV helper
  `analytics-report.ts`.
- The chrome seam: `src/modules/experience/ui/scholar-os/scholar-os-chrome.tsx` (the shell-published
  toast affordance) and the shell's providing of it.
- The composition root change: `app/(staff)/scholar-os/analytics/page.tsx` becomes a real server
  page, and `scholar-os-copy.ts` gains the `analyticsLabels(locale)` builder.
- The `shell.scholarOs.analytics.*` copy in both catalogs (`messages/en/core.ts`,
  `messages/bn/core.ts`).
- The three new types in `scholar-os/types.ts` (`ScholarOsAnalyticsRange`,
  `ScholarOsAnalyticsTopicId`, `ScholarOsAnalyticsLabels`).
- The client-inventory documentation rows + paragraph, and this slice note.

### 4.1 Non-goals and deferred items

- **The per-screen top search is dropped.** The prototype's screen wrapped itself in
  `<ScholarOsShell … topSearchPlaceholder="Search analytics..." onTopSearchChange={…} />`; the ported
  architecture has one shell for the whole subtree, so a per-screen header search has no home. It is
  omitted rather than invented (the shell slice already records the shell-level omission).
- **The per-screen sidebar overrides are dropped.** The prototype's screen also passed
  `sidebarTitle="Scholar"`, `sidebarSubtitle="Analytics Pro"`, and `sidebarIcon="auto_stories"`; the
  ported shell derives one global sidebar identity from the composition root, so these overrides are
  not reproduced.
- **The CSV's structural headers stay English.** `SECTION` / `METRIC / PERIOD` / `PRIMARY VALUE` /
  `SECONDARY / DELTA` / `EXTRA` are an interchange format, not UI copy; every **localized** value the
  file carries (the range label, the KPI names) is already resolved by the caller. The file name is
  slugified from the range label.
- **Some figures are still mock data.** When this screen first shipped, the KPIs, series, cohorts, and
  funnel were all the prototype's constants. The follow-up
  [watch-resume-slice.md](watch-resume-slice.md) wired the figures that have a source: **watch-time,
  completion rate, active engagement, the engagement series, and the retention cohorts now read live
  from PostgreSQL watch telemetry**, with the prototype constants used only as a fallback when there
  is no telemetry. **Churn, the completion funnel, and the platform-vitality block remain reference
  benchmarks** — no event source feeds them — and the screen's disclaimer and "Live" pills say so.
- **A live light theme is still deferred**, as `scholar-os-shell-slice.md` §4.1 and
  `settings-slice.md` §4 record.

## 5. Core Entities and Domain Changes

No domain, persistence, or API change. The slice adds **UI vocabulary only**, in
`src/modules/experience/ui/scholar-os/types.ts`:

- `ScholarOsAnalyticsRange` — the range presets (`7d`, `30d`, `quarter`).
- `ScholarOsAnalyticsTopicId` — the trending-topic ids the heatmap keys its localized names by
  (`ai`, `linguistics`, `economics`).
- `ScholarOsAnalyticsLabels` — the serializable copy the composition root hands the island; its
  `trends.subtitleTemplate` and `exportedToastTemplate` carry a `{range}` placeholder the island
  fills with the active preset.

## 6. The Chrome Seam

The prototype's screen reached `AppContext.showToast` (global app state). In this app the toast
queue lives in the shell island (the shell is its only renderer — `scholar-os-shell-slice.md` §13.1),
but the Analytics island is a *sibling* of the shell in the server tree, not a descendant that can be
handed a callback as a prop without threading it through the layout.

`scholar-os-chrome.tsx` closes that gap: `ScholarOsShell` wraps its page-content slot in
`<ScholarOsChromeProvider showToast={…}>`, and a screen island calls `useScholarOsChrome()` to read
the affordance. The provider is itself inside the existing `"use client"` shell island, so no server
component gains a client boundary — `ADR-002` holds. `showToast` is a `useCallback` with a stable
identity, so the context value does not churn the screen subtree.

This keeps the seam in one place: as more screens raise shell-level chrome (toasts, and later any
shared affordance), they consume `useScholarOsChrome()` rather than adding a provider each.

## 7. API Contracts

No new endpoint. The screen is read-only chrome over prototype constants; the only side effects are
the client-side CSV download (`URL.createObjectURL` + an anchor click) and the `/search?q=` push — no
network call to the app.

## 8. Authorization Model

Unchanged from the shell slice: the `/scholar-os/:path*` edge gate in `middleware.ts` and the
server gate in `app/(staff)/scholar-os/layout.tsx` (which redirects an anonymous visitor to
`/auth?next=%2Fscholar-os`). The Analytics page inherits both — it renders inside the layout, so it is
never reached without a viewer.

## 9. Module Placement and Dependencies

- **The screen** lives in `src/modules/experience/ui/scholar-os/**` — a `ui` slice of the existing
  `experience` module, respecting `ADR-001`.
- **The composition root** stays in `app/(staff)/scholar-os/**`: the page resolves the locale and
  builds `ScholarOsAnalyticsLabels` via `analyticsLabels(locale)` in `scholar-os-copy.ts`, then hands
  the island plain strings (`ADR-002`).
- The island imports nothing server-only — no `node:*`, no repository, no catalog. `analytics-report.ts`
  has no React dependency and uses only browser APIs (`Blob`, `URL`, `document`).

## 10. Persistence and Migration

None. No table, no column, and no migration.

## 11. What This Does Not Trigger

- No new module, table, endpoint, or background job.
- No change to the shell, to the other five screen placeholders, or to any legacy route.
- No change to the i18n mechanism or to any data-fetching contract.

## 12. Testing Plan (`§7.3`)

A new integration test, `tests/integration/scholar-os-analytics.test.tsx`, renders the real page
inside the real shell (the way the route group composes it) and covers:

1. the screen renders its copy with the default `30d` preset;
2. choosing another preset swaps the figures (`Last 7 Days` shows the 7d KPIs);
3. "Export Report" builds the CSV (`URL.createObjectURL` is called) and raises the export toast
   through the shell chrome — which also proves the chrome provider is wired;
4. "Explore Selected Topic in Archive" pushes `/search?q=Quantum`.

The full gate (the Definition of Done):

- `npm run typecheck` — exit 0.
- `npm run lint` — 0 errors (the pre-existing migration `camelcase` warnings are unchanged).
- `npm test` — all files pass, including the 4 new Analytics tests.
- `npm run build` — exit 0; `/scholar-os/analytics` renders the ported screen.

## 13. Risks and Mitigations

- **The chrome context must be provided or the screen throws.** `useScholarOsChrome()` throws when it
  is used outside `ScholarOsShell`. Mitigation: the shell always provides it around the page slot, and
  the integration test renders the page through the shell, so a missing provider fails the test rather
  than shipping.
- **`URL.createObjectURL` is not implemented in jsdom.** Mitigation: the test stubs it and the anchor
  click (the download itself is not assertable in jsdom; the toast is the observable outcome).
- **Copy drift from the prototype.** The labels must stay in okhor-new's voice. Mitigation: the
  English values are taken verbatim from the prototype's screen literals.
- **i18n exhaustiveness.** `MessageKey` is derived from the English catalog and the Bangla catalog is
  a `Record<MessageKey, string>`, so a missing key on either side is a compile error. Mitigation: all
  45 new `shell.scholarOs.analytics.*` keys were added to both catalogs in the same change.

## 14. Definition of Done (`§7.3`)

- [x] Code is merged (feature branch → `development` → `main`).
- [x] Tests are updated (`tests/integration/scholar-os-analytics.test.tsx`, 4 tests; the full suite passes).
- [x] Required docs are updated (this note; the `server-vs-client-components.md` inventory; the
      architecture index).
- [x] Observability is adequate (no new runtime path; the screen is read-only chrome).
- [x] Rollout and rollback are understood (replaces one placeholder page; revert restores it).
- [x] No critical open review concerns remain.

## 15. Recommended Implementation Order

1. Add the three Analytics types to `scholar-os/types.ts` and the 45 `shell.scholarOs.analytics.*` keys
   to both catalogs (the English catalog derives `MessageKey`).
2. Add the chrome seam (`scholar-os-chrome.tsx`) and publish it from the shell.
3. Port the screen (`analytics-screen.tsx`) and the CSV helper (`analytics-report.ts`) with verbatim
   class strings and figures.
4. Add `analyticsLabels(locale)` to `scholar-os-copy.ts`; replace the placeholder page with the real
   server page.
5. Add the integration test.
6. Update the client-inventory doc and the architecture index.
7. Run the gate, then ship `feature → development → main`.

**Next:** port the remaining five in-shell screens one at a time — `creator-studio`, `repository`,
`revenue`, `wallet`, `permissions` — each re-split per `ADR-002` and each replacing its placeholder,
followed by the non-shell okhor-new screens (`LandingScreen` et al.).
