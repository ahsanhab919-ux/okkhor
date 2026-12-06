# Account & Identity Hub — WP4 (Profile) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is a single WP4 plan split into two ordered parts.** **WP4a** — data + domain + copy: the additive `bio` column, the extended `PublicProfile` projection (bio + approved scholar degrees), the profile edit endpoint field, and the en/bn `account.profile.*` catalog. **WP4b** — UI: the rebuilt `/account/profile` hero + stats + details editor, the restyled read-only `/u/[id]`, and the relocation of the contact forms out of the profile page. Execute **A → B** in order; B depends on A.

**Goal:** Rebuild the member's own profile (`/account/profile`) and the public member profile (`/u/[id]`) in the `okhor` design system so a profile shows **avatar/initials, display name, bio, degrees + scholar verification state, locale, and stats (saved / authored / threads)** — with account settings moved out of the profile page and into the Hub.

**Architecture:** The **`identity` module** owns the public projection (`getPublicProfile`) and the owner projection (`UserProfile`), and remains the only module that reads the member row. The **`verification` module** owns `ScholarVerification` and its `degrees`; the **composition root** (`app/**`) reads it and passes a plain-data `PublicScholar` into the presentation layer (ADR-002 — no catalog/i18n or cross-module import inside a domain module). Stats are read in the composition root from the three owning modules (`library`, `content`, `community`) and passed as plain numbers. All new copy is localized (en/bn).

**Tech Stack:** TypeScript (strict), Next.js 15 App Router / React 19, zod, vitest 4, the `pg` driver, node-pg-migrate, the `@` root alias. Shell is PowerShell 5.

**Spec:** `docs/superpowers/specs/2026-12-05-account-identity-hub-design.md` §6 (WP4, L232–234), §8.4 (legacy route retirement), D1 (*"One Hub, `okhor` design system"*, L43).

## Global Constraints

