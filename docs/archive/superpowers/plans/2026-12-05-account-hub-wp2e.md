# Account & Identity Hub — WP2e (Plan & device UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is Part E of five.** WP2 is split into **WP2a** (`2026-12-05-account-hub-wp2a.md` — pure domain), **WP2b** (`2026-12-05-account-hub-wp2b.md` — persistence & device service), **WP2c** (`2026-12-05-account-hub-wp2c.md` — the `playback-streams` ledger, the sign-in device seam, the `authorizePlayback` gate), **WP2d** (`2026-12-05-account-hub-wp2d.md` — the §4.4 API routes), and **WP2e** (this file — the §4.6 UI, bilingual keys, and the player quality cap). Execute **A → B → C → D → E** in order; each depends on the previous.

**Goal:** Deliver spec §4.6. Rebuild `/account/devices` as device cards (grouped by type, with name / type / first-seen / last-seen / masked IP, "This device", per-device **Sign out**, **Sign out of all devices**, inline rename, and the login-history list) and `/account/plan` as tier cards with the limit matrix, live usage, and renewal date — all bilingual (bn/en) and all `t()`-resolved server-side (`ADR-002`). Add the plan's `maxVideoHeight` quality cap to the player.

**Architecture:** The Hub surfaces live in `experience/ui/consumer/account/**` (the Hub UI owner per `module-boundaries.md`), as client islands that receive plain strings and plain data and call the WP2d routes. Copy is resolved at the composition root (`localize.ts` builders) so the i18n catalog never enters the client bundle. `/account/plan` stops importing `BillingScreen` directly and uses a new `AccountPlanScreen` that composes the tier matrix, usage, and the (unchanged) checkout call.

**Tech Stack:** Next.js 15 App Router + React 19 islands, Tailwind (theme tokens), the flat dotted-key i18n catalog, hls.js, vitest 4.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md §4.5-4 (quality cap), §4.6 (UI) — commit e10ec06.

## Global Constraints

These constraints are shared across WP2a–e; the parts that touch each are noted.

- **The catalog never enters the client bundle** (`ADR-002`). Every user-facing string is resolved with `t(locale, "…")` at the **composition root** (the `app/(okhor)/account/**` pages and `localize.ts`) and passed to the islands as plain strings via a `…Labels` prop. An island imports **no** i18n and **no** entities.
- **Bilingual exhaustiveness.** `enMessages.accountMessages` is `as const`, and `bn`'s `accountMessagesBn` is `Record<AccountKey, string>` — a key added to `en` is a **compile error** until `bn` supplies it. Add both in the same edit.
- **`use client` islands stay presentational.** They hold only local UI state (busy ids, status messages, inline-edit buffers) and call the WP2d routes; all entitlement and device facts arrive as props from the server page.
- **Quality cap semantics (`§4.5-4`).** A member's playback is capped to the highest rendition **at or below** their tier's `maxVideoHeight`; a free viewer is capped at the lowest tier's (`mobile`, 720p). The cap only ever **lowers** the ceiling, so it composes with, and never overrides, the user's "Data saver" toggle (which forces level 0).
- **Additive props.** Every new prop is optional so the existing call sites and the player integration test keep passing; a missing `maxVideoHeight` means "no cap".
- **Test gates:** `npm run test -- <path>` per task, `npm run typecheck` at the end of every task. Branch `development`; commit per task with Conventional Commits; shell is **PowerShell 5**.

---

## File Structure

- `src/modules/experience/i18n/messages/en/account.ts` — the new `account.plan.*`, `account.devices.*`, `account.history.*` keys (modify).
- `src/modules/experience/i18n/messages/bn/account.ts` — the Bangla counterparts (modify).
- `src/modules/experience/ui/consumer/account/account-labels.ts` — `AccountPlanLabels`, `AccountDeviceLabels`, `AccountHistoryLabels` (modify).
- `src/modules/experience/localize.ts` — `buildAccountPlanLabels`/`buildAccountDeviceLabels`/`buildAccountHistoryLabels`, and the limit-matrix builders (modify).
- `src/modules/experience/ui/consumer/account/account-plan-screen.tsx` — the `/account/plan` island (new).
- `src/modules/experience/ui/consumer/account/account-devices-screen.tsx` — the `/account/devices` island, rebuilt (modify).
- `src/modules/experience/ui/consumer/index.ts` — export the two islands + their label types (modify).
- `app/(okhor)/account/plan/page.tsx` — compose tier/usage/labels (modify).
- `app/(okhor)/account/devices/page.tsx` — compose devices/history/labels (modify).
- `src/modules/experience/ui/consumer/watch-player.tsx` — the `maxVideoHeight` cap (modify).
- `app/(okhor)/archive/[id]/page.tsx` — pass the tier's `maxVideoHeight` into `WatchPlayer` (modify).
- `tests/unit/watch-player-cap.test.ts` — the pure cap-index helper (new).

---

### Task 1: The bilingual `account.*` keys

**Files:**
- Modify: `src/modules/experience/i18n/messages/en/account.ts`
- Modify: `src/modules/experience/i18n/messages/bn/account.ts`

**Interfaces:**
- Produces: the `account.plan.*`, `account.devices.*`, `account.history.*` message keys consumed by Tasks 2–4.

- [ ] **Step 1: Add the English keys**

Append to `accountMessages` in `src/modules/experience/i18n/messages/en/account.ts` (keep the existing `account.devices.activeSessions`…`empty` keys — they are retired in Task 3 but removing them is optional; leave them until the island no longer references them):

