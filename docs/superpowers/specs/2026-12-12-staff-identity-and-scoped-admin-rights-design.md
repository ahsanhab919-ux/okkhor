# Okkhor — Staff Identity & Scoped Admin Rights

**Date:** 2026-12-12
**Status:** Draft for review
**Author:** brainstorming session (user-directed)
**Related:** [ADR-011 application-layer authorization](../../adr/ADR-011-adopt-application-layer-authorization.md), [admin-auth-slice](../../architecture/admin-auth-slice.md), [admin-console-slice](../../architecture/admin-console-slice.md), [authentication-backend-slice](../../architecture/authentication-backend-slice.md), [scholar-os-shell-slice](../../architecture/scholar-os-shell-slice.md), [scholar-os-analytics-slice](../../architecture/scholar-os-analytics-slice.md), [content-review-slice](../../architecture/content-review-slice.md), [media-ingestion-slice](../../architecture/media-ingestion-slice.md), [data-models.md](../../architecture/data-models.md)
**Scope:** Spec 1 of 3. This spec separates the platform's *internal identity* (owner + admins) from its *public identity* (members), and gives the owner the ability to grant curated, revocable, audited admin scopes. Free-vs-paid as a first-class concept is spec 2; richer creator uploads and the Scholar Studio surface are spec 3.

---

## 1. Context

The platform already ships four roles (`learner`, `scholar`, `admin`, `super_admin`), a 22-page admin console, a Scholar OS creator surface with PDF + video upload to R2, an admin review queue, and three paid membership tiers. The user's request — *"super admin can assign admin on different roles to maintain the platform… admin can monitor and upload new content… free user, paid user and scholar… scholar also can upload content, pdf, just like YouTube creator does"* — is therefore mostly **already built**. What is genuinely missing is:

1. **Scoped admin rights.** `admin` is all-or-nothing. There is no way to give one admin content review, another finance, and a third settings — the "assign admin on different roles" requirement.
2. **Structural separation of staff from members.** Everything today hangs off `roles.includes("admin")`, and `super_admin` always co-occurs with `admin`. There is no account-kind concept, no separate staff entry point, and no separate session scope.
3. **A distinct owner identity.** The owner is currently just a member account that happens to carry four roles.

### 1.1 The governing constraint

Authorization is application-layer ([ADR-011](../../adr/ADR-011-adopt-application-layer-authorization.md)) in three layers: an edge auth-gate filter → per-route server checks → per-service `can*` predicates with scope patterns (`ContentScope`, `EpisodeScope`). **Role vocabulary is the only authorization mechanism** — there is no permissions table, no capability list, no role→capability map. `roles` is unconstrained `jsonb` validated only in zod; access tokens carry no `aud` or `scope` claim.

### 1.2 What is already true (do not rebuild)

- Scholar analytics is **already self-scoped**. `app/(staff)/scholar-os/analytics/page.tsx` narrows every read to the scholar's own channel — `listContentItems(actor)` resolves a non-admin to `{kind:"author", authorId: actor.id}`, episodes are fetched from those item ids only, watch ranges/funnel/retention are keyed by `episodeIds`, and earnings come from `listScholarEarnings(actor, viewer.user.id)`. The file's own comment states the intent: *"never a platform-wide rollup, matching the 'YouTube Studio' model."*
- Cross-author isolation for authoring reads is **already enforced**: `resolveContentScope` + `loadScopedItem` return **404, not 403**, so a non-owner cannot probe for an item's existence.
- Media batch deletion is **already owner-scoped**: `media-service.ts` allows `canManageMedia(roles) || batch.ownerId === actor.id`.
- Research item and episode take-down are **already staff-only** (`assertCanReview`, `canRemoveEpisode`).
- PDF is already an accepted document type; media validation is a **blocklist**, not an allowlist.

---

## 2. Decision log

| # | Decision | Choice |
|---|---|---|
| D1 | Scope granularity | Curated **named scopes** mapped 1:1 to console areas |
| D2 | Owner account | **Single owner**, ops-provisioned only; never created through a UI |
| D3 | Owner session reach | **Staff-only** — the owner is structurally not a member |
| D4 | Who is a separate account type | **All staff** (owner + admins) are `staff`; scholars/creators stay ordinary member accounts with a creator surface |
| D5 | Divergence model | **How YouTube does it** — public identity vs internal identity |
| D6 | Existing bootstrap account | **Migrated in place** to the owner; member-side roles cleared |
| D7 | Implementation approach | **Account kind + token audience + scope-grant table** (one users table) |
| D8 | Creator deletion | **Trash window (~30 days)**, recoverable, then purged; staff take-down stays separate and terminal |
| D9 | Scope mutation effect | **Revoke the target admin's sessions** so revocation bites immediately |
| D10 | Spec ordering | Admin model first; free/paid and creator uploads are later specs |

