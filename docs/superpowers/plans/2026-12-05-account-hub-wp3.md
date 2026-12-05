# Account & Identity Hub — WP3 (Notifications) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is a single WP3 plan split into five ordered parts.** **WP3a** — domain: the five new `NotificationType`s, `NotificationCategory` + `categoryForType`, the per-category preference fields, the exhaustive `Record<NotificationType, …>` maps and the i18n catalogs. **WP3b** — persistence: `category` on the notification repositories and the `notify_*` columns on the settings repositories. **WP3c** — delivery: the category-aware `resolveNotificationDelivery`, the five producers, their route seams, and the `membership-expiring` recurring job. **WP3d** — UI: the inbox All/Unread + category chips (with refresh-on-focus) and the settings per-category toggles. **WP3e** — tests + docs. Execute **A → B → C → D → E** in order; each depends on the previous.

**Goal:** Turn the existing single-channel outcome inbox into a **categorised, preference-gated notification system** — every notification carries a `category`, security notices are transactional (un-mutable), and the member controls discretionary categories from the Hub, with an All/Unread + category-filtered inbox.

**Architecture:** The **`notifications` domain** owns the type union and the **single** `categoryForType(type)` mapping (one place, exhaustively checked). The **`settings` domain** owns the `notify_*` preference booleans (the storage columns already exist from `20261205160000_account_identity_hub.cjs`). Delivery stays **persist-first, best-effort** through `createNotification`, and the **composition-root** gate `resolveNotificationDelivery(recipientId, type, destination)` reads `MemberPreferences` and answers `{ deliver, destination }`. Producers live under `app/api/**`, run **after** the domain write commits, swallow every error, and never make a domain module import another.

**Tech Stack:** TypeScript (strict), Next.js 15 App Router / React 19, zod, vitest 4, the `pg` driver, node-pg-migrate, the `@` root alias. Shell is PowerShell 5.

**Spec:** `docs/superpowers/specs/2026-12-05-account-identity-hub-design.md` §5 (WP3, L206–229), §4.5 (L190–196), §4.6 (L198–204), §9 testing (the `categoryForType` exhaustiveness test), decisions **D8**/*"category is derived by the repository"* and **D9**/*"`notify_security` is transactional, shown enabled and non-selectable"*.

## Global Constraints

- **The DB columns already exist.** `notifications.category text` (+ `notifications_recipient_category_idx`) and `member_preferences.notify_security/notify_membership/notify_content/notify_community/notify_sessions` are already created by [`migrations/20261205160000_account_identity_hub.cjs`](../../../migrations/20261205160000_account_identity_hub.cjs). **No new migration is authored in WP3** — only the TypeScript domain/repository/UI layer is missing.
- **Adding a `NotificationType` breaks every exhaustive `Record<NotificationType, …>` map.** The known maps are [`app/(okhor)/inbox/inbox-copy.ts`](../../../app/%28okhor%29/inbox/inbox-copy.ts) (`TYPE_ART`), [`src/modules/notifications/ui/notification-list.tsx`](../../../src/modules/notifications/ui/notification-list.tsx) (`TYPE_ICON`) and [`app/admin/communications/page.tsx`](../../../app/admin/communications/page.tsx) (`OUTCOMES`). `npm run typecheck` catches any other. Every new type is added to all three **and** to both `notification` i18n catalogs in the **same** task (WP3a) so the tree always typechecks.
- **`category` is derived, never caller-supplied.** `categoryForType(type)` is the only mapping; `createNotification` (the application service) stamps `category` onto the row, so `CreateNotificationInput` and every producer call site stay unchanged.
- **`category` is optional on the domain type** (`category?: NotificationCategory`) — the column is nullable and legacy rows predate it. Persistence writes it for every new row; reads return it when present.
- **Module boundaries** ([module-boundaries.md](../../architecture/module-boundaries.md)): `notifications` owns `NotificationType`/`NotificationCategory`; `settings` owns the preference booleans. The gate that joins them is the composition-root file [`app/api/notification-preferences.ts`](../../../app/api/notification-preferences.ts) — **neither module imports the other**. Producers under `app/api/**` are the only place `settings` + `notifications` + `identity` are joined.
- **Transactional categories are never muted.** `categoryForType` maps the three `security_*` types to `"security"`; the gate **always** delivers `security` and `announcement` regardless of any toggle (`D9`, `announcement` has no toggle). Only `membership`/`content`/`community`/`sessions` are preference-gated.
- **Best-effort, persist-first, fail-open.** Every producer runs after its domain write commits, wraps its work in `try/catch`, logs and swallows, and reads preferences **failing open** (a preferences-read failure delivers as normal). A notification failure must never fail the action it reports on.
- **`timestamptz` convention:** any `*_at` value crossing the boundary is an ISO-8601 string (the repositories already normalize `Date | string` → ISO).
- **Test gates:** run `npm run test -- <path>` per task and `npm run typecheck` at the end of every task; `npm run lint` before the final commit. Branch `development`; commit per part with Conventional Commits.

---

## File Structure

**WP3a (domain):**
- `src/modules/notifications/domain/notification-types.ts` — +5 `NotificationType`s, `NotificationCategory`, `categoryForType`, `Notification.category?` (modify).
- `src/modules/settings/domain/settings-types.ts` — +5 `notify*` fields on `MemberPreferences` + `UpdatePreferencesInput` (modify).
- `src/modules/settings/domain/settings-config.ts` — +5 default constants, extend `createDefaultPreferences` (modify).
- `src/modules/settings/domain/settings-schemas.ts` — +5 optional booleans (modify).
- `app/(okhor)/inbox/inbox-copy.ts` — `TYPE_ART` +5 entries (modify).
- `src/modules/notifications/ui/notification-list.tsx` — `TYPE_ICON` +5 entries (modify).
- `app/admin/communications/page.tsx` — `OUTCOMES` +5 entries (modify).
- `src/modules/experience/i18n/messages/en/notification.ts` — +10 keys (modify).
- `src/modules/experience/i18n/messages/bn/notification.ts` — +10 keys (modify).
- `tests/unit/notification-categories.test.ts` — `categoryForType` exhaustiveness (new).
- `tests/unit/settings-preferences.test.ts` — default + schema round-trip for `notify*` (new / extend).

**WP3b (persistence):**
- `src/modules/notifications/infrastructure/postgres-notification-repository.ts` — `category` in columns/INSERT/map (modify).
- `src/modules/notifications/infrastructure/notification-store.ts` — memory repo already stores the whole object; **no change** (verify).
- `src/modules/notifications/application/notification-service.ts` — stamp `category` in `createNotification` (modify).
- `src/modules/settings/infrastructure/postgres-settings-repository.ts` — read/write the five `notify_*` columns (modify).
- `src/modules/settings/application/settings-service.ts` — no change (merge is generic); **verify**.
- `tests/unit/notification-category-persistence.test.ts` — repo round-trip (new).
- `tests/unit/settings-preferences.test.ts` — memory-repo round-trip for `notify*` (extend).

