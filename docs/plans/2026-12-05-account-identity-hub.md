# Account & Identity Hub — Implementation Plan

- **Date:** 2026-12-05
- **Design spec:** `docs/superpowers/specs/2026-12-05-account-identity-hub-design.md`
  (commit `e10ec06`)
- **Folded reference:** `docs/superpowers/specs/2026-12-05-auth-reset-ux-design.md`
  (the reset wizard + `CodeInput` + brand sign-in sting become the Hub's Security section)
- **Branch:** `development`
- **Scope:** the four spec work packages — **WP1** Hub & design-system consolidation, **WP2** Devices
  & Netflix-style plans, **WP3** Notifications, **WP4** Profile — sequenced as the spec §10 phases.
- **Out of scope here:** the reset wizard internals and `CodeInput` (owned by the reset spec; this plan
  only *links* them), passwordless/passkey login, family sub-accounts, in-app (App Store / Play)
  billing, and the `/archive` + player UX audit (a separate spec that *consumes* this tier model).

> **Why this plan exists.** The `brainstorming` skill's terminal state is to hand the approved spec to
> the `writing-plans` skill. That skill is **not installed** in this environment (`c:\Users\USER\.trae\skills`
> has no `writing-plans` entry; a filesystem search returns nothing), so this plan is written directly
> in the repository's established plan format (`docs/plans/2026-12-04-identity-hardening-2d.md`,
> `docs/plans/2026-12-03-okkhor-phase-one-paid-launch.md`). If `writing-plans` is later installed, this
> document is the hand-off artifact.

---

## 0. Baseline (verified 2026-12-05, before any change)

| Fact | Evidence |
|---|---|
| No `/account` route exists. | `glob app/(okhor)/account/**` → none. |
| The `(okhor)` shell layout exists. | `app/(okhor)/layout.tsx` loads `theme.css`, wraps `okhor-shell-root`, mounts `ServiceWorkerRegistrar`. |
| `next.config.ts` has **no** `redirects()` block. | grep `redirects` → no match. |
| Account surfaces are legacy Stitch at the app root. | `app/settings/**`, `app/profile/page.tsx`, `app/u/[id]/page.tsx` (all show as modified in the working tree — **pre-existing, untouched by this plan**). |
| Session API is list-only. | `app/api/auth/sessions/route.ts` → `GET` only; `[id]/route.ts` → `DELETE`. |
| Membership API returns state + catalog. | `app/api/membership/route.ts` → `membershipJson({ state, plans: MEMBERSHIP_PLANS })`. |
| Preferences API exists. | `app/api/settings/route.ts` (`PATCH`). |
| Checkout API exists. | `app/api/payments/checkout/route.ts`. |
| Consumer shell mount points. | `src/modules/experience/ui/consumer/consumer-shell.tsx` — `NAV_LINKS` L44, bell L353, avatar→`/profile` L362. |

Assumed migration timestamp `20261205160000` is free (the newest identity migration is
`20261205120000_normalize_identity_timestamp_columns`).

---

## 1. Global constraints

1. **No backward-compatibility shims** (spec §8). Legacy routes are *redirected* (308) then deleted;
   no duplicate surfaces.
2. **ADR-002 holds.** Every Hub page is a server component that resolves plain data and renders one
   client island under `src/modules/experience/ui/consumer/account/` — no entities, no repository in
   the UI layer.
3. **Bilingual parity.** Every new label key is added to **both** `en` and `bn` catalogs in the same
   edit; `tests/unit/i18n.test.ts` fails otherwise. Hub copy uses the existing label-prop pattern
   (`SettingsWorkbenchLabels`, `SecurityWorkbenchLabels`).
4. **Limits fail safe (D4).** Unclassifiable device ⇒ `other` ⇒ **allowed**; concurrency and
   device-count limits fail **closed** with a recoverable UI.
5. **Sign-in is unaffected by tier (D6).** Only members-only *playback* is gated; free readers are
   never blocked by tier.
6. **Additive migrations only.** Defaults keep existing rows valid; historical `plan_code` values are
   mapped on read, never rewritten (D11).