### 2.1 The YouTube mapping (D5)

- **Viewers and creators share one identity.** A Google account signs into both `youtube.com` and `studio.youtube.com`; a channel is a role/context on the same account, not a different account type. → **Scholars stay member accounts** with a creator surface (Scholar OS = "Studio").
- **Internal staff are a different world.** Trust & Safety reviewers and platform operators use corporate identities on internal tooling, never a public account. → **Owner + admins are the `staff` account type.**
- **No creator-vs-admin login split exists.** The split is *public identity* vs *internal identity*. → The three portals are member / admin / owner, and staff never author as creators.

---

## 3. Identity model & data changes

### 3.1 Account kinds

`auth_users` gains:

- `account_kind text NOT NULL DEFAULT 'member' CHECK (account_kind IN ('member','staff'))`
- `staff_tier text CHECK (staff_tier IN ('owner','admin'))`, `NULL` for members
- `CHECK ((account_kind = 'staff') = (staff_tier IS NOT NULL))`

A `staff` account is the platform's internal identity. A `member` account is every free/paid/scholar user. An account is exactly one of the two, never both.

### 3.2 Owner singleton, enforced in the database

```sql
CREATE UNIQUE INDEX auth_users_single_owner
  ON auth_users ((staff_tier)) WHERE staff_tier = 'owner';
```

### 3.3 Scope grants as auditable rows

```sql
CREATE TABLE auth_staff_scope_grants (
  user_id    uuid NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  scope      text NOT NULL,
  granted_by uuid NOT NULL REFERENCES auth_users(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope),
  CONSTRAINT auth_staff_scope_grants_scope_check CHECK (scope IN (
    'content-review','moderation','media-manager','finance','membership-admin',
    'scholar-review','curriculum-editor','community-manager','analytics-viewer',
    'audit-viewer','settings-admin','communications','task-manager'
  ))
);
```

The owner holds **all** scopes implicitly and needs no rows. The `CHECK` makes a typo'd scope impossible and makes the catalogue a single migration to change.

### 3.4 Email uniqueness becomes kind-scoped

Two unique constraints currently block this project:

- `CONSTRAINT "auth_users_email_key" UNIQUE (email)` (`20261207100122_okkhor_baseline.sql:230`)
- `CREATE UNIQUE INDEX auth_users_phone_number_key … WHERE (phone_number IS NOT NULL)` (`:959-960`)

Both are replaced by kind-scoped equivalents — `UNIQUE (lower(email), account_kind)` and `UNIQUE (phone_number, account_kind) WHERE phone_number IS NOT NULL` — so the same address or number may hold **one member account and one staff account**. This is exactly D3's "mutually exclusive credentials": two passwords, two portals, and no way to sign into one portal with the other's credential.

### 3.5 Session audience

`auth_sessions` gains `audience text NOT NULL DEFAULT 'member' CHECK (audience IN ('member','staff'))`, stamped at session birth from the account kind.

### 3.6 Roles stop meaning "staff"

`roles` becomes member-side only (`learner`, `scholar`). Staff-ness is `account_kind`/`staff_tier`. The `admin` and `super_admin` role values are retired. Every `roles.includes("admin")` gate is replaced by `isStaff(claims)` / `hasScope(claims, scope)`.

### 3.7 Token claims

```ts
type AccessClaims =
  | { sub; sessionId; type: "access"; aud: "member"; roles: MemberRole[]; emailVerified }
  | { sub; sessionId; type: "access"; aud: "staff"; staffTier: "owner" | "admin"; scopes: string[]; emailVerified };
```

`verifyAccessToken` treats an **absent `aud` as `member`**, so tokens minted before the deploy keep working as member sessions until they expire naturally.

---

## 4. Credentials, entry points & session separation

### 4.1 Three entry points, each bound to one identity world

| Entry point | Accepts | Rejects |
|---|---|---|
| `/auth` (member) | `account_kind='member'` | all staff |
| `/auth/admin` (existing) | `staff`, `staff_tier='admin'` | members **and** the owner |
| `/auth/owner` (new) | `staff`, `staff_tier='owner'` | members **and** admins |

