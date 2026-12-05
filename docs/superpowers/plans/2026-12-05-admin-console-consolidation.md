# Admin-console consolidation — WP-E Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This plan is deliberately ordered so the four gates stay green after *every* part.** SDD parts (B–E) are **additive**: they build the console counterpart of a legacy flow while the legacy page keeps rendering, and add console tests. Only **Part F** flips the switch — it converts every legacy page to a redirect, migrates the legacy route tests to assert the redirects, deletes the unreachable UI, and repoints the nav. Execute **A → B → C → D → E → F**. B–E are independent of each other once A lands.

**Goal:** Collapse the two parallel administrator consoles (`app/admin/**`, ~21 routes, legacy `WorkspaceShell`) and `app/(okhor)/admin-console/**` (12 routes, `okhor-new` `AdminConsoleShell`) into **one** console, so an administrator has a single, hardened entry point and a single navigation.

**Architecture:** One seam changes — **which route tree is canonical**.

- **The survivor is `/admin-console`.** Every live inbound link already targets it: the consumer shell, the protected workspace shell, the home screen, and the Scholar-OS repository/permissions screens all `Link` to `/admin-console` (`grep admin-console src/`). It renders the `okhor-new` `AdminConsoleShell` under `app/(okhor)/admin-console/layout.tsx`, it already carries the WP-C-hardened entry (the `/auth/admin` TOTP flow returns administrators here), and it already models surfaces the legacy tree lacks (`/admin-console/tasks`, `/admin-console/permissions`).
- **`/admin` is retired behind redirects.** Both trees are already gated identically by `middleware.ts` (`isAdminArea` matches `/admin`, `/admin/`, `/admin-console`, `/admin-console/`; a non-admin is sent to `/auth`), so a redirect from `/admin/*` to `/admin-console/*` preserves the gate. The legacy leaf pages delete once their unique flows are ported into the console.

**Tech Stack:** TypeScript (strict), Next.js 15 App Router / React 19, vitest 4, Tailwind 4 + the okhor design system, the `@` root alias. Shell is PowerShell 5. **No new npm dependency.**

**Workplan:** [2026-12-05-master-workplan.md](2026-12-05-master-workplan.md) §2 WP-E.
**Audit item:** A8 (two parallel admin consoles).
**Depends on:** WP-C (done) — so the surviving console already carries the hardened admin entry.

## Global Constraints

- **One console survives.** After Part F, exactly one administrator route tree renders UI (`app/(okhor)/admin-console/**`). No legacy `app/admin/**` leaf page renders; each is a redirect or is deleted.
- **Gates stay green after every part.** Parts B–E are additive (new console routes/tests; legacy pages untouched). Part F converts legacy pages to redirects **and** updates the tests that pin those pages in the same commit, so the suite never goes red.
- **The admin gate is preserved.** `middleware.ts` `isAdminArea` is **not** weakened. The console layout's own `admin`-role check (`app/(okhor)/admin-console/layout.tsx`) stays as defense-in-depth, matching the legacy `app/admin/layout.tsx` gate it replaces.
- **No capability is lost.** Every legible action on a legacy page (publish / request changes, approve / reject a verification, hide / restore / lock a thread, settle a payment, advance a video, publish a broadcast, edit the curriculum) must exist on the surviving console **before** its legacy page is deleted.
- **Port into the surviving design system.** Ported screens render inside `AdminConsoleShell` and are `okhor-new` Tailwind islands under `src/modules/experience/ui/admin-console/**`. Reusing a legacy client island (`ContentReviewDecisionForm`, `VerificationDecisionForm`) is allowed **only** if it renders correctly under the `(okhor)` shell — verify; otherwise port its logic into a Tailwind island.
- **Every user-facing string on a ported screen is `t(locale, key)`-resolved server-side and passed as typed props (`ADR-002`)** where the surviving screen is already localized; the legacy tree is English-only today, so porting must not regress a localized surface.
- **No new endpoint, no new table, no migration.** Porting reuses the existing module services (`content-service`, `verification-service`, `community-service`, `payments`, `video`, `curriculum`, `communications`, `tasks`).

### Resolved decisions (correct before implementing if any is wrong)