- **Additive migration only.** `auth_users` today has `id, email, display_name, locale, roles, created_at, updated_at, email_verified_at, phone_verified_at` ([`migrations/20260718222000_create_auth_identity_tables.cjs`](../../../migrations/20260718222000_create_auth_identity_tables.cjs)). WP4 adds **one nullable column** (`bio text`) in a **new** migration; nothing existing is rewritten. The `down` must drop exactly that column.
- **RLS + the one-policy convention.** Any new migration that touches a business table must keep the `"<table>_app_all" AS PERMISSIVE FOR ALL TO okkhor_app USING (true) WITH CHECK (true)` policy shape (the table already has it; a new column inherits it).
- **`PublicProfile` may widen, never leak.** The doc comment on [`PublicProfile`](../../../src/modules/identity/domain/auth-types.ts#L35-L45) deliberately excludes `email`, `phoneNumber`, `locale`, `lastLoginAt`, `updatedAt`, `passwordUpdatedAt`. WP4 adds only `bio?` (a member-authored public field) and `scholar?` (approved degrees). `locale` stays **owner-only** (it is rendered from `UserProfile`, never from `PublicProfile`).
- **Degrees are public only when approved.** The `scholar` block is present on `PublicProfile` **iff** the member has an `approved` `ScholarVerification`; a `draft`/`submitted`/`rejected`/absent application yields `scholar: undefined`. Never expose `evidenceUrl`, `affiliations`, `portfolio`, or contact fields publicly.
- **One migration file, timestamped after the hub migration** (`20261205160000_account_identity_hub.cjs`) so apply order is deterministic.
- **`t(locale, key)` never enters the client bundle** (ADR-002): every rebuilt server component resolves its strings with `t` and passes them down as `labels` props; client editors receive strings, never keys.
- **Do not duplicate the settings workbench.** Contact (email/phone) management moves to the Hub; it is not re-implemented on the profile page.

### Resolved product decisions (assumptions — correct before implementing if wrong)

- **A1 — Bio is a member-authored, publicly visible field.** Stored as `auth_users.bio text` (nullable, max 280 chars enforced in the schema, not the DB). Editable only by the owner via `PATCH /api/auth/profile`.
- **A2 — A "Profile details" editor lives on `/account/profile`.** It edits **display name + bio** (not email/phone, which move to the Hub). It reuses the existing `PATCH /api/auth/profile` endpoint (extended with `bio`).
- **A3 — The moved contact forms (email + phone) land on `/account/security`**, under a new "Sign-in & contact" section, because email is the account identifier and recovery channel (§7). They are removed from both profile pages.
- **A4 — Stats are counts, not lists, in the hero.** `saved` = `countSavedItems`; `authored` = length of the owner's `listContentItems` (or published-only for the public profile); `threads` = length of `listThreadsByAuthor`. The existing full lists below the hero stay.
- **A5 — Legacy `app/profile/page.tsx` is deleted.** `/profile` already 308-redirects to `/account/profile` ([`next.config.ts`](../../../next.config.ts) L43); the page file is dead code (§8.4).

## File Structure

**Create**
- `migrations/20261205170000_add_profile_bio.cjs` — additive `auth_users.bio`.
- `src/modules/identity/ui/profile-hero.tsx` — server component: initials avatar, name, bio, role/verification badge, degrees, locale, member-since.
- `src/modules/identity/ui/profile-stats.tsx` — server component: the saved/authored/threads stat strip.
- `src/modules/identity/ui/profile-details-form.tsx` — client component: edit display name + bio → `PATCH /api/auth/profile`.
- `tests/unit/profile-bio-migration.test.ts` — asserts the migration's column + down.
- `docs/architecture/profile-slice.md` — the WP4 slice note (projection rules, privacy boundary, stats sources).

**Modify**
- `src/modules/identity/domain/auth-types.ts` — `UserProfile.bio?`, `PublicProfile.bio?`, `PublicProfile.scholar?`, `PublicScholar`/`PublicDegree` types.
- `src/modules/identity/application/auth-service.ts` — `getPublicProfile` projects `bio` + approved `scholar`; `updateProfile` accepts `bio`.
- `src/modules/identity/infrastructure/auth-store.ts` and `src/modules/identity/infrastructure/postgres-auth-repository.ts` — persist/round-trip `bio`.
- `app/api/auth/profile/route.ts` — accept `bio` in the PATCH schema.
- `app/(okhor)/account/profile/page.tsx` — rebuild with hero + stats + details editor; remove contact forms and the settings links.
- `app/(okhor)/account/security/page.tsx` — add the "Sign-in & contact" section hosting the email/phone forms.
- `app/u/[id]/page.tsx` — restyle read-only in the `okhor` theme.
- `src/modules/experience/i18n/messages/en/account.ts` and `bn/account.ts` — the `account.profile.*` keys.
- `tests/unit/member-profile.test.ts` — extend the projection assertions.
- `tests/integration/member-profile-pages.test.tsx` — update for the new layout and the moved forms.
- `tests/unit/identity-*.test.ts` / the relevant store test — round-trip `bio`.

**Delete**
- `app/profile/page.tsx` (A5).

---

## Part A — Data, domain, and copy (WP4a)

### Task A1 — Additive `bio` column

**Files:**
- Create `migrations/20261205170000_add_profile_bio.cjs`
- Create `tests/unit/profile-bio-migration.test.ts`

**Interfaces**
- `up(pgm)`: `pgm.addColumn("auth_users", { bio: { type: "text" } })`
- `down(pgm)`: `pgm.dropColumn("auth_users", "bio")`

- [ ] **Step 1 — Write the migration.** Mirror the structure of [`migrations/20261205160000_account_identity_hub.cjs`](../../../migrations/20261205160000_account_identity_hub.cjs) (the `/* eslint-disable camelcase */` header, `exports.up`, `exports.down`). The column is nullable with no default so existing rows stay valid.
- [ ] **Step 2 — Write the migration test.** Follow the fake-PGM harness in [`tests/unit/notifications-migration.test.ts`](../../../tests/unit/notifications-migration.test.ts) (the `MigrationPgm` widening pattern): load `../../migrations/20261205170000_add_profile_bio.cjs` and assert `up` calls `addColumn("auth_users", { bio: { type: "text" } })` and `down` calls `dropColumn("auth_users", "bio")`.
- [ ] **Step 3 — Run it.** `npm run test -- tests/unit/profile-bio-migration.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): add a nullable bio column to auth_users`.

### Task A2 — Domain types and repository round-trip

**Files:**
- Modify `src/modules/identity/domain/auth-types.ts`
- Modify `src/modules/identity/infrastructure/auth-store.ts`
- Modify `src/modules/identity/infrastructure/postgres-auth-repository.ts`
- Modify `src/modules/identity/application/auth-service.ts`

**Interfaces**
- `UserProfile` gains `bio?: string` (owner projection; it is not in the `PublicProfile` exclusion list — bio is public, but the owner view must still carry it).
- `PublicProfile` gains `bio?: string` and `scholar?: PublicScholar`.
- New:
  ```ts
  export type PublicDegree = { degreeType: string; institution: string; year: string };
  export type PublicScholar = { degrees: PublicDegree[] };
  ```
- `updateProfile(actor, input: { displayName?: string; bio?: string })` — persists the changed fields and leaves the rest untouched.
- `getPublicProfile(id)` returns `bio` (from the row) and, when an approved `ScholarVerification` exists for `id`, `scholar: { degrees }` (projected to `PublicDegree` only).

- [ ] **Step 1 — Add the types.** In `auth-types.ts` add `bio?: string` to `UserProfile`, and `bio?: string` + `scholar?: PublicScholar` to `PublicProfile`; add `PublicDegree`/`PublicScholar`. Update the `PublicProfile` doc comment to state that `bio` is member-authored-public and `scholar` is present only when approved (keep `locale` in the exclusion list).
- [ ] **Step 2 — Round-trip in both stores.** Thread `bio` through the in-memory store's create/update/read and through the postgres repository's row↔record mapping (`bio` ↔ `bio`).
- [ ] **Step 3 — Extend `updateProfile`.** Accept and persist `bio`; a missing key leaves the stored value unchanged (mirror how `displayName` is handled today).
- [ ] **Step 4 — Extend `getPublicProfile`.** Select `bio`; do **not** select `locale`. Leave `scholar` computation to a composition-root call (Step 5) so `identity` never imports `verification`.
- [ ] **Step 5 — Show how the composition root attaches `scholar`.** `getPublicProfile` stays verification-free; the pages call `getMyApplication({ id, roles })` (from `@/src/modules/verification/application/verification-service`) and, when `status === "approved"`, spread `scholar: { degrees: app.degrees.map(({ degreeType, institution, year }) => ({ degreeType, institution, year })) }` onto the profile. Document this in the slice note (Part B).
- [ ] **Step 6 — Tests.** Extend [`tests/unit/member-profile.test.ts`](../../../tests/unit/member-profile.test.ts): assert `getPublicProfile` includes `bio` but **not** `locale`/`email`/`phoneNumber`; assert `updateProfile({ bio })` persists and does not clobber `displayName`; assert an unapproved application yields no `scholar` block. Run `npm run test -- tests/unit/member-profile.test.ts`.
- [ ] **Step 7 — Commit.** `feat(identity): project bio and approved scholar degrees on the public profile`.

### Task A3 — Profile edit endpoint field

**Files:**
- Modify `app/api/auth/profile/route.ts`
- Modify `tests/integration/auth-routes.test.ts` (the existing profile PATCH test)

**Interfaces**
- The PATCH body schema gains `bio: z.string().max(280).optional()`.

- [ ] **Step 1 — Extend the schema.** Add `bio` to the zod object already parsed in the route; pass it into `updateProfile`.
- [ ] **Step 2 — Test.** In `tests/integration/auth-routes.test.ts`, extend the profile test to PATCH a `bio` and assert the response/session reflects it; assert a 281-char `bio` is rejected (400).
- [ ] **Step 3 — Run.** `npm run test -- tests/integration/auth-routes.test.ts` → green.
- [ ] **Step 4 — Commit.** `feat(identity): accept bio on PATCH /api/auth/profile`.

### Task A4 — Profile copy (en/bn)

**Files:**
- Modify `src/modules/experience/i18n/messages/en/account.ts`
- Modify `src/modules/experience/i18n/messages/bn/account.ts`

**Interfaces**
- Add (both catalogs): `account.profile.bioEmpty`, `account.profile.bioLabel`, `account.profile.editTitle`, `account.profile.editLead`, `account.profile.editDisplayName`, `account.profile.editBio`, `account.profile.save`, `account.profile.saving`, `account.profile.saved`, `account.profile.verificationBadge` (*"Verified scholar"*), `account.profile.degreesLabel`, `account.profile.localeLabel`, `account.profile.statSaved`, `account.profile.statAuthored`, `account.profile.statThreads`, `account.profile.shareHint`. Bangla mirrors.

- [ ] **Step 1 — Add the keys.** Keep the existing `account.page.profile.*` and `account.nav.*` keys; append the new `account.profile.*` block after them in both files.
- [ ] **Step 2 — Typecheck.** `npm run typecheck` — the `MessageKey` union must accept every new key (a missing mirror in `bn` fails the compile if the catalog is typed as an exhaustive record; fix by adding both).
- [ ] **Step 3 — Commit.** `feat(i18n): add profile hero, stats, and editor keys (en/bn)`.

---

## Part B — UI rebuild (WP4b)

### Task B1 — Profile hero and stats components

**Files:**
- Create `src/modules/identity/ui/profile-hero.tsx`
- Create `src/modules/identity/ui/profile-stats.tsx`

**Interfaces**
- `ProfileHero({ profile: PublicProfile; locale: string | null; labels: ProfileHeroLabels; isOwner: boolean })` where `ProfileHeroLabels = { memberSince; bioEmpty; verificationBadge; degreesLabel; localeLabel }`. Renders: initials avatar, `displayName`, `bio` (or `bioEmpty` for the owner), role line, a `verificationBadge` chip when `profile.scholar`, the `degrees` list (degree · institution · year), and — **owner only** — the `locale`.
- `ProfileStats({ saved: number; authored: number; threads: number; labels: { saved; authored; threads } })`. Renders three stat cells (value + label).

- [ ] **Step 1 — Build `ProfileHero`.** Server component (no `"use client"`). Reuse the initials helper already used by [`ProfileCard`](../../../src/modules/identity/ui/profile-card.tsx) (extract it if it is private to that file) and the `profile-hero*` classes in [`globals.css`](../../../app/globals.css). Keep `ProfileCard` for the public page unless the hero fully supersedes it (prefer replacing `ProfileCard` usage with `ProfileHero` on both pages).
- [ ] **Step 2 — Build `ProfileStats`.** Read-only server component; no data fetching. Use the `okhor` tokens (`font-headline`, `text-on-surface`, `text-on-surface-variant`).
- [ ] **Step 3 — Vitest smoke.** Add a unit test rendering `ProfileHero` with a scholar profile → badge + degrees visible, locale hidden when `isOwner=false`; and with a non-scholar profile → no badge. Add `ProfileStats` → three values render.
- [ ] **Step 4 — Commit.** `feat(identity): add the profile hero and stats components`.

### Task B2 — Rebuild `/account/profile`

**Files:**
- Modify `app/(okhor)/account/profile/page.tsx`
- Create `src/modules/identity/ui/profile-details-form.tsx`
- Modify `app/(okhor)/account/security/page.tsx`

**Interfaces**
- The page resolves, in parallel: `profile` (`getPublicProfile`), `application` (`getMyApplication`), `items`, `threads`, `savedCount`; attaches `scholar` as in A2-Step-5; and passes `ProfileHero`, `ProfileStats`, `ProfileDetailsForm`, `ContentItemList`, and `ThreadList`.
- `ProfileDetailsForm({ initialDisplayName: string; initialBio: string; labels: {...} })` — client; PATCHes `/api/auth/profile` with `{ displayName, bio }`; shows saving/saved/error states; calls `router.refresh()` on success.

- [ ] **Step 1 — Rebuild the page.** Replace the header + `ProfileCard` with `ProfileHero` + `ProfileStats`. Keep the Research-Items and Community-Threads sections (and their `listContentItems`/`listThreadsByAuthor` reads) below the hero. **Remove** `EmailSettingsForm` and `PhoneEnrollmentForm` from this page (A3). The `/library` saved-count line moves into `ProfileStats`; keep a deep link to `/library`.
- [ ] **Step 2 — Build `ProfileDetailsForm`.** `"use client"`; controlled inputs for display name + bio (maxLength 280 with a live counter); disable save when unchanged; on success `router.refresh()`. Receives all strings as props (no `t` in the client bundle).
- [ ] **Step 3 — Move the contact forms.** Add a "Sign-in & contact" section to `app/(okhor)/account/security/page.tsx` that renders `EmailSettingsForm` + `PhoneEnrollmentForm` with the same label wiring the profile page used. Import the viewer there (the security page already has a session read; reuse it).
- [ ] **Step 4 — Security-page copy.** Add `account.security.contactEyebrow`/`contactTitle`/`contactLead` to both catalogs.
- [ ] **Step 5 — Commit.** `feat(account): rebuild the profile tab and move contact settings to security`.

### Task B3 — Restyle `/u/[id]`

**Files:**
- Modify `app/u/[id]/page.tsx`
- Delete `app/profile/page.tsx`

**Interfaces**
- The public page renders `ProfileHero` (`isOwner={false}`) + `ProfileStats` (published-authored count, saved hidden or omitted for non-owners — show only authored + threads) + the published-items list + the members-only thread list (unchanged sign-in prompt for anonymous visitors).

- [ ] **Step 1 — Swap `ProfileCard` → `ProfileHero`** and wrap the page in the existing shell it uses (`marketing-shell` / `PublicTopNav`). Keep `listPublishedItemsByAuthor` and the viewer-gated `listThreadsByAuthor`.
- [ ] **Step 2 — Stats on the public page.** Show `authored` (published) and `threads`; **omit** `saved` (private) and `locale`.
- [ ] **Step 3 — Delete the legacy page.** Remove `app/profile/page.tsx` (the `/profile` redirect in `next.config.ts` remains).
- [ ] **Step 4 — Commit.** `feat(account): restyle the public member profile in the ohor theme`.

### Task B4 — Tests and docs (WP4 close-out)

**Files:**
- Modify `tests/integration/member-profile-pages.test.tsx`
- Create `docs/architecture/profile-slice.md`

- [ ] **Step 1 — Update the page tests.** Assert the rebuilt owner page shows hero + stats and **no** email/phone forms; assert the security page now shows them; assert the public page shows the hero, degrees (scholar) and no locale. Remove the now-false "forms only on owner profile" assertions and relocate them to the security-page test.
- [ ] **Step 2 — Full verification.** `npm run test` (all green), `npm run typecheck` (clean), `npm run lint` (0 errors).
- [ ] **Step 3 — Write the slice note.** `docs/architecture/profile-slice.md`: the `PublicProfile` projection rules (bio public, locale owner-only, scholar iff approved), the composition-root `scholar` attachment, the stats sources, and the contact-form relocation.
- [ ] **Step 4 — Commit.** `test(account): cover the rebuilt profile pages; document the profile slice`.

---

## Self-Review

- **Spec coverage:** §6 avatar/initials (hero), display name (hero), bio (A1–A4, hero + editor), degrees + scholar verification state (A2 + hero badge), locale (owner-only hero), stats saved/authored/threads (B1/B2), public `/u/[id]` restyle (B3), "move settings links out" (A3 + B2-Step-3), en/bn copy (A4). §8.4 legacy `/profile` page delete (B3-Step-3).
- **Privacy:** `PublicProfile` widens only by `bio` (public by design) and `scholar` (approved only); `locale`/contact fields stay owner-only; no `evidenceUrl`/`affiliations`/`portfolio` leaks.
- **Boundaries:** `identity` never imports `verification`; the composition root attaches `scholar`; `t` stays server-side.
- **Migration:** exactly one additive nullable column; `down` drops only it.

## Open Items (confirm before/at implementation)

1. **A1/A2** — is `bio` publicly visible and owner-editable with a 280-char cap? (Default: yes.)
2. **A3** — do the email/phone contact forms belong on `/account/security` or `/account/preferences`? (Default: security.)
3. **A5** — delete `app/profile/page.tsx` now, or keep it as a fallback? (Default: delete.)

## Execution Handoff

Execute **A → B**; run `npm run typecheck` after each task and `npm run test` + `npm run lint` before each commit. Commit per task with Conventional Commits on `development`.