A staff password tried at `/auth` fails with the generic `Invalid email or password.` — never a "wrong portal" error — so no portal can be used to enumerate the others.

### 4.2 Session scope is enforced by audience, not convention

- A `member` refresh token can never be rotated into a staff session, and vice versa; the refresh route rejects an audience mismatch **before** rotating.
- The edge filter maps route area → required audience: member routes require `aud:"member"`; `/admin` and `/admin-console` require `aud:"staff"`; the owner-only area additionally requires `staffTier:"owner"`.
- A wrong-audience session is redirected to *its own* home (staff → staff landing, member → `/home`) — never an auth loop. Member routes reject a staff session outright, so the owner is genuinely not a member.

### 4.3 Distinct cookie classes

`okkhor_owner_access` / `okkhor_owner_refresh` (both `Path /api/auth`, `HttpOnly`, `SameSite=Strict`, `Secure` in prod) are separate from `okkhor_access` / `okkhor_refresh`. The second-factor handle reuses the `okkhor_admin_totp` pattern under `okkhor_owner_totp`. This is what makes "separate session scope" structural — the two cannot be swapped.

### 4.4 Stricter owner policy

- TOTP is **always** required. `ADMIN_TOTP_BYPASS` explicitly does not apply to the owner, so local dev can never weaken the owner path. (It continues to apply to admins, unchanged.)
- **No remembered devices** — every owner sign-in demands a fresh code, trusted device or not.
- Shorter lifetimes, via new `AUTH_OWNER_ACCESS_TTL_SECONDS` (default 600) and `AUTH_OWNER_REFRESH_TTL_SECONDS` (default 43200), versus 900 / 604800 for members and admins.
- Concurrent owner sessions capped by a new `AUTH_MAX_ACTIVE_SESSIONS_OWNER` (default 2, versus `AUTH_MAX_ACTIVE_SESSIONS_ADMIN` 5).
- The owner must **re-authenticate** (fresh TOTP) immediately before any staff-management mutation: inviting an admin, granting or revoking a scope.

### 4.5 Owner console

The owner reaches the entire staff surface — the existing `/admin-console` (with every scope) plus a new owner-only `/owner` section for staff management. Admin sessions reach only the console areas their granted scopes cover, and **never** `/owner`.

---

## 5. Scholars in the model

A scholar is a **member account**: `account_kind='member'`, `roles: ["learner","scholar"]`. Scholar remains a member role — not an account kind, not a staff tier. Their creator surface is unchanged: Scholar OS at `/scholar-os`, PDF + video upload to R2, the authoring and submit flow.

`/scholar-verify` and `/scholar-os` gain one added gate: they require `aud:"member"`. A staff session is bounced, because the owner and admins are not creators.

### 5.1 Deliberate behaviour change: staff cannot author

Today `canAuthor` = `scholar + admin`. Under the separated model:

```ts
canAuthor(claims) === claims.aud === "member" && claims.roles.includes("scholar")
```

Staff cannot author content — the YouTube rule that internal reviewers do not upload as creators. If the owner wants to publish, they sign in with their own separate member/scholar account; the two identities never share a session.

### 5.2 The two worlds meet only at the review queue

```
scholar (member) ──submit──▶ research item / episode ──▶ staff with `content-review` scope
                                   │
                   members see it ◀─┘  once approved & published
```

A scholar's upload is reviewed by a staff admin holding **`content-review`**, never by another member.

### 5.3 Closing the analytics leak

`resolveContentScope` and `resolveEpisodeScope` return `{kind:"all"}` when `roles` contains `admin`, so an admin opening Scholar OS currently sees **platform-wide** analytics. Once staff are staff-only and `canAuthor` excludes them, an admin session cannot reach `/scholar-os` at all — the leak closes by construction rather than by a new guard. Scholar analytics remains self-scoped exactly as it is today.

### 5.4 Creator deletion: trash, not takedown

Two distinct operations are currently conflated into one admin-only predicate:

| Action | Actor | Recoverable | Recorded |
|---|---|---|---|
| **Retract** (unpublish → draft) | author (own) | yes, always | `content_item.unpublished` — already exists |
| **Delete** (creator trash) | author (own) | yes, ~30-day window, then purge | `removedBy = author.id`, `removalKind="author_trash"` |
| **Take down** (platform) | staff with `moderation` | no, terminal | `removedBy = staff id`, `removalReason`, `removalKind="staff_takedown"` — mostly exists |

