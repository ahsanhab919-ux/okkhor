# Account & Identity Hub — Design Spec

- **Status:** Reviewed — OD1–OD4 resolved (§11); WP1 shipped
- **Date:** 2026-12-05
- **Owner:** Founder (product + engineering)
- **Related:**
  - `docs/superpowers/specs/2026-12-05-auth-reset-ux-design.md` — the reset UX + brand sign-in sting; **folded into this spec as Work Package 1's Security/Password section** and kept as the detailed reference for the reset wizard and `CodeInput`.
  - `docs/superpowers/specs/2026-12-05-archive-player-ux-design.md` — (pending approval) the `/archive` + player audit; its device-limit dialogs and quality caps consume the tier model defined here.
  - `docs/brand/BRAND_GUIDE.md`, `docs/brand/presets.json`.

This spec covers four work packages that together replace the fragmented account surfaces with one **Account & Identity Hub** built on the `okhor` design system:

- **WP1 — Account & Identity Hub** (routes, design-system consolidation, shell entry).
- **WP2 — Devices & Plans** (Netflix-style tiers with per-tier device types, concurrency and device limits).
- **WP3 — Notifications** (types, categories, preferences, inbox).
- **WP4 — Profile** (own + public profile redesign).

It is decomposed this way because the request spans four independent subsystems; each WP is independently shippable behind the same Hub shell.

---

## 1. Findings (current state)

**F1 — Two disconnected account areas.** The signed-in account surfaces live at the **app root** in the legacy "Stitch" design (`content-band` / `section-heading` / `eyebrow--blue` from `app/globals.css`), *outside* the `(okhor)` consumer shell:

- `app/settings/page.tsx`, `app/settings/security/page.tsx`, `app/settings/billing/page.tsx`, `app/profile/page.tsx`, `app/u/[id]/page.tsx`.
- The consumer shell nav (`src/modules/experience/ui/consumer/consumer-shell.tsx`, `NAV_LINKS` at L44) is Home · Watch · Scholars · Community · Sessions · Library — **no Settings, no Plan**. Its only account entry points are the inbox bell (`L353`) and the avatar → `/profile` (`L362`), which then drops the reader into the legacy Stitch page.

**F2 — Devices have no user-facing model.** `auth_devices` (`migrations/20261204130000_identity_devices_and_session_families.cjs`) stores only `id, user_id, device_hash, created_at, last_seen_at`. `ActiveSessionSummary` (`src/modules/identity/domain/auth-types.ts` L96) exposes only `{ id, createdAt, expiresAt, lastSeenAt, isCurrent }`. `security-workbench.tsx` lists sessions with **dates only**, offers per-session sign-out, and has **no "sign out of all devices"**, no device name/type/location, and no login history. No revoke-all endpoint exists (`app/api/auth/sessions` has only `GET` list + `DELETE /[id]`).

**F3 — No plan tiers, no device limits, no plan visibility.** `MEMBERSHIP_PLANS` (`src/modules/membership/domain/membership-plans.ts`) is three *term* plans (monthly ৳299 / quarterly ৳799 / annual ৳2499) with `{ code, label, termDays, amountMinor, currency }` — **no tier, no concurrency, no device type, no quality**. `memberships` (`migrations/20261130153259_phase_one_database_baseline.cjs` L24) stores only `access_starts_at/access_ends_at/revoked_at`. `billing-screen.tsx` renders a bare plan list and is **not in the settings nav and not linked from the shell** — the member cannot see their plan or an upgrade path anywhere in the app.

**F4 — Notifications are half-built.** The in-app inbox exists (`src/modules/experience/ui/consumer/notification-center-screen.tsx`) with groups, an unread dot, mark-all-read and per-item read. But: `notifications` (`migrations/20261128200000_create_notifications.cjs`) has only `id, recipient_id, type, title, body, href, dedupe_key, read_at, created_at` — **no category**; `NotificationType` (`notification-types.ts` L7-20) has **no security or membership types**; and the preference toggles (email dispatch / system push / weekly roundups) live as three booleans on the legacy `/settings` (`settings-workbench.tsx`, backed by `member_preferences`).

