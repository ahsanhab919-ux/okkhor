# Scholar OS Shell Slice

- Status: `Implemented` (`ADR-010` rollout step 5 — the shell lands; screens migrate one at a time)
- Related ADRs: `ADR-010` (Tailwind 4 Scoped Design Foundation), `ADR-002` (Server-First Rendering), `ADR-001` (Modular Monolith), `ADR-009` (Phone-First Identity / NBU UX)
- Related slice notes: `settings-slice.md` (the persisted `MemberPreferences` the theme toggle writes), `notifications-slice.md` (the unread count the header badge reads), `bangla-localization-slice.md` (the catalog + `t()` every label resolves through), `server-vs-client-components.md` (the client-island inventory this slice joins)
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [bangla-localization-slice.md](bangla-localization-slice.md)

## 1. Purpose

`ADR-010` adopted Tailwind 4 as a **scoped** design foundation: the ported `--okkhor-*` token set
lives in `app/theme.css`, loaded only by `app/(site)/[locale]/layout.tsx`, and the 46 legacy routes
keep `app/globals.css` untouched. That foundation shipped with a throwaway proof route
(`app/(site)/[locale]/foundation/page.tsx`) and no real chrome.

`ADR-010` rollout step 5 is the mandate for this slice: *"Port the shell (`ScholarOsShell`
navigation equivalent) into `app/(staff)`, then port screens one by one."*

This slice ports the okhor-new workspace chrome — `ScholarOsShell`, plus its `ScholarAvatar` and
`ToastContainer` leaves — and composites it at `app/(staff)/scholar-os/**` over six real routes.
The goal is **visual parity**: every Tailwind class string is carried over verbatim from the
prototype, so the shell renders identically to okhor-new. What changes is the plumbing, because the
prototype is a client-state SPA and this app is server-first (`ADR-002`):

- **Routing.** `AppContext.navigate()` (a hash router over `#/screen-id`) becomes real
  `/scholar-os/<screen>` routes driven by `next/link`, so the nav is crawlable, shareable, and
  survives a reload.
- **Data.** `AppContext`'s member / unread / theme reads become plain props resolved server-side at
  the composition root, so no session object and no message catalog cross the boundary.
- **Toasts.** The prototype's global `showToast` becomes local state in the shell (the shell was its
  only consumer), so no new context provider is introduced.

Everything in this document is `Implemented` as of the merge that carries it.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Problem is stated | The Tailwind 4 foundation has no real chrome; `ADR-010` step 5 requires the shell port. |
| Outcome is measurable | `/scholar-os` renders the okhor-new chrome; the six screens resolve to real routes; the gate is green. |
| Design is decided | `ADR-010` (scoped foundation) + `ADR-002` (server-first re-split) are `Accepted`; the visual source is the in-repo okhor-new reference. |
| Dependencies exist | `theme.css` (tokens), `getSettingsViewer` / `getPreferences` / `countUnreadNotifications` (seams the layout reads). |
| Rollback is understood | The change is additive and scoped to `app/(staff)`; reverting the branch removes the shell with no effect on legacy routes. |

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A signed-in member opens the Scholar OS workspace and sees the approved okhor-new
chrome — sidebar, header tabs, mobile drawer, bottom bar, toasts — over the six workspace screens,
in their own locale, on real URLs.

Acceptance criteria:

1. A signed-in member navigating to `/scholar-os` reaches the shell (redirecting from the bare
   route to `/scholar-os/analytics`).
2. An anonymous visitor is redirected to `/auth?next=%2Fscholar-os` — and `/scholar-os/*` is also
   gated at the edge by `middleware.ts`.
3. Each of the six screens resolves to its own route (`/scholar-os/<screen>`), and the active
   screen is marked in the sidebar, the header tabs, and the mobile bottom bar.
4. The chrome copy renders in the active locale (English default, Bangla via the locale cookie),
   resolved server-side and passed to the island as plain strings.
5. The 46 legacy routes and their emitted CSS are unchanged; only the shell subtree loads Tailwind
   preflight.

## 4. Scope

**In scope**

- The ported chrome: `ScholarOsShell`, `ScholarAvatar`, `ScholarOsToastContainer`, and the shared
  screen/label vocabulary (`src/modules/experience/ui/scholar-os/**`).
- The composition root: `app/(staff)/scholar-os/layout.tsx` (session + preferences + unread count +
  copy) and `scholar-os-copy.ts` (the screen → key/href mapping declared once).
- Six routes plus an interim screen placeholder, and a `/scholar-os` → analytics redirect.
- The `shell.scholarOs.*` copy in both catalogs (`messages/en/core.ts`, `messages/bn/core.ts`).
- The `/scholar-os/:path*` middleware matcher entry.
- The client-inventory documentation row + paragraph, and this slice note.

### 4.1 Non-goals and deferred items