```ts
  // Plan & usage (§4.6)
  "account.plan.currentTier": "Your plan",
  "account.plan.tier.mobile": "Mobile",
  "account.plan.tier.standard": "Standard",
  "account.plan.tier.premium": "Premium",
  "account.plan.none": "You are not on a paid plan yet.",
  "account.plan.renewsOn": "Renews {date}",
  "account.plan.usage": "Usage",
  "account.plan.usage.devices": "{used} of {limit} devices",
  "account.plan.usage.streams": "{used} of {limit} screens at once",
  "account.plan.limit.devices": "Signed-in devices",
  "account.plan.limit.streams": "Screens at once",
  "account.plan.limit.downloads": "Downloads",
  "account.plan.limit.quality": "Max video quality",
  "account.plan.limit.deviceTypes": "Allowed device types",
  "account.plan.quality": "{height}p",
  "account.plan.compare": "Compare plans",
  "account.plan.subscribe": "Choose",
  "account.plan.starting": "Starting…",
  "account.plan.checkoutFailed": "We could not start the checkout. Please try again.",
  "account.plan.unreachable": "We could not reach the payment service. Please try again.",
  "account.plan.term.monthly": "Monthly",
  "account.plan.term.quarterly": "Quarterly",
  "account.plan.term.annual": "Annual",

  // Devices (§4.6)
  "account.devices.title": "Your devices",
  "account.devices.lead": "Every device signed in to your account. Sign out any you do not recognise.",
  "account.devices.thisDevice": "This device",
  "account.devices.firstSeen": "First seen {date}",
  "account.devices.lastSeenShort": "Last seen {date}",
  "account.devices.type.phone": "Phone",
  "account.devices.type.tablet": "Tablet",
  "account.devices.type.computer": "Computer",
  "account.devices.type.tv": "TV",
  "account.devices.type.other": "Unknown device",
  "account.devices.rename": "Rename",
  "account.devices.renamePlaceholder": "Device name",
  "account.devices.save": "Save",
  "account.devices.cancel": "Cancel",
  "account.devices.renamed": "Device renamed.",
  "account.devices.renameFailed": "Could not rename that device.",
  "account.devices.signOut": "Sign out",
  "account.devices.signOutAll": "Sign out of all devices",
  "account.devices.signOutAllHint": "This signs out every device except this one.",
  "account.devices.signedOut": "That device has been signed out.",
  "account.devices.signOutFailed": "Could not sign that device out.",
  "account.devices.allSignedOut": "All other devices have been signed out.",
  "account.devices.gone": "You have no other devices signed in.",
  "account.devices.maskedIp": "IP {ip}",

  // Login history (§4.6)
  "account.history.title": "Recent activity",
  "account.history.empty": "No sign-in activity yet.",
  "account.history.outcome.active": "Active",
  "account.history.outcome.signed_out": "Signed out",
  "account.history.outcome.revoked": "Revoked",
  "account.history.outcome.expired": "Expired",
  "account.history.unknownDevice": "Unknown device",
} as const;
```

- [ ] **Step 2: Add the Bangla counterparts**

Append the matching keys to `accountMessagesBn` in `src/modules/experience/i18n/messages/bn/account.ts` (types force every key; the build fails until each is present):

```ts
  "account.plan.currentTier": "আপনার প্ল্যান",
  "account.plan.tier.mobile": "মোবাইল",
  "account.plan.tier.standard": "স্ট্যান্ডার্ড",
  "account.plan.tier.premium": "প্রিমিয়াম",
  "account.plan.none": "আপনি এখনো কোনো পেইড প্ল্যানে নেই।",
  "account.plan.renewsOn": "নবায়ন {date}",
  "account.plan.usage": "ব্যবহার",
  "account.plan.usage.devices": "{limit} টির মধ্যে {used} ডিভাইস",
  "account.plan.usage.streams": "একসাথে {limit} স্ক্রিনের মধ্যে {used}",
  "account.plan.limit.devices": "সাইন-ইন করা ডিভাইস",
  "account.plan.limit.streams": "একসাথে স্ক্রিন",
  "account.plan.limit.downloads": "ডাউনলোড",
  "account.plan.limit.quality": "সর্বোচ্চ ভিডিও গুণমান",
  "account.plan.limit.deviceTypes": "অনুমোদিত ডিভাইসের ধরন",
  "account.plan.quality": "{height}p",
  "account.plan.compare": "প্ল্যান তুলনা",
  "account.plan.subscribe": "নির্বাচন করুন",
  "account.plan.starting": "শুরু হচ্ছে…",
  "account.plan.checkoutFailed": "চেকআউট শুরু করা যায়নি। আবার চেষ্টা করুন।",
  "account.plan.unreachable": "পেমেন্ট সেবায় পৌঁছানো যায়নি। আবার চেষ্টা করুন।",
  "account.plan.term.monthly": "মাসিক",
  "account.plan.term.quarterly": "ত্রৈমাসিক",
  "account.plan.term.annual": "বার্ষিক",

  "account.devices.title": "আপনার ডিভাইস",
  "account.devices.lead": "আপনার অ্যাকাউন্টে সাইন ইন করা প্রতিটি ডিভাইস। অপরিচিত কোনোটিকে সাইন আউট করুন।",
  "account.devices.thisDevice": "এই ডিভাইস",
  "account.devices.firstSeen": "প্রথম দেখা {date}",
  "account.devices.lastSeenShort": "সর্বশেষ দেখা {date}",
  "account.devices.type.phone": "ফোন",
  "account.devices.type.tablet": "ট্যাবলেট",
  "account.devices.type.computer": "কম্পিউটার",
  "account.devices.type.tv": "টিভি",
  "account.devices.type.other": "অজানা ডিভাইস",
  "account.devices.rename": "নাম বদলান",
  "account.devices.renamePlaceholder": "ডিভাইসের নাম",
  "account.devices.save": "সংরক্ষণ",
  "account.devices.cancel": "বাতিল",
  "account.devices.renamed": "ডিভাইসের নাম বদলানো হয়েছে।",
  "account.devices.renameFailed": "সেই ডিভাইসের নাম বদলানো যায়নি।",
  "account.devices.signOut": "সাইন আউট",
  "account.devices.signOutAll": "সব ডিভাইস থেকে সাইন আউট",
  "account.devices.signOutAllHint": "এটি বর্তমানটি ছাড়া প্রতিটি ডিভাইস সাইন আউট করবে।",
  "account.devices.signedOut": "সেই ডিভাইস সাইন আউট করা হয়েছে।",
  "account.devices.signOutFailed": "সেই ডিভাইস সাইন আউট করা যায়নি।",
  "account.devices.allSignedOut": "অন্য সব ডিভাইস সাইন আউট করা হয়েছে।",
  "account.devices.gone": "আপনার আর অন্য কোনো ডিভাইস সাইন ইন করা নেই।",
  "account.devices.maskedIp": "আইপি {ip}",

  "account.history.title": "সাম্প্রতিক কার্যকলাপ",
  "account.history.empty": "এখনো কোনো সাইন-ইন কার্যকলাপ নেই।",
  "account.history.outcome.active": "সক্রিয়",
  "account.history.outcome.signed_out": "সাইন আউট",
  "account.history.outcome.revoked": "বাতিল",
  "account.history.outcome.expired": "মেয়াদোত্তীর্ণ",
  "account.history.unknownDevice": "অজানা ডিভাইস",
```