**F5 — Password/session controls are thin.** `/settings/security` already has current/new/confirm password and per-session sign-out, but there is **no reconfirm step**, no show/hide, no strength or breach feedback surfaced, no **logout-all-devices**, and no session/device **history**.

**F6 — Profile is legacy.** `/profile` and `/u/[id]` are Stitch pages; the app is bilingual (bn-BD default) yet these surfaces are English-only.

---

## 2. Decisions

- **D1 — One Hub, `okhor` design system.** All account surfaces become `/account/*` inside the `(okhor)` group, rendered in the consumer shell with Material 3 tokens. Legacy `/settings*`, `/profile` redirect (308) to the new routes; the Stitch account CSS is retired.
- **D2 — Netflix-style tiers (chosen: Option 2).** Plans become **tiers × terms**. Three tiers — **Mobile, Standard, Premium** — each with a device-type allow-list, a concurrent-stream limit, a signed-in-device limit, a download limit and a max video quality. No free-tier members-only access.
- **D3 — Device types are first-class.** `device_type ∈ {phone, tablet, computer, tv, other}`, derived server-side from the User-Agent at sign-in, stored on `auth_devices`, and enforced per tier by **playback**, not by sign-in (a Mobile subscriber can sign in on a laptop but cannot *stream* there — matching Netflix).
- **D4 — Limits fail safe.** An unclassifiable device is `other` and is **allowed** (never blocked by classification failure); concurrency and device-count limits are **enforced** and fail **closed** with a recoverable UI (stop a device, or upgrade).
- **D5 — Concurrency is heartbeat-based.** A `playback_streams` row is opened when playback starts and refreshed every heartbeat (reusing the existing `PROGRESS_WRITE_INTERVAL_MS` cadence); a stream with no heartbeat for 120 s is stale and does not count.
- **D6 — Sign-in is unaffected by tier.** Only members-only *playback* is gated. The device-type, concurrency and download limits apply to **paid members**; **free (non-member) readers** are unaffected and may play free titles on any device, subject only to the auth rate limits.
- **D7 — Plan is visible everywhere.** The shell avatar menu shows the current tier (or "Free"); the Hub's Plan tab shows tier, renewal date, entitlement usage and upgrade/downgrade.
- **D8 — Notification categories are derived, not stored ad hoc.** A `category` column is added and always written from the `type` via one mapping in `notification-types.ts`.
- **D9 — Security alerts exist.** New types `security_new_device`, `security_password_changed`, `security_reset_requested` and membership types `membership_activated`, `membership_expiring` are added; security alerts are **on by default and cannot be fully disabled** (they are transactional).
- **D10 — Tier config is code, membership is data.** Tier policy lives in `membership-plans.ts` (`MEMBERSHIP_TIERS`); `memberships` stores only `tier` + `plan_code`. No tier table.
- **D11 — Legacy plan codes are mapped, never rewritten.** Historical `membership_payments.plan_code` values are left intact; a resolver maps `monthly|quarterly|annual → standard-<term>`.
- **D12 — Reconfirm is a confirmation step, not a second field.** "Reconfirm" is the explicit final action on the password-change card (type the new password twice, then confirm), not a third input.
- **D13 — The open decisions are closed.** OD1 (prices/terms), OD2 (Mobile playback scope), OD3 (device location) and OD4 (downgrade) are resolved; see §11 for the decision and §4.1/§4.5 for the normative values.

---

## 3. WP1 — Account & Identity Hub

### 3.1 Routes

A new segment inside `(okhor)`: `app/(okhor)/account/`.

| Route | Contents |
| --- | --- |
| `/account` | Redirects to `/account/profile`. |
| `/account/profile` | WP4 profile (own). |
| `/account/plan` | WP2 plan & billing. |
| `/account/devices` | WP2 "Manage access & devices". |
| `/account/security` | Password change + session/device history + sign-out-all. |
| `/account/notifications` | WP3 inbox + preference entry. |
| `/account/preferences` | Appearance / accessibility / language (moved from legacy `/settings`). |

Each page is a server component that resolves plain data (ADR-002) and renders a client island under `src/modules/experience/ui/consumer/account/`. Layout `app/(okhor)/account/layout.tsx` renders `ConsumerShellServer` + an `AccountNav` (tabs above) so every Hub page shares the shell and a consistent sub-nav.