- **No screen content is ported.** Each `/scholar-os/<screen>` page renders the shared
  `ScholarOsScreenPlaceholder`, which states the screen is queued for porting. The real screens land
  one slice at a time (a later slice starts with `LandingScreen`).
- **A live light theme is still deferred.** The settings slice records light rendering as deferred
  (settings-slice.md §4). Concretely, `app/(site)/[locale]/layout.tsx` hardcodes `dark` on its wrapper and
  `theme.css` pins `html:has(.okhor-shell)` to a dark canvas, so the shell's theme toggle
  **persists** the member's choice (`PATCH /api/settings`) but the page does not visibly lighten
  yet. The shell resolves `ArchiveTheme`'s `"system"` to `"dark"` at the composition root.
- **The optional top search is dropped.** The prototype renders a header search only when the
  consuming screen supplies `topSearchPlaceholder` + `onTopSearchChange`; no ported screen does,
  so the port omits the affordance rather than invent a search that goes nowhere.
- **Notifications / Settings / Profile point at the legacy routes.** The shell links to
  `/notifications`, `/settings`, and `/profile` until those screens are ported into the shell.

## 5. Core Entities and Domain Changes

No domain, persistence, or API change. The slice adds **UI vocabulary only**, in
`src/modules/experience/ui/scholar-os/types.ts`:

- `ScholarOsScreen` — the six workspace screens (`analytics`, `creator-studio`, `repository`,
  `revenue`, `wallet`, `permissions`) and `SCHOLAR_OS_SCREENS` (the okhor-new `SIDEBAR_ITEMS`
  order, which also drives the mobile bottom bar).
- `SCHOLAR_OS_SCREEN_ICONS` — the Material Symbols ligature per screen; `SCHOLAR_OS_SIDEBAR_ICON` —
  the sidebar logo mark.
- `ScholarOsNavItem`, `ScholarOsTab`, `ScholarOsShellLabels`, `ScholarOsViewer` — the serializable
  props the composition root hands the island.

## 6. API Contracts

No new endpoint. The shell's theme toggle reuses the existing `PATCH /api/settings`
(`settings-slice.md`) with `credentials: "include"`; the write is fire-and-forget, so the toggle is
immediate and the network failure is logged rather than surfaced. The unread badge reads the
existing `countUnreadNotifications` application seam server-side (no client call).

## 7. Authorization Model

Two layers, both existing patterns:

- **Edge gate.** `middleware.ts` gains `/scholar-os/:path*`, so an unauthenticated request is
  redirected to `/auth?next=<path>` before the route renders.
- **Server gate.** `app/(staff)/scholar-os/layout.tsx` resolves the viewer via `getSettingsViewer()`
  and redirects to `/auth?next=%2Fscholar-os` when there is none. This is defence in depth and the
  source of the member scope; it is not a security boundary (§8 of
  [server-vs-client-components.md](server-vs-client-components.md)).

## 8. Module Placement and Dependencies

- **Chrome** lives in `src/modules/experience/ui/scholar-os/**` — a `ui` slice inside the existing
  `experience` module (which already owns the legacy chrome in `ui.tsx`), respecting `ADR-001`.
- **Composition root** lives in `app/(staff)/scholar-os/**` — `app/**` is the only composition root,
  so the session, preferences, unread count, and locale are resolved there and only plain values
  reach the island (`ADR-002`).
- The layout imports across module *application* seams only: `identity` (via `app/settings-session`),
  `settings` (`getPreferences`), `notifications` (`countUnreadNotifications`), and `experience`
  (`t`, `getLocale`, the chrome).
- The client island imports nothing server-only — no `node:*`, no repository, no catalog. The
  `scholar-avatar.tsx` leaf carries no `"use client"` and is a server-safe presentational component
  that compiles into the client bundle only through the shell's import.

## 9. Persistence and Migration

None. No table, no column, and no migration. The archive theme already persists on
`MemberPreferences` (`settings-slice.md`); the shell only reads it (via `getPreferences`) and writes
it back through the existing endpoint.

## 10. What This Does Not Trigger

- No new module, table, endpoint, or background job.
- No change to the 46 legacy routes, to `app/globals.css`, or to the emitted legacy CSS chunk.
- No change to the i18n mechanism, to `ADR-009`'s NBU UX baseline, or to any data-fetching contract.

## 11. Testing Plan (`§7.3`)

A new integration test, `tests/integration/scholar-os-shell.test.tsx`, covers the composition root
and the island:

1. an anonymous visitor is redirected to `/auth?next=%2Fscholar-os`;
2. a signed-in member gets the resolved chrome (the workspace body renders inside it, the sidebar
   title and the viewer's name appear, and the nav labels are present);
3. the active screen is marked (the sidebar link for the current screen carries the active class
   tokens; an inactive link does not) and the Support control raises its toast;
4. the theme toggle issues `PATCH /api/settings` with `credentials: "include"`.

The full gate (the Definition of Done):

- `npm run typecheck` — exit 0.
- `npm run lint` — 0 errors (the 23 pre-existing migration `camelcase` warnings are unchanged).
- `npm test` — 115 files, 820 tests, all passing.
- `npm run build` — exit 0; the build emits the seven new `/scholar-os*` routes alongside every
  pre-existing route, and `/foundation` (the throwaway proof route) is gone.

## 12. Risks and Mitigations

- **The dark theme is forced at two levels.** `app/(site)/[locale]/layout.tsx` sets `dark` on its wrapper and
  the shell sets it on its own root; `theme.css` pins the html canvas dark. The toggle therefore
  cannot visibly lighten the page yet. Mitigation: it is an explicit, documented deferral
  (§4.1), consistent with `settings-slice.md` §4. Enabling light rendering is a follow-up that must
  change both the wrapper and the `html:has(.okhor-shell)` rule together.
- **`system` theme ambiguity.** `ArchiveTheme` includes `"system"`, which the shell's two-state theme
  cannot express. Mitigation: it collapses to `"dark"` at the composition root, matching okhor-new's
  dark default.
- **i18n exhaustiveness.** `MessageKey` is derived from the English catalog and the Bangla catalog is
  a `Record<MessageKey, string>`, so a missing key on either side is a compile error. Mitigation: all
  39 new `shell.scholarOs.*` keys were added to both catalogs in the same change.
- **Copy drift from the prototype.** The labels must stay in okhor-new's voice. Mitigation: the
  English values are taken verbatim from the prototype's `SIDEBAR_ITEMS` / `TOP_TABS` / defaults.

## 13. Resolved Decisions and Open Questions

### 13.1 Resolved

- **Navigation model — real routes over `next/link`.** The hash-router SPA nav is replaced by
  `next/link` hrefs, reusing the app's existing public URL conventions progressively. (The
  recommended option; confirmed by proceeding.)
- **Placement — `src/modules/experience/ui/scholar-os/**`.** The chrome is a `ui` slice of the
  existing `experience` module, not code inside `app/**` (which stays the composition root only).
- **Session seam — `getSettingsViewer()`.** It returns both the `UserProfile` and the
  `SettingsActor` in one call, so the layout resolves the viewer, the preferences, and the unread
  count without a second cookie read.
- **Toasts — local state, not a context.** The shell was the prototype's only `showToast` consumer,
  so the queue lives in the shell island.
- **Avatar — hook-free and server-safe.** `ScholarAvatar` has no `"use client"` and takes a plain
  `name` / `initials` (the `UserProfile` carries no portrait).
- **The `sidebarIcon` ligature is bundled with the labels.** It is not copy, but the composition root
  supplies it alongside the resolved strings so the island receives one shape.
- **The interim screen placeholder is i18n-keyed.** `shell.scholarOs.screenPending` states the screen
  is queued, so no untranslated status text is hardcoded.

### 13.2 Open questions (flagged, not asserted)

- **When does light rendering land?** Enabling it requires removing the hardcoded `dark` from
  `app/(site)/[locale]/layout.tsx` and revisiting the `html:has(.okhor-shell)` rule in `theme.css` together.
  Deferred, as `settings-slice.md` §4 already records.
- **`design-screens/`.** A `design-screens/` directory sits untracked and is not gitignored; whether
  to commit or ignore it is undecided and unrelated to this slice.

## 14. Definition of Done (`§7.3`)

- [x] Code is merged (feature branch → `development` → `main`).
- [x] Tests are updated (`tests/integration/scholar-os-shell.test.tsx`, 4 tests; the full suite passes).
- [x] Required docs are updated (this note; the `server-vs-client-components.md` inventory; the
      architecture index).
- [x] Observability is adequate (no new runtime path beyond the existing `PATCH /api/settings`;
      the shell logs a failed theme write).
- [x] Rollout and rollback are understood (additive, scoped to `app/(staff)`; revert removes it).
- [x] No critical open review concerns remain.

## 15. Recommended Implementation Order

1. Port the chrome into `src/modules/experience/ui/scholar-os/**` with verbatim class strings.
2. Add the 39 `shell.scholarOs.*` keys to both catalogs (the English catalog derives `MessageKey`).
3. Composite the shell in `app/(staff)/scholar-os/layout.tsx`; declare the screen map once in
   `scholar-os-copy.ts`.
4. Add the six routes, the interim placeholder, and the `/scholar-os` → analytics redirect.
5. Gate `/scholar-os/:path*` in `middleware.ts`; delete the throwaway `/foundation` route.
6. Update the client-inventory doc and the architecture index.
7. Run the gate, then ship `feature → development → main`.

**Next:** port the screens one at a time, starting with `LandingScreen`, each re-split per `ADR-002`
(a server page + label-prop client islands) and each replacing its placeholder.
