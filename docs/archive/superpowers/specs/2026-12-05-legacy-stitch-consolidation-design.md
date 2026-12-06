# Legacy "Stitch" Surface Consolidation — Design

**Date:** 2026-12-05
**Status:** Approved (design) — pending implementation plan
**Branch:** `development`
**Guiding skill:** `brainstorming` (design approved before implementation — no code written yet)
**Sources reconciled:** the 2026-12-05 full-project audit (this window), [2026-12-05-master-workplan.md](../plans/2026-12-05-master-workplan.md) §5 (out-of-scope: the Stitch migration), [2026-12-05-auth-reset-ux-design.md](./2026-12-05-auth-reset-ux-design.md) §8 journey backlog **J1–J6**, [STITCH_ADOPTION_REPORT.md](../../../STITCH_ADOPTION_REPORT.md) §9–§11 (**P1–P6**), [ROADMAP.md](../../ROADMAP.md), [module-boundaries.md](../../architecture/module-boundaries.md), and the codebase.

---

## 1. Context

Okkhor runs **two parallel design systems**:

| System | Stylesheet | Scope | Token family |
|---|---|---|---|
| **Legacy "Stitch"** | `app/globals.css` (imported once in [app/layout.tsx](../../../app/layout.tsx#L9)) | every route **not** in the `(okhor)` group — the "46 legacy routes" | bespoke `.dark`-only CSS |
| **okhor-new** | `app/(okhor)/theme.css` (imported once in [app/(okhor)/layout.tsx](../../../app/(okhor)/layout.tsx#L9)) | the `(okhor)` route group — Consumer Archive, auth, admin-console, scholar-os, the Account Hub, `/inbox` | Tailwind 4 + Material 3 tokens (`--okkhor-*`), Manrope/Inter/Hind Siliguri |

The two never mix: `theme.css` imports Tailwind's preflight, so it is scoped to the `(okhor)` subtree, and the legacy routes "load `app/globals.css` alone" ([app/(okhor)/layout.tsx L14–L20](../../../app/(okhor)/layout.tsx#L14-L20)). A member crossing `/archive` (new shell) → `/community` (legacy) therefore sees a hard visual break: different typography, colour tokens, component shapes, and even a different nav label for the same destination.

The master workplan deliberately deferred this migration (§5: *"Legacy 'Stitch' design-system migration (journey items J1–J3, J5–J6)"*). With every planned engineering wave now complete, this is the **largest remaining unbuilt engineering surface** and the precondition for the light theme (P5), the visual-regression gate (P6), and root-level brand coverage (J4). This design covers the **J1/J2/J3/J4** half (the consolidation itself); J5/J6 (unreferenced brand assets, PWA splash) and P4/P5/P6 remain separate follow-ons.

### 1.1 The user's intent

*"audit the full project and use Skill: brainstorming next most high impact work and create a table listing priority"* — and, on the resulting recommendation, **approved** the workstream *"Retire the legacy Stitch surface," executed incrementally (Approach A), starting with the duplicate/dead-surface retirement and the shell-language unification*.

---

## 2. Findings (all verified in source this window)

| # | Finding | Evidence |
|---|---|---|
| **F1** | **Two design systems.** ~18 member-facing routes still render legacy Stitch CSS outside `(okhor)`. | §2.1 inventory; [app/layout.tsx L9](../../../app/layout.tsx#L9) vs [app/(okhor)/layout.tsx L9](../../../app/(okhor)/layout.tsx#L9) |
| **F2** | **Duplicate live surface.** `/notifications` (legacy Stitch) still renders alongside the new `/account/notifications`. | [app/notifications/page.tsx](../../../app/notifications/page.tsx) (+ `layout.tsx`, `notification-copy.ts`) is a live surface; the Hub shipped [app/(okhor)/account/notifications/page.tsx](../../../app/(okhor)/account/notifications/page.tsx) |
| **F3** | **Dead-but-present legacy pages.** `/settings`, `/settings/security`, `/settings/billing`, `/profile` are `permanentRedirect`ed in config, but their legacy page files remain on disk (WP1 "Phase 5" deletion was never executed). | [next.config.ts L38–L45](../../../next.config.ts#L38-L45); [app/settings/page.tsx](../../../app/settings/page.tsx) is still a full legacy page |
| **F4** | **Nav-label collision + stale targets (J2).** Legacy `PUBLIC_NAV_ITEMS` labels `/archive` as **"Research"** while the shell calls it **"Watch"**; it also still points at `/notifications` and `/profile` (both now redirected) and labels `/` as "All Episodes" while `/` is the new Consumer Archive. | [site-content.ts L48–L60](../../../src/modules/experience/site-content.ts#L48-L60) |
| **F5** | **Failure surfaces split and untranslated (J3).** A shell [not-found](../../../app/(okhor)/not-found.tsx) + [error](../../../app/(okhor)/error.tsx) exist but cover only `(okhor)` **and are hardcoded English**; legacy routes ship per-route Stitch `not-found.tsx` ([app/content/[id]](../../../app/content/[id]/not-found.tsx), [app/u/[id]](../../../app/u/[id]/not-found.tsx), [app/sessions/[id]](../../../app/sessions/[id]/not-found.tsx)) plus a root [app/not-found.tsx](../../../app/not-found.tsx). | source read |
| **F6** | **Brand sting scoped to `(okhor)` only (J4).** `BrandSignInSting` is mounted in the `(okhor)` layout, so post-sign-in destinations that are still legacy routes never show it. | [app/(okhor)/layout.tsx L37–L40](../../../app/(okhor)/layout.tsx#L37-L40) |
| **F7** | **No new Stitch work should be authored.** This design freezes `app/globals.css` and adds no Stitch CSS. | this design, D4 |

### 2.1 Legacy member-route inventory (live, outside `(okhor)`)

| Route | Page file | Cluster |
|---|---|---|
| `/` nav target mismatch | — | nav (F4) |
| `/notifications` | `app/notifications/page.tsx` | **duplicate** (F2) |
| `/community` | `app/community/page.tsx` | community |
| `/community/new` | `app/community/new/page.tsx` | community |
| `/community/[id]` | `app/community/[id]/page.tsx` | community |
| `/library` | `app/library/page.tsx` | library |
| `/learning` | `app/learning/page.tsx` | learning |
| `/sessions` | `app/sessions/page.tsx` | sessions |
| `/sessions/[id]` | `app/sessions/[id]/page.tsx` | sessions |
| `/search` | `app/search/page.tsx` | discovery |
| `/topics` | `app/topics/page.tsx` | discovery |
| `/tags/[tag]` | `app/tags/[tag]/page.tsx` | discovery |
| `/categories/[category]` | `app/categories/[category]/page.tsx` | discovery |
| `/content` | `app/content/page.tsx` | redirect stub → `/archive` (keep) |
| `/content/[id]` | `app/content/[id]/page.tsx` | content detail |
| `/u/[id]` | `app/u/[id]/page.tsx` | public profile |
| `/studio` | `app/studio/page.tsx` | scholar studio |
| `/studio/new` | `app/studio/new/page.tsx` | scholar studio |
| `/studio/[id]` | `app/studio/[id]/page.tsx` | scholar studio |
| `/feedback` | `app/feedback/page.tsx` | forms |
| `/scholar-verify` | `app/scholar-verify/page.tsx` | forms |

**Redirected-dead (delete, do not migrate):** `/settings`, `/settings/security`, `/settings/billing`, `/profile`.
**Already new shell (do not touch):** `/`, `/archive`, `/archive/[id]`, `/home`, `/inbox`, `/episodes*`, `/scholars`, `/auth*`, `/account/*`, `/admin-console/*`, `/scholar-os/*`, AI/admin `app/admin/**` redirect stubs.

---

## 3. Decisions

| # | Decision | Rationale |
|---|----------|-----------|
| **D1** | **Incremental, route-by-route migration (Approach A).** One route cluster per wave, each wave a reviewable commit with the full gate (`typecheck` · `lint` · `test` · `build`). | Proven by `/inbox` (`STITCH_ADOPTION_REPORT §11`) and the Account Hub; reversible; keeps regression risk bounded. |
| **D2** | **A route group does not change its URL, so migration is a MOVE, never a dual registration.** The file moves from `app/<route>/**` to `app/(okhor)/<route>/**`; a Next.js route conflict is forbidden (the two pages would resolve to the same URL). | `app/(okhor)/archive/page.tsx` serves `/archive`; there is no `app/archive/`. |
| **D3** | **New okhor UI lives under `src/modules/experience/ui/consumer/**`** (the Hub UI owner per `module-boundaries.md`), as server pages + minimal client islands that receive plain strings and plain data. | Matches the existing pattern ([notification-center-screen.tsx](../../../src/modules/experience/ui/consumer/notification-center-screen.tsx), the Account Hub screens). |
| **D4** | **Do NOT restyle the shared legacy Stitch module components** (e.g. [thread-list.tsx](../../../src/modules/community/ui/thread-list.tsx)) while any legacy consumer still imports them. Author the okhor replacement alongside; retire the Stitch component only when its last legacy consumer migrates. | Prevents a half-restyled component from breaking an un-migrated route. |
| **D5** | **Retire duplicates and dead pages first (Wave 0).** `/notifications` → `/account/notifications` (config redirect + delete the legacy `/notifications` surface — `app/notifications/page.tsx`, `layout.tsx`, `notification-copy.ts`); delete `app/settings/**` + `app/profile/page.tsx` after the config redirects are verified live. | Removes two live UIs for one job with near-zero risk and no UI rewrite. |
| **D6** | **One canonical label per destination (J2).** `/archive` = **"Watch"** everywhere; drop `/notifications` and `/profile` from `PUBLIC_NAV_ITEMS` (they are now Hub surfaces); reconcile the `/` label with the Consumer Archive reality. | A destination must have one name. |
| **D7** | **One error/not-found language (J3).** The shell [not-found](../../../app/(okhor)/not-found.tsx) + [error](../../../app/(okhor)/error.tsx) already exist but are English-only: localize them (bn/en), retire the three per-route legacy `not-found.tsx` files as their routes migrate, and keep the root [app/not-found.tsx](../../../app/not-found.tsx) as the global 404 (localized). | One **translated** visual language for failure states. |
| **D8** | **i18n per ADR-002.** Every migrated route resolves copy server-side via `t(locale, …)` and passes `labels` props to client islands; the i18n catalog never enters the client bundle. **bn + en** keys added together. | The platform is Bangla-first and bilingual; the Hub already follows this. |
| **D9** | **No backend, API, or schema change.** This is a presentation-layer migration; every migrated route keeps its existing data calls and API contracts. **No migrations authored.** | The route inventory is UI-only. |
| **D10** | **Brand sting at root (J4) is a follow-on, applied only once a destination is migrated** (or when mounting the sting moves to `app/layout.tsx`). Not a precondition. | Keeps each wave independently shippable. |

---

## 4. Approaches considered

| Approach | What | Trade-off | Verdict |
|---|---|---|---|
| **A — Incremental route-by-route (D1)** | Migrate one cluster per wave; retire duplicates first; reuse the `/inbox` pattern. | Slower to "fully done", but every wave is reviewable, reversible, and gated. | **Chosen.** |
| **B — Big-bang** | Migrate all ~18 routes in one PR. | Fastest to done; one unreviewable diff touching auth-adjacent and form routes; high regression risk. | Rejected. |
| **C — Freeze (minimal)** | Only retire duplicates + fix labels; leave legacy routes on Stitch. | Cheap, but the design break and the J1 debt persist; blocks P5/P6. | Rejected. |

---

## 5. Architecture

**Route mechanics (D2).** The `(okhor)` group is a *layout* boundary, not a URL segment. Migration = `git mv app/<route>/** app/(okhor)/<route>/**` and rewrite the page's JSX to the okhor shell. Because the group layout supplies `theme.css`, the moved page inherits Tailwind + Material 3 tokens with no per-page CSS import.

**Composition root stays `app/**` (ADR-001).** Each migrated page is a server component that:
1. resolves data through the owning module's application service (unchanged calls),
2. resolves copy with `t(locale, …)`,
3. renders an okhor server component / passes plain `labels` + data to a `"use client"` island under `experience/ui/consumer/**`.

**No new module, no new boundary.** The migration moves *presentation* only; domain/application/infrastructure modules are untouched (D9). Shared Stitch components are retired lazily (D4).

**Nav (`PUBLIC_NAV_ITEMS`).** Becomes the single source of the public destination labels (D6); the consumer shell nav and the legacy top nav (while it survives) read the same corrected list.

**Failure surfaces (D7).** The shell `not-found.tsx` + `error.tsx` already exist in the okhor visual language but are **hardcoded English**; this work localizes them (bn/en) and migrates routes off their per-route legacy `not-found.tsx`.

---

## 6. Work packages (waves)

Execute **L0 → L6** in order. Each wave is one or more commits, each gated.

### WP-L0 — Retire duplicates, dead pages, and nav truth · S · **ungated**
- Config: add `{ source: "/notifications", destination: "/account/notifications", permanent: true }` to [next.config.ts](../../../next.config.ts#L38-L45); delete the legacy `/notifications` surface — [page.tsx](../../../app/notifications/page.tsx), [layout.tsx](../../../app/notifications/layout.tsx), `notification-copy.ts`.
- Delete the redirected-dead page files: `app/settings/**`, `app/profile/page.tsx` (keep the config redirects).
- **J2/D6:** correct [PUBLIC_NAV_ITEMS](../../../src/modules/experience/site-content.ts#L48-L60) — `/archive` ⇒ "Watch"; remove the `/notifications` and `/profile` entries; align the `/` label.
- Repoint any residual in-app link to the retired routes.

### WP-L1 — Community cluster · M · **ungated**
- Move `/community`, `/community/new`, `/community/[id]` into `(okhor)`; rebuild on okhor components (thread list, sorts, rails) with server-resolved bn/en copy.
- Preserve `?sort=` / `?saved=1` server reads.

### WP-L2 — Library / Learning / Sessions · M
- Move `/library`, `/learning`, `/sessions`, `/sessions/[id]`.

### WP-L3 — Content detail + public profile · M
- Move `/content/[id]` and `/u/[id]` (both currently render legacy `PublicTopNav`).

### WP-L4 — Discovery / taxonomy · M
- Move `/search`, `/topics`, `/tags/[tag]`, `/categories/[category]`.

### WP-L5 — Studio + forms · M
- Move `/studio`, `/studio/new`, `/studio/[id]`, `/feedback`, `/scholar-verify`.

### WP-L6 — Failure surfaces + root sting (J3, J4) · S
- Localize the shell [not-found.tsx](../../../app/(okhor)/not-found.tsx) + [error.tsx](../../../app/(okhor)/error.tsx) and the root [app/not-found.tsx](../../../app/not-found.tsx) (all currently hardcoded English) into bn/en via `t(locale, …)`.
- Retire the three per-route legacy `not-found.tsx` files (`app/content/[id]`, `app/u/[id]`, `app/sessions/[id]`) as their routes migrate; the root `not-found.tsx` stays as the global 404.
- Mount/extend `BrandSignInSting` so migrated post-sign-in destinations are covered.

---

## 7. Testing

| Area | Test |
|---|---|
| Retired surfaces (L0) | `/notifications` 308s to `/account/notifications`; `/settings*` + `/profile` still 308; no `PUBLIC_NAV_ITEMS` entry points at a redirected route. |
| Route move (each wave) | The migrated URL still serves (a route-group move does not change the path); its server data calls are unchanged; the page renders under `theme.css`. |
| i18n (each wave) | A bn/en render test per migrated route (extend the `tests/integration/i18n-pages.test.tsx` pattern); no raw `t(` key reaches the client. |
| Nav truth (L0) | A test asserts the canonical label per destination (one label for `/archive`). |
| Failure surfaces (L6) | The shell not-found/error render in **both** bn and en. |
| Gates | `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` green per wave. |

---

## 8. Rollout & risks

- **Route-group collision** is the one hard failure mode (D2): never leave both `app/<route>` and `app/(okhor)/<route>` on disk. Each move is a `git mv`.
- **Shared-component coupling** (D4): a Stitch module component consumed by both a migrated and an un-migrated route must not be edited until its last consumer moves.
- **Auth-adjacent forms** (`/feedback`, `/scholar-verify`) carry submission logic — migrate their markup only; leave handlers and API contracts untouched (D9).
- **SEO/redirects:** migrated routes keep their URLs, so no redirects are needed for them; only the retired duplicates (L0) add config redirects.
- **Rollback:** each wave is a self-contained commit revertible without schema implications (no migrations).

---

## 9. Out of scope

- **P4** internal-surface i18n (admin-console + scholar-os inline English) — separate follow-on.
- **P5** light theme, **P6** visual-regression gate — follow-ons enabled by this work.
- **J5/J6** unreferenced brand assets and the PWA splash — separate.
- **Launch L2–L4** (business-gated on merchant KYC) and **WP-F** debt (time-gated) — tracked in the master workplan, not here.
- No backend/API/schema change; no migrations.

---

## 10. Open decisions (resolved — recorded for review)

| # | Question | Resolution |
|---|----------|-----------|
| OD1 | Migrate order — traffic-first or simplicity-first? | **Traffic-first**: community → library/learning/sessions → content/u → taxonomy → studio/forms. |
| OD2 | Retire the legacy Stitch CSS itself at the end? | **Not in this design.** Retire a legacy route's *components* lazily (D4); removing `app/globals.css` happens only when its last consumer migrates, which is out of scope here. |
| OD3 | One PR per route or per cluster? | **Per cluster** (one wave = one cluster), each independently gateable. |