### 3.2 Shell entry

Replace the avatar `<Link href="/profile">` (`consumer-shell.tsx` L362) with an **account menu** (client island) containing: current plan badge ("Free" or tier name), Profile, Plan & billing, Devices, Security, Notifications, Preferences, and Sign out. The bell (`L353`) gains an **unread count** badge (from `countUnread`) and links to `/account/notifications`.

### 3.3 Design-system consolidation

- New components live under the `okhor` theme; the legacy `app/settings/**`, `app/profile/**` pages are deleted and replaced by redirects (`next.config.ts` redirects, 308 permanent).
- Reuse the *logic* of `settings-workbench.tsx` and `security-workbench.tsx` (fetch targets, validation, status copy) but re-skin them; keep the existing `PATCH /api/auth/profile`, `PATCH /api/settings`, `PATCH /api/auth/password` contracts unchanged.
- All Hub copy is localized (en/bn) via the existing label-prop pattern (`SettingsWorkbenchLabels`, `SecurityWorkbenchLabels`).

---

## 4. WP2 — Devices & Plans (tiers)

### 4.1 Tier policy (proposed)

```ts
export type MembershipTier = "mobile" | "standard" | "premium";
export type BillingTerm = "monthly" | "quarterly" | "annual";
export type DeviceType = "phone" | "tablet" | "computer" | "tv" | "other";

export type MembershipTierPolicy = {
  tier: MembershipTier;
  rank: number;                       // 0..2, for upgrade/downgrade comparisons
  label: string;
  maxConcurrentStreams: number;
  maxSignedInDevices: number;
  maxDownloads: number;
  allowedDeviceTypes: DeviceType[];   // playback allow-list
  maxVideoHeight: 720 | 1080 | 2160;
};

export const MEMBERSHIP_TIERS: Record<MembershipTier, MembershipTierPolicy> = {
  mobile:   { tier: "mobile",   rank: 0, label: "Mobile",   maxConcurrentStreams: 1, maxSignedInDevices: 1, maxDownloads: 1, allowedDeviceTypes: ["phone", "tablet"], maxVideoHeight: 720 },
  standard: { tier: "standard", rank: 1, label: "Standard", maxConcurrentStreams: 2, maxSignedInDevices: 3, maxDownloads: 2, allowedDeviceTypes: ["phone", "tablet", "computer", "tv"], maxVideoHeight: 1080 },
  premium:  { tier: "premium",  rank: 2, label: "Premium",  maxConcurrentStreams: 4, maxSignedInDevices: 6, maxDownloads: 6, allowedDeviceTypes: ["phone", "tablet", "computer", "tv", "other"], maxVideoHeight: 2160 },
};
```

`MembershipPlan` is extended to `{ code; tier: MembershipTier; term: BillingTerm; label; termDays; amountMinor; currency }`, with `code = \`${tier}-${term}\``. Legacy codes resolve to `standard-<term>` (D11).

**Prices & terms (OD1 — resolved).** All three terms are **retained** (monthly · quarterly · annual); dropping a term would churn live subscribers mid-commitment and remove the existing annual product. Amounts are stored **explicitly** in minor units (`amountMinor`, BDT) like the current `MEMBERSHIP_PLANS` — not derived from a multiplier:

| Tier | Monthly | Quarterly | Annual |
| --- | --- | --- | --- |
| Mobile | ৳149 (`14900`) | ৳399 (`39900`) | ৳1,499 (`149900`) |
| Standard | ৳349 (`34900`) | ৳939 (`93900`) | ৳3,499 (`349900`) |
| Premium | ৳549 (`54900`) | ৳1,479 (`147900`) | ৳5,499 (`549900`) |