- **W-E1 (survivor)** — `/admin-console` survives; `app/admin/**` retires. Rationale: it is the linked, `okhor-new` design-system console and already carries the hardened entry.
- **W-E2 (redirects)** — Overlapping routes get a `permanentRedirect` from the legacy URL to the console URL, **preserving query strings** where they carry state (the way `app/content/page.tsx` does). Legacy routes with no console counterpart redirect to the nearest console index until their flow is ported, then to the ported route.
- **W-E3 (overlap in inventory = redirect only)** — `overview`, `users`, `scholars`, `content`, `upload`, `payments`, `analytics`, `communications`, `settings` already have live console screens; the legacy page only redirects (no UI is ported).
- **W-E4 (unique flows = port)** — The flows with **no** console counterpart today are: **content-review detail** (`/admin/content/review`, `/review/[id]`), **verification detail** (`/admin/verifications/[id]`), **community moderation** (`/admin/community`, `/community/reports`, `/community/[id]`), **curriculum** (`/admin/curriculum`), **video studio** (`/admin/video`), **AI** (`/admin/ai`), and **membership payments** (`/admin/membership-payments`). These port into the console in Parts B–E. **Verify each legacy flow's reads/actions by reading its file before porting it.**
- **W-E5 (nav)** — `ADMIN_CONSOLE_NAV` (`admin-console-shell.tsx`) gains one entry per surviving ported surface; the legacy console has no shared nav to migrate.
- **W-E6 (detail-route naming)** — Ported record-detail routes mirror the console's existing convention: the record is addressed by id under its queue's path (`/admin-console/content/[id]`, `/admin-console/scholars/[id]`, `/admin-console/community/[id]`), not by a `/review/` sub-segment.

## File Structure

**Create (ported console routes + islands; confirm names in Part A)**
- `app/(okhor)/admin-console/community/{page.tsx,reports/page.tsx,[id]/page.tsx}` — community moderation (Part D).
- `app/(okhor)/admin-console/curriculum/page.tsx`, `.../video/page.tsx`, `.../ai/page.tsx` — studio surfaces (Part E).
- `app/(okhor)/admin-console/content/[id]/page.tsx` — editorial review detail (Part B).
- `app/(okhor)/admin-console/scholars/[id]/page.tsx` — verification detail (Part C).
- Matching `*ConsoleScreen` islands under `src/modules/experience/ui/admin-console/**`, exported from its `index.ts`.

**Modify**
- `app/admin/**` — every leaf becomes a `permanentRedirect` to its console URL, and its pinning test is migrated, **in Part F only**.
- `src/modules/experience/ui/admin-console/admin-console-shell.tsx` — extend `ADMIN_CONSOLE_NAV` (Part F).
- `src/modules/experience/ui/admin-console/index.ts` — export the new screens.
- Any residual in-app `/admin` link — repoint to `/admin-console` (Part F).

**Delete (Part F)**
- `app/admin/**` (leaf pages + the `admin/layout.tsx` and the `verifications`/`community`/`content/review`/`upload` sub-layouts).
- Legacy admin UI that becomes unreachable (grep before deleting).

**Docs**
- `docs/architecture/admin-console-slice.md` (new) + index it in `docs/architecture/README.md` (Part F).

---

## Part A — Decisions + route/test map (no gate-breaking change)

- [ ] Confirm W-E1…W-E6 by reading each legacy flow named in W-E4 (its page + any sub-layout) and the console screen it will merge into. Correct this plan's file map before writing code.
- [ ] Produce the exact legacy→console route map and, for each legacy route, the test file(s) that pin it (start from the 24 files matching `/admin` under `tests/`; the direct page tests are `admin-overview-page`, `admin-content-page`, `admin-content-review-page`, `admin-users-page`, `admin-scholars-page`, `admin-analytics-page`, `admin-ai-page`, `admin-communications-page`, `admin-settings-page`, `curriculum-pages`, `video-pages`, `payments-pages`, `media-pages`, `community-moderation-page`, `community-report-page`, `admin-gate`, `post-merge-stabilization`).
- [ ] **Gate:** no production change; four gates green (unchanged). This part is the checklist that the remaining parts execute.

## Part B — Editorial content review (port, additive)

