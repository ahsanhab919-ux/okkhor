# Settings Slice

- Status: `Implemented` (twentieth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [media-ingestion-slice.md](media-ingestion-slice.md) (the nineteenth slice; this is the
  next product surface), [member-profile-slice.md](member-profile-slice.md) (the `/profile` account
  surface and the owner-only email edit this slice widens),
  [password-reset-delivery-slice.md](password-reset-delivery-slice.md) (the account `email` field and
  the `PATCH /api/auth/profile` route this slice extends), [library-slice.md](library-slice.md) (the
  structural template — the last single-table, fully-layered module before this one)

## 1. Purpose

The shared workspace sidebar has always rendered a **dead** `Settings` link: a plain
`<a href="#settings">` in the Workspace section that navigates nowhere. It stands in for the Stitch
"Member Settings" screen (`design-screens/admin-member-settings.html`), which the app has never had
backing for: there is no account-preferences store, no `SETTINGS_STORAGE_DRIVER`, and no route.

Meanwhile two account facts **are** editable but only partly:

- the **account email** is editable on `/profile` through `PATCH /api/auth/profile`
  ([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §6);
- the **display name** is set at registration and never editable.

The Stitch screen groups these into a single "Account" card (Full Name + Email Address) alongside
three preference groups — **Appearance** (archive theme + font size), **Notifications** (email
dispatch / system push / weekly roundups), and **Accessibility** (screen-reader optimization) — over
one Save / Discard footer.

This document is the design/architecture note and Definition of Ready for the **twentieth product
slice — member account settings** — which gives that screen a real home:

- a new protected **`/settings`** page that replaces the sidebar's dead link;
- a **new `settings` module** owning a persisted `MemberPreferences` record (one row per member);
- **identity's** owner-only profile edit **widened** from email-only to display name **and** email,
  reusing the existing `PATCH /api/auth/profile` route;
- two `settings` endpoints (`GET`/`PATCH /api/settings`) — the only new HTTP surface.

It is a **new-module slice**. It adds one module, one table, one page, two endpoints, one client
island, and one small identity widening — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A member can edit their display name and email and set their archive/notification/accessibility preferences in one place, all persisted per member, replacing a sidebar link that went nowhere (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity account + `PATCH /api/auth/profile` (already built, widened here); the protected-workspace shell and the shared sidebar (already built, reused unchanged); the existing `Icon` set (already carries `settings`) |
| Risk level understood | **Low-Medium** — the slice is additive and stores no secrets, but a member must never read or write **another** member's preferences, the account edit must stay owner-only, and an invalid preference must fail loudly rather than silently persist (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member opens `/settings` from the sidebar, edits their display name and email, picks a
theme, drags the font-size slider, flips a couple of notification toggles, and saves. Everything is
persisted per member and re-renders when they return. Discard restores the values the server
rendered. No member ever observes another member's settings.

Acceptance criteria:

- [ ] The sidebar's `Settings` entry links to a real `/settings` page (the dead `#settings` anchor is
      gone), and `/settings` is a protected route (the middleware matcher gains `/settings/:path*`).
- [ ] `GET /api/settings` returns the caller's preferences, and a member who has **never** saved any
      receives the module **defaults** (never `404`) so the screen always has a state to render.
- [ ] `PATCH /api/settings` merges a **partial** update over the member's current preferences and
      returns the stored, complete row; an unmentioned preference is preserved.
- [ ] `PATCH /api/auth/profile` accepts a `displayName` and/or an `email`; an omitted field is left
      untouched, and an empty-string email clears it (the existing email-only contract still holds).
- [ ] A malformed preference (unknown theme, a font size outside `12`–`24`, a non-integer) is rejected
      with `SETTINGS_VALIDATION_FAILED` (`400`), as is an empty preferences body.
- [ ] A member can only ever read and write **their own** preferences; the account edit edits only the
      session's own user.
- [ ] The `/settings` page renders the Account card (Full Name + Email Address), Appearance (a
      three-way Dark/Light/System picker and a `12–24px` font slider), Notifications (email dispatch,
      system push, weekly roundups), and Accessibility (screen-reader optimization), with one
      Save / Discard footer.
- [ ] The migration creates `member_preferences` with a working `down`; the in-memory store mirrors
      the table (get + upsert by user id).
- [ ] Unit tests cover the schema bounds, the defaults, the partial merge, and the member scoping;
      integration tests cover both endpoints, the 401/400 paths, cross-member isolation, the page's
      anonymous redirect, and the save flow.
- [ ] The `/settings` island is the **only** new client code — the page and layout stay server
      components.

## 4. Scope

**In scope:**

- a `MemberPreferences` domain entity and a new `settings` module (domain → application →
  infrastructure → api → ui)
- two use cases: `getPreferences` (defaults when unset) and `updatePreferences` (partial merge + upsert)
- a protected `/settings` page replacing the sidebar's dead link, with one `"use client"` workbench
  island (Account + Appearance + Notifications + Accessibility + Save/Discard)
- **identity widened**: `profileUpdateSchema` + `updateProfile` (display name + email), with
  `PATCH /api/auth/profile` rewired to it (the email-only `setEmail` is kept)
- two endpoints (`GET`/`PATCH /api/settings`), one additive migration creating
  `member_preferences`, and the `SETTINGS_STORAGE_DRIVER` variable

**Amended after this slice shipped — the three rendering preferences are now applied.** When this
slice landed, `theme`, `fontScale`, and `screenReaderOptimized` were **persisted-only** (the first two
deferrals this section used to list). They are now live: the pre-paint theme script resolves `light` /
`system`, the consumer shell reconciles the member's saved set once the viewer resolves and applies it
to `<html>` (`--okkhor-font-scale` + `data-okkhor-a11y`), the `PATCH /api/settings` handler mirrors the
saved theme into the pre-paint theme cookie, and the workbench island re-applies the set on save so a
change is visible without a reload. The application lives in `experience`'s viewer-presentation
helpers (`experience/ui/consumer/theme.ts`, `viewer-preferences.ts`), which this module's island now
imports (§4, §8, §13 decision 5).

**Explicitly out of scope (deferred):**

- **avatar upload** — the Stitch "Profile Avatar" card is a live image upload; there is no avatar
  field and no `media` wiring here, so it is omitted rather than faked. The member's avatar *is*
  rendered — a generated mark derived from their `id` in `identity/ui/member-avatar.ts` — but it is
  identity's, not a preference, so this module still stores no avatar and adds no column
  ([profile-slice.md](profile-slice.md) §13 decision 10).
- **the Security sub-nav and the change-password flow** — the Stitch left nav lists Security; there is
  no change-password use case (password reset is out-of-band, by SMS/email), so it is deferred.
- **the Billing sub-nav, the "Free Tier Active" card, and "Upgrade to Pro"** — there is no payments
  domain, so they are omitted.
- **preference-driven notification suppression** — the notification toggles persist a member's intent,
  but the `notifications` producers **do not yet** read them (muting a type is a follow-up that must
  join `notifications`, deferred per [notifications-slice.md](notifications-slice.md) §4).
- **localization of the settings copy** — a single English template this slice.
- **an admin/system settings surface** — the existing `/admin/settings` report is a **read-only**
  composition of what the platform can already honour ([module-boundaries.md](module-boundaries.md)
  §6); this slice is member-scoped only and adds no editable system setting.

Keeping the slice to one module, one table, and one widened identity route keeps it on `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/settings/domain/settings-types.ts`:

| Type | Fields |
| --- | --- |
| `ArchiveTheme` | `"dark" \| "light" \| "system"` |
| `MemberPreferences` | `{ userId; theme; fontScale; emailDispatch; systemPush; weeklyRoundups; screenReaderOptimized; updatedAt }` |
| `SettingsActor` | `{ id; roles }` (resolved from identity at the composition root) |
| `UpdatePreferencesInput` | a partial of the six preference fields (every field optional) |

Repository contract (`SettingsRepository`):

| Method | Contract |
| --- | --- |
| `getPreferences(userId)` | The member's row, or `undefined` when they have never saved |
| `upsertPreferences(preferences)` | Insert or overwrite the member's single row and return it |

The in-memory `SettingsStore` holds `preferences: Map<string, MemberPreferences>` keyed by `userId`.

Notes:

- **Preferences have no surrogate id.** Their identity is `userId` (one row per member), so there is
  no separate `id` column and no `createdAt` — only `updatedAt`, bumped on every write.
- **The display name and email are not stored here.** They live in `identity` (`auth_users`) and are
  edited through identity's own route; this entity holds **only** what the `settings` module owns,
  so there is no duplicated member identity ([module-boundaries.md](module-boundaries.md) §6).
- **Defaults live in one place.** `settings-config.ts` exports the default constants and
  `createDefaultPreferences(userId, updatedAt)`; the selector, the memory path, the postgres path, and
  the page all read that single source of truth, mirroring the other modules' `*-config.ts` pattern.

**Identity — one widened use case** (`src/modules/identity/application/auth-service.ts`):

| Function | Contract |
| --- | --- |
| `updateProfile(actor, input)` | `({ id }, { displayName?, email? }) => Promise<UserProfile>` — validates `profileUpdateSchema` (at least one field), edits the session's own user, and returns the sanitized profile. `displayName` is set when present; `email` is set when the key is present (an empty string clears it) and left untouched when absent. `setEmail` is **kept** unchanged. |

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the standard
error envelope). Both settings endpoints require **only an authenticated session** and are
**owner-scoped** to that session's member. The profile route's **body is widened** without changing
its path or response shape.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/settings` | The caller's account preferences (defaults when unset) | session |
| `PATCH` | `/api/settings` | Merge a partial preferences update | session |

### 6.1 `GET /api/settings`

- **Request:** no body.
- **Success** `200`: `{ "preferences": { "…MemberPreferences…" } }` — the caller's preferences, or the
  module defaults when they have never saved.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SETTINGS_UNKNOWN` (500).

### 6.2 `PATCH /api/settings`

- **Request:** a partial `MemberPreferences` body — any subset of `theme` (`"dark" | "light" |
  "system"`), `fontScale` (integer `12`–`24`), `emailDispatch`, `systemPush`, `weeklyRoundups`, and
  `screenReaderOptimized`. At least one field is required; unknown keys are ignored.
- **Success** `200`: `{ "preferences": { "…MemberPreferences…" } }` — the stored, complete row after
  the merge.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SETTINGS_VALIDATION_FAILED` (400 — an empty body, an unknown
  theme, or an out-of-range/non-integer font size), `SETTINGS_UNKNOWN` (500).

### 6.3 Changed endpoint (body widened; path and response unchanged)

- `PATCH /api/auth/profile` ([api-contracts.md](api-contracts.md) §4.33) — now also accepts a
  `displayName` alongside the `email`; the request is `{ "displayName"?: "…", "email"?: "…" }` with at
  least one field. The response (`{ "user": { … } }`) and the error codes (`AUTH_UNAUTHORIZED`,
  `AUTH_VALIDATION_FAILED`) are unchanged. The email-only contract still holds, including the
  empty-string-clears rule.

### 6.4 Error codes

New codes, whose executable source of truth is
`src/modules/settings/domain/settings-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SETTINGS_VALIDATION_FAILED` | 400 | The preferences body failed schema validation (empty, unknown theme, or font size out of range) |

`AUTH_UNAUTHORIZED` and `SETTINGS_UNKNOWN` are the module's reused envelope codes; the profile route
keeps `AUTH_*` codes.

## 7. Authorization Model

- **Preferences are owner-only.** Both endpoints resolve the acting member (`resolveSettingsActor`)
  and the service reads and writes **only** by that member's id. There is no member id in any request
  body, so a caller cannot address another member's row.
- **The account edit stays owner-only and self-scoped.** `updateProfile` edits only the session's own
  user, exactly as `setEmail` did; it takes no target id, so it cannot be pointed at another account
  ([api-contracts.md](api-contracts.md) §4.33).
- **The page re-checks the session defensively.** The edge middleware gates `/settings`, and the page
  resolves the viewer again server-side and redirects to `/auth?next=/settings` when absent, so the
  surface never renders for an anonymous visitor; the endpoint independently returns `401`
  (`ADR-001`: authorization is enforced at server boundaries, never by the client).
- **Preferences are not secrets, but they are personal.** The row stores a member's display choices
  only — no password, token, or contact point — so it carries no secret; it is still scoped per
  member and never exposed to another.
- **Composition root.** The endpoints resolve the actor with a new
  `app/api/settings/settings-actor.ts` (mirroring `app/api/library/library-actor.ts`); the page
  resolves the viewer with `app/settings-session.ts`. The `settings` module imports identity **types
  only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/settings/
  domain/         settings-types.ts        (new: ArchiveTheme/MemberPreferences/SettingsActor/
                                           SettingsRepository/SettingsStore)
                  settings-errors.ts        (new: SETTINGS_* codes + SettingsError)
                  settings-config.ts        (new: default constants + resolveSettingsRepositoryDriver
                                           + createDefaultPreferences)
                  settings-schemas.ts       (new: updatePreferencesSchema — partial update)
  application/    settings-service.ts      (new: getPreferences, updatePreferences)
  infrastructure/ settings-repository.ts   (new: driver selector)
                  settings-store.ts          (new: in-memory repository)
                  postgres-settings-repository.ts (new: SQL repository)
  api/            settings-http.ts         (new: response + error shaping)
  ui/             settings-workbench.tsx   (new: "use client" workbench island)
src/modules/identity/
  domain/         auth-schemas.ts          (change: + profileUpdateSchema / ProfileUpdateInput)
  application/    auth-service.ts          (change: + updateProfile; setEmail kept)
src/modules/experience/
  ui.tsx                                   (change: the sidebar's dead #settings anchor → /settings Link)
app/
  api/settings/settings-actor.ts           (new: composition-root actor helper)
  api/settings/route.ts                    (new: GET + PATCH — the account preferences)
  api/auth/profile/route.ts                (change: PATCH rewired from setEmail to updateProfile)
  settings-session.ts                      (new: composition-root viewer, mirrors library-session.ts)
  settings/layout.tsx                      (new: the protected shell)
  settings/page.tsx                        (new: the workbench page)
app/globals.css                            (change: + the .settings-* block)
middleware.ts                              (change: + "/settings/:path*")
migrations/20261129120000_create_member_preferences.cjs  (new: the member_preferences table)
```

- **One new module, one new edge.** `settings` owns a member-facing product concern (their account
  preferences), so it is a module of its own rather than a widening of `identity` — the preferences
  are not authentication state. It depends on `platform` (the shared Postgres pool config — the same
  single edge every storage module has) and imports identity **types only**, so it adds no
  module-to-module behaviour edge.
- **Amended — the island imports `experience`'s viewer-presentation helpers.** Applying the three
  rendering preferences to the live document is `experience`'s concern, not this module's: the shell
  (`experience/ui/consumer/consumer-shell.tsx`) and this slice's workbench island must agree on *how*
  a theme/font-scale/a11y choice paints, so they share one vocabulary —
  `experience/ui/consumer/theme.ts` and `viewer-preferences.ts`. The island therefore gains a
  `settings/ui → experience/ui` **presentation** import (a one-way edge in the same direction the rest
  of the app already uses: `experience` → `identity`/`platform`; `settings` adds no new *behaviour*
  dependency and no cycle). The cookie mirror stays in `app/api/settings/route.ts`, i.e. the
  composition root (§4).
- **The account edit joins at identity's existing route.** Rather than add a second owner-edit route,
  `app/api/auth/profile/route.ts` widens its `PATCH` to `updateProfile`, so the Stitch "Full Name +
  Email" card has real backing and the email-only path does not regress. This is a **widening of an
  existing identity public surface**, not a new edge.
- **The page is composed in `app/**`.** `app/settings/page.tsx` resolves the viewer (through identity)
  and the preferences (through `settings`) and passes them to the island as plain props — the
  composition-root pattern the rest of the app uses.
- **One client island.** `settings-workbench.tsx` is the only `"use client"` file the slice adds
  (`useState` + two `PATCH` fetch calls); the page, layout, and session helper stay server components
  ([server-vs-client-components.md](server-vs-client-components.md) §5).

## 9. Persistence and Migration

New migration `migrations/20261129120000_create_member_preferences.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table).

### 9.1 `member_preferences` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `user_id` | `text` | primary key |
| `theme` | `text` | not null (`dark` \| `light` \| `system`) |
| `font_scale` | `integer` | not null (`12`–`24`) |
| `email_dispatch` | `boolean` | not null |
| `system_push` | `boolean` | not null |
| `weekly_roundups` | `boolean` | not null |
| `screen_reader_optimized` | `boolean` | not null |
| `updated_at` | `text` | not null |

- `user_id` **is** the primary key (one row per member), so **no** secondary index is needed — the
  upsert and the read both key on it — and there is **no cross-table foreign key**: it stores a bare
  member id as `text`, matching `author_id`/`recipient_id`/`owner_id`.
- Every column is **new** (a brand-new table), so the migration rewrites no existing row and adds no
  locks beyond the `create table`.

**Queries:**

- **Read:** `select … from member_preferences where user_id = $1 limit 1`.
- **Upsert:** `insert … on conflict (user_id) do update set theme = …, font_scale = …, … ,
  updated_at = … returning *`.

The in-memory path mirrors both: `preferences: Map<string, MemberPreferences>` keyed by `userId`, a
`getPreferences` map lookup, and an `upsertPreferences` that sets the map entry and returns it.

### 9.2 Configuration

| Variable | Meaning | Default |
| --- | --- | --- |
| `SETTINGS_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `settings` module's repository, exactly like the other modules' storage drivers | `auto` |

- `docs/configuration.md` gains the storage variable, and `.env.example` gains the same, matching the
  other modules. **No other configuration is added.**

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a preference is text and, as built, stores no avatar.
- **`ADR-005` (Redis)** — no caching or rate limiting; preferences are durable PostgreSQL (and an
  in-memory map in tests).
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the settings surface is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (PostgreSQL — one new table) and `ADR-009` (NB-UX — the accessibility choices the
screen exposes), plus the already-built `identity` account surface.

## 11. Testing Plan (`§7.3`)

- **Unit (schemas):** `updatePreferencesSchema` rejects an empty body, an unknown theme, and a font
  size below `12`, above `24`, or non-integer; it strips unknown keys and accepts a single field.
- **Unit (service):** `getPreferences` returns the module defaults for a member who has never saved;
  `updatePreferences` merges a partial over the stored row and preserves unmentioned fields, and
  scopes each member's row separately; an empty payload raises
  `SETTINGS_VALIDATION_FAILED` (`400`).
- **Unit (identity):** `updateProfile` renames the display name while leaving an omitted email
  untouched; a both-fields update sets the new email; an empty-string email clears it while preserving
  the display name; an empty payload raises `AUTH_VALIDATION_FAILED` (`400`).
- **Unit (memory store):** `upsertPreferences` inserts then overwrites by user id, and
  `getPreferences` reads it back.
- **Integration (routes):** `401` unauthenticated on `GET` and `PATCH`; the defaults on a first `GET`;
  a partial `PATCH` persists and preserves unmentioned fields across a second `PATCH`; a `400` for an
  empty or out-of-range body (`SETTINGS_VALIDATION_FAILED`); cross-member isolation. The profile route
  keeps its existing email cases and gains a display-name case.
- **Component:** `/settings` redirects an anonymous visitor to `/auth?next=/settings`; a signed-in
  member renders the four sections with their current values; the shell renders the workspace chrome;
  the workbench Save fires **both** the profile `PATCH` and the settings `PATCH`, and Discard restores
  the server-rendered values.
- **Integration (migration):** the migration `up` creates `member_preferences` (columns and PK) and
  `down` drops it.
- **Manual:** run with `SETTINGS_STORAGE_DRIVER=memory`; register a member; open `/settings` from the
  sidebar; change the display name, theme, and a toggle; Save; reload and confirm the values persist;
  Discard and confirm they revert.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| One member reads or writes **another member's** preferences | **High** | Both endpoints are owner-scoped by the session's member id and no member id is accepted from the body; a test asserts cross-member isolation (§7) |
| The widened profile route lets a caller **edit another account** | **High** | `updateProfile` edits only the session's own user and takes no target id; it stays behind the existing owner-only `PATCH` (§7) |
| A **malformed preference** silently persists (a bad font size or theme) | Medium | `updatePreferencesSchema` bounds the font scale to `12`–`24` integers and the theme to the three values, and an empty body is rejected; a failure is a `400`, never a silent write (§6, §11) |
| A member's saved `theme`/`fontScale` is **not yet applied**, so the control looks inert | ~~Medium~~ **Resolved** | The rendering pass has since landed (§4 amendment): the pre-paint script resolves the theme, the shell applies the saved set to `<html>`, the PATCH mirrors the cookie, and the island re-applies on save — so the control is no longer inert (§13) |
| The account edit **regresses** the existing email-only flow | Medium | `setEmail` is kept and the route is rewired to `updateProfile`, which preserves the empty-string-clears rule and leaves an omitted email untouched; the existing email tests still pass (§11) |
| A **new module** adds cross-module coupling or a cycle | Low | `settings` depends on `platform` (the leaf) and imports identity **types only**; the account edit widens an existing identity route rather than adding an edge. The one presentation import it now has (`settings/ui → experience/ui`, §8) is one-way, on the same axis the app already uses, and adds no cycle (§8) |
| The screen exposes a control the platform **cannot honour** (avatar, Security, Billing) | Low | Those Stitch sections have no backing and are omitted rather than faked; the page documents the omission (§4) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is
> the resolved form of the Definition of Ready.

1. **Surface — a new protected `/settings` page replacing the dead link.** The sidebar's `Settings`
   entry becomes a real `/settings` route (the `#settings` anchor is replaced with a `Link`); the
   middleware matcher gains `/settings/:path*`, and the page re-checks the session server-side (§3, §7).
2. **Preferences — a new `settings` module with one row per member.** A member's account preferences
   are a product domain of their own, so they live in a dedicated module (domain → application →
   infrastructure → api → ui) with a `member_preferences` table keyed by `user_id` — not in `identity`
   (which owns authentication) and not in `platform` (the domain-free leaf) (§5, §8, §9).
3. **Account edit — widen identity's existing `PATCH /api/auth/profile`.** Rather than add a second
   owner-edit route, the profile `PATCH` is widened from email-only to display name **and** email
   through a new `updateProfile` use case, keeping `setEmail` intact so nothing regresses. The
   response and error codes are unchanged (§5, §6.3, §8).
4. **Defaults — a real default row, never a `404`.** A member who has never saved sees the module
   defaults (`createDefaultPreferences`), so the screen always has a state to render; the row is
   created on first save (§3, §5).
5. **Scope — persist the preference, and (now) apply it.** The theme, font-size, and
   screen-reader choices are persisted and round-tripped, and — as amended in §4 — they are now
   applied to the live document by `experience`'s viewer-presentation helpers, which the island and
   the shell share. The avatar upload, the Security/Billing sub-navs, and the notification-suppression
   wiring stay deferred; nothing is faked (§4).
6. **Island — one `"use client"` workbench.** The Account/Appearance/Notifications/Accessibility
   controls over one Save/Discard footer are a single leaf island; the page and layout stay server
   components (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the two
`/api/settings` endpoints, the widened `PATCH /api/auth/profile` body, and the new
`SETTINGS_VALIDATION_FAILED` code), [data-models.md](data-models.md) (the `MemberPreferences` type,
the `member_preferences` table, the repository and store, and the `SETTINGS_STORAGE_DRIVER`),
[module-boundaries.md](module-boundaries.md) (the new module, its single `platform` edge, and the
widened identity route), [system-overview.md](system-overview.md) (the module map and the `/settings`
surface), [server-vs-client-components.md](server-vs-client-components.md) (the
`settings-workbench.tsx` island), [configuration.md](../configuration.md) and
[.env.example](../../.env.example) (the one new storage variable), and the [index](README.md) entry are
updated; the middleware matcher gains `/settings/:path*`; the migration is added with a working
`down`; and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `member_preferences`) → settings domain (`ArchiveTheme`/
`MemberPreferences`/`SettingsActor`/repository/store types → `SettingsError` and the `SETTINGS_*`
codes → `settings-config.ts` defaults → `updatePreferencesSchema`) → infrastructure (memory store:
`getPreferences`, `upsertPreferences`, then the driver selector and the PostgreSQL repository in the
same order) → application (`getPreferences` defaults-on-miss, then `updatePreferences` merge +
upsert) → the identity widening (`profileUpdateSchema`, `ProfileUpdateInput`, `updateProfile`, then
rewire the profile `PATCH`) → the settings endpoints (`app/api/settings/settings-actor.ts` and
`route.ts`) → the `/settings` page (`app/settings-session.ts`, `layout.tsx`, the
`settings-workbench.tsx` island, `page.tsx`) → the sidebar link, the middleware matcher, and the
`.settings-*` CSS → tests → docs update. Follow the order used by the library and
member-reporting slices ([library-slice.md](library-slice.md) §15,
[member-reporting-slice.md](member-reporting-slice.md) §15).