- [ ] **Step 3: Type-check**

Run `npm run typecheck` — expected: clean (the `Record<AccountKey, string>` now requires the new bn keys, and they are present).

- [ ] **Step 4: Commit**

```
git add src/modules/experience/i18n/messages/en/account.ts src/modules/experience/i18n/messages/bn/account.ts
git commit -m "feat(i18n): add account plan, device, and history keys (en/bn)"
```

---

### Task 2: The `/account/plan` tier screen

**Files:**
- Modify: `src/modules/experience/ui/consumer/account/account-labels.ts`
- Create: `src/modules/experience/ui/consumer/account/account-plan-screen.tsx`
- Modify: `src/modules/experience/localize.ts`
- Modify: `src/modules/experience/ui/consumer/index.ts`
- Modify: `app/(okhor)/account/plan/page.tsx`

**Interfaces:**
- Consumes: `MembershipState` (`{ status; tier?; renewalAt?; … }`, WP2b); `MembershipTierPolicy` + `MEMBERSHIP_TIERS` + `MembershipTier` (WP2a); `MembershipPlan` (WP2a); `DeviceType` (WP2a).
- Produces: `AccountPlanLabels`; `TierCardView` (a plain, pre-resolved card); `AccountPlanScreen`.

- [ ] **Step 1: Add the label + view types**

Append to `src/modules/experience/ui/consumer/account/account-labels.ts`:

```ts
/** The pre-resolved copy for the `/account/plan` island; every string comes from the catalog. */
export type AccountPlanLabels = {
  currentTier: string;
  none: string;
  renewsOn: string;
  usage: string;
  usageDevices: string;
  usageStreams: string;
  limitDevices: string;
  limitStreams: string;
  limitDownloads: string;
  limitQuality: string;
  limitDeviceTypes: string;
  compare: string;
  subscribe: string;
  starting: string;
  checkoutFailed: string;
  unreachable: string;
  /** Tier display names, keyed by tier code. */
  tierNames: Record<"mobile" | "standard" | "premium", string>;
  /** Billing-term display names, keyed by term code. */
  termNames: Record<"monthly" | "quarterly" | "annual", string>;
  /** Device-type display names, keyed by device-type code. */
  deviceTypeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** One tier's fully-resolved comparison card — no policy objects cross into the client. */
export type TierCardView = {
  tier: "mobile" | "standard" | "premium";
  name: string;
  isCurrent: boolean;
  maxSignedInDevices: number;
  maxConcurrentStreams: number;
  maxDownloads: number;
  maxVideoHeight: number;
  /** Already mapped to display names via `deviceTypeNames`. */
  allowedDeviceTypes: string[];
  /** The tier's plans, price pre-formatted for display. */
  plans: { code: string; term: string; price: string }[];
};
```

- [ ] **Step 2: Write the barrier-free island**