**WP3c (delivery):**
- `app/api/notification-preferences.ts` — category-aware gate (modify).
- `app/api/sessions/session-notify.ts`, `app/api/community/notify-producers.ts`, `app/api/content/notify-producers.ts`, `app/api/verification/notify-producers.ts` — pass `type` to the gate (modify).
- `app/api/security/notify-producers.ts` — `notifyNewDeviceSignIn`, `notifyPasswordChanged`, `notifyPasswordResetRequested` (new).
- `app/api/membership/notify-producers.ts` — `notifyMembershipActivated`, `notifyMembershipExpiring` (new).
- `src/modules/identity/application/auth-service.ts` — thread `created`/`deviceCreated` through the device seam; export `getUserIdByEmail` (modify).
- `app/api/auth/login/route.ts`, `app/api/auth/login/step-up/route.ts`, `app/api/auth/password/route.ts`, `app/api/auth/password-reset/request/route.ts`, `app/api/payments/webhooks/[provider]/route.ts` — call the producers after commit (modify).
- `src/modules/membership/domain/membership-types.ts` — `listExpiringMemberships` on `MembershipRepository` (modify).
- `src/modules/membership/infrastructure/membership-store.ts` + `postgres-membership-repository.ts` — implement it (modify).
- `app/scheduler/scheduled-jobs.ts` — a `membership-expiring` `RecurringJob` (modify).
- Tests: `tests/unit/notification-delivery-category.test.ts`, `tests/integration/security-producers.test.ts`, `tests/integration/membership-producers.test.ts`, `tests/unit/membership-expiring-job.test.ts` (new).

**WP3d (UI):**
- `src/modules/experience/ui/consumer/notification-center-screen.tsx` — All/Unread + category chips + refresh-on-focus; `ConsumerInboxItem.category`; `ConsumerInboxLabels` chip keys (modify).
- `app/(okhor)/inbox/inbox-copy.ts` — set `category` on each item + thread chip labels (modify).
- `src/modules/settings/ui/settings-workbench.tsx` — five toggles, transactional row, extended save body (modify).
- `app/(okhor)/account/preferences/page.tsx` — thread the new labels (modify).
- `src/modules/experience/i18n/messages/en/{library,settings}.ts` + `bn/…` — chip + toggle copy (modify).

**WP3e (tests + docs):**
- `tests/integration/notifications-routes.test.ts` — extend for the category filter payload (modify).
- `tests/integration/consumer-inbox.test.tsx` — extend for the filter islands (modify).
- `tests/unit/notifications-migration.test.ts` — assert the `category` column + index and the `notify_*` columns (modify).
- `docs/architecture/notifications-slice.md` — a WP3 addendum section (modify).
- `docs/configuration.md` — the notification-category + preference configuration (modify).

---

## Part A — Domain: types, categories, preference fields

### Task A1: `NotificationCategory` + `categoryForType` + the five new types

**Files:**
- Modify: `src/modules/notifications/domain/notification-types.ts`
- Test: `tests/unit/notification-categories.test.ts` (new)

**Interfaces:**
- Consumes: nothing.
- Produces: `NotificationType` gains `security_new_device | security_password_changed | security_reset_requested | membership_activated | membership_expiring`; `NotificationCategory = "security" | "membership" | "content" | "community" | "sessions" | "announcement"`; `categoryForType(type: NotificationType): NotificationCategory`; `Notification.category?: NotificationCategory`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/notification-categories.test.ts
import type { NotificationType } from "@/src/modules/notifications/domain/notification-types";
import {
  categoryForType,
  isNotificationType,
} from "@/src/modules/notifications/domain/notification-types";

const ALL_TYPES: NotificationType[] = [
  "content_hidden",
  "report_resolved",
  "report_dismissed",
  "reply_posted",
  "content_approved",
  "content_changes_requested",
  "verification_approved",
  "verification_rejected",
  "session_confirmed",
  "session_updated",
  "session_cancelled",
  "announcement",
  "weekly_roundup",
  "security_new_device",
  "security_password_changed",
  "security_reset_requested",
  "membership_activated",
  "membership_expiring",
];

