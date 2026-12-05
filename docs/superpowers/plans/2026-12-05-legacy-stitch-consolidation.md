# Legacy "Stitch" Surface Consolidation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Date:** 2026-12-05
**Status:** Ready for execution (Wave **WP-L0** is fully specified; WP-L1–L6 are wave specs to be expanded into their own plans when reached)
**Branch:** `development`
**Spec:** [2026-12-05-legacy-stitch-consolidation-design.md](../specs/2026-12-05-legacy-stitch-consolidation-design.md)
**Shell:** PowerShell 5 (no `&&`, no heredocs — chain with `;`, read output with `2>&1 | Select-Object -Last N`).

**Gates (run per wave):** `npm run typecheck` · `npm run lint` · `npm test` · `npm run build`

---

## Goal

Collapse the two parallel design systems (legacy **Stitch** on `app/globals.css` vs **okhor-new** on `app/(okhor)/theme.css`) into one, by retiring the duplicate/dead legacy surfaces, unifying the shell language (nav labels + failure states), and migrating the 18 remaining member-facing routes into the `(okhor)` route group **route-by-route**, each wave independently shippable.

## Architecture (recap — see spec §5)

- The `(okhor)` group is a **layout boundary, not a URL segment**. Migration is a **`git mv`** from `app/<route>/**` to `app/(okhor)/<route>/**` — never duplicate the two (a Next.js route conflict).
- Each migrated page stays a **server component**: resolve data through the owning module's application service (unchanged), resolve copy with `t(locale, …)`, pass plain `labels` + data to a `"use client"` island under `src/modules/experience/ui/consumer/**`.
- **No backend/API/schema change.** No migrations.

## Global constraints

- **No new Stitch CSS.** `app/globals.css` is frozen; add nothing to it.
- **Do not restyle a shared legacy Stitch component** (e.g. `src/modules/community/ui/thread-list.tsx`) while any un-migrated route still imports it. Author the okhor replacement alongside under `experience/ui/consumer/**`; retire the Stitch component only when its last consumer migrates.
- **i18n per ADR-002:** key resolution happens server-side; the catalog never enters the client bundle. Add **bn + en** keys together.
- Migrated routes **keep their URLs** — no redirects for them.

## Wave roadmap

| Wave | Scope | Size | Gate |
|---|---|---|---|
| **WP-L0** | Retire the `/notifications` duplicate, delete the redirected-dead pages, correct the public nav (J2) | S | ungated |
| **WP-L1** | Migrate the community cluster (`/community`, `/community/new`, `/community/[id]`) | M | after L0 |
| **WP-L2** | Migrate `/library`, `/learning`, `/sessions`, `/sessions/[id]` | M | after L1 |
| **WP-L3** | Migrate `/content/[id]`, `/u/[id]` | M | after L2 |
| **WP-L4** | Migrate the discovery cluster (`/search`, `/topics`, `/tags/[tag]`, `/categories/[category]`) | M | after L3 |
| **WP-L5** | Migrate `/studio`, `/studio/new`, `/studio/[id]`, `/feedback`, `/scholar-verify` | M | after L4 |
| **WP-L6** | Localize the shell + root failure surfaces; extend the brand sting (J3, J4) | S | after L5 |

---

## WP-L0 — Retire duplicates, dead pages, and nav truth

**Goal:** remove the two live UIs for one job (`/notifications`), delete the legacy pages already redirected by config, and make the public nav tell the truth (one label per destination).

### Task 1 — Redirect `/notifications` to the Hub

**Files:**
- Modify: `next.config.ts` (`redirects()` block, lines 38–45)

- [ ] Add the entry so the legacy inbox 308s to the Hub:

```ts
  async redirects() {
    return [
      { source: "/settings/security", destination: "/account/security", permanent: true },
      { source: "/settings/billing", destination: "/account/plan", permanent: true },
      { source: "/settings", destination: "/account/preferences", permanent: true },
      { source: "/profile", destination: "/account/profile", permanent: true },
      { source: "/notifications", destination: "/account/notifications", permanent: true },
    ];
  },
```

**Verify:** `npm run build` succeeds; after commit+deploy, `curl -I https://qa.okkhor.io/notifications` returns a 308 to `/account/notifications`.

### Task 2 — Retire the legacy `/notifications` surface

**Files (delete):**
- `app/notifications/page.tsx`
- `app/notifications/layout.tsx`
- `app/notifications-session.ts` (the legacy viewer helper — orphaned once the page above is gone)

**Files (relocate, do NOT delete):**
- `app/notifications/notification-copy.ts` → `app/notification-copy.ts` (`git mv`). It is **shared**:
  `app/(okhor)/inbox/inbox-copy.ts` and `tests/unit/i18n.test.ts` import it, so it stays in the
  composition root (it joins `notifications` domain types with `experience` i18n — `ADR-001` forbids
  hanging it off the module).