- [x] Read `app/admin/content/review/page.tsx` and `app/admin/content/review/[id]/page.tsx` (already read: they use `listItemsForReview(actor, "submitted")` / `getItemForReview(actor, id)` and the `ContentReviewDecisionForm` island). Port the queue into the existing `AdminContentConsoleScreen` and the decision into a new `app/(okhor)/admin-console/content/[id]/page.tsx`.
- [x] Add console tests for the ported queue + decision. **Legacy page untouched.**
- [x] **Gate:** four gates green; publish / request-changes reachable and tested from the console.

**Done.** `app/(okhor)/admin-console/content/[id]/page.tsx` ports the review dossier beside the reused
`ContentReviewDecisionForm` island; the review queue is reachable from the console content list. Covered by
`tests/integration/admin-console-content-review.test.tsx`.

## Part C — Scholar verification review (port, additive)

- [x] Read `app/admin/verifications/page.tsx` + `[id]/page.tsx` (already read `[id]`: `getApplicationForReview(actor, id)` + `VerificationDecisionForm`). Port the approve / reject decision into `app/(okhor)/admin-console/scholars/[id]/page.tsx` and the `AdminScholarsConsoleScreen` list.
- [x] Add console tests. **Legacy page untouched.**
- [x] **Gate:** four gates green; approve / reject reachable and tested from the console.

**Done.** `app/(okhor)/admin-console/scholars/[id]/page.tsx` ports the dossier (degrees / affiliations /
portfolio / specialization / previous note) beside the reused `VerificationDecisionForm` island;
`AdminScholarsConsoleScreen`'s "Inspect Dossier" link was repointed to
`/admin-console/scholars/${id}`. Covered by `tests/integration/admin-console-scholars-review.test.tsx`
(3 tests: dossier render + decision form, decided-application banner, unknown-id not-found).

## Part D — Community moderation (port, additive)

- [x] Read `app/admin/community/**`; port thread/reply moderation (hide/restore, lock/unlock) and report triage into `app/(okhor)/admin-console/community/**`.
- [x] Add console tests. **Legacy page untouched.**
- [x] **Gate:** four gates green; hide / restore / lock / unlock and report triage reachable and tested from the console.

**Done.** `app/(okhor)/admin-console/community/{page,reports/page,[id]/page}.tsx` render via the new
`AdminCommunityConsoleScreen` / `AdminCommunityReportsConsoleScreen` / `AdminCommunityThreadConsoleScreen`
islands (`src/modules/experience/ui/admin-console/admin-community-screens.tsx`), which reuse the
`ModerationControls` and `ReportTriageControls` islands. Covered by
`tests/integration/admin-console-community.test.tsx` (4 tests: queue links + state pills, report queue
with triage + inline moderation, hidden-reply thread detail, unknown-id not-found).

## Part E — Studio surfaces (port, additive)

- [x] Read and port `curriculum`, `video`, `ai`, and `membership-payments` (folder names confirmed in Part A) into console routes + islands; **decide** whether `membership-payments` merges into the existing `/admin-console/payments` screen or earns its own route.
- [x] Add console tests. **Legacy page untouched.**
- [x] **Gate:** four gates green; each studio action reachable and tested from the console.

**Done.** Four console routes were added under `app/(okhor)/admin-console/`: `curriculum/page.tsx`
(reuses `<CurriculumConsole>`), `video/page.tsx` (reuses `<VideoStudioConsole>`), `ai/page.tsx` (read-only
provider + summary-coverage surfaces), and `membership-payments/page.tsx` (reuses
`<MembershipPaymentsConsole>`). **W-E7 decision:** `membership-payments` earns its **own** console route at
`/admin-console/membership-payments` rather than merging into the existing `/admin-console/payments`
screen (that screen is a distinct subscription/payment overview with different data). Covered by
`tests/integration/admin-console-studio.test.tsx` (5 tests: curriculum console + publish, video studio +
start-production, membership ledger + refund, AI provider/coverage panels, non-admin hiding). Gates:
typecheck 0, lint 0 errors (17 pre-existing migration warnings), `npm test` 240 files / 1501 tests passed,
`npm run build` 0.

## Part F — Retire the legacy tree + close out (A8)