7. **Focused verification per task; full gate at the end.** The tree may not typecheck mid-phase
   (new domain types ripple). Each task runs `npx vitest run <its files>`; the full
   `npm run typecheck && npm run lint && npm test` (+ `npm run test:postgres`) runs once in **Task G**.
8. **Commit after every task**, conventional-commit style, e.g.
   `feat(account): add the account & identity hub migration`.
9. **Spec OD1–OD4 are still open** (see §6). Phase 2's *prices* (OD1) and Phase 3's *Mobile device
   policy* (OD2) must be confirmed before their tasks run; Phase 1 does not depend on them.

---

## 2. Decomposition

Six phases. Phase 0 and Phase 5 own the design-system migration; Phases 1–4 are the feature
packages and follow the spec §10 rollout order (each phase independently shippable).

| # | Task | Phase | Owner | Files (created / modified) | Depends on |
|---|------|-------|-------|----------------------------|-----------|
| **T0.1** | Hub route skeleton + `AccountNav` | 0 | frontend | create `app/(okhor)/account/layout.tsx`, `.../page.tsx` (redirect), `.../profile/page.tsx`, `.../plan/page.tsx`, `.../devices/page.tsx`, `.../security/page.tsx`, `.../notifications/page.tsx`, `.../preferences/page.tsx`; create `src/modules/experience/ui/consumer/account/account-nav.tsx` | — |
| **T0.2** | Shell account menu + bell unread badge | 0 | frontend | edit `src/modules/experience/ui/consumer/consumer-shell.tsx`; create `.../account/account-menu.tsx` | T0.1 |
| **T0.3** | Legacy redirects (308) | 0 | frontend | edit `next.config.ts`; create `tests/unit/account-redirects.test.ts` | T0.1 |
| **T0.4** | Hub i18n catalogs (en/bn) | 0 | frontend | create `src/modules/experience/i18n/messages/{en,bn}/account.ts`; edit the catalogs' index; `tests/unit/i18n.test.ts` | T0.1 |
| **T1.1** | Migration — devices, membership tier, notifications category, prefs, `playback_streams` | 1 | backend | create `migrations/20261205160000_account_identity_hub.cjs`; create `tests/unit/account-hub-migration.test.ts` | T0.1 |
| **T1.2** | UA → `DeviceType` classifier | 1 | backend | create `src/modules/identity/domain/device-classification.ts`; create `tests/unit/device-classification.test.ts` | T1.1 |
| **T1.3** | Device repository + service | 1 | backend | create `src/modules/identity/application/device-service.ts`; edit `src/modules/identity/infrastructure/postgres-auth-repository.ts`, `src/modules/identity/domain/auth-types.ts`, `auth-devices.ts`; create `tests/unit/device-service.test.ts` | T1.2 |
| **T1.4** | Device/session API | 1 | backend | create `app/api/account/devices/route.ts`, `app/api/account/devices/[id]/route.ts`, `app/api/auth/sessions/revoke-all/route.ts`; edit `app/api/account/sessions/route.ts` (history); create `tests/integration/account-devices-routes.test.ts` | T1.3 |
| **T1.5** | `/account/devices` + `/account/security` UI | 1 | frontend | create `src/modules/experience/ui/consumer/account/devices-screen.tsx`, `security-screen.tsx`, `device-icon.tsx` | T1.4 |
| **T1.6** | Sign-in records device; emit `security_new_device` | 1 | backend | edit `src/modules/identity/application/auth-service.ts`; create `tests/unit/auth-device-registration.test.ts` | T1.1 |
| **T2.1** | Tier policy + plan catalog + legacy mapping | 2 | backend | create `src/modules/membership/domain/membership-tiers.ts`; edit `src/modules/membership/domain/membership-plans.ts`; create `tests/unit/membership-tiers.test.ts` | T1.1 |
| **T2.2** | Extend `GET /api/membership` + checkout `{ planCode }` | 2 | backend | edit `app/api/membership/route.ts`, `app/api/payments/checkout/route.ts`, `src/modules/membership/application/membership-service.ts`; `tests/integration/membership-plan-routes.test.ts` | T2.1 |
| **T2.3** | `/account/plan` UI + shell plan badge | 2 | frontend | create `src/modules/experience/ui/consumer/account/plan-screen.tsx`; edit `account-menu.tsx` | T2.2, T0.2 |
| **T3.1** | `authorizePlayback` gate | 3 | backend | create `src/modules/experience/application/playback-gate.ts`; create `tests/unit/playback-gate.test.ts` | T2.1 |
| **T3.2** | `POST/DELETE /api/playback/stream` + heartbeat TTL | 3 | backend | create `app/api/playback/stream/route.ts`, `app/api/playback/stream/[id]/route.ts`; create `src/modules/experience/application/stream-registry.ts`; `tests/unit/stream-registry.test.ts`, `tests/integration/playback-stream-routes.test.ts` | T3.1, T1.1 |
| **T3.3** | Wire the gate into archive + player (dialogs, quality cap) | 3 | frontend | edit `app/(okhor)/archive/[id]/page.tsx`, `src/modules/experience/ui/consumer/watch-player.tsx`, `watch-title-screen.tsx`; create `.../account/upgrade-dialog.tsx`, `playback-blocked-dialog.tsx` | T3.2 |
| **T3.4** | Device-count gate at sign-in | 3 | backend | edit `src/modules/identity/application/auth-service.ts` (`device_limit_reached`); `tests/integration/auth-device-limit.test.ts` | T3.1, T1.6 |
| **T4.1** | Notification types + categories + `categoryForType` | 4 | backend | edit `src/modules/notifications/domain/notification-types.ts`; create `tests/unit/notification-categories.test.ts` | T1.1 |
| **T4.2** | Repository writes category; prefs round-trip | 4 | backend | edit `src/modules/notifications/application/*`(or infrastructure repo), `app/api/settings/route.ts`, `src/modules/settings/**`; `tests/integration/notification-preferences.test.ts` | T4.1 |
| **T4.3** | Notification producers | 4 | backend | edit `src/modules/identity/application/auth-service.ts` (new device / password changed), `src/modules/membership/application/*` (activated), `migrations/20261203220000_schedule_pg_cron_maintenance.cjs` (expiring); `tests/integration/notification-producers.test.ts` | T4.2, T1.6 |
| **T4.4** | `/account/notifications` UI (chips, All/Unread, per-category prefs) | 4 | frontend | create `src/modules/experience/ui/consumer/account/notifications-screen.tsx`; edit `notification-center-screen.tsx` | T4.3 |
| **T5.1** | `/account/profile` rebuild + restyle `/u/[id]` (WP4) | 5 | frontend | create `.../account/profile-screen.tsx`; edit `app/(okhor)/u/[id]/page.tsx` | T0.1 |
| **T5.2** | Retire legacy Stitch account pages + finalize redirects | 5 | frontend | delete `app/settings/**`, `app/profile/page.tsx`; edit `next.config.ts`, `app/globals.css` (drop retired Stitch rules) | T5.1, T0.3 |
| **G** | Full verification gate | — | backend | — | all |