```tsx
// src/modules/experience/ui/consumer/account/account-plan-screen.tsx
"use client";

import { useState } from "react";

import type { AccountPlanLabels, TierCardView } from "./account-labels";

export type AccountPlanScreenProps = {
  tier: "mobile" | "standard" | "premium" | null;
  /** e.g. `"2027-03-04"` or `null` when there is no active membership. */
  renewalDate: string | null;
  usage: { devices: number; streams: number; deviceLimit: number; streamLimit: number };
  tiers: TierCardView[];
  labels: AccountPlanLabels;
};

/**
 * The `/account/plan` island (`§4.6`): the member's current tier, live usage against their limits,
 * and a tier comparison with the plan (Checkout starts by POSTing a plan code — no entitlement logic
 * lives here). Every string arrives pre-resolved (`ADR-002`), so no catalog enters the bundle.
 */
export function AccountPlanScreen({
  tier,
  renewalDate,
  usage,
  tiers,
  labels,
}: AccountPlanScreenProps) {
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(planCode: string) {
    setPendingPlan(planCode);
    setError(null);

    try {
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planCode }),
      });
      const payload = (await response.json()) as { checkout?: { redirectUrl: string } };

      if (!response.ok || !payload.checkout) {
        setError(labels.checkoutFailed);
        return;
      }

      window.location.assign(payload.checkout.redirectUrl);
    } catch {
      setError(labels.unreachable);
    } finally {
      setPendingPlan(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-1">{labels.currentTier}</h2>
        <p className="text-lg font-bold text-on-surface">
          {tier ? labels.tierNames[tier] : labels.none}
        </p>
        {renewalDate && (
          <p className="text-xs text-on-surface-variant mt-0.5">
            {labels.renewsOn.replace("{date}", renewalDate)}
          </p>
        )}

        <h3 className="font-headline text-xs font-bold uppercase tracking-wide text-on-surface-variant mt-4 mb-2">
          {labels.usage}
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
          <UsageMeter
            label={labels.limitDevices}
            template={labels.usageDevices}
            used={usage.devices}
            limit={usage.deviceLimit}
          />
          <UsageMeter
            label={labels.limitStreams}
            template={labels.usageStreams}
            used={usage.streams}
            limit={usage.streamLimit}
          />
        </dl>
      </section>

      {error && (
        <p role="alert" className="text-sm text-tertiary">
          {error}
        </p>
      )}

      <section>
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">{labels.compare}</h2>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiers.map((card) => (
            <li
              key={card.tier}
              className={`rounded-2xl border p-5 flex flex-col ${
                card.isCurrent
                  ? "border-primary bg-primary/5"
                  : "border-outline-variant/25 bg-surface-container-lowest"
              }`}
            >
              <strong className="font-headline text-base text-on-surface">{card.name}</strong>

              <dl className="mt-3 flex flex-col gap-1 text-xs text-on-surface-variant">
                <LimitRow label={labels.limitDevices} value={String(card.maxSignedInDevices)} />
                <LimitRow label={labels.limitStreams} value={String(card.maxConcurrentStreams)} />
                <LimitRow label={labels.limitDownloads} value={String(card.maxDownloads)} />
                <LimitRow
                  label={labels.limitQuality}
                  value={String(card.maxVideoHeight) + "p"}
                />
                <LimitRow
                  label={labels.limitDeviceTypes}
                  value={card.allowedDeviceTypes.join(", ")}
                />
              </dl>

              <ul className="mt-4 flex flex-col gap-2">
                {card.plans.map((plan) => (
                  <li key={plan.code} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-on-surface-variant">
                      {plan.term} · <strong className="text-on-surface">{plan.price}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void startCheckout(plan.code)}
                      disabled={pendingPlan !== null}
                      className="rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-on-primary-container disabled:opacity-60"
                    >
                      {pendingPlan === plan.code ? labels.starting : labels.subscribe}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function UsageMeter({
  label,
  template,
  used,
  limit,
}: {
  label: string;
  template: string;
  used: number;
  limit: number;
}) {
  const text = template.replace("{used}", String(used)).replace("{limit}", String(limit));
  const ratio = limit > 0 ? Math.min(used / limit, 1) : 0;

  return (
    <div className="rounded-xl border border-outline-variant/20 p-3">
      <dt className="text-xs text-on-surface-variant">{label}</dt>
      <dd className="text-sm font-bold text-on-surface">{text}</dd>
      <div className="mt-2 h-1.5 w-full rounded-full bg-surface-container">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

function LimitRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt>{label}</dt>
      <dd className="font-semibold text-on-surface">{value}</dd>
    </div>
  );
}
```

- [ ] **Step 3: Add the label + card builders to `localize.ts`**

Append to `src/modules/experience/localize.ts` (import `MEMBERSHIP_TIERS`, `MembershipTier`, `MEMBERSHIP_PLANS`, `MembershipPlan` from the membership domain, and `type { AccountPlanLabels, TierCardView }` from the account labels; the file stays server-only):

```ts
/** The billing terms in display order. */
const PLAN_TERMS = ["monthly", "quarterly", "annual"] as const;

function formatBdt(amountMinor: number): string {
  return `৳${(amountMinor / 100).toLocaleString("en-BD")}`;
}

/** The `/account/plan` copy for a locale. Called by the plan page at the composition root. */
export function buildAccountPlanLabels(locale: Locale): AccountPlanLabels {
  return {
    currentTier: t(locale, "account.plan.currentTier"),
    none: t(locale, "account.plan.none"),
    renewsOn: t(locale, "account.plan.renewsOn"),
    usage: t(locale, "account.plan.usage"),
    usageDevices: t(locale, "account.plan.usage.devices"),
    usageStreams: t(locale, "account.plan.usage.streams"),
    limitDevices: t(locale, "account.plan.limit.devices"),
    limitStreams: t(locale, "account.plan.limit.streams"),
    limitDownloads: t(locale, "account.plan.limit.downloads"),
    limitQuality: t(locale, "account.plan.limit.quality"),
    limitDeviceTypes: t(locale, "account.plan.limit.deviceTypes"),
    compare: t(locale, "account.plan.compare"),
    subscribe: t(locale, "account.plan.subscribe"),
    starting: t(locale, "account.plan.starting"),
    checkoutFailed: t(locale, "account.plan.checkoutFailed"),
    unreachable: t(locale, "account.plan.unreachable"),
    tierNames: {
      mobile: t(locale, "account.plan.tier.mobile"),
      standard: t(locale, "account.plan.tier.standard"),
      premium: t(locale, "account.plan.tier.premium"),
    },
    termNames: {
      monthly: t(locale, "account.plan.term.monthly"),
      quarterly: t(locale, "account.plan.term.quarterly"),
      annual: t(locale, "account.plan.term.annual"),
    },
    deviceTypeNames: {
      phone: t(locale, "account.devices.type.phone"),
      tablet: t(locale, "account.devices.type.tablet"),
      computer: t(locale, "account.devices.type.computer"),
      tv: t(locale, "account.devices.type.tv"),
      other: t(locale, "account.devices.type.other"),
    },
  };
}

/**
 * The three tier comparison cards, fully resolved for the client: policy numbers, device-type names,
 * and per-term prices as display strings (§4.1, §4.6). `locale` localizes; `currentTier` marks the
 * member's own card.
 */
export function buildTierCards(locale: Locale, currentTier?: MembershipTier): TierCardView[] {
  const labels = buildAccountPlanLabels(locale);

  return (["mobile", "standard", "premium"] as const).map((tier) => {
    const policy = MEMBERSHIP_TIERS[tier];

    return {
      tier,
      name: labels.tierNames[tier],
      isCurrent: tier === currentTier,
      maxSignedInDevices: policy.maxSignedInDevices,
      maxConcurrentStreams: policy.maxConcurrentStreams,
      maxDownloads: policy.maxDownloads,
      maxVideoHeight: policy.maxVideoHeight,
      allowedDeviceTypes: policy.allowedDeviceTypes.map((type) => labels.deviceTypeNames[type]),
      plans: MEMBERSHIP_PLANS.filter((plan: MembershipPlan) => plan.tier === tier)
        .sort((a, b) => PLAN_TERMS.indexOf(a.term) - PLAN_TERMS.indexOf(b.term))
        .map((plan) => ({
          code: plan.code,
          term: labels.termNames[plan.term],
          price: formatBdt(plan.amountMinor),
        })),
    };
  });
}
```