describe("categoryForType", () => {
  it("maps every NotificationType (exhaustiveness)", () => {
    for (const type of ALL_TYPES) {
      expect(categoryForType(type)).toBeTruthy();
    }
  });

  it("groups the types into the six categories", () => {
    expect(categoryForType("security_new_device")).toBe("security");
    expect(categoryForType("security_password_changed")).toBe("security");
    expect(categoryForType("security_reset_requested")).toBe("security");
    expect(categoryForType("membership_activated")).toBe("membership");
    expect(categoryForType("membership_expiring")).toBe("membership");
    expect(categoryForType("content_approved")).toBe("content");
    expect(categoryForType("content_changes_requested")).toBe("content");
    expect(categoryForType("verification_approved")).toBe("content");
    expect(categoryForType("verification_rejected")).toBe("content");
    expect(categoryForType("weekly_roundup")).toBe("content");
    expect(categoryForType("content_hidden")).toBe("community");
    expect(categoryForType("report_resolved")).toBe("community");
    expect(categoryForType("report_dismissed")).toBe("community");
    expect(categoryForType("reply_posted")).toBe("community");
    expect(categoryForType("session_confirmed")).toBe("sessions");
    expect(categoryForType("session_updated")).toBe("sessions");
    expect(categoryForType("session_cancelled")).toBe("sessions");
    expect(categoryForType("announcement")).toBe("announcement");
  });

  it("recognises a NotificationType by value", () => {
    expect(isNotificationType("security_new_device")).toBe(true);
    expect(isNotificationType("not_a_type")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/notification-categories.test.ts`
Expected: FAIL — `categoryForType`/`isNotificationType` do not exist.

- [ ] **Step 3: Extend the type union and add the mapping**

In `src/modules/notifications/domain/notification-types.ts`, extend the union and append after it:

```ts
export type NotificationType =
  | "content_hidden"
  | "report_resolved"
  | "report_dismissed"
  | "reply_posted"
  | "content_approved"
  | "content_changes_requested"
  | "verification_approved"
  | "verification_rejected"
  | "session_confirmed"
  | "session_updated"
  | "session_cancelled"
  | "announcement"
  | "weekly_roundup"
  | "security_new_device"
  | "security_password_changed"
  | "security_reset_requested"
  | "membership_activated"
  | "membership_expiring";

/**
 * The coarse bucket a notification belongs to. The six values drive the member's per-category
 * preferences and the inbox filter chips (`§5.2`, `D8`). Empirical, not user-editable.
 */
export type NotificationCategory =
  | "security"
  | "membership"
  | "content"
  | "community"
  | "sessions"
  | "announcement";

/**
 * `type` → `category`, the **single** mapping every layer reads (`D8`, `§5.2`). Exhaustive over the
 * union by construction: a new `NotificationType` is a compile error here until it is mapped. The
 * `security` bucket holds the three transactional `security_*` notices, which are never muted
 * (`D9`); `announcement` has no member preference.
 */
export function categoryForType(type: NotificationType): NotificationCategory {
  switch (type) {
    case "security_new_device":
    case "security_password_changed":
    case "security_reset_requested":
      return "security";
    case "membership_activated":
    case "membership_expiring":
      return "membership";
    case "content_approved":
    case "content_changes_requested":
    case "verification_approved":
    case "verification_rejected":
    case "weekly_roundup":
      return "content";
    case "content_hidden":
    case "report_resolved":
    case "report_dismissed":
    case "reply_posted":
      return "community";
    case "session_confirmed":
    case "session_updated":
    case "session_cancelled":
      return "sessions";
    case "announcement":
      return "announcement";
  }
}

const NOTIFICATION_TYPES: ReadonlySet<string> = new Set<NotificationType>([
  "content_hidden",
  "report_resolved",
  "report_dismissed",
  "reply_posted",
  "content_approved",
  "content_changes_requested",
  "verification_approved",
  "verification_rejected",
  "session_confirmed",
  "session_updated",
  "session_cancelled",
  "announcement",
  "weekly_roundup",
  "security_new_device",
  "security_password_changed",
  "security_reset_requested",
  "membership_activated",
  "membership_expiring",
]);

/** Narrowing guard for values that arrive as plain strings (a stored row, an HTTP body). */
export function isNotificationType(value: unknown): value is NotificationType {
  return typeof value === "string" && NOTIFICATION_TYPES.has(value);
}
```

Also add `category?: NotificationCategory;` to the `Notification` type (after `params?`):

```ts
  /**
   * The derived bucket (`categoryForType`), stamped by `createNotification` and persisted for the
   * inbox filter. Absent on legacy rows written before the column existed (`§5.2`, `D8`).
   */
  category?: NotificationCategory;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/notification-categories.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Add the five new types to the three exhaustive maps**

`app/(okhor)/inbox/inbox-copy.ts` — append to `TYPE_ART`:

```ts
  security_new_device: { icon: "gpp_maybe", accent: "primary" },
  security_password_changed: { icon: "lock_reset", accent: "primary" },
  security_reset_requested: { icon: "lock_open", accent: "tertiary" },
  membership_activated: { icon: "workspace_premium", accent: "primary" },
  membership_expiring: { icon: "event_busy", accent: "tertiary" },
```

`src/modules/notifications/ui/notification-list.tsx` — append to `TYPE_ICON` (reuse an existing glyph name from its union):

```ts
  security_new_device: "shield",
  security_password_changed: "shield",
  security_reset_requested: "shield",
  membership_activated: "check",
  membership_expiring: "bell",
```

`app/admin/communications/page.tsx` — append to `OUTCOMES`:

```ts
  security_new_device: {
    label: "New device sign-in",
    description: "A member's account was accessed from a new device.",
  },
  security_password_changed: {
    label: "Password changed",
    description: "A member changed their password.",
  },
  security_reset_requested: {
    label: "Password reset requested",
    description: "A password reset was requested for a member's account.",
  },
  membership_activated: {
    label: "Membership activated",
    description: "A member's payment was confirmed and access was granted.",
  },
  membership_expiring: {
    label: "Membership expiring",
    description: "A member's access is about to expire.",
  },
```

- [ ] **Step 6: Run typecheck**

Run: `npm run typecheck`
Expected: no errors. (If any other `Record<NotificationType, …>` exists, this step surfaces it — add its label too.)

### Task A2: i18n copy for the five new types

**Files:**
- Modify: `src/modules/experience/i18n/messages/en/notification.ts`
- Modify: `src/modules/experience/i18n/messages/bn/notification.ts`

**Interfaces:**
- Consumes: the five new `NotificationType`s (Task A1).
- Produces: `notification.<type>.title`/`.body` for the five types in both catalogs.

- [ ] **Step 1: Add the English keys**

Append to `notificationMessages` in `en/notification.ts` (before the closing `} as const;`):

```ts
  // security_new_device / security_password_changed / security_reset_requested — account security
  // (`app/api/security/notify-producers.ts`). Transactional (`D9`); the device name rides as `params`.
  "notification.security_new_device.title": "New sign-in to your account",
  "notification.security_new_device.body":
    'Your account was accessed from a new device ({deviceName}). If this was you, no action is needed; otherwise change your password now.',
  "notification.security_password_changed.title": "Your password was changed",
  "notification.security_password_changed.body":
    "Your Okkhor password was changed and your other sessions were signed out. If this wasn't you, reset your password immediately.",
  "notification.security_reset_requested.title": "Password reset requested",
  "notification.security_reset_requested.body":
    "A password reset was requested for your account. If this wasn't you, you can safely ignore this message.",

  // membership_activated / membership_expiring — membership lifecycle
  // (`app/api/membership/notify-producers.ts`). The plan label and the renewal date ride as `params`.
  "notification.membership_activated.title": "Your membership is active",
  "notification.membership_activated.body":
    "Your {planLabel} membership is now active. Enjoy the full archive.",
  "notification.membership_expiring.title": "Your membership is expiring soon",
  "notification.membership_expiring.body":
    "Your archive access ends on {accessEndsAt}. Renew to keep watching without interruption.",
```

- [ ] **Step 2: Add the Bangla keys**

Append the matching keys to `notificationMessagesBn` in `bn/notification.ts` (the `Record<NotificationKey, string>` is exhaustive, so `npm run typecheck` fails until all ten exist):

```ts
  "notification.security_new_device.title": "আপনার অ্যাকাউন্টে নতুন সাইন-ইন",
  "notification.security_new_device.body":
    "আপনার অ্যাকাউন্টে একটি নতুন ডিভাইস ({deviceName}) থেকে প্রবেশ করা হয়েছে। এটি আপনি হয়ে থাকলে কোনো পদক্ষেপের প্রয়োজন নেই; নাহলে এখনই পাসওয়ার্ড পরিবর্তন করুন।",
  "notification.security_password_changed.title": "আপনার পাসওয়ার্ড পরিবর্তিত হয়েছে",
  "notification.security_password_changed.body":
    "আপনার Okkhor পাসওয়ার্ড পরিবর্তন করা হয়েছে এবং আপনার অন্য সেশনগুলো সাইন আউট করা হয়েছে। এটি আপনি না করে থাকলে এখনই পাসওয়ার্ড রিসেট করুন।",
  "notification.security_reset_requested.title": "পাসওয়ার্ড রিসেটের অনুরোধ",
  "notification.security_reset_requested.body":
    "আপনার অ্যাকাউন্টের জন্য পাসওয়ার্ড রিসেটের অনুরোধ করা হয়েছে। এটি আপনি না করে থাকলে এই বার্তাটি উপেক্ষা করতে পারেন।",
  "notification.membership_activated.title": "আপনার সদস্যপদ সক্রিয় হয়েছে",
  "notification.membership_activated.body":
    "আপনার {planLabel} সদস্যপদ এখন সক্রিয়। সম্পূর্ণ আর্কাইভ উপভোগ করুন।",
  "notification.membership_expiring.title": "আপনার সদস্যপদ শীঘ্রই শেষ হবে",
  "notification.membership_expiring.body":
    "আপনার আর্কাইভ অ্যাক্সেস {accessEndsAt}-এ শেষ হবে। নিরবচ্ছিন্নভাবে দেখতে নবায়ন করুন।",
```

- [ ] **Step 3: Typecheck and run the catalog tests**

Run: `npm run typecheck && npm run test -- tests/unit/i18n-catalog.test.ts`
Expected: no type errors; catalog test PASS (or, if no such test exists, run `npm run test -- tests/unit` and confirm the catalog-loading tests are green).

### Task A3: Per-category preference fields

**Files:**
- Modify: `src/modules/settings/domain/settings-types.ts`
- Modify: `src/modules/settings/domain/settings-config.ts`
- Modify: `src/modules/settings/domain/settings-schemas.ts`
- Test: `tests/unit/settings-preferences.test.ts` (new)

**Interfaces:**
- Consumes: `NotificationCategory` from `@/src/modules/notifications/domain/notification-types` — **types only**. (If the module-boundaries rule forbids `settings → notifications` even for types, inline the five literal keys instead; the settings module must not add a runtime import.)
- Produces: `MemberPreferences` gains `notifySecurity/notifyMembership/notifyContent/notifyCommunity/notifySessions: boolean`; `UpdatePreferencesInput` gains the same five as optional; `createDefaultPreferences` returns all five `true`; `updatePreferencesSchema` accepts the five optional booleans.

> **Note on module direction:** the gate in `app/api/notification-preferences.ts` is the composition root that knows *both* modules. To keep `settings` free of any `notifications` import (even a type), define the five preference keys **literally** in the settings module and let the gate map `NotificationCategory → preference key`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/settings-preferences.test.ts
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { updatePreferencesSchema } from "@/src/modules/settings/domain/settings-schemas";
import {
  getMemorySettingsRepository,
  resetSettingsStoreForTesting,
} from "@/src/modules/settings/infrastructure/settings-store";

describe("per-category notification preferences", () => {
  it("defaults every category toggle on", () => {
    const prefs = createDefaultPreferences("u1", "2026-12-05T00:00:00.000Z");
    expect(prefs).toMatchObject({
      notifySecurity: true,
      notifyMembership: true,
      notifyContent: true,
      notifyCommunity: true,
      notifySessions: true,
    });
  });

  it("accepts the five toggles in a partial update", () => {
    const parsed = updatePreferencesSchema.parse({ notifyContent: false });
    expect(parsed.notifyContent).toBe(false);
  });

  it("round-trips the toggles through the memory repository", async () => {
    resetSettingsStoreForTesting();
    const repo = getMemorySettingsRepository();
    await repo.upsertPreferences({
      ...createDefaultPreferences("u2", "2026-12-05T00:00:00.000Z"),
      notifySessions: false,
    });
    const stored = await repo.getPreferences("u2");
    expect(stored?.notifySessions).toBe(false);
    expect(stored?.notifyContent).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/settings-preferences.test.ts`
Expected: FAIL — the `notify*` fields do not exist.

- [ ] **Step 3: Extend the types**

`settings-types.ts` — add to `MemberPreferences` (after `weeklyRoundups`):

```ts
  /** Per-category notification toggles (`§5.3`, `D8`). Security is transactional and never muted, so
   *  the `notifySecurity` flag is persisted for completeness but is not consultable by the gate (`D9`). */
  notifySecurity: boolean;
  notifyMembership: boolean;
  notifyContent: boolean;
  notifyCommunity: boolean;
  notifySessions: boolean;
```

and to `UpdatePreferencesInput`:

```ts
  notifySecurity?: boolean;
  notifyMembership?: boolean;
  notifyContent?: boolean;
  notifyCommunity?: boolean;
  notifySessions?: boolean;
```

- [ ] **Step 4: Extend the defaults**

`settings-config.ts` — add constants and extend `createDefaultPreferences`:

```ts
export const DEFAULT_NOTIFY_SECURITY = true;
export const DEFAULT_NOTIFY_MEMBERSHIP = true;
export const DEFAULT_NOTIFY_CONTENT = true;
export const DEFAULT_NOTIFY_COMMUNITY = true;
export const DEFAULT_NOTIFY_SESSIONS = true;
```

```ts
export function createDefaultPreferences(userId: string, updatedAt: string): MemberPreferences {
  return {
    userId,
    theme: DEFAULT_ARCHIVE_THEME,
    fontScale: DEFAULT_FONT_SCALE,
    emailDispatch: DEFAULT_EMAIL_DISPATCH,
    systemPush: DEFAULT_SYSTEM_PUSH,
    weeklyRoundups: DEFAULT_WEEKLY_ROUNDUPS,
    screenReaderOptimized: DEFAULT_SCREEN_READER_OPTIMIZED,
    notifySecurity: DEFAULT_NOTIFY_SECURITY,
    notifyMembership: DEFAULT_NOTIFY_MEMBERSHIP,
    notifyContent: DEFAULT_NOTIFY_CONTENT,
    notifyCommunity: DEFAULT_NOTIFY_COMMUNITY,
    notifySessions: DEFAULT_NOTIFY_SESSIONS,
    updatedAt,
  };
}
```

- [ ] **Step 5: Extend the schema**

`settings-schemas.ts` — add five optional booleans to the object:

```ts
    notifySecurity: z.boolean().optional(),
    notifyMembership: z.boolean().optional(),
    notifyContent: z.boolean().optional(),
    notifyCommunity: z.boolean().optional(),
    notifySessions: z.boolean().optional(),
```

- [ ] **Step 6: Run test + typecheck**

Run: `npm run test -- tests/unit/settings-preferences.test.ts && npm run typecheck`
Expected: PASS (3 tests); typecheck clean. **Expect WP3b to be required next** — the postgres settings repo still selects 8 columns, so a member's stored row will not carry `notify*` until Task B2; the memory repo in this test already round-trips them.

---

## Part B — Persistence

### Task B1: Persist `category` on the notification repositories

**Files:**
- Modify: `src/modules/notifications/infrastructure/postgres-notification-repository.ts`
- Modify: `src/modules/notifications/application/notification-service.ts`
- Test: `tests/unit/notification-category-persistence.test.ts` (new)

**Interfaces:**
- Consumes: `NotificationCategory`, `categoryForType` (WP3a A1).
- Produces: `createNotification` stamps `category`; the postgres repo reads/writes the `category` column; the memory repo stores the whole object unchanged.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/notification-category-persistence.test.ts
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import { getMemoryNotificationRepository } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";

describe("notification category persistence", () => {
  it("stamps the derived category on a created row", async () => {
    resetNotificationStoreForTesting();
    const result = await createNotification({
      recipientId: "u1",
      type: "security_new_device",
      title: "New sign-in",
      body: "…",
      href: "/account/security",
      dedupeKey: "security_new_device:u1:abc",
    });
    expect(result.created).toBe(true);
    expect(result.notification.category).toBe("security");

    const stored = await getMemoryNotificationRepository().getNotificationById(result.notification.id);
    expect(stored?.category).toBe("security");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/notification-category-persistence.test.ts`
Expected: FAIL — `category` is `undefined`.

- [ ] **Step 3: Stamp the category in the service**

`notification-service.ts` — import `categoryForType` and add `category` to the persisted object in `createNotification`:

```ts
import { categoryForType } from "@/src/modules/notifications/domain/notification-types";
```

```ts
  const result = await getNotificationRepository().createNotification({
    id: randomUUID(),
    recipientId: input.recipientId,
    type: input.type,
    category: categoryForType(input.type), // derived once, here — callers never pass it (`D8`)
    title: input.title,
    body: input.body,
    href: input.href,
    dedupeKey: input.dedupeKey,
    params: input.params,
    createdAt: new Date().toISOString(),
  });
```

- [ ] **Step 4: Persist the column in the postgres repo**

`postgres-notification-repository.ts`:
- Add `category: NotificationCategory | null;` to `PostgresNotificationRow` and import the type.
- Extend `NOTIFICATION_COLUMNS` to `"id, recipient_id, type, category, title, body, href, dedupe_key, read_at, created_at, params"`.
- In `mapNotificationRow`, add `category: row.category ?? undefined,`.
- In the INSERT, add the `category` column + a `$` placeholder and pass `notification.category ?? null` in the right position (before `title`).

- [ ] **Step 5: Run test + typecheck**

Run: `npm run test -- tests/unit/notification-category-persistence.test.ts && npm run typecheck`
Expected: PASS (1 test); typecheck clean.

### Task B2: Read/write the `notify_*` columns

**Files:**
- Modify: `src/modules/settings/infrastructure/postgres-settings-repository.ts`
- Test: extend `tests/unit/settings-preferences.test.ts`

**Interfaces:**
- Consumes: the `notify*` fields on `MemberPreferences` (WP3a A3).
- Produces: `getPreferences`/`upsertPreferences` carry all thirteen columns.

- [ ] **Step 1: Add a failing assertion**

Extend `tests/unit/settings-preferences.test.ts` with a test asserting the SQL column set is stable by round-tripping through a stub pool, **or** (simpler) assert the mapper indirectly: create a preferences object with `notifyCommunity: false`, `JSON.stringify` it, and assert the five keys are present and booleans. Keep the test repository-agnostic (the memory repo already covers behaviour); the postgres path is covered by the migration test in WP3e.

```ts
  it("carries all five category toggles on the entity", () => {
    const prefs = createDefaultPreferences("u3", "2026-12-05T00:00:00.000Z");
    for (const key of ["notifySecurity", "notifyMembership", "notifyContent", "notifyCommunity", "notifySessions"] as const) {
      expect(typeof prefs[key]).toBe("boolean");
    }
  });
```

- [ ] **Step 2: Extend `PostgresMemberPreferencesRow` and the mapper**

Add the five `notify_*: boolean` fields to `PostgresMemberPreferencesRow` and map them in `mapPreferencesRow`:

```ts
    notifySecurity: row.notify_security,
    notifyMembership: row.notify_membership,
    notifyContent: row.notify_content,
    notifyCommunity: row.notify_community,
    notifySessions: row.notify_sessions,
```

- [ ] **Step 3: Extend the SELECT, INSERT and UPDATE**

Add the five columns to the `SELECT` list, the `INSERT INTO member_preferences (…)` column list with matching `$` placeholders, the `VALUES (…)`, the `ON CONFLICT … DO UPDATE SET` list, the `RETURNING` list, and the parameter array (in the same order). The parameter array ends with the five booleans before `updatedAt`.

- [ ] **Step 4: Run test + typecheck**

Run: `npm run test -- tests/unit/settings-preferences.test.ts && npm run typecheck`
Expected: PASS; typecheck clean.

---

## Part C — Delivery: category-aware gate, producers, scheduler

### Task C1: Category-aware `resolveNotificationDelivery`

**Files:**
- Modify: `app/api/notification-preferences.ts`
- Modify (call sites): `app/api/sessions/session-notify.ts`, `app/api/community/notify-producers.ts`, `app/api/content/notify-producers.ts`, `app/api/verification/notify-producers.ts`
- Test: `tests/unit/notification-delivery-category.test.ts` (new)

**Interfaces:**
- Consumes: `NotificationType`, `categoryForType` (WP3a); `MemberPreferences.notify*` (WP3a).
- Produces: `resolveNotificationDelivery(recipientId: string, type: NotificationType, destination): Promise<NotificationDelivery>` — now also mutes a preference-gated category whose toggle is off. `security` and `announcement` are never muted.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/notification-delivery-category.test.ts
import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { resetSettingsStoreForTesting, getMemorySettingsRepository } from "@/src/modules/settings/infrastructure/settings-store";
import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";

async function seed(prefs: Partial<ReturnType<typeof createDefaultPreferences>>) {
  resetSettingsStoreForTesting();
  await getMemorySettingsRepository().upsertPreferences({
    ...createDefaultPreferences("u1", new Date().toISOString()),
    ...prefs,
  });
}

describe("resolveNotificationDelivery — category gating", () => {
  it("delivers a security notice even with every category toggle off (D9)", async () => {
    await seed({ notifySecurity: false, notifyContent: false, systemPush: true });
    const result = await resolveNotificationDelivery("u1", "security_new_device", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });

  it("mutes a content notification when notifyContent is off", async () => {
    await seed({ notifyContent: false });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(false);
  });

  it("delivers a content notification when notifyContent is on", async () => {
    await seed({ notifyContent: true });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });

  it("still clips email when emailDispatch is off", async () => {
    await seed({ emailDispatch: false });
    const result = await resolveNotificationDelivery("u1", "content_approved", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
    expect(result.destination?.email).toBeUndefined();
  });

  it("never mutes an announcement (no toggle)", async () => {
    await seed({ notifyContent: false, notifyCommunity: false });
    const result = await resolveNotificationDelivery("u1", "announcement", { email: "a@b.c" });
    expect(result.deliver).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/notification-delivery-category.test.ts`
Expected: FAIL — the second argument is still `destination`, so the gate behaves wrongly.

- [ ] **Step 3: Add the category gate**

In `app/api/notification-preferences.ts`:

```ts
import type { NotificationType } from "@/src/modules/notifications/domain/notification-types";
import { categoryForType } from "@/src/modules/notifications/domain/notification-types";
import type { MemberPreferences } from "@/src/modules/settings/domain/settings-types";

/** The preference flag governing each discretionary category. `security`/`announcement` are absent
 *  (transactional / no toggle) and are therefore never muted (`D9`). Each toggle is compared
 *  `=== false` so an **absent** field (a stored row not yet carrying the column) fails **open** —
 *  an unknown preference never silences a notification. */
function isCategoryMuted(preferences: MemberPreferences, type: NotificationType): boolean {
  switch (categoryForType(type)) {
    case "security":
    case "announcement":
      return false;
    case "membership":
      return preferences.notifyMembership === false;
    case "content":
      return preferences.notifyContent === false;
    case "community":
      return preferences.notifyCommunity === false;
    case "sessions":
      return preferences.notifySessions === false;
  }
}
```

Change the signature to `(recipientId: string, type: NotificationType, destination?)` and, after the preferences read (still failing open), add:

```ts
  if (!preferences.systemPush) {
    return { deliver: false, destination };
  }

  if (isCategoryMuted(preferences, type)) {
    return { deliver: false, destination };
  }
```

- [ ] **Step 4: Update every call site to pass `type`**

In each producer (`session-notify.ts` `deliver()`, `community/notify-producers.ts`, `content/notify-producers.ts`, `verification/notify-producers.ts`), change `resolveNotificationDelivery(recipientId, destination)` → `resolveNotificationDelivery(recipientId, type, destination)`. For `session-notify.ts` the `type` is already on the `DeliverInput`.

- [ ] **Step 5: Run test + typecheck**

Run: `npm run test -- tests/unit/notification-delivery-category.test.ts && npm run typecheck`
Expected: PASS (5 tests); typecheck clean (any un-migrated call site is a compile error).

### Task C2: Security producers + the sign-in / password / reset seams

**Files:**
- Create: `app/api/security/notify-producers.ts`
- Modify: `src/modules/identity/application/auth-service.ts` (thread the new-device signal; export `getUserIdByEmail`)
- Modify: `app/api/auth/login/route.ts`, `app/api/auth/login/step-up/route.ts`, `app/api/auth/password/route.ts`, `app/api/auth/password-reset/request/route.ts`
- Test: `tests/integration/security-producers.test.ts` (new)

**Interfaces:**
- Consumes: `createNotification`, `resolveNotificationDelivery` (C1), `getNotificationDestinationById`, `classifyDevice`.
- Produces: `notifyNewDeviceSignIn(recipientId, { deviceName, deviceType })`, `notifyPasswordChanged(recipientId)`, `notifyPasswordResetRequested(recipientId)`.

- [ ] **Step 1: Thread the new-device signal (auth-service)**

- In `resolveDevice`, change the return type to `Promise<{ id: string; token?: string; created: boolean } | undefined>`: return `{ id: known.id, created: false }` for a known hash, and `{ id: record.id, created: true }` for both create paths (and `{ id: record.id, token: raw, created: true }` for the scratch path).
- In `birthSessionFamily`, carry it: `return { ...grant, ...(device && "token" in device && device.token ? { deviceToken: device.token } : {}), ...(device && "created" in device ? { deviceCreated: device.created } : {}) };`
- Add `deviceCreated?: boolean` to `AuthSessionGrant` in `src/modules/identity/domain/auth-types.ts` (additive, optional).
- Export the identity read for the reset seam:

```ts
/** The id of the account owning `email`, or `undefined`. Composition-root seam for the
 *  `security_reset_requested` producer (never surfaced on a response — never an existence oracle). */
export async function getUserIdByEmail(email: string): Promise<string | undefined> {
  const user = await getUserByEmail(email);
  return user?.id;
}
```

- [ ] **Step 2: Create the security producer**

```ts
// app/api/security/notify-producers.ts
import { resolveNotificationDelivery } from "@/app/api/notification-preferences";
import { getNotificationDestinationById } from "@/src/modules/identity/application/auth-service";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type { NotificationParams, NotificationType } from "@/src/modules/notifications/domain/notification-types";

/**
 * Composition-root security producers: account-security notices the member cannot mute (`D9`). Each
 * runs **after** its domain write commits, gates on the recipient's preferences (which never mute
 * `security`), and swallows every failure so a security notice can never fail the sign-in, password
 * change, or reset it reports on.
 */
async function deliver(recipientId: string, input: {
  type: NotificationType;
  title: string;
  body: string;
  href: string;
  dedupeKey: string;
  params?: NotificationParams;
}): Promise<void> {
  try {
    const destination = await getNotificationDestinationById(recipientId);
    const delivery = await resolveNotificationDelivery(recipientId, input.type, destination);

    if (!delivery.deliver) {
      return;
    }

    await createNotification({
      recipientId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
      dedupeKey: input.dedupeKey,
      params: input.params,
      destination: delivery.destination,
    });
  } catch (error) {
    console.error(`[notification] Failed to create a ${input.type} notification.`, error);
  }
}

/** A new device signed in. `dedupeKey` includes the device id so one notice is sent per device. */
export async function notifyNewDeviceSignIn(
  recipientId: string,
  input: { deviceId: string; deviceName: string },
): Promise<void> {
  await deliver(recipientId, {
    type: "security_new_device",
    title: "New sign-in to your account",
    body: `Your account was accessed from a new device (${input.deviceName}). If this was you, no action is needed; otherwise change your password now.`,
    href: "/account/security",
    dedupeKey: `security_new_device:${input.deviceId}`,
    params: { deviceName: input.deviceName },
  });
}

export async function notifyPasswordChanged(recipientId: string): Promise<void> {
  await deliver(recipientId, {
    type: "security_password_changed",
    title: "Your password was changed",
    body:
      "Your Okkhor password was changed and your other sessions were signed out. If this wasn't you, reset your password immediately.",
    href: "/account/security",
    dedupeKey: `security_password_changed:${recipientId}:${new Date().toISOString()}`,
  });
}

export async function notifyPasswordResetRequested(recipientId: string): Promise<void> {
  await deliver(recipientId, {
    type: "security_reset_requested",
    title: "Password reset requested",
    body: "A password reset was requested for your account. If this wasn't you, you can safely ignore this message.",
    href: "/account/security",
    dedupeKey: `security_reset_requested:${recipientId}:${new Date().toISOString()}`,
  });
}
```

- [ ] **Step 3: Wire the seams**

- `app/api/auth/login/route.ts`: after `setDeviceCookie(...)`, add `if (result.deviceCreated && result.user) { await notifyNewDeviceSignIn(result.user.id, { deviceId: "…", deviceName: "…" }); }`. Resolve the device name from the request UA via `classifyDevice(request.headers.get("user-agent")).suggestedName`; use the user id and a stable device key. **Only the authenticated branch** (never the `step_up_required` branch) notifies.
- `app/api/auth/login/step-up/route.ts`: same, after `setDeviceCookie(...)`, gated on `result.deviceCreated`.
- `app/api/auth/password/route.ts`: after `const result = await changePassword(...)`, `await notifyPasswordChanged(actor.id);`
- `app/api/auth/password-reset/request/route.ts`: after `const result = await requestPasswordReset(body)`, resolve the user id via `getUserIdByEmail(body.email)` and, when defined, `await notifyPasswordResetRequested(userId);`

> Every wiring is **after** the domain call returns and is **not awaited into the response path's failure** — the producers already swallow. Keep the call in the `try` so a thrown producer cannot change the response either (it cannot, by construction).

- [ ] **Step 4: Write the integration test**

`tests/integration/security-producers.test.ts` — with `NOTIFICATIONS_STORAGE_DRIVER=memory` and `SETTINGS_STORAGE_DRIVER=memory`, call each producer directly and assert: exactly one `notifications` row of the right `type` and `security` category; the row is created even when `notifySecurity=false` (transactional); a second call with the same dedupe key creates nothing new.

- [ ] **Step 5: Run test + typecheck**

Run: `npm run test -- tests/integration/security-producers.test.ts && npm run typecheck`
Expected: PASS; typecheck clean.

### Task C3: Membership producers + the expiring job

**Files:**
- Create: `app/api/membership/notify-producers.ts`
- Modify: `src/modules/membership/domain/membership-types.ts` — add `listExpiringMemberships`
- Modify: `src/modules/membership/infrastructure/membership-store.ts` + `postgres-membership-repository.ts`
- Modify: `app/api/payments/webhooks/[provider]/route.ts`
- Modify: `app/scheduler/scheduled-jobs.ts`
- Test: `tests/unit/membership-expiring-job.test.ts` (new), `tests/integration/membership-producers.test.ts` (new)

**Interfaces:**
- Consumes: `createNotification`, `resolveNotificationDelivery`, `MemberPreferences.notifyMembership`.
- Produces: `MembershipRepository.listExpiringMemberships(withinDays: number, now: Date): Promise<{ userId: string; accessEndsAt: string }[]>`; `notifyMembershipActivated(recipientId, { planCode?, planLabel, accessEndsAt? })`, `notifyMembershipExpiring(recipientId, { accessEndsAt })`; `deliverMembershipExpiryReminders(now: Date): Promise<{ notified: number }>`.

- [ ] **Step 1: Add the repository read**

`membership-types.ts`:

```ts
  /**
   * Memberships that are still active but expire within `withinDays` of `now` — the
   * `membership_expiring` sweep's input. Revoked memberships are excluded.
   */
  listExpiringMemberships(
    withinDays: number,
    now: Date,
  ): Promise<{ userId: string; accessEndsAt: string }[]>;
```

Memory impl (`membership-store.ts`):

```ts
    async listExpiringMemberships(withinDays, now) {
      const horizon = now.getTime() + withinDays * 24 * 60 * 60 * 1000;
      return [...memberships.values()]
        .filter((record) => {
          if (record.revokedAt) return false;
          const ends = new Date(record.accessEndsAt).getTime();
          return ends > now.getTime() && ends <= horizon;
        })
        .map((record) => ({ userId: record.userId, accessEndsAt: record.accessEndsAt }));
    },
```

Postgres impl: `SELECT user_id, access_ends_at FROM memberships WHERE revoked_at IS NULL AND access_ends_at > $1 AND access_ends_at <= ($1::timestamptz + ($2 || ' days')::interval)` with `[now.toISOString(), withinDays]`, mapping each row to `{ userId: row.user_id, accessEndsAt: toIso(row.access_ends_at) }`.

- [ ] **Step 2: Create the membership producer**

`app/api/membership/notify-producers.ts` — mirror `security/notify-producers.ts` with the `deliver` helper, plus:

```ts
export async function notifyMembershipActivated(
  recipientId: string,
  input: { planCode?: string; planLabel: string; accessEndsAt?: string },
): Promise<void> {
  await deliver(recipientId, {
    type: "membership_activated",
    title: "Your membership is active",
    body: `Your ${input.planLabel} membership is now active. Enjoy the full archive.`,
    href: "/account/plan",
    dedupeKey: `membership_activated:${recipientId}:${input.accessEndsAt ?? input.planCode ?? "active"}`,
    params: { planLabel: input.planLabel },
  });
}

export async function notifyMembershipExpiring(
  recipientId: string,
  input: { accessEndsAt: string },
): Promise<void> {
  await deliver(recipientId, {
    type: "membership_expiring",
    title: "Your membership is expiring soon",
    body: `Your archive access ends on ${input.accessEndsAt}. Renew to keep watching without interruption.`,
    href: "/account/plan",
    dedupeKey: `membership_expiring:${recipientId}:${input.accessEndsAt}`,
    params: { accessEndsAt: input.accessEndsAt.slice(0, 10) },
  });
}

/** The expiring-membership sweep — idempotent per `(recipient, accessEndsAt)`. */
export async function deliverMembershipExpiryReminders(now: Date): Promise<{ notified: number }> {
  const expiring = await getMembershipRepository().listExpiringMemberships(EXPIRY_REMINDER_DAYS, now);
  for (const membership of expiring) {
    await notifyMembershipExpiring(membership.userId, { accessEndsAt: membership.accessEndsAt });
  }
  return { notified: expiring.length };
}
```

`EXPIRY_REMINDER_DAYS = 3`, exported so the test and docs read the same constant.

- [ ] **Step 3: Wire the activation seam**

`app/api/payments/webhooks/[provider]/route.ts`, inside the existing `if (outcome.status === "activated")` block after `recordEvent(...)`:

```ts
      await notifyMembershipActivated(payment.userId, {
        planCode: payment.planCode,
        planLabel: payment.planCode ?? "archive",
      });
```

(Resolve `accessEndsAt` from `getMembershipRepository().getMembership(payment.userId)` when available; omit otherwise — the dedupe falls back to `planCode`.)

- [ ] **Step 4: Add the recurring job**

`app/scheduler/scheduled-jobs.ts` — append to `scheduledJobs`:

```ts
  createMembershipExpiryJob(),
```

with, in the same file:

```ts
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Daily sweep: reminds members whose access ends within `EXPIRY_REMINDER_DAYS` (`§5.4`). */
function createMembershipExpiryJob(): RecurringJob {
  return {
    name: "membership-expiring",
    intervalMs: ONE_DAY_MS,
    run: (now) => deliverMembershipExpiryReminders(now),
  };
}
```

- [ ] **Step 5: Write the tests**

- `tests/unit/membership-expiring-job.test.ts`: seed the memory membership repo with one membership ending in 2 days, one in 10 days, one revoked ending in 1 day; assert only the first is returned by `listExpiringMemberships(3, now)`, and that `deliverMembershipExpiryReminders(now)` creates exactly one `membership_expiring` row and is a no-op on a second run.
- `tests/integration/membership-producers.test.ts`: assert `notifyMembershipActivated` creates one `membership_activated` row in the `membership` category and is muted when `notifyMembership=false` (it is a discretionary category).

- [ ] **Step 6: Run tests + typecheck**

Run: `npm run test -- tests/unit/membership-expiring-job.test.ts tests/integration/membership-producers.test.ts && npm run typecheck`
Expected: PASS; typecheck clean.

---

## Part D — UI: inbox filters + preference toggles

### Task D1: Inbox All/Unread + category chips + refresh-on-focus

**Files:**
- Modify: `src/modules/experience/ui/consumer/notification-center-screen.tsx`
- Modify: `app/(okhor)/inbox/inbox-copy.ts`
- Modify: `src/modules/experience/i18n/messages/en/library.ts` + `bn/library.ts`
- Test: `tests/integration/consumer-inbox.test.tsx` (extend)

**Interfaces:**
- Consumes: `NotificationCategory` (WP3a); the inbox page's `toInboxItems`/`inboxLabels`.
- Produces: `ConsumerInboxItem.category`; `ConsumerInboxLabels` gains `filterAll`, `filterUnread`, and `categoryLabels: Record<NotificationCategory, string>`; the island renders a segmented All/Unread control and category chips and filters client-side; a `focus` listener calls `router.refresh()`.

- [ ] **Step 1: Add the labels to the catalogs**

`en/library.ts` — add under the `library.inbox.*` area:

```ts
  "library.inbox.filter.all": "All",
  "library.inbox.filter.unread": "Unread",
  "library.inbox.filter.security": "Security",
  "library.inbox.filter.membership": "Membership",
  "library.inbox.filter.content": "Content",
  "library.inbox.filter.community": "Community",
  "library.inbox.filter.sessions": "Sessions",
  "library.inbox.filter.announcement": "Announcements",
  "library.inbox.filter.empty": "Nothing in this filter yet.",
```

Mirror the same nine keys in `bn/library.ts` with Bangla values (exhaustive `Record<LibraryKey, string>` — typecheck enforces them).

- [ ] **Step 2: Thread the category and labels**

`inbox-copy.ts` importance: `toInboxItems` adds `category: categoryForType(notification.type)`; `inboxLabels` adds `filterAll`, `filterUnread`, `filterEmpty`, and `categoryLabels` built from `t(locale, "library.inbox.filter.<category>")` for the six categories.

`notification-center-screen.tsx`:
- Add `category: NotificationCategory` to `ConsumerInboxItem`.
- Add `filterAll`, `filterUnread`, `filterEmpty`, and `categoryLabels: Record<NotificationCategory, string>` to `ConsumerInboxLabels`.
- Add local state `const [statusFilter, setStatusFilter] = useState<"all" | "unread">("all")` and `const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | "all">("all")`.
- Compute `visible = items.filter(i => (statusFilter === "all" || !i.read) && (categoryFilter === "all" || i.category === categoryFilter))` and render the chips from `CATEGORY_ORDER` (a local `const CATEGORY_ORDER: NotificationCategory[] = ["security","membership","content","community","sessions","announcement"]`) with localized labels from `labels.categoryLabels`.
- Render an empty state (`labels.emptyTitle`/`filterEmpty`) when `visible.length === 0`.
- Add a `useEffect` that `addEventListener("focus", () => router.refresh())` and cleans up on unmount (`refresh on focus`, `§5.4`).
- Compute `unreadCount` from `items` (unchanged) for the mark-all-read button.

- [ ] **Step 3: Extend the integration test**

`tests/integration/consumer-inbox.test.tsx` — assert the All/Unread toggle filters (click "Unread" → read rows disappear), a category chip filters to that category, and the empty-filter state renders its copy.

- [ ] **Step 4: Run test + typecheck**

Run: `npm run test -- tests/integration/consumer-inbox.test.tsx && npm run typecheck`
Expected: PASS; typecheck clean.

### Task D2: Settings per-category toggles

**Files:**
- Modify: `src/modules/settings/ui/settings-workbench.tsx`
- Modify: `app/(okhor)/account/preferences/page.tsx` (+ any other `SettingsWorkbench` caller)
- Modify: `src/modules/experience/i18n/messages/en/settings.ts` + `bn/settings.ts`
- Test: `tests/unit/settings-workbench.test.tsx` (extend or add)

**Interfaces:**
- Consumes: `MemberPreferences.notify*` (WP3a).
- Produces: five toggles in the Notifications section; `notifySecurity` rendered enabled + non-interactive with a transactional hint (`D9`); the save body includes the five toggles.

- [ ] **Step 1: Extend `SettingsWorkbenchLabels` + `DEFAULT_LABELS`**

Add `notifySecurityLabel/Description`, `notifyMembershipLabel/Description`, `notifyContentLabel/Description`, `notifyCommunityLabel/Description`, `notifySessionsLabel/Description`, and `notifySecurityHint` (the transactional explanation). English defaults:

```ts
  notifySecurityLabel: "Security alerts",
  notifySecurityDescription: "New sign-ins and password changes",
  notifySecurityHint: "Always on — account-security alerts can't be turned off.",
  notifyMembershipLabel: "Membership",
  notifyMembershipDescription: "Activation and renewal reminders",
  notifyContentLabel: "Content & review",
  notifyContentDescription: "Publishing and review outcomes",
  notifyCommunityLabel: "Community",
  notifyCommunityDescription: "Replies and moderation outcomes",
  notifySessionsLabel: "Journal club",
  notifySessionsDescription: "RSVP confirmations and session changes",
```

- [ ] **Step 2: Add the state + toggles**

- Extend `ToggleRow` with an optional `disabled` prop (renders the switch as `disabled`/`aria-disabled`, keeps `aria-checked`); alternatively add a small `StaticRow` for the transactional row.
- Add five `useState` pairs seeded from `initialPreferences`, reset them in `handleDiscard`, and include the five in the `PATCH /api/settings` body.
- Render, in the Notifications section after the weekly-roundups row: the Security row (checked + `disabled`, with `notifySecurityHint`), then Membership, Content, Community, Sessions.

- [ ] **Step 3: Thread the labels**

`app/(okhor)/account/preferences/page.tsx` — pass the new `settings.workbench.*` keys into the `SettingsWorkbench` `labels` object (add the English keys to `en/settings.ts` and the Bangla mirrors to `bn/settings.ts`).

- [ ] **Step 4: Run test + typecheck**

Run: `npm run test -- tests/unit/settings-workbench.test.tsx && npm run typecheck`
Expected: PASS; typecheck clean.

---

## Part E — Tests + docs

### Task E1: Migration + route/persistence test coverage

**Files:**
- Modify: `tests/unit/notifications-migration.test.ts`
- Modify: `tests/integration/notifications-routes.test.ts`

- [ ] **Step 1: Assert the WP2 columns on the WP3 surface**

Extend `tests/unit/notifications-migration.test.ts` to assert `20261205160000_account_identity_hub.cjs` adds `notifications.category` + `notifications_recipient_category_idx` and the five `member_preferences.notify_*` columns (read the migration source and assert the identifiers appear; the existing test already parses migration files).

- [ ] **Step 2: Keep the route test green**

Run the existing `tests/integration/notifications-routes.test.ts` and add a case asserting a created notification round-trips with `category` populated through the API payload.

- [ ] **Step 3: Run the full suite**

Run: `npm run test`
Expected: the whole suite PASS (see the Verification step for the full gate).

### Task E2: Documentation

**Files:**
- Modify: `docs/architecture/notifications-slice.md`
- Modify: `docs/configuration.md`

- [ ] **Step 1: Add the WP3 addendum to the slice doc**

Append a section "WP3 — categories & preferences" documenting: the six categories and the `categoryForType` table, the five new types and their producers, the transactional `security` rule (`D9`), the gate (`resolveNotificationDelivery`), the new `notify_*` preferences and their defaults, the All/Unread + category inbox filters, the refresh-on-focus behaviour, and the `membership-expiring` daily job (noting it is an **in-process** recurring job, not pg_cron — the spec's pg_cron reference predates the in-process scheduler).

- [ ] **Step 2: Document the configuration in `docs/configuration.md`**

Add: the notification categories and which are transactional; the `notify_*` preference keys + defaults; `MEMBERSHIP_EXPIRY_REMINDER_DAYS` (default 3); and a note that no new migration is required (the columns shipped with `20261205160000`).

---

## Orchestration — ownership, dependencies, order, risks

**Ownership (specialist agent per part):**

| Part | Scope | Owner | Depends on |
| --- | --- | --- | --- |
| WP3a | Domain: types, categories, preference fields, exhaustive maps, i18n | `backend-engineer` (domain) + `frontend-contract-builder` (maps/catalogs) | — |
| WP3b | Persistence: notification + settings repos | `backend-engineer` | WP3a |
| WP3c | Delivery: gate + 5 producers + scheduler | `backend-engineer` (with `netflix-backend-expert` review on idempotency) | WP3b |
| WP3d | UI: inbox filters + settings toggles | `frontend-specialist` | WP3a |
| WP3e | Tests + docs | `qa-security-tester` + `adr-to-technical-designer` (docs) | WP3a–d |

**Dependency matrix / parallelisation:**

```
WP3a ──┬─▶ WP3b ──▶ WP3c ──┐
       │                   ├─▶ WP3e ──▶ Verification ──▶ Commit
       └─▶ WP3d ───────────┘
```

- WP3a is the hard gate: **nothing** else compiles until the five types exist in every exhaustive map and both catalogs.
- WP3b → WP3c are strictly sequential (the gate and producers consume the persisted `category`/`notify*`).
- WP3d depends only on WP3a and **runs in parallel with WP3b/WP3c** (different files).
- WP3e is last; it also owns the full-suite run.

**Recommended execution order & milestones:**
1. **M1 — Domain compiles (WP3a).** Milestone: `npm run typecheck` clean after adding five types to three maps + two catalogs.
2. **M2 — Data round-trips (WP3b).** Milestone: a created row carries `category`; preferences carry `notify*`.
3. **M3 — Delivery is category-aware (WP3c).** Milestone: the 5 producers fire from their real seams; the expiring job is idempotent.
4. **M4 — Members control it (WP3d).** Milestone: the inbox filters and the settings toggles render and filter.
5. **M5 — Verified + documented (WP3e).** Milestone: full `npm run test` + `npm run typecheck` + `npm run lint` green; docs updated.

**Risk assessment (critical-path items):**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| A new `NotificationType` breaks an unknown exhaustive `Record<NotificationType, …>` | High (compile break) | WP3a updates the three known maps **and** runs `npm run typecheck` in the same task; typecheck is the detector |
| The `security_new_device` seam needs a new-device signal the identity service does not surface | High (producer can't fire) | Task C2 threads `created`/`deviceCreated` additively through `resolveDevice`/`birthSessionFamily`; optional field, no caller breakage |
| The reset seam has no user id | Medium | Task C2 exports `getUserIdByEmail` (composition-root read; never on a response) |
| Double-gating weekly roundups (category gate + weekly toggle) | Medium | `weekly_roundup` maps to `content` (default on); the category gate ANDs with the existing opt-in, which is acceptable and documented |
| Preferences-read failure silently dropping a notice | High (reliability) | The gate **fails open** (existing behaviour preserved); security is never muted regardless (`D9`) |
| `notify_*` not read by the postgres repo after WP3a | High (toggles inert in prod) | WP3b Task B2 is on the critical path before WP3c; the M2 milestone gate asserts the round-trip |
| Expiring job re-notifying daily | Medium | Dedupe key `membership_expiring:<user>:<accessEndsAt>` makes it once-per-expiry |

## Self-Review

**1. Spec coverage (§5 WP3):**
- §5.1 add the five types — Task A1. ✅
- §5.2 `NotificationCategory` + one `categoryForType` written on create by the repository — Task A1 (mapping) + Task B1 (stamped in `createNotification`, persisted by the repo). ✅
- §5.3 per-category toggles `notify_security…notify_sessions` through extended `PATCH /api/settings`; `notify_security` enabled + non-selectable — Task A3 (fields/schema/defaults), Task B2 (columns), Task D2 (UI). ✅
- §5.4 producers from sign-in / password / reset-request / payment confirmation + the expiring cron; inbox All/Unread + category chips; refresh-on-focus — Task C2 (security), Task C3 (membership), Task D1 (filters). ✅
- §9 testing (`categoryForType` exhaustiveness) — Task A1 test. ✅
- **"Priority levels"** — realised as the transactional-vs-discretionary model the spec defines: `security` is un-mutable (`D9`), `announcement` has no toggle, the rest are preference-gated. Documented in Task E2. ✅

**2. Placeholder scan:** every step names exact files, real code, and a concrete run command. The only "verify" steps (memory repo unchanged, settings service unchanged) are explicitly marked as verification of a generic code path, not deferred work.

**3. Type consistency:** `NotificationCategory` and `categoryForType` are defined once (A1) and consumed by the repo stamp (B1), the gate (C1) and the inbox copy (D1). `Notification.category` is optional everywhere (legacy rows). `resolveNotificationDelivery` gains a positional `type` param — every call site is updated in C1 so typecheck stays green. The `notify*` field names are camelCase in TS and `notify_*` in SQL, matching the existing convention.

**4. Deviation noted:** the spec §5.4 points `membership_expiring` at the pg_cron file, but pg_cron only runs vacuum/analyze; the in-process `RecurringJob` runner (as weekly-roundups already does) is the correct seam and is documented in Task E2.

## Execution Handoff

Plan saved to `docs/superpowers/plans/2026-12-05-account-hub-wp3.md`. Execute **A → B → C → D → E**; WP3d may run in parallel with WP3b/WP3c. After each part run `npm run typecheck`; before the commit run `npm run test` and `npm run lint`. Commit per part with Conventional Commits on `development`.