**Critical path:** `T0.1 → T1.1 → T1.2 → T1.3 → T1.4 → T1.5 → T2.1 → T3.1 → T3.2 → T3.3 → T4.x → T5.x`.
Phases 0–1 are a complete, shippable slice on their own (they close spec findings F2 and F5).

---

## 3. Task detail

Each task follows the repo's red→green→commit shape. Full TDD code bodies are produced by the task
executor; the spec pins the contracts (types, migration SQL, signatures) and this plan pins the
file map, ordering and verification.

### Phase 0 — Hub shell & routes (WP1)

#### T0.1 — Hub route skeleton + `AccountNav`
- **Files:** see table; each stub page renders an `<h1>` placeholder + the `AccountNav`.
- **Steps:**
  1. `app/(okhor)/account/page.tsx` → `redirect("/account/profile")`.
  2. `app/(okhor)/account/layout.tsx` → renders `ConsumerShellServer` with `AccountNav` as the tab row
     (Profile · Plan · Devices · Security · Notifications · Preferences). Reuse the same shell server
     component the other `(okhor)` pages use (grep `ConsumerShellServer` for the import path).
  3. `AccountNav` is a client island reading `usePathname()` for the active tab.
- **Verification:** `npx vitest run tests/unit/i18n.test.ts` (nav labels parity); manual `GET` of each
  route returns 200 under `npm run dev`.
- **Commit:** `feat(account): add the account hub route skeleton and sub-nav`

