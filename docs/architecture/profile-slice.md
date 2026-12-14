# Profile Slice

- Status: `Implemented` (Account & Identity Hub work package 4 — decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Spec: [2026-12-05-account-identity-hub-design.md](../archive/superpowers/specs/2026-12-05-account-identity-hub-design.md)
  §6 (WP4), §8.4 (legacy route retirement)
- Predecessors: [member-profile-slice.md](member-profile-slice.md) (introduced `/profile` and
  `/u/[id]` plus the `PublicProfile` projection this note extends),
  [settings-slice.md](settings-slice.md) (the Hub shell that hosts the Profile and Security tabs),
  [scholar-verification-slice.md](scholar-verification-slice.md) (the `ScholarVerification` degrees
  the hero reads)

## 1. Purpose

The [member-profile slice](member-profile-slice.md) made authorship addressable and shipped two
surfaces — `/profile` (your own) and `/u/[id]` (another member's) — but it delivered **read-only,
unstyled** holding pages: a name, a role badge, a member-since line, and two activity lists. It
deliberately deferred everything about *who you are* — an avatar, a bio, your degrees, your language
— and it left the account email/phone forms sitting on the profile page as interim chrome.

WP4 rebuilds both surfaces in the `okhor` design system so a profile actually represents a member:

- a **hero** with an initials avatar, the display name, the member-authored **bio**, the **role**
  line, the scholar **verification badge** and projected **degrees** (approved members only), the
  **locale** (owner only), and a member-since line;
- a **stats strip** — saved / authored research items / authored threads;
- a **details editor** (display name + bio) on your own profile; and
- a **relocated contact section** — the email and phone forms move off the profile page onto the
  Security tab, because the email is the account identifier and recovery channel.

This is a **presentation-and-projection slice**: it widens the existing `PublicProfile` projection by
two fields, adds **one additive nullable column**, and renders existing read surfaces. It introduces
**no new module, no new domain entity, no new HTTP endpoint, and no new infrastructure**.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A member's profile shows who they are (avatar, bio, degrees, verification, language) and what they have contributed (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity projection, content/community/library read surfaces, the verification module, and the Hub shell (all already built); no new infrastructure (§10) |
| Risk level understood | **Low** — additive column + projection plus presentational components; the notable risk is widening a public projection, mitigated by the privacy rules in §7 and §12 |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member's profile reads like a person, not a row. On **`/account/profile`** the member
sees a hero (initials avatar, display name, bio, role, degree/verification, their language, and
member-since), a saved / authored / threads stat strip, an inline editor for display name and bio,
and their research items and threads — with email and phone management **gone** from the page. Anyone
can open **`/u/[id]`** and see the same hero (minus the owner-only locale) and the member's public
footprint.

Acceptance criteria:

- [ ] `/account/profile` renders the hero: initials avatar, display name, bio (or an empty-state hint
      for the owner), the role line, and the member-since date.
- [ ] The hero renders the scholar verification badge and the projected degrees **iff** the member
      holds an `approved` `ScholarVerification`; `draft` / `submitted` / `rejected` / absent members
      show neither.
- [ ] The hero renders the member's locale **only** for the owner (`isOwner`); `/u/[id]` never
      renders it.
- [ ] `/account/profile` renders a stat strip with the member's saved count, authored research-item
      count, and authored thread count.
- [ ] `/account/profile` renders a details editor that saves display name + bio via
      `PATCH /api/auth/profile` (bio capped at 280 characters) and refreshes on success.
- [ ] `/account/profile` renders **no** email or phone form; those forms render on `/account/security`
      under a "Sign-in & contact" section.
- [ ] `/u/[id]` renders the hero (no locale) and the stats strip with the authored (published) count
      and — for a signed-in viewer only — the thread count; saved is never shown.
- [ ] `/u/[id]` shows the thread list for a signed-in viewer and a sign-in prompt for an anonymous
      visitor; the published-items list renders for everyone.
- [ ] `/u/[id]` for an unknown id returns `404` (`notFound()`); the `/profile` legacy page is deleted
      (the edge redirect to `/account/profile` remains).
- [ ] No profile view exposes `email`, `phoneNumber`, `locale` (to a non-owner), `lastLoginAt`,
      `updatedAt`, `passwordUpdatedAt`, or the verification `evidenceUrl` / `affiliations` /
      `portfolio`.
- [ ] Unit tests cover the projection and the hero/stats components; integration tests cover both
      pages (owner, public/anonymous, signed-in viewer, empty, unknown member, scholar round-trip).

## 4. Scope

**In scope:**

- `auth_users.bio` — one additive nullable column (max 280 enforced in the schema, not the DB).
- `PublicProfile` widened by `bio?` (member-authored, public) and `scholar?` (approved only); the
  `PublicDegree` / `PublicScholar` view types.
- `getPublicProfile` projects `bio`; `updateProfile` persists `bio`; both stores round-trip it.
- `PATCH /api/auth/profile` accepts `bio`.
- the `account.profile.*` and the `account.security.contact*` en/bn catalog keys.
- the `ProfileHero`, `ProfileStats`, and `ProfileDetailsForm` components; the rebuilt
  `/account/profile`; the restyled `/u/[id]`; the relocated contact section on `/account/security`.
- deletion of the dead legacy `app/profile/page.tsx`.

**Explicitly out of scope (deferred):**

- avatar uploads / media — no `ADR-003` / R2: there is no avatar field and no upload. The avatar is
  not plain initials either, though: it is a **generated** mark — the member's initials over one of a
  curated set of brand-adjacent hues, picked deterministically from the member's own `id` by
  `identity/ui/member-avatar.ts`, shared with the account chrome's `ScholarAvatar`. No picker, no
  column, no storage (§13 decision 10).
- editing locale, email, or phone from the profile page (email/phone move to Security; locale is a
  preference).
- a member directory, follows, or reputation beyond the existing roles.
- pagination or infinite scroll of the profile activity lists — a single capped list remains the
  baseline.

Keeping the slice to an additive column plus read projections keeps it on `ADR-004` and the
already-built modules, and triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

No new domain entity. The identity module's public projection widens; the owner projection gains one
optional field.

**Identity** (`src/modules/identity/domain/auth-types.ts`):

| Type | Change | Note |
| --- | --- | --- |
| `UserProfile` | `+ bio?: string` | Owner projection; a member-authored, publicly visible field |
| `PublicProfile` | `+ bio?: string`, `+ scholar?: PublicScholar` | The only member shape a profile page may render; still excludes `email`, `phoneNumber`, `locale`, `lastLoginAt`, `updatedAt`, `passwordUpdatedAt` |
| `PublicDegree` (new) | `{ degreeType: string; institution: string; year: string }` | A single publicly renderable degree — no evidence link, no contact data |
| `PublicScholar` (new) | `{ degrees: PublicDegree[] }` | Present only when the member holds an `approved` verification |

**Verification** — unchanged. The `scholar` block is derived from the existing `ScholarVerification`
`degrees`, but `identity` never imports `verification`; the composition root attaches it (§8).

**Content / Community / Library** — unchanged. The pages read the author-scoped and count surfaces
the [member-profile slice](member-profile-slice.md) already added
(`listContentItems`, `listPublishedItemsByAuthor`, `listThreadsByAuthor`, `countSavedItems`).

## 6. API Contracts

**No new HTTP endpoint.** Both profile pages are server components that read the module services
directly at the composition root. One existing endpoint is extended:

| Endpoint | Change |
| --- | --- |
| `PATCH /api/auth/profile` | The body schema gains `bio: z.string().trim().max(280).optional()`. A body that supplies none of `displayName` / `bio` / `email` is rejected. |

`api-contracts.md` gains only a note on the widened PATCH body; the profile read surfaces have no
client mutation beyond that one endpoint, so the new error-code set is empty.

## 7. Authorization and Privacy Model

The profile's privacy contract is enforced by the **shape** of `PublicProfile`, not by per-page
filtering: a page can only render what the projection carries.

- **Bio is public.** A member authors their own bio and it is shown on both their own and their
  public profile. It is editable **only** by the owner, via the authenticated `PATCH
  /api/auth/profile`.
- **Locale is owner-only.** `locale` is deliberately absent from `PublicProfile`; the owner profile
  renders it from the session `UserProfile`, never from the public projection. `/u/[id]` always
  passes `locale={null}`.
- **Degrees are public only when approved.** The `scholar` block is present **iff** the member holds
  an `approved` `ScholarVerification`; `draft` / `submitted` / `rejected` / absent yields
  `scholar: undefined`. Only `degreeType` / `institution` / `year` are projected — never
  `evidenceUrl`, `affiliations`, `portfolio`, or contact fields.
- **Contact fields never leave the owner.** `email` and `phoneNumber` are not on `PublicProfile` and
  are not rendered on either profile page; they live on `/account/security` and are read from the
  session viewer.
- **Stats respect the viewer.** `saved` is private (owner only); the thread count on `/u/[id]` is
  rendered only for a signed-in viewer (community is a members-only surface), matching
  [member-profile-slice.md](member-profile-slice.md) §7.
- **Composition root.** The viewer is resolved in `app/**`; the content, community, library, and
  verification modules are joined only there, and identity's projection stays verification-free.

## 8. Module Placement and Dependencies

```
migrations/
  20261205170000_add_profile_bio.cjs            (+ nullable auth_users.bio)
src/modules/identity/
  domain/auth-types.ts                          (+ UserProfile.bio, PublicProfile.bio/scholar,
                                                   PublicDegree, PublicScholar)
  application/auth-service.ts                   (getPublicProfile projects bio; updateProfile bio)
  infrastructure/auth-store.ts                  (bio round-trip)
  infrastructure/postgres-auth-repository.ts    (bio row<->record mapping)
  ui/profile-hero.tsx                           (server: avatar, name, bio, badge, degrees, locale)
  ui/profile-stats.tsx                          (server: saved / authored / threads cells)
  ui/profile-details-form.tsx                   (client: display name + bio -> PATCH)
app/
  profile-scholar.ts                            (attachPublicScholar: composition-root scholar attach)
  (site)/[locale]/account/profile/page.tsx              (rebuilt: hero + stats + editor + activity lists)
  (site)/[locale]/account/security/page.tsx             (hosts the moved email/phone "Sign-in & contact")
  u/[id]/page.tsx                               (restyled read-only public profile)
  api/auth/profile/route.ts                     (PATCH body gains bio)
```

- **`identity` owns the member projection.** It is the only module that reads the member row, and it
  builds both `UserProfile` (owner) and `PublicProfile` (public).
- **The composition root attaches `scholar`.** `app/profile-scholar.ts` reads
  `getMyApplication({ id, roles })` from the verification module and, when `status === "approved"`,
  spreads `scholar: { degrees }` onto the profile. `identity` and `verification` never import each
  other; both pages call the helper.
- **The stats are read in the composition root** and passed down as plain numbers, so no module
  depends on another (§9).
- **`t` stays server-side** (`ADR-002`): every rebuilt server component resolves strings with `t`
  and passes them to the hero, the stats strip, and the client editor as `labels` props. The client
  editor receives strings only, never keys.

## 9. Persistence and Queries

**One additive column.** `auth_users` gains a nullable `bio text`; existing rows stay valid and the
`down` drops exactly that column. The column inherits the table's existing
`"auth_users_app_all"` RLS policy, so no policy is added.

**Stats sources** (all read at the composition root, passed as numbers):

| Stat | Source | Owner page | Public page |
| --- | --- | --- | --- |
| `saved` | `countSavedItems(viewer)` (library) | shown | omitted (private) |
| `authored` | `listContentItems(viewer).length` (owner, incl. drafts) / `listPublishedItemsByAuthor(id).length` (public) | shown | shown |
| `threads` | `listThreadsByAuthor(id).length` (community) | shown | shown only to a signed-in viewer |

The hero's member-since line is rendered from `PublicProfile.createdAt`; the bio from
`PublicProfile.bio`. Queries are the ordinary read selectors the predecessor slice added — no driver
or query-plan change.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no avatar uploads; the avatar is a generated mark (initials over a curated hue).
- **`ADR-005` (Redis)** — no caching; the pages are dynamic server renders.
- **`ADR-006` (Qdrant)** — no semantic discovery.
- **`ADR-007` (offline)** — profiles are online-only.
- **`ADR-008`** — no calendar or scheduling behaviour.

Uses only `ADR-004` (PostgreSQL) and the already-built identity, content, community, library, and
verification modules.

## 11. Testing Plan (`§7.3`)

- **Unit — migration:** `tests/unit/profile-bio-migration.test.ts` asserts the migration adds the
  nullable `bio` column and the `down` drops it.
- **Unit — projection:** `tests/unit/member-profile.test.ts` asserts `getPublicProfile` includes
  `bio` but **not** `locale` / `email` / `phoneNumber`; `updateProfile({ bio })` persists without
  clobbering `displayName`; an unapproved application yields no `scholar` block.
- **Unit — components:** `tests/unit/profile-hero.test.tsx` covers the badge + degrees for an
  approved scholar, no badge otherwise, locale hidden when `isOwner=false` and shown when owner, the
  owner-only empty-bio hint, the deterministic initials avatar mark, and the stats cells (including
  their omission when a value is absent). `tests/unit/member-avatar.test.ts` covers the avatar
  derivation itself (determinism, spread across the curated set, initials).
- **Integration — routes:** `tests/integration/auth-routes.test.ts` covers `PATCH
  /api/auth/profile` with `bio` and rejects a 281-character bio.
- **Integration — pages:** `tests/integration/member-profile-pages.test.tsx` covers the owner page
  (hero + stats + editor + activity lists, and **no** contact forms), the security page (hosts the
  email/phone forms), the public page (hero without locale, sign-in prompt when anonymous, thread
  list for a signed-in viewer), the unknown-member `404`, and a scholar round-trip
  (create → submit → approve → badge + degrees visible, locale hidden).
- **Manual:** sign in, open `/account/profile`, edit bio, confirm it appears on `/u/[id]`, and
  confirm no email or phone is reachable on the public route.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| Widening `PublicProfile` leaks a private field onto a public route | **High** | Only `bio` (public by design) and `scholar` (approved only) are added; `locale` / contact fields stay out of the projection (§7); tests assert the sensitive fields are absent |
| Unapproved scholar degrees become publicly visible | Medium | `attachPublicScholar` returns the profile unchanged unless `status === "approved"`; only `degreeType` / `institution` / `year` are projected, never the evidence URL or portfolio |
| The editor writes through an over-permissive endpoint | Medium | The PATCH schema caps the bio at 280 characters and requires at least one field; the endpoint resolves the owner from the session, never from the body |
| Owner and public surfaces drift | Low | Both render the same `ProfileHero` / `ProfileStats`; only the data scope differs, and the hero gates the owner-only bits behind `isOwner` |
| Deleting the legacy `/profile` page breaks the redirect | Low | The 308 redirect lives in `next.config.ts`, independent of the deleted page file |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner; this is the resolved form of the
> Definition of Ready.

1. **Bio is member-authored, public, owner-editable, 280-character cap.** Stored as a nullable
   `auth_users.bio`; rendered on both profiles; edited only via `PATCH /api/auth/profile`.
2. **Degrees are public only when the application is `approved`.** The composition root attaches the
   `scholar` block from the verification module; a non-approved member shows no badge or degrees.
3. **Locale is owner-only.** It is rendered from the session `UserProfile` on the owner page and is
   never part of `PublicProfile`, so `/u/[id]` cannot render it.
4. **The details editor edits display name + bio, not email/phone.** Those move to Security because
   the email is the account identifier and recovery channel.
5. **The contact forms live on `/account/security`** under a "Sign-in & contact" section.
6. **Stats are counts in the strip; the full lists stay below.** `saved` is owner-only; the thread
   count on the public page is viewer-gated.
7. **Stats are composition-root reads.** The counts come from the library / content / community read
   surfaces and are passed down as plain numbers; no module depends on another.
8. **The legacy `app/profile/page.tsx` is deleted.** The edge redirect to `/account/profile` remains.
9. **No new HTTP endpoint and no new infrastructure.** One additive column, one extended PATCH body,
   and presentational components.
10. **The avatar is a generated mark, not an upload and not bare initials.** `UserProfile`/
   `PublicProfile` carry no image, so `identity/ui/member-avatar.ts` derives a stable mark from the
   member's own `id`/`displayName`: the monogram over one of a curated set of brand-adjacent
   gradients (FNV-1a hash → index). It is pure and framework-free, so `ProfileHero` and the account
   chrome's `ScholarAvatar` render the same mark; there is no picker, no avatar column, no object
   storage, and no migration.

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; unit, integration, and
component tests are added; the additive `bio` migration is added and reversible; the affected
downstream docs ([data-models.md](data-models.md),
[server-vs-client-components.md](server-vs-client-components.md),
[module-boundaries.md](module-boundaries.md), [api-contracts.md](api-contracts.md)) reflect the new
projection and the moved contact section; and this note's status is `Implemented`.
`configuration.md` and `.env.example` are **not** touched — no driver or env var is added.

## 15. Recommended Implementation Order

Spec → (already built) member-profile read surfaces → additive `bio` migration → identity projection
types → store/repository round-trip → `updateProfile` / `getPublicProfile` `bio` → `PATCH` schema →
en/bn catalog → `ProfileHero` + `ProfileStats` → rebuild `/account/profile` + `ProfileDetailsForm` →
move the contact forms to `/account/security` → restyle `/u/[id]` + delete the legacy page → tests →
this note. Execute the data/domain/copy part before the UI part; the UI part depends on it.