- [ ] **Step 4: Export the island + types from the barrel**

In `src/modules/experience/ui/consumer/index.ts`, replace the `AccountDevicesScreen` export block with:

```ts
export { AccountPlanScreen } from "./account/account-plan-screen";
export { AccountDevicesScreen } from "./account/account-devices-screen";
export type {
  AccountDeviceLabels,
  AccountHistoryLabels,
  AccountMenuLabels,
  AccountNavLabels,
  AccountPlanLabels,
  TierCardView,
} from "./account/account-labels";
```

(Remove the old `export { AccountDevicesScreen }` line and the old three-name type export; the block above supersedes both. `AccountDeviceLabels`/`AccountHistoryLabels` are added in Task 3.)

- [ ] **Step 5: Rewrite the plan page**

```tsx
// app/(okhor)/account/plan/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountPlanLabels, buildTierCards } from "@/src/modules/experience/localize";
import { AccountPlanScreen } from "@/src/modules/experience/ui/consumer";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan & billing · Okkhor" };

/** The Hub Plan & billing tab: current tier, live usage, and the tier comparison (§4.6). */
export default async function AccountPlanPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fplan");
  }

  const locale = await getLocale();
  const state = await getMembershipState(viewer.user.id);
  const tier = state.status === "active" ? state.tier : undefined;
  const policy = resolveTierPolicy(tier);
  const streams = await countActiveStreams({ id: viewer.user.id, roles: [] });

  // The device count is read through the identity service, so the page needs no repository access.
  const { listDevices } = await import("@/src/modules/identity/application/device-service");
  const devices = await listDevices(viewer.user.id);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.plan.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.plan.lead")}
        </p>
      </header>

      <AccountPlanScreen
        tier={tier ?? null}
        renewalDate={state.renewalAt ? state.renewalAt.slice(0, 10) : null}
        usage={{
          devices: devices.length,
          streams,
          deviceLimit: policy.maxSignedInDevices,
          streamLimit: policy.maxConcurrentStreams,
        }}
        tiers={buildTierCards(locale, tier)}
        labels={buildAccountPlanLabels(locale)}
      />
    </section>
  );
}
```

> Prefer a static `import { listDevices } from "@/src/modules/identity/application/device-service";` over the inline `await import` — it is used here for brevity only.

- [ ] **Step 6: Type-check**

Run `npm run typecheck` — expected: clean.

- [ ] **Step 7: Commit**

```
git add "src/modules/experience/ui/consumer/account/account-labels.ts" "src/modules/experience/ui/consumer/account/account-plan-screen.tsx" src/modules/experience/localize.ts src/modules/experience/ui/consumer/index.ts "app/(okhor)/account/plan/page.tsx"
git commit -m "feat(account): add the tier comparison and usage plan screen"
```

---

### Task 3: Rebuild the `/account/devices` screen

**Files:**
- Modify: `src/modules/experience/ui/consumer/account/account-labels.ts`
- Modify: `src/modules/experience/ui/consumer/account/account-devices-screen.tsx`
- Modify: `src/modules/experience/localize.ts`
- Modify: `app/(okhor)/account/devices/page.tsx`

**Interfaces:**
- Consumes: `DeviceSummary` (WP2b `device-service`); the WP2d routes (`GET/PATCH/DELETE /api/account/devices[/[id]]`, `POST /api/auth/sessions/revoke-all`, `GET /api/account/sessions?history=1`).
- Produces: `AccountDeviceLabels`; `AccountHistoryLabels`; `HistoryRowView`; `buildAccountDeviceLabels`/`buildAccountHistoryLabels`.

- [ ] **Step 1: Add the label + row types**

Append to `src/modules/experience/ui/consumer/account/account-labels.ts`:

```ts
/** The pre-resolved copy for the `/account/devices` island. */
export type AccountDeviceLabels = {
  title: string;
  lead: string;
  thisDevice: string;
  firstSeen: string;
  lastSeen: string;
  maskedIp: string;
  rename: string;
  renamePlaceholder: string;
  save: string;
  cancel: string;
  renamed: string;
  renameFailed: string;
  signOut: string;
  signOutAll: string;
  signOutAllHint: string;
  signedOut: string;
  signOutFailed: string;
  allSignedOut: string;
  gone: string;
  /** Device-type display names, keyed by device-type code. */
  typeNames: Record<"phone" | "tablet" | "computer" | "tv" | "other", string>;
};

/** The pre-resolved copy for the login-history list. */
export type AccountHistoryLabels = {
  title: string;
  empty: string;
  unknownDevice: string;
  outcomes: Record<"active" | "signed_out" | "revoked" | "expired", string>;
};

/** One login-history row, date pre-formatted. */
export type HistoryRowView = {
  id: string;
  date: string;
  deviceName: string;
  outcome: "active" | "signed_out" | "revoked" | "expired";
};
```

- [ ] **Step 2: Rewrite the devices island**