#### T0.2 — Shell account menu + bell unread badge
- **Files:** `consumer-shell.tsx` (replace avatar link L362 with the menu; bell L353 gains a count).
- **Steps:** add `AccountMenu` client island (dropdown: plan badge, Profile, Plan & billing, Devices,
  Security, Notifications, Preferences, Sign out). The badge reads the plan from a server-resolved
  prop (Phase 0 shows "Free"); the bell count comes from `countUnread` (transport-per spec §5.4 — poll
  on focus until a realtime transport is confirmed).
- **Verification:** `npx vitest run tests/integration/` (render test) — add one if none exists.
- **Commit:** `feat(account): add the shell account menu and bell unread badge`

#### T0.3 — Legacy redirects
- **Files:** `next.config.ts`; `tests/unit/account-redirects.test.ts`.
- **Steps:** add an `async redirects()` returning permanent (308) rules:
  `/settings` → `/account/preferences`, `/settings/security` → `/account/security`,
  `/settings/billing` → `/account/plan`, `/profile` → `/account/profile`. **Do not** redirect
  `/u/[id]` (public profile stays, restyled in T5.1).
- **Verification:** `npx vitest run tests/unit/account-redirects.test.ts` asserting the exact `source`
  → `destination` map (parse `next.config.ts`).
- **Commit:** `feat(account): redirect legacy settings/profile routes to the hub`

#### T0.4 — Hub i18n catalogs
- **Files:** `src/modules/experience/i18n/messages/{en,bn}/account.ts` + the catalog index.
- **Verification:** `npx vitest run tests/unit/i18n.test.ts`.
- **Commit:** `feat(account): add bilingual hub label catalogs`

### Phase 1 — Devices & identity model (spec §10 Phase 1; closes F2/F5)

#### T1.1 — Migration
- **Files:** `migrations/20261205160000_account_identity_hub.cjs`; `tests/unit/account-hub-migration.test.ts`.
- **Steps:** implement exactly the spec §4.2 DDL (auth_devices columns, memberships `tier`/`plan_code`,
  notifications `category` + index, member_preferences `notify_*`, `playback_streams`). Follow the RLS
  + `okkhor_app` grant pattern from `20261204130000_identity_devices_and_session_families.cjs`.
- **Deviation note:** the spec folds all of this into one migration; if notification/preference DDL
  causes churn during Phase 4, split the notifications/preferences block into a
  `20261205170000_notification_categories.cjs` created by T4.2 instead — either is acceptable, but
  **one** file must be the source of truth for the ledger.
- **Verification:** `npx vitest run tests/unit/account-hub-migration.test.ts` (asserts the pgm calls).
- **Commit:** `feat(account): add the account & identity hub migration`

#### T1.2 — UA classifier
- **Files:** `src/modules/identity/domain/device-classification.ts`; `tests/unit/device-classification.test.ts`.
- **Steps:** pure `classifyDevice(userAgent) → { type: DeviceType; name: string }`. Fixture matrix:
  iOS/Android phone, iPad/tablet, desktop (Win/mac/Linux), smart-TV (Tizen/webOS/Chromecast/AppleTV),
  bot/unknown ⇒ `other`. **Never throw** (D4).
- **Verification:** `npx vitest run tests/unit/device-classification.test.ts`.
- **Commit:** `feat(identity): classify devices from the user agent`

#### T1.3 — Device repository + service
- **Files:** `device-service.ts`; edits to `postgres-auth-repository.ts`, `auth-types.ts`,
  `auth-devices.ts`; `tests/unit/device-service.test.ts`.