- A scholar may delete **their own** upload, published or not. The guard is the existing scope: `isWithinScope(resolveContentScope(actor), item)` / `isWithinEpisodeScope(resolveEpisodeScope(actor), episode)` — i.e. `authorId === actor.id`. Another scholar's item resolves to **404, not 403**, so existence is not probeable.
- `removalKind` distinguishes *"Removed by you"* from *"Removed by Okkhor"* in the UI, mirroring YouTube.
- An `author_trash` removal is restorable until `removedAt + 30 days`; a scheduled job then purges it permanently (`OPERATIONAL_SCHEDULER_ENABLED` already exists).
- A `staff_takedown` is terminal and never restorable — the current `removed` semantics, unchanged.

This splits a concept the predicates must already be touched to re-express, so it costs almost nothing beyond the purge job.

---

## 6. Scoped admin rights & the assignment flow

### 6.1 The scope catalogue (13 scopes; 11 operational, 2 read-only)

| Scope | Grants | Console areas |
|---|---|---|
| `content-review` | Claim, approve, request changes, publish, correct notes on research items & episodes | Review queue, content |
| `moderation` | Take down anyone's content; resolve moderation reports; label "Removed by Okkhor" | Moderation, content takedown |
| `media-manager` | Media batches, asset metadata, upload troubleshooting, presigned-URL issues | Upload, media |
| `finance` | Revenue entries, payment records, payout runs | Payments, revenue |
| `membership-admin` | Membership records, applications, billing state | Membership & payments |
| `scholar-review` | Scholar verification applications | Scholars, `/scholar-verify` queue |
| `curriculum-editor` | Categories, curriculum, batches, archive structure | Curriculum, categories |
| `community-manager` | Community spaces and threads (no takedown authority) | Community |
| `analytics-viewer` *(read-only)* | Platform-wide analytics and reports, no mutations | Dashboard, analytics |
| `audit-viewer` *(read-only)* | The audit ledger | Audit |
| `settings-admin` | Platform settings, locales, operational toggles | Settings |
| `communications` | Announcements and notification broadcasts | Communications |
| `task-manager` | Admin tasks and the operational calendar | Tasks, ops calendar |

**Deliberately not assignable:** staff management itself. Creating an admin, changing scopes, and anything about the owner are **owner-only** — there is no `staff-admin` scope, exactly as YouTube never delegates internal identity management through a creator-facing permission.

### 6.2 Assignment is a grant, never a free-text role

The owner grants/revokes rows in `auth_staff_scope_grants`; `granted_by` and `granted_at` make "who gave this admin finance access, and when" a query rather than a guess. An admin may hold several scopes. An admin with **zero** scopes can still sign in but lands on an empty console — a valid "staged / paused" state, not an error.

### 6.3 Revocation bites immediately (D9)

Scopes travel in the access token (15 min), so a revoke would otherwise linger. Every scope mutation therefore **revokes that admin's active sessions**, forcing a fresh sign-in that mints a token with the new scope set. Auditable, deterministic, and it means a fired admin is actually fired. *(Rejected alternative: a `scopesVersion` claim re-checked per request — lower friction, less immediate.)*

### 6.4 Owner-only staff management flow (new `/owner` section)

1. **Invite** — the owner enters a staff email; a `staff` account is created with a temporary credential and `mustChangePassword`, holding no scopes yet.
2. **Enrol** — the admin's first sign-in at `/auth/admin` forces authenticator enrolment (the existing TOTP flow, unchanged).
3. **Scope** — the owner assigns scopes from the catalogue; each grant is audited.
4. **Deactivate** — the owner revokes scopes and revokes sessions; the account is not deleted, so its audit trail survives.

### 6.5 Enforcement in the three ADR-011 layers

- **Edge** — the auth-gate filter admits `aud:"staff"` for `/admin*` and `/admin-console*`, `staffTier:"owner"` for `/owner`;
  member routes require `aud:"member"`.
- **Route** — the console layout renders only the nav a scope permits; the owner section asserts `staffTier === "owner"`.
- **Service** — `canReviewContent`, `canManageMedia`, `canManagePayments`, `canReviewEpisodes`, `canRemoveEpisode`, `canManageCommunications`, … each becomes `hasScope(claims, "...")`. Today they take `roles`; they take claims instead.

---

## 7. Migration & rollout

Ordered; all additive except the two index swaps.