Discount ladder: quarterly ≈ 10% off monthly, annual ≈ 17% off ("2 months free"). The entry price drops to **৳149** (vs the legacy single plan's ৳299) while Standard sits just above it at ৳349. The annual saving is shallower than the legacy plan's 30%, following the Netflix-style "small annual incentive" convention. Existing active members are mapped to `standard-<term>` and re-price at renewal (D11); no historical payment is rewritten.

### 4.2 Data changes (migrations)

`migrations/20261205160000_account_identity_hub.cjs`:

```sql
ALTER TABLE auth_devices
  ADD COLUMN device_type text  NOT NULL DEFAULT 'other',
  ADD COLUMN device_name text,
  ADD COLUMN user_agent  text,
  ADD COLUMN first_seen_at text,
  ADD COLUMN last_ip text;
UPDATE auth_devices SET first_seen_at = created_at WHERE first_seen_at IS NULL;

ALTER TABLE memberships
  ADD COLUMN tier text,           -- 'mobile' | 'standard' | 'premium'
  ADD COLUMN plan_code text;      -- e.g. 'standard-annual'

ALTER TABLE notifications ADD COLUMN category text;            -- see 5.2
CREATE INDEX notifications_recipient_category_idx ON notifications (recipient_id, category, created_at DESC);

ALTER TABLE member_preferences
  ADD COLUMN notify_security   boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_membership boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_content    boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_community  boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_sessions   boolean NOT NULL DEFAULT true;

CREATE TABLE playback_streams (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  device_id text REFERENCES auth_devices(id) ON DELETE SET NULL,
  episode_id uuid REFERENCES episodes(id) ON DELETE SET NULL,
  started_at text NOT NULL,
  last_heartbeat_at text NOT NULL,
  ended_at text
);
CREATE INDEX playback_streams_user_active_idx ON playback_streams (user_id, ended_at);
```

(Row-Level Security + `okkhor_app` grants follow the pattern in `20261204130000_...cjs`.)

### 4.3 Server services

- `src/modules/identity/domain/device-classification.ts` — pure UA → `DeviceType` + suggested `device_name`. Unit-tested against a fixture matrix.
- `src/modules/identity/application/device-service.ts` — `listDevices(userId)`, `renameDevice`, `revokeDevice(deviceId)` (revokes that device's sessions), `revokeAllOtherDevices(userId, currentDeviceId)`.
- `src/modules/membership/domain/membership-tiers.ts` — `resolveTierPolicy(tier)`, `resolvePlanByCode` (+ legacy map), `canPlayOnDevice(tier, deviceType)`.
- `src/modules/experience/application/playback-gate.ts` — `authorizePlayback({ userId, episodeId, deviceId })` returning `{ allowed } | { denied: "not_member" | "device_type" | "concurrency" | "device_limit", upgradeTo?: MembershipTier, activeStreams?: ... }`.

### 4.4 API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/account/devices` | Devices for the member, with type/name/last-seen/isCurrent. |
| `PATCH /api/account/devices/[id]` | Rename a device. |
| `DELETE /api/account/devices/[id]` | Sign out one device. |
| `POST /api/auth/sessions/revoke-all` | Sign out all **other** devices. |
| `GET /api/account/sessions?history=1` | Login/activity history (created, device, outcome). |
| `POST /api/playback/stream` | Open/heartbeat a stream; returns `{ streamId }` or `409 { reason }`. |
| `DELETE /api/playback/stream/[id]` | Release a stream on stop/unload. |
| `GET /api/membership` (extend) | Adds `tier`, `policy`, `renewalAt`, `usage: { streams, devices }`. |
| `POST /api/payments/checkout` (extend) | Accepts `{ planCode }` for `tier-term`. |

### 4.5 Enforcement

1. **Playback device-type gate (D3, OD2 — resolved):** `GET /archive/[id]` and `POST /api/playback/stream` both call `authorizePlayback`. Denied `device_type` → the player renders "Your plan can't play on this device" with a **Change plan** CTA; `canPlayOnDevice` is evaluated server-side using the member's stored `device_type`. **Mobile blocks *playback* on `computer`/`tv`** (Netflix behaviour) — sign-in, browsing, saving and free titles remain available on any device (D6). An unclassified `other` device is **always allowed** (fail-open, D4): the allow-list rejects only confidently-classified types, so a Mobile subscriber is never locked out by UA-classification failure.
2. **Concurrency gate (D5):** on `POST /api/playback/stream`, count non-stale `playback_streams` for the user; at the limit → `409 { reason: "concurrency", activeStreams: [...] }`; the player shows a "Watching on too many devices" dialog listing the active devices with **Stop**.
3. **Device-count gate:** at sign-in, if distinct `auth_devices` ≥ `maxSignedInDevices` → the auth response carries `device_limit_reached`; the Hub shows "Remove a device to continue".
4. **Quality cap:** `watch-player.tsx` caps `hls.js` level by `policy.maxVideoHeight`.
5. **Downgrade (OD4 — resolved):** a downgrade or expiry **never force-removes signed-in devices**. It grandfathers them: the device-count limit is re-checked only at the **next sign-in** (a new device is rejected with `device_limit_reached` until the member removes one), while the device-type, concurrency and quality gates apply **immediately** because they are evaluated at playback. Grandfathered devices keep working for browsing and free titles. Rationale: least surprise and no destructive auto-logout of the member's own devices; the recovery path is the same `device_limit_reached` UI.

### 4.6 UI

- `/account/plan` — tier cards with the limit matrix, current-tier state, upgrade/downgrade, renewal date, and usage ("2 of 4 devices", "1 of 2 streams").
- `/account/devices` — device cards grouped by type with the brand device icons, "This device" marker, per-device Sign out, **Sign out of all devices**, and a login history list. Each device shows its **name, type, first-seen, last-seen and a masked last IP** (e.g. `103.230.·.·`); **no third-party geolocation** (OD3 — resolved) — a coarse city would need an IP→geo data processor and adds PII for no Phase-1 benefit, so it is deferred behind a future provider decision.
- Shell avatar menu — plan badge.

---

## 5. WP3 — Notifications

### 5.1 New types

Add to `notification-types.ts`: `security_new_device`, `security_password_changed`, `security_reset_requested`, `membership_activated`, `membership_expiring`.

### 5.2 Categories (D8)

```ts
export type NotificationCategory =
  | "security" | "membership" | "content" | "community" | "sessions" | "announcement";
```

One mapping `categoryForType(type)` in `notification-types.ts`; the repository writes it on create.

### 5.3 Preferences

The Hub `/account/notifications` gains per-category toggles (`notify_security` … `notify_sessions`) alongside the existing email/push/weekly controls, all persisted through the extended `PATCH /api/settings`. `notify_security` is shown enabled and non-selectable (transactional, D9).

### 5.4 Producers & inbox

- Emit `security_new_device` from the sign-in use case when `auth_devices` creates a new row; `security_password_changed` from `PATCH /api/auth/password`; `membership_activated` from payment confirmation; `membership_expiring` from the existing cron (`20261203220000_schedule_pg_cron_maintenance.cjs`) 3 days before `access_ends_at`.
- Inbox: add an **All / Unread** filter and category filter chips; keep groups, mark-all-read, deep links. Refresh on focus; if a realtime transport is already wired in the app (search `live-events`), subscribe to it, otherwise poll on focus.

---

## 6. WP4 — Profile

Rebuild `/account/profile` in the `okhor` theme: avatar/initials, display name, bio, degrees + verification state (scholar), locale, and stats (saved / authored / threads). Restyle the public `/u/[id]` in the same theme (read-only). Move all settings links out of the profile page (they belong to the Hub). All copy localized (en/bn).

---

## 7. Security & password (folds the reset-UX spec)

Detailed in `docs/superpowers/specs/2026-12-05-auth-reset-ux-design.md`. Within the Hub, `/account/security` contains:

- **Password change** — current · new · confirm, show/hide toggles, a strength meter, inline "common/breached password" feedback (reuse `common-passwords` / `password-breach`), the **Reconfirm** final action (D12), and on success: "Changed — signed out of N other devices."
- **Sessions & devices** — the WP2 device list plus a **login history** (WP2.4 API).
- **Sign out of all devices** — `POST /api/auth/sessions/revoke-all` (new), with a confirm step.
- The 3-screen reset wizard and `CodeInput` from the reset spec are the recovery path linked from here.

---

## 8. Migration & compatibility

1. Ship the `account_identity_hub` migration (additive; defaults keep existing rows valid).
2. Backfill `auth_devices.device_type` as `other` and `first_seen_at = created_at`; leave historical `plan_code` values untouched (D11) and map them on read.
3. Add `tier`/`plan_code` to `memberships`; existing active memberships resolve to `standard` and receive Standard limits on their next evaluation.
4. Redirect legacy routes (`/settings*`, `/profile`, `/u/[id]` → keep `/u/[id]`, restyled) and delete the Stitch account pages/CSS.
5. `resolvePlanByCode` accepts both new and legacy codes during a deprecation window.

---

## 9. Testing

- **Unit (vitest):** UA→`DeviceType` fixtures; `resolveTierPolicy`; legacy plan-code mapping; `canPlayOnDevice` matrix (3 tiers × 5 device types); `authorizePlayback` decision table; concurrency counting with stale-heartbeat TTL; `categoryForType` exhaustiveness (every `NotificationType` maps); preference persistence.
- **Integration:** `POST /api/playback/stream` returns `409` with the right `reason` per tier; `revoke-all` ends every other session family; device removal drops that device's sessions; `security_new_device` is emitted exactly once per device (dedupe key).
- **E2E (playwright via test-runner):** upgrade flow renders tier cards and starts checkout (dev stub); unsupported-device dialog on a Mobile tier; device removal; notification preference round-trip.

---

## 10. Rollout & risks

Phased so each stage is independently shippable:

- **Phase 1** — device model + `/account/devices` + revoke-all + login history (no limits). *Fixes F2/F5.*
- **Phase 2** — tier catalog + `/account/plan` + shell badge (visibility only, no enforcement). *Fixes F3.*
- **Phase 3** — enforcement: device-type gate, concurrency, device-count, quality caps.
- **Phase 4** — notifications: categories, preferences, security alerts. *Fixes F4.*
- **Phase 5** — profile redesign + retire legacy pages. *Fixes F1/F6.*

Risks & mitigations:

- **UA classification fragility** → unknown = `other` = allowed (D4); never block on classification failure.
- **Concurrency false positives** → 120 s stale TTL + explicit release on unload/stop; a "Stop this device" recovery path.
- **Legacy plan codes** → read-time mapping only; historical payments untouched (D11).
- **Design-system migration scope** → Hub is additive; legacy pages are redirected then deleted in Phase 5, not mutated in place.
- **Payments provider absent in dev** → tier UI must render and the checkout stub must return a safe no-op so Phases 2–3 are testable.

---

## 11. Resolved decisions (was: Open decisions)

All four open decisions are now closed; the normative values live in §4.1 (prices) and §4.5 (enforcement).

- **OD1 — Tier prices and terms → RESOLVED.** Keep all three terms (monthly · quarterly · annual). Prices: Mobile ৳149 / Standard ৳349 / Premium ৳549 monthly; quarterly ৳399 / ৳939 / ৳1,479; annual ৳1,499 / ৳3,499 / ৳5,499 (stored explicitly as `amountMinor`, BDT). Ladder: quarterly ≈ 10% off, annual ≈ 17% off. Full table in §4.1.
- **OD2 — Mobile-tier scope → RESOLVED.** Mobile **blocks playback** on `computer`/`tv` (Netflix behaviour), not only downloads; `phone`/`tablet` (and unclassified `other`, fail-open) are allowed. Sign-in and browsing are never blocked by tier. See §4.5.1.
- **OD3 — Device location → RESOLVED.** **Omit** third-party geolocation. Devices show name, type, first-seen, last-seen and a **masked** last IP; a coarse city is deferred behind a future provider decision (avoids a new PII data processor in Phase 1). See §4.6.
- **OD4 — Downgrade with over-limit devices → RESOLVED.** **Grandfather** — a downgrade/expiry never force-removes devices; the device-count limit re-checks at the **next sign-in**, while device-type, concurrency and quality gates apply immediately at playback. See §4.5.5.

---

## 12. Non-goals

- No changes to the reset wizard or `CodeInput` beyond linking them (owned by the reset spec).
- No passwordless / passkey login in this spec.
- No family/extra-member sub-accounts.
- No in-app purchase (App Store / Play) billing; web checkout only.