- [x] Convert every `app/admin/**` leaf to a `permanentRedirect` to its console URL (W-E2/W-E3/W-E6), preserving query strings.
- [x] Migrate each pinning test to assert the redirect (mirroring the `/content` → `/archive` redirect tests in `tests/integration/content-pages.test.tsx`), or replace a deleted page test with its console counterpart's test. **Do this in the same change so the suite stays green.**
- [x] Delete `app/admin/**` (leaf pages, `admin/layout.tsx`, and the sub-layouts) and any now-unreachable legacy admin UI (grep first). Keep the retired URLs working via the remaining redirect route files.
- [x] Extend `ADMIN_CONSOLE_NAV` with one entry per new top-level console surface.
- [x] Repoint any residual in-app `/admin` link to `/admin-console`.
- [x] Write `docs/architecture/admin-console-slice.md` (the survivor, the redirect map, the ported flows) and index it in `docs/architecture/README.md`.
- [x] Update the master workplan §2 WP-E to **done**.
- [x] **Exit gate:** four gates green; one admin tree renders; every legacy URL redirects; no capability lost (walk the W-E4 checklist).

**Done.** The switch was flipped in one change. Every one of the **21** `app/admin/**` leaves is now a
thin server component that `await redirectToConsole(<target>, searchParams)` — a shared
[app/admin/_redirect-to-console.ts](../../../app/admin/_redirect-to-console.ts) helper that forwards the
query string (a `string` via `set`, a `string[]` via `append`) and issues a `permanentRedirect` (HTTP
`308`). `app/admin/upload/[id]/page.tsx` was **ported** into the survivor as
`app/(okhor)/admin-console/upload/[id]/page.tsx` (admin-gated `getBatchDetail`, `MEDIA_BATCH_NOT_FOUND`
→ `notFound()`, `<BulkUploadWorkbench>` inside the console chrome) so the ingest-from-here flow survives;
`app/(okhor)/admin-console/upload/page.tsx` also gained the `<BulkUploadWorkbench>` block.

**Deletions (6):** `app/admin/layout.tsx`, `app/admin/verifications/layout.tsx`,
`app/admin/community/layout.tsx`, `app/admin/content/review/layout.tsx`, `app/admin/upload/layout.tsx`,
and `tests/integration/admin-gate.test.tsx` (its console counterpart
`tests/integration/admin-console-screens.test.tsx` already pins the console gate).

**Nav:** `ADMIN_CONSOLE_NAV` grew **12 → 17** (`as const`) — added Community (`forum`), Video Studio
(`movie`), Curriculum (`menu_book`), Membership Payments (`credit_card`), AI Summaries
(`auto_awesome`) — and the stale "Legacy Admin" `<Link href="/admin">` was **removed**.

**Residual-link repoints (5):** `app/scholar-verify/page.tsx` (`/admin/verifications` →
`/admin-console/scholars`); `src/modules/experience/ui/scholar-os/repository-screen.tsx` and
`src/modules/experience/ui/admin-console/admin-ops-screens.tsx` (`/admin/upload*` → `/admin-console/upload*`);
`admin-overview-screen.tsx` (`/admin/community/reports` → `/admin-console/community/reports`); plus the
Legacy-Admin removal above. A grep confirms **no residual `href="/admin"` / `href: "/admin"`** remain in
`{app,src}/**/*.tsx`.

**Tests migrated (15 files):** `admin-overview-page`, `admin-analytics-page`, `admin-ai-page`,
`admin-communications-page` (+`status` forward), `admin-content-page` (+`status`),
`curriculum-pages`, `payments-pages`, `admin-scholars-page` (+`status`), `admin-settings-page`,
`admin-users-page` (+`role`), `video-pages`, `media-pages` (+upload `[id]`), `admin-content-review-page`
(2), `community-moderation-page` (2), and `community-report-page`; `scholar-verify-page.test.tsx` was
edited to expect the console scholars href.

**Docs:** `docs/architecture/admin-console-slice.md` written (survivor + double gate, the 21-row redirect
map, the shared helper, the 12→17 nav table, the upload port, the 5 repoints, gates, non-touch list) and
indexed in `docs/architecture/README.md`. Master workplan §2 WP-E marked **done**.

**Exit gate — four gates green:** `npm run typecheck` exit 0; `npm run lint` exit 0 (17 pre-existing
migration `eslint-disable` warnings, 0 errors); `npm test` **239 files passed / 4 skipped (243)**,
**1443 passed / 50 skipped (1493)**; `npm run build` exit 0. One admin tree renders
(`app/(okhor)/admin-console/**`); every legacy `/admin` URL `permanentRedirect`s; no capability lost
(W-E4 checklist walked).