- [ ] `git mv app/notifications/notification-copy.ts app/notification-copy.ts`; update the two
  importers (`app/(okhor)/inbox/inbox-copy.ts`, `tests/unit/i18n.test.ts`) and the doc reference in
  `docs/architecture/consumer-inbox-slice.md`.
- [ ] Delete the two route files and the orphaned `notifications-session.ts`.
- [ ] Repoint the sidebar's unread badge link ([ui.tsx L259](../../../src/modules/experience/ui.tsx#L259))
  in Task 4 (`/notifications` → `/account/notifications`).

**Verify:** `npm run typecheck` passes (no dangling import); `npm run build` succeeds.

### Task 3 — Delete the redirected-dead legacy pages

**Files (delete):**
- `app/settings/page.tsx`
- `app/settings/layout.tsx`
- `app/settings/security/page.tsx`
- `app/settings/billing/page.tsx`
- (then remove the now-empty `app/settings/**` directories)

**Note:** `/profile` has a config redirect but **no page file** — nothing to delete for it.

**Note:** `tests/integration/settings-pages.test.tsx` and `tests/integration/security-page.test.tsx`
import the page shells being deleted; **trim** them to their still-live `SettingsWorkbench` /
`SecurityWorkbench` cases (the workbench islands remain the Account Hub's, so their coverage stays).

- [ ] Confirm the four config redirects (Task 1 block) are present and cover every deleted route before deleting.
- [ ] Delete the files and trim the two tests.

**Verify:** `npm run build` succeeds; each deleted URL still 308s via `next.config.ts`.

### Task 4 — Correct the public nav (J2 / D6)

**Files:**
- Modify: `src/modules/experience/site-content.ts` (`PUBLIC_NAV_ITEMS`, lines 48–60)
- Modify (only if a badge link moves): `src/modules/experience/ui.tsx` (the `sidebar-link` badge condition at L259)

- [ ] Replace `/archive`'s `nav.research` with the canonical `nav.watch` (both keys already exist: `nav.watch` = "Watch"/"দেখুন"); drop the `/notifications` and `/profile` entries (their destinations are now Hub/redirected); drop the stale `/` → "All Episodes" entry (`/` is the archive landing, canonically "Watch" — one Watch entry, `/archive`, is enough):

```ts
export const PUBLIC_NAV_ITEMS: NavItemKey[] = [
  { labelKey: "nav.watch", href: "/archive" },
  { labelKey: "nav.learningPath", href: "/learning" },
  { labelKey: "nav.topics", href: "/topics" },
  { labelKey: "nav.search", href: "/search" },
  { labelKey: "nav.scholars", href: "/scholars" },
  { labelKey: "nav.community", href: "/community" },
  { labelKey: "nav.sessions", href: "/sessions" },
  { labelKey: "nav.library", href: "/library" },
];
```

- [ ] Repoint the sidebar unread badge from `/notifications` to `/account/notifications` in `ui.tsx` (`item.href === "/notifications"` at L259), so the badge still renders.

**Verify:** a unit test (Task 5) asserts `publicNavItems("en")` contains exactly one `/archive` entry labelled "Watch" and no `/notifications` or `/profile` entry.

### Task 5 — Lock the nav truth with a test

**Files:**
- Create: `tests/unit/public-nav-items.test.ts` (or extend the nearest existing `localize`/site-content test)

- [ ] Assert:
  - `publicNavItems("en")` has exactly one item with `href === "/archive"` and its label is `"Watch"`.
  - No item has `href === "/notifications"` or `href === "/profile"`.
  - `publicNavItems("bn")` mirrors the same hrefs (labels differ).

**Verify:** `npm test -- public-nav-items` passes.

### Task 6 — Gate the wave

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Commit: `refactor(nav): retire legacy notifications surface and correct public nav labels`

**Acceptance for WP-L0:** `/notifications` 308s to `/account/notifications`; `/settings*` + `/profile` still 308; the legacy `/notifications` + redirected-dead page files are gone; the public nav has one label per destination; all four gates green.

---

## WP-L1 — Community cluster

**Goal:** `/community`, `/community/new`, `/community/[id]` render in the okhor shell.

**Files:**
- Move: `app/community/**` → `app/(okhor)/community/**`
- New: `src/modules/experience/ui/consumer/community-*.tsx` (okhor server + island components; do **not** edit `src/modules/community/ui/thread-list.tsx` yet — D4)
- Reuse: existing server reads for `?sort=` / `?saved=1`; `t()` keys for threads, sorts, empty states (bn+en)

**Steps:**
- [ ] `git mv app/community app/(okhor)/community`.
- [ ] Rewrite each page's JSX to okhor components; resolve copy server-side; pass `labels` to islands.
- [ ] Preserve the existing application-service data calls and query params.
- [ ] bn/en keys added together.

**Acceptance:** each URL renders under `theme.css`; thread list, sorts, and create flow work in both locales; no regression in the community API contracts.

**Tests:** bn/en render test per route; `npm test`.

---

## WP-L2 — Library / Learning / Sessions

**Files:** `git mv app/library`, `app/learning`, `app/sessions` → `app/(okhor)/…`; okhor components under `experience/ui/consumer/**`.

**Steps:** same pattern as WP-L1; preserve `/sessions/[id]` data reads; retire `app/sessions/[id]/not-found.tsx` once migrated (WP-L6 owns the localized replacement).

**Acceptance:** all four URLs render under `theme.css`, both locales, data intact.

**Tests:** bn/en render tests; `npm test`.

---

## WP-L3 — Content detail + public profile

**Files:** `git mv app/content/[id]` and `app/u/[id]` → `app/(okhor)/…`; okhor components under `experience/ui/consumer/**`. Keep `app/content/page.tsx` as the `/archive` redirect stub.

**Note:** both routes currently render the legacy `PublicTopNav`; the migrated pages drop it (the okhor shell provides navigation).

**Acceptance:** content detail and public profile render in the okhor shell, both locales; the author profile block (WP4 `PublicProfile`/`PublicScholar`) still renders.

**Tests:** bn/en render tests; a test that `/u/[id]` no longer renders `PublicTopNav`.

---

## WP-L4 — Discovery / taxonomy

**Files:** `git mv app/search`, `app/topics`, `app/tags/[tag]`, `app/categories/[category]` → `app/(okhor)/…`.

**Acceptance:** search + topic/tag/category listings render in the okhor shell, both locales, server-side filtering intact.

**Tests:** bn/en render tests; confirm `?tag=`/`?category=` server reads unchanged.

---

## WP-L5 — Studio + forms

**Files:** `git mv app/studio`, `app/feedback`, `app/scholar-verify` → `app/(okhor)/…`.

**Constraint (D9):** migrate **markup only** — leave form handlers, validation, and API contracts untouched.

**Acceptance:** studio list/new/detail and both forms render in the okhor shell, both locales; submissions still succeed against the unchanged endpoints.

**Tests:** bn/en render tests; a smoke test that the feedback/scholar-verify submit paths are unchanged.

---

## WP-L6 — Failure surfaces + root sting (J3, J4)

**Files:**
- Modify: `app/(okhor)/not-found.tsx`, `app/(okhor)/error.tsx`, `app/not-found.tsx` (localize the hardcoded English into bn/en)
- Delete: `app/content/[id]/not-found.tsx`, `app/u/[id]/not-found.tsx`, `app/sessions/[id]/not-found.tsx`
- Modify: `app/(okhor)/layout.tsx` (or `app/layout.tsx`) — extend `BrandSignInSting` coverage (J4)

**Steps:**
- [ ] Add bn/en keys for the not-found/error copy; resolve with `t(locale, …)` in the shell components.
- [ ] For `app/not-found.tsx`: it is a **server** boundary — resolve the locale via `getLocale()` and render localized copy (the `(okhor)/error.tsx` is a client component; pass `labels` down).
- [ ] Delete the three per-route legacy `not-found.tsx` files (their routes now sit under `(okhor)`, covered by the shell boundary).
- [ ] Extend the sting so migrated post-sign-in destinations are covered.

**Acceptance:** failure states render in **both** bn and en; the three legacy per-route not-found files are gone; the sting shows on a migrated destination after sign-in.

**Tests:** bn/en render tests for the shell not-found and error.

---

## Verification (every wave)

- [ ] `npm run typecheck`
- [ ] `npm run lint`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] Optional live check on QA after deploy: the migrated URL renders in the okhor shell; retired URLs 308.

## Risks

- **Route-group collision** (D2): never leave both `app/<route>` and `app/(okhor)/<route>` on disk; each move is a `git mv`.
- **Shared-component coupling** (D4): don't edit a Stitch component while an un-migrated route still imports it.
- **Form routes** (WP-L5): migrate markup only; handlers/API unchanged.

## Out of scope

- P4 (internal-surface i18n: admin-console + scholar-os), P5 (light theme), P6 (visual-regression gate), J5/J6 (brand assets, PWA splash).
- Launch L2–L4 (business-gated) and WP-F debt (time-gated) — tracked in the master workplan.
- No backend/API/schema change; no migrations.