- **Steps:** extend `ActiveSessionSummary` readers with device name/type where needed (keep it
  additive); add `listDevices`, `renameDevice`, `revokeDevice` (revokes that device's session family),
  `revokeAllOtherDevices(userId, currentDeviceId)`.
- **Verification:** `npx vitest run tests/unit/device-service.test.ts`.
- **Commit:** `feat(identity): add device listing, rename and revocation`

#### T1.4 — Device/session API
- **Files:** the four routes in the table; `tests/integration/account-devices-routes.test.ts`.
- **Steps:** `GET /api/account/devices` (type/name/last-seen/isCurrent), `PATCH`/`DELETE`
  `/api/account/devices/[id]`, `POST /api/auth/sessions/revoke-all` (other devices),
  `GET /api/account/sessions?history=1`. Reuse `resolveSecurityActor`; never echo refresh-token hashes.
- **Verification:** `npx vitest run tests/integration/account-devices-routes.test.ts`.
- **Commit:** `feat(account): add device and session-history endpoints`

#### T1.5 — `/account/devices` + `/account/security` UI
- **Files:** `devices-screen.tsx`, `security-screen.tsx`, `device-icon.tsx`.
- **Steps:** device cards grouped by type with brand icons, "This device" marker, per-device sign-out,
  **Sign out of all devices**, login-history list; security screen hosts the password card (link to the
  reset spec's wizard) and the sign-out-all confirm.
- **Verification:** dev-server manual pass; `npx vitest run tests/integration/` render tests.
- **Commit:** `feat(account): add the devices and security screens`

#### T1.6 — Sign-in records the device; emits `security_new_device`
- **Files:** `auth-service.ts`; `tests/unit/auth-device-registration.test.ts`.
- **Steps:** on a new `auth_devices` row, store `device_type`/`device_name`/`user_agent`/`first_seen_at`;
  emit `security_new_device` once (dedupe by device hash) — the type itself lands in T4.1, so in Phase 1
  emit behind a feature guard or defer the emit to T4.3 and record the device only.
- **Verification:** `npx vitest run tests/unit/auth-device-registration.test.ts`.
- **Commit:** `feat(identity): record device metadata at sign-in`

### Phase 2 — Tier catalog & plan visibility (spec §10 Phase 2; closes F3)

> **Blocked on OD1** (prices/terms) before T2.2 lands the final `amountMinor` values.

#### T2.1 — Tier policy + plan catalog + legacy mapping
- **Files:** `membership-tiers.ts`; edit `membership-plans.ts`; `tests/unit/membership-tiers.test.ts`.
- **Steps:** implement `MEMBERSHIP_TIERS` and `MembershipTierPolicy` exactly as spec §4.1; extend
  `MembershipPlan` to `{ code; tier; term; label; termDays; amountMinor; currency }` with
  `code = \`${tier}-${term}\``; add `resolveTierPolicy`, `resolvePlanByCode` (+ legacy
  `monthly|quarterly|annual → standard-<term>`), `canPlayOnDevice`.
- **Verification:** `npx vitest run tests/unit/membership-tiers.test.ts` (3 tiers × 5 device types matrix
  + legacy-code mapping).
- **Commit:** `feat(membership): add Netflix-style tiers and the plan catalog`

#### T2.2 — Extend `GET /api/membership` + checkout `{ planCode }`
- **Files:** `app/api/membership/route.ts`, `app/api/payments/checkout/route.ts`,
  `membership-service.ts`; `tests/integration/membership-plan-routes.test.ts`.
- **Steps:** response gains `tier`, `policy`, `renewalAt`, `usage: { streams, devices }`; checkout accepts
  `{ planCode }` for `tier-term` and returns a safe no-op in dev (no provider).
- **Verification:** `npx vitest run tests/integration/membership-plan-routes.test.ts`.
- **Commit:** `feat(membership): expose tier, policy and usage; accept tier-term checkout`

#### T2.3 — `/account/plan` UI + shell plan badge
- **Files:** `plan-screen.tsx`; edit `account-menu.tsx`.
- **Steps:** tier cards with the limit matrix, current-tier state, upgrade/downgrade, renewal date,
  usage ("2 of 4 devices", "1 of 2 streams"); shell badge shows the current tier.
- **Verification:** dev-server manual pass; render tests.
- **Commit:** `feat(account): add the plan & billing screen and shell tier badge`

### Phase 3 — Enforcement (spec §10 Phase 3)

> **Blocked on OD2** (Mobile playback restriction) before T3.1's policy is final.

#### T3.1 — `authorizePlayback`
- **Files:** `playback-gate.ts`; `tests/unit/playback-gate.test.ts`.
- **Steps:** `authorizePlayback({ userId, episodeId, deviceId })` → `{ allowed }` or
  `{ denied: "not_member" | "device_type" | "concurrency" | "device_limit"; upgradeTo?; activeStreams? }`.
- **Verification:** `npx vitest run tests/unit/playback-gate.test.ts` (decision table).
- **Commit:** `feat(experience): add the playback authorization gate`

#### T3.2 — Playback stream registry + API
- **Files:** `app/api/playback/stream/route.ts`, `.../[id]/route.ts`, `stream-registry.ts`;
  `tests/unit/stream-registry.test.ts`, `tests/integration/playback-stream-routes.test.ts`.
- **Steps:** open a `playback_streams` row + heartbeat every `PROGRESS_WRITE_INTERVAL_MS`; a stream with no
  heartbeat for 120 s is stale (does not count); `409 { reason: "concurrency", activeStreams }` at the
  limit; `DELETE` releases on stop/unload.
- **Verification:** the two test files above.
- **Commit:** `feat(experience): add the playback stream registry and endpoints`

#### T3.3 — Wire the gate into archive + player
- **Files:** `app/(okhor)/archive/[id]/page.tsx`, `watch-player.tsx`, `watch-title-screen.tsx`;
  new `upgrade-dialog.tsx`, `playback-blocked-dialog.tsx`.
- **Steps:** the page's `canWatch = playback?.allowed ?? false` (L105–107) now derives from
  `authorizePlayback`; denied `device_type` → "Your plan can't play on this device" + **Change plan**;
  `concurrency` → "Watching on too many devices" listing active devices with **Stop**; cap the `hls.js`
  level by `policy.maxVideoHeight`.
- **Cross-dependency:** the `/archive` + player audit spec consumes these dialogs — implement them here,
  restyle there.
- **Verification:** dev-server manual pass on the seeded free episode
  (`1f2a3b4c-5d6e-4f70-8a91-b2c3d4e5f607`); render tests.
- **Commit:** `feat(experience): enforce device-type, concurrency and quality limits at playback`

#### T3.4 — Device-count gate at sign-in
- **Files:** `auth-service.ts`; `tests/integration/auth-device-limit.test.ts`.
- **Steps:** at sign-in, if distinct `auth_devices` ≥ `maxSignedInDevices`, the auth response carries
  `device_limit_reached`; the Hub shows "Remove a device to continue".
- **Verification:** `npx vitest run tests/integration/auth-device-limit.test.ts`.
- **Commit:** `feat(identity): signal a reached device cap at sign-in`

### Phase 4 — Notifications (spec §10 Phase 4; closes F4)

#### T4.1 — Types + categories + `categoryForType`
- **Files:** `notification-types.ts`; `tests/unit/notification-categories.test.ts`.
- **Steps:** add `security_new_device`, `security_password_changed`, `security_reset_requested`,
  `membership_activated`, `membership_expiring`; add `NotificationCategory` and one exhaustively-tested
  `categoryForType(type)`.
- **Verification:** `npx vitest run tests/unit/notification-categories.test.ts` (every type maps).
- **Commit:** `feat(notifications): add security/membership types and categories`

#### T4.2 — Repository writes category; prefs round-trip
- **Files:** notification repository + `app/api/settings/route.ts` + `src/modules/settings/**`;
  `tests/integration/notification-preferences.test.ts`.
- **Steps:** persist `category` on create from `categoryForType`; wire the `notify_*` columns through the
  extended `PATCH /api/settings`; `notify_security` renders enabled and non-selectable (D9).
- **Verification:** `npx vitest run tests/integration/notification-preferences.test.ts`.
- **Commit:** `feat(notifications): persist categories and per-category preferences`

#### T4.3 — Producers
- **Files:** `auth-service.ts`, membership application, `20261203220000_schedule_pg_cron_maintenance.cjs`;
  `tests/integration/notification-producers.test.ts`.
- **Steps:** emit `security_new_device` (from T1.6), `security_password_changed` (`PATCH /api/auth/password`),
  `membership_activated` (payment confirmation), `membership_expiring` (cron, 3 days before `access_ends_at`).
- **Verification:** `npx vitest run tests/integration/notification-producers.test.ts` (dedupe: emitted once per device).
- **Commit:** `feat(notifications): emit security and membership alerts`

#### T4.4 — `/account/notifications` UI
- **Files:** `notifications-screen.tsx`; edit `notification-center-screen.tsx`.
- **Steps:** All/Unread filter + category chips (keep groups, mark-all-read, deep links); per-category
  preference toggles; refresh on focus (or realtime if a transport is already wired — grep `live-events`).
- **Verification:** render tests; dev-server manual pass.
- **Commit:** `feat(account): add the notifications screen with filters and preferences`

### Phase 5 — Profile & legacy retirement (spec §10 Phase 5; closes F1/F6)

#### T5.1 — `/account/profile` rebuild + restyle `/u/[id]`
- **Steps:** own profile (avatar/initials, display name, bio, degrees + verification, locale, stats:
  saved/authored/threads) in the `okhor` theme; move all settings links out; restyle the public
  `/u/[id]` read-only in the same theme; all copy localized.
- **Commit:** `feat(account): rebuild the profile screens on the okhor theme`

#### T5.2 — Retire legacy Stitch account pages
- **Steps:** delete `app/settings/**` and `app/profile/page.tsx`; confirm the T0.3 redirects cover every
  removed route; drop the now-unused Stitch account rules from `app/globals.css`.
- **Verification:** dev-server: every legacy URL 308s to its Hub route; no dangling imports.
- **Commit:** `refactor(account): retire the legacy Stitch account surfaces`

### T G — Full verification gate
- **Steps:** `npm run typecheck && npm run lint && npm test` (first whole-tree typecheck), then
  `npm run test:postgres` against the local Supabase stack. Fix forward; do not weaken assertions.
- **Commit:** `chore(account): pass the full verification gate`

---

## 4. Testing summary (spec §9, mapped to tasks)

| Layer | Coverage | Task |
|---|---|---|
| Unit | UA→`DeviceType` fixtures | T1.2 |
| Unit | `resolveTierPolicy`; legacy plan-code mapping; `canPlayOnDevice` (3×5) | T2.1 |
| Unit | `authorizePlayback` decision table | T3.1 |
| Unit | stream counting with 120 s stale TTL | T3.2 |
| Unit | `categoryForType` exhaustiveness | T4.1 |
| Unit | migration assertions; redirect map; i18n parity | T1.1, T0.3, T0.4 |
| Integration | `409` reason per tier; revoke-all ends other families; device removal drops sessions; `security_new_device` once per device; preference round-trip | T1.4, T3.2, T3.4, T4.2, T4.3 |
| E2E (playwright via test-runner) | upgrade flow renders tier cards + dev checkout stub; unsupported-device dialog on Mobile; device removal; notification preference round-trip | Phase 2–4 |

---

## 5. Risks & rollback

- **UA fragility** → unknown ⇒ `other` ⇒ allowed (T1.2, D4). Never block on classification failure.
- **Concurrency false positives** → 120 s TTL + explicit release (T3.2) + "Stop this device" recovery.
- **Legacy plan codes** → read-time mapping only; payments untouched (T2.1, D11).
- **Design-system scope** → the Hub is additive; legacy pages are redirected (T0.3) then deleted
  (T5.2), never mutated in place.
- **No payment provider in dev** → the checkout stub returns a safe no-op so Phases 2–3 are testable.
- **Rollback:** every phase is behind additive migrations and its own commit(s); reverting a phase is
  a revert of its commits plus a leave-in-place migration (no destructive DDL is used).

---

## 6. Open decisions (carried from the spec — confirm before the dependent task)

| ID | Decision | Blocks |
|---|---|---|
| **OD1** | Tier prices/terms. Proposed **Mobile ৳149 / Standard ৳349 / Premium ৳549** per month; quarterly = 3×, annual = 10×; keep monthly/quarterly/annual. | T2.2 (final `amountMinor`) |
| **OD2** | Mobile-tier scope: confirm Mobile blocks *playback* on computer/TV (Netflix behaviour), not only downloads. | T3.1 (policy) |
| **OD3** | Device geo: show coarse location (needs IP→geo) or omit. | T1.4 (device payload) |
| **OD4** | Downgrade with over-limit devices: force removal now, or grandfather until next sign-in. | T3.4 (cap handling) |

These are the same OD1–OD4 outstanding on the spec itself. Phase 0–1 do not depend on any of them and
can start immediately.