1. **Schema** — `account_kind` + `staff_tier` with the paired `CHECK`; `auth_sessions.audience`; `auth_staff_scope_grants`; the single-owner partial index; `UNIQUE (lower(email), account_kind)` replacing the `email` unique index.
2. **Backfill** — every existing row → `account_kind='member'`, `staff_tier NULL`. The single account holding the retired `super_admin` role → `account_kind='staff'`, `staff_tier='owner'`, `roles` cleared. Its TOTP credential, recovery codes and audit history are untouched.
3. **Code** — audience-typed claims, staff sign-in, `/auth/owner`, owner cookie class, `/owner` console, scope predicates, edge filter, console nav.
4. **Bootstrap** — `scripts/bootstrap-admin.ts` repointed to assert the owner: idempotent, merges rather than recreates, never overwrites the credential.
5. **Cutover** — all existing sessions are revoked once, because the token shape changed.

**Graceful deploy window.** Because an absent `aud` reads as `member`, tokens minted before the deploy keep working as member sessions until they expire; only staff must re-sign in. The migration is additive, so deploying it *before* the code leaves the old build fully functional.

### 7.1 Principal risk

Every `roles.includes("admin")` site must move to `isStaff`/`hasScope`. A missed site either **over-grants** (a check that no longer matches, falling through to a permissive default) or **under-grants** (a legitimate admin locked out). Mitigations: the switch is mechanical; the catalogue is a single `CHECK`-constrained source of truth; and §8 exercises each console page with a scoped admin and an unscoped one.

---

## 8. Verification

Extends the 5-type login matrix already verified in a real Chrome session.

| Case | Expected |
|---|---|
| Owner at `/auth/owner` | sign-in → staff session, `staffTier:"owner"` |
| Owner at `/auth` and `/auth/admin` | generic `Invalid email or password.` — no portal disclosure |
| Admin at `/auth/owner` | rejected, same generic error |
| Member at either staff portal | rejected |
| Staff session on `/home`, `/library` | rejected, redirected to staff landing |
| Member session on `/owner`, `/admin-console` | rejected |
| Admin with `content-review` only | content queue reachable; finance, settings, `/owner` not |
| Admin with zero scopes | signs in, empty console, no error |
| Scholar deleting another scholar's item | **404**, not 403 — existence is not probeable |
| Scholar deleting their own published item | → trash → restore works → purged after the window |
| Scholar analytics | own items/episodes/revenue only |
| Admin session opening `/scholar-os` | rejected (closes the `{kind:"all"}` analytics leak) |
| Scope revocation | the target admin's next request requires a fresh sign-in |

Gates: `npm run typecheck`, `npm run lint`, `npm test`.

---

## 9. Out of scope

- **Free vs paid as a first-class concept** — spec 2. Note it is membership *state*, not a role: no active membership row = free; `mobile`/`standard`/`premium` tiers = paid. It composes cleanly with `account_kind='member'`.
- **Richer creator uploads and the Scholar Studio UI** (new-upload flows, per-field publishing, PDF library polish) — spec 3. This spec delivers the authorization rules and the trash/restore/purge state machine underneath; spec 3 delivers the surfaces.
- The earlier "Verify & document only" option is superseded by the build decisions and is not carried forward.

---

## 10. Touch-point inventory

| Area | Files |
|---|---|
| Contract types & validation | `src/modules/identity/domain/auth-types.ts`, `auth-schemas.ts`, `auth-jwt.ts` |
| Session & sign-in | `src/modules/identity/application/auth-service.ts`, `api/auth-http.ts`, `domain/auth-config.ts` |
| New portals | `app/api/auth/owner/*`, `app/(staff)/auth/owner/page.tsx`, `src/modules/identity/ui/owner-signin-panel.tsx` |
| Owner console | `app/(staff)/owner/*`, `src/modules/experience/ui/owner/*` |
| Edge gate | `src/modules/gateway/filters/auth-gate-filter.ts` |
| Staff layouts | `app/(staff)/admin-console/layout.tsx`, `app/(staff)/scholar-os/layout.tsx`, `app/settings-session.ts` |
| Predicates → scopes | `src/modules/content/domain/content-authorization.ts`, `content-access.ts`, `src/modules/media/domain/media-authorization.ts`, `src/modules/episodes/domain/episode-authorization.ts`, `payments`, `payouts`, `communications`, `video`, `operational-calendar`, `audit` |
| Trash/restore/purge | `src/modules/content/application/content-service.ts`, `src/modules/episodes/application/episode-service.ts`, plus a scheduled purge job |
| Migration | `supabase/migrations/*` |
| Bootstrap | `scripts/bootstrap-admin.ts` |
| Admin console screens | `src/modules/experience/ui/admin-console/*` (22 pages) |