```tsx
// src/modules/experience/ui/consumer/account/account-devices-screen.tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import type { DeviceSummary } from "@/src/modules/identity/application/device-service";

import type {
  AccountDeviceLabels,
  AccountHistoryLabels,
  HistoryRowView,
} from "./account-labels";

/** The display order of the device groups (§4.6). */
const TYPE_ORDER: DeviceType[] = ["phone", "tablet", "computer", "tv", "other"];

function formatDay(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * The `/account/devices` island (`§4.6`): the member's devices grouped by type, each with its name,
 * first/last seen and masked IP, the one in use marked "This device" — with inline rename, per-device
 * sign-out, a sign-out-all action, and the login-history list. Copy arrives pre-resolved (`ADR-002`);
 * the island holds only busy/status/edit state and calls the WP2d routes.
 */
export function AccountDevicesScreen({
  devices,
  history,
  labels,
  historyLabels,
}: {
  devices: DeviceSummary[];
  history: HistoryRowView[];
  labels: AccountDeviceLabels;
  historyLabels: AccountHistoryLabels;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  const grouped = TYPE_ORDER.map((type) => ({
    type,
    items: devices.filter((device) => (device.deviceType ?? "other") === type),
  })).filter((group) => group.items.length > 0);

  async function signOutDevice(deviceId: string) {
    setBusyId(deviceId);

    try {
      const response = await fetch(`/api/account/devices/${deviceId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.signedOut });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.signOutFailed });
    } finally {
      setBusyId(null);
    }
  }

  async function signOutAll() {
    setBusyAll(true);

    try {
      const response = await fetch("/api/auth/sessions/revoke-all", {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.allSignedOut });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.signOutFailed });
    } finally {
      setBusyAll(false);
    }
  }

  async function saveName(deviceId: string) {
    setBusyId(deviceId);

    try {
      const response = await fetch(`/api/account/devices/${deviceId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: draftName }),
      });

      if (!response.ok) {
        throw new Error(labels.renameFailed);
      }

      setEditingId(null);
      setStatus({ tone: "success", message: labels.renamed });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.renameFailed });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`text-sm ${status.tone === "success" ? "text-primary" : "text-tertiary"}`}
        >
          {status.message}
        </p>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <h2 className="font-headline text-sm font-bold text-on-surface">{labels.title}</h2>
            <p className="text-xs text-on-surface-variant mt-1">{labels.lead}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOutAll()}
            disabled={busyAll}
            title={labels.signOutAllHint}
            className="shrink-0 rounded-xl border border-tertiary/40 px-3 py-1.5 text-xs font-bold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
          >
            {labels.signOutAll}
          </button>
        </div>

        {devices.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{labels.gone}</p>
        ) : (
          grouped.map((group) => (
            <div key={group.type} className="mb-4 last:mb-0">
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant mb-1">
                {labels.typeNames[group.type]}
              </h3>
              <ul className="flex flex-col divide-y divide-outline-variant/20">
                {group.items.map((device) => (
                  <li key={device.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      {editingId === device.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            value={draftName}
                            onChange={(event) => setDraftName(event.target.value)}
                            placeholder={labels.renamePlaceholder}
                            aria-label={labels.renamePlaceholder}
                            className="rounded-lg border border-outline-variant/30 bg-surface px-2 py-1 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => void saveName(device.id)}
                            disabled={busyId !== null}
                            className="rounded-lg bg-primary px-2 py-1 text-xs font-bold text-on-primary-container disabled:opacity-60"
                          >
                            {labels.save}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-xs font-bold text-on-surface-variant"
                          >
                            {labels.cancel}
                          </button>
                        </div>
                      ) : (
                        <strong className="block text-sm text-on-surface">
                          {device.name}
                          {device.isCurrent ? ` · ${labels.thisDevice}` : ""}
                        </strong>
                      )}
                      <span className="text-xs text-on-surface-variant">
                        {labels.firstSeen.replace("{date}", formatDay(device.firstSeenAt))}
                        {" · "}
                        {labels.lastSeen.replace("{date}", formatDay(device.lastSeenAt))}
                        {device.lastIp ? ` · ${labels.maskedIp.replace("{ip}", device.lastIp)}` : ""}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {editingId !== device.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(device.id);
                            setDraftName(device.name);
                          }}
                          className="rounded-xl border border-outline-variant/30 px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:text-on-surface"
                        >
                          {labels.rename}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void signOutDevice(device.id)}
                        disabled={busyId !== null}
                        className="rounded-xl border border-outline-variant/30 px-3 py-1.5 text-xs font-bold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
                      >
                        {labels.signOut}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">
          {historyLabels.title}
        </h2>

        {history.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{historyLabels.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant/20">
            {history.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 py-2.5">
                <span className="min-w-0 text-sm text-on-surface">
                  {row.deviceName || historyLabels.unknownDevice}
                  <span className="text-on-surface-variant"> · {row.date}</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-on-surface-variant">
                  {historyLabels.outcomes[row.outcome]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
```

- [ ] **Step 3: Add the two builders to `localize.ts`**

Append to `src/modules/experience/localize.ts` (import `AccountDeviceLabels`, `AccountHistoryLabels`, `HistoryRowView` from the account labels):

```ts
/** The `/account/devices` copy for a locale. Called by the devices page at the composition root. */
export function buildAccountDeviceLabels(locale: Locale): AccountDeviceLabels {
  return {
    title: t(locale, "account.devices.title"),
    lead: t(locale, "account.devices.lead"),
    thisDevice: t(locale, "account.devices.thisDevice"),
    firstSeen: t(locale, "account.devices.firstSeen"),
    lastSeen: t(locale, "account.devices.lastSeenShort"),
    maskedIp: t(locale, "account.devices.maskedIp"),
    rename: t(locale, "account.devices.rename"),
    renamePlaceholder: t(locale, "account.devices.renamePlaceholder"),
    save: t(locale, "account.devices.save"),
    cancel: t(locale, "account.devices.cancel"),
    renamed: t(locale, "account.devices.renamed"),
    renameFailed: t(locale, "account.devices.renameFailed"),
    signOut: t(locale, "account.devices.signOut"),
    signOutAll: t(locale, "account.devices.signOutAll"),
    signOutAllHint: t(locale, "account.devices.signOutAllHint"),
    signedOut: t(locale, "account.devices.signedOut"),
    signOutFailed: t(locale, "account.devices.signOutFailed"),
    allSignedOut: t(locale, "account.devices.allSignedOut"),
    gone: t(locale, "account.devices.gone"),
    typeNames: {
      phone: t(locale, "account.devices.type.phone"),
      tablet: t(locale, "account.devices.type.tablet"),
      computer: t(locale, "account.devices.type.computer"),
      tv: t(locale, "account.devices.type.tv"),
      other: t(locale, "account.devices.type.other"),
    },
  };
}

/** The login-history copy for a locale. Called by the devices page at the composition root. */
export function buildAccountHistoryLabels(locale: Locale): AccountHistoryLabels {
  return {
    title: t(locale, "account.history.title"),
    empty: t(locale, "account.history.empty"),
    unknownDevice: t(locale, "account.history.unknownDevice"),
    outcomes: {
      active: t(locale, "account.history.outcome.active"),
      signed_out: t(locale, "account.history.outcome.signed_out"),
      revoked: t(locale, "account.history.outcome.revoked"),
      expired: t(locale, "account.history.outcome.expired"),
    },
  };
}
```

- [ ] **Step 4: Rewrite the devices page**

```tsx
// app/(okhor)/account/devices/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { buildAccountDeviceLabels, buildAccountHistoryLabels } from "@/src/modules/experience/localize";
import { AccountDevicesScreen } from "@/src/modules/experience/ui/consumer";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { listSessionHistory } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Devices · Okkhor" };

/** The Hub Devices tab: the member's devices, sign-out actions, and login history (§4.6). */
export default async function AccountDevicesPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fdevices");
  }

  const locale = await getLocale();
  const [devices, history] = await Promise.all([
    listDevices(viewer.user.id, viewer.deviceId),
    listSessionHistory({ id: viewer.user.id }),
  ]);
  const nameById = new Map(devices.map((device) => [device.id, device.name]));
  const historyRows = history.map((entry) => ({
    id: entry.id,
    date: entry.createdAt.slice(0, 10),
    deviceName: entry.deviceId ? nameById.get(entry.deviceId) ?? "" : "",
    outcome: entry.outcome,
  }));

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">
          {t(locale, "account.page.devices.title")}
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          {t(locale, "account.page.devices.lead")}
        </p>
      </header>

      <AccountDevicesScreen
        devices={devices}
        history={historyRows}
        labels={buildAccountDeviceLabels(locale)}
        historyLabels={buildAccountHistoryLabels(locale)}
      />
    </section>
  );
}
```

> `viewer.deviceId` must be the current device id on the settings viewer. If `getSettingsViewer` does not yet expose it, resolve it in the page from the device cookie: `const raw = (await cookies()).get(DEVICE_TOKEN_COOKIE)?.value; const current = raw ? (await getAuthRepository().getDeviceByUserAndHash(viewer.user.id, hashDeviceId(raw)))?.id : undefined;` — then pass `current` to `listDevices`. (Import `hashDeviceId` only if this fallback is used.)

- [ ] **Step 5: Type-check**

Run `npm run typecheck` — expected: clean.

- [ ] **Step 6: Commit**

```
git add "src/modules/experience/ui/consumer/account/account-labels.ts" "src/modules/experience/ui/consumer/account/account-devices-screen.tsx" src/modules/experience/localize.ts "app/(okhor)/account/devices/page.tsx"
git commit -m "feat(account): rebuild the devices screen with groups, rename, and history"
```

---

### Task 4: The player quality cap

**Files:**
- Modify: `src/modules/experience/ui/consumer/watch-player.tsx`
- Modify: `app/(okhor)/archive/[id]/page.tsx`
- Test: `tests/unit/watch-player-cap.test.ts`

**Interfaces:**
- Produces: `WatchPlayerProps.maxVideoHeight?: number`; `pickCappedLevelIndex(levels, maxVideoHeight): number`.

- [ ] **Step 1: Write the failing test for the pure cap helper**

```ts
// tests/unit/watch-player-cap.test.ts
import { pickCappedLevelIndex } from "@/src/modules/experience/ui/consumer/watch-player";

const LADDER = [{ height: 360 }, { height: 720 }, { height: 1080 }, { height: 2160 }];

describe("pickCappedLevelIndex", () => {
  it("returns the highest level at or below the cap", () => {
    expect(pickCappedLevelIndex(LADDER, 720)).toBe(1);
    expect(pickCappedLevelIndex(LADDER, 1080)).toBe(2);
  });

  it("never exceeds the top of the ladder", () => {
    expect(pickCappedLevelIndex(LADDER, 4320)).toBe(3);
  });

  it("falls back to the lowest level when nothing fits the cap", () => {
    expect(pickCappedLevelIndex([{ height: 1080 }, { height: 2160 }], 480)).toBe(0);
  });

  it("treats a missing cap or an empty ladder as 'no cap' (-1)", () => {
    expect(pickCappedLevelIndex(LADDER, undefined)).toBe(-1);
    expect(pickCappedLevelIndex([], 720)).toBe(-1);
  });
});
```

- [ ] **Step 2: Add the helper + wire the cap**

In `src/modules/experience/ui/consumer/watch-player.tsx`:

1. Extend the props type (add inside `WatchPlayerProps`):

```ts
  /**
   * The tier's maximum video height in pixels (§4.5-4). When set, playback is capped to the highest
   * ladder rendition at or below it; a free viewer is passed the lowest tier's height. Only ever
   * lowers the ceiling, so it composes with — and never overrides — the "Data saver" toggle.
   */
  maxVideoHeight?: number;
```

2. Add the exported pure helper (near the other module-level functions):

```ts
/** The ladder index at or below `maxVideoHeight`; `-1` means "no cap". Used for `autoLevelCapping`. */
export function pickCappedLevelIndex(
  levels: readonly { height?: number }[],
  maxVideoHeight?: number,
): number {
  if (!maxVideoHeight || levels.length === 0) {
    return -1;
  }

  let best = -1;

  for (let index = 0; index < levels.length; index += 1) {
    const height = levels[index]?.height ?? 0;

    if (height <= maxVideoHeight && (best === -1 || height > (levels[best]?.height ?? 0))) {
      best = index;
    }
  }

  return best === -1 ? 0 : best;
}
```

3. Destructure the new prop: add `maxVideoHeight,` to the `WatchPlayer({ … })` parameters.

4. Widen the ref type and record the resolved cap:

```ts
  const hlsRef = useRef<{
    destroy: () => void;
    autoLevelCapping: number;
    levels?: { height?: number }[];
  } | null>(null);
  const qualityCapRef = useRef(-1);
```

5. In the HLS attach effect, after `hls.on(Hls.Events.ERROR, …)`, register the manifest handler so the cap applies once the ladder is known:

```ts
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        qualityCapRef.current = pickCappedLevelIndex(hls.levels ?? [], maxVideoHeight);

        if (qualityCapRef.current >= 0 && !dataSaverRef.current) {
          hls.autoLevelCapping = qualityCapRef.current;
        }
      });
```

6. Add a `dataSaverRef` and update the data-saver effect so the two caps compose (data saver forces level 0; otherwise the quality cap is the ceiling):

```ts
  const dataSaverRef = useRef(false);
  useEffect(() => {
    dataSaverRef.current = dataSaver;

    if (hlsRef.current) {
      hlsRef.current.autoLevelCapping = dataSaver ? 0 : qualityCapRef.current;
    }
  }, [dataSaver]);
```

(Replace the existing data-saver effect body with this; add `maxVideoHeight` to the HLS attach effect's dependency array.)

- [ ] **Step 3: Pass the cap from the title page**

In `app/(okhor)/archive/[id]/page.tsx`, resolve the tier's height and pass it to every `<WatchPlayer>`:

```ts
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
```

```ts
  const membership = viewer ? await getMembershipState(viewer.user.id) : undefined;
  const maxVideoHeight = resolveTierPolicy(
    membership?.status === "active" ? membership.tier : undefined,
  ).maxVideoHeight;
```

Then on each `WatchPlayer` render, add `maxVideoHeight={maxVideoHeight}`.

- [ ] **Step 4: Run the test**

Run `npm run test -- tests/unit/watch-player-cap.test.ts` and `npm run test -- tests/unit/playback-access.test.ts` — both green. Then `npm run typecheck`.

- [ ] **Step 5: Commit**

```
git add src/modules/experience/ui/consumer/watch-player.tsx "app/(okhor)/archive/[id]/page.tsx" tests/unit/watch-player-cap.test.ts
git commit -m "feat(player): cap video quality to the member's tier"
```

---

## Self-Review

**1. Spec coverage (WP2 §4.5-4, §4.6):**

- §4.6 `/account/devices` — device cards grouped by type with name / type / first-seen / last-seen / masked IP, "This device", per-device **Sign out** (`DELETE /api/account/devices/[id]`), **Sign out of all devices** (`POST /api/auth/sessions/revoke-all`), inline **rename** (`PATCH`), and the **login history** list (`GET /api/account/sessions?history=1`) — Task 3. ✅
- §4.6 `/account/plan` — tier cards with the limit matrix (devices / screens / downloads / quality / device types), live usage meters, and the renewal date, plus the per-tier term×price grid whose Subscribe buttons start checkout — Task 2. ✅
- §4.6 shell plan badge — already shipped (`ConsumerShellServer` → `AccountMenu` `planLabel`); no change required. ✅
- §4.6 bilingual — every new string added to `messages/en/account.ts` **and** `messages/bn/account.ts` in the same edit (Task 1), resolved server-side through `localize.ts` builders (Tasks 2–3) per `ADR-002`. ✅
- §4.5-4 quality cap — `WatchPlayer.maxVideoHeight` + `pickCappedLevelIndex`, wired on the title page (Task 4). ✅
- **No new schema, no new routes** — this part is presentation only, consuming the WP2d API. ✅

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete run command. No "TBD"/"TODO"/"similar to Task N". (Two advisory notes — the inline-vs-static `listDevices` import in Task 2, and the `viewer.deviceId` fallback in Task 3 — name the exact alternative, not a placeholder.)

**3. Type consistency:** `TierCardView`/`AccountPlanLabels` (Task 2) and `AccountDeviceLabels`/`AccountHistoryLabels`/`HistoryRowView` (Task 3) are exactly what the two islands consume and what the barrel exports. `DeviceSummary` (`id`, `name`, `deviceType`, `firstSeenAt`, `lastSeenAt`, `lastIp?`, `isCurrent`) is the WP2b shape the devices island reads. `LoginActivitySummary.outcome` (`active` | `signed_out` | `revoked` | `expired`) is exactly `AccountHistoryLabels.outcomes`'s key set, so `historyLabels.outcomes[row.outcome]` is exhaustive. `pickCappedLevelIndex` (Task 4) is exported for its test and used by the same module. Every island imports **no** i18n and **no** repository — only `device-classification`'s `DeviceType` and `device-service`'s `DeviceSummary` (both `identity` public types), per `module-boundaries.md` §4.

## Execution Handoff

Part E complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp2e.md`. **WP2 is now fully planned** across five parts (A → B → C → D → E). Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

**Next after WP2:** the spec's remaining work packages — **WP3 (Notifications)** and **WP4 (Profile)** — follow the same template as separate plans.
