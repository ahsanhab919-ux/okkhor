# Account & Identity Hub — WP2a (Plans & tier policy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is Part A of five.** WP2 is split into **WP2a** (this file — pure domain: device classification, tier policy, re-priced plan catalog), **WP2b** (`2026-12-05-account-hub-wp2b.md` — persistence: the `account_identity_hub` migration + tier/plan storage + device service), **WP2c** (`2026-12-05-account-hub-wp2c.md` — enforcement: the `playback-streams` ledger, the sign-in device seam, the `authorizePlayback` gate), **WP2d** (`2026-12-05-account-hub-wp2d.md` — the §4.4 API routes), and **WP2e** (`2026-12-05-account-hub-wp2e.md` — the §4.6 UI + i18n + player quality cap). Execute **A → B → C → D → E** in order; each depends on the previous.

**Goal:** Replace the single legacy membership plan list with a **three-tier × three-term** catalog and add the two pure domain modules every later WP2 task depends on: `DeviceType` classification from a User-Agent, and the tier policy (limits, device allow-list, quality cap) used by the playback gate.

**Architecture:** Two new pure domain modules with zero I/O — `identity/domain/device-classification.ts` (owns `DeviceType`; UA string → type + suggested name) and `membership/domain/membership-tiers.ts` (`MembershipTier`/`BillingTerm`, `MEMBERSHIP_TIERS`, `resolveTierPolicy`, `canPlayOnDevice`). `membership/domain/membership-plans.ts` is extended in place to `{ code; tier; term; … }` with nine re-priced plans and a legacy-code map (`D11`). Direction of the one cross-module type edge is **`membership` → `identity` types only**, so `membership-tiers.ts` imports `DeviceType` from `device-classification.ts`; `identity` never imports `membership` (module-boundaries rule).

**Tech Stack:** TypeScript (strict), vitest 4, the existing `@` root alias.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md §4.1 (tiers/prices) and §4.3 (services) — commit e10ec06.

## Global Constraints

These constraints are shared by WP2a/2b/2c; the parts that touch each are noted.

- **Module boundaries** (`docs/architecture/module-boundaries.md`): modules import **identity types only**; there is **no `identity` ↔ `membership` runtime import**. `DeviceType` is therefore owned by `identity/domain/device-classification.ts`, and `membership` may import that **type**. `experience/**` stays presentational and does not import another module's `application/`.
- **Pure domain stays pure:** `device-classification.ts` and `membership-tiers.ts` perform no I/O and import no infrastructure. They are unit-tested without a database.
- **Prices are explicit minor units** (BDT), never derived from a multiplier — matching the current `MEMBERSHIP_PLANS` convention (`OD1`).
- **Backward compatibility:** `resolvePlanByCode` must keep accepting the legacy codes `monthly`/`quarterly`/`annual` and resolve them to `standard-<term>` (`D11`). No historical payment row is rewritten (`WP2b` maps existing active members at read time).
- **`timestamptz` convention:** any `*_at` column authored in WP2b is `timestamptz` (the codebase normalized all `*_at` columns; the spec's literal `text` predates that normalization).
- **Test gates:** run `npm run test -- <path>` per task, and `npm run typecheck` at the end of every task. Branch `development`; commit per task with Conventional Commits; shell is **PowerShell 5** (`Select-Object -Last N`, not `tail`).

---

## File Structure

- `src/modules/identity/domain/device-classification.ts` — owns `DeviceType`; `classifyDevice(userAgent)` → `{ deviceType, suggestedName }` (new).
- `src/modules/membership/domain/membership-tiers.ts` — `MembershipTier`, `BillingTerm`, `MembershipTierPolicy`, `MEMBERSHIP_TIERS`, `resolveTierPolicy`, `canPlayOnDevice` (new).
- `src/modules/membership/domain/membership-plans.ts` — `MembershipPlan` extended with `tier`/`term`; nine re-priced plans; legacy-code map (modify).
- `tests/unit/device-classification.test.ts` — UA fixture matrix (new).
- `tests/unit/membership-tiers.test.ts` — tier policy + `canPlayOnDevice` (new).
- `tests/unit/membership-plans.test.ts` — updated for nine plans + legacy map (modify).

---

### Task 1: `DeviceType` classification

**Files:**
- Create: `src/modules/identity/domain/device-classification.ts`
- Test: `tests/unit/device-classification.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `DeviceType = "phone" | "tablet" | "computer" | "tv" | "other"`; `classifyDevice(userAgent: string | null | undefined): { deviceType: DeviceType; suggestedName: string }`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/device-classification.test.ts
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 12; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const SMART_TV =
  "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/4.0 TV Safari/537.36";

describe("device classification", () => {
  it("classifies the common client matrix", () => {
    expect(classifyDevice(IPHONE)).toEqual({ deviceType: "phone", suggestedName: "iPhone" });
    expect(classifyDevice(IPAD)).toEqual({ deviceType: "tablet", suggestedName: "iPad" });
    expect(classifyDevice(ANDROID_PHONE)).toEqual({ deviceType: "phone", suggestedName: "Android phone" });
    expect(classifyDevice(ANDROID_TABLET)).toEqual({ deviceType: "tablet", suggestedName: "Android tablet" });
    expect(classifyDevice(WINDOWS)).toEqual({ deviceType: "computer", suggestedName: "Windows PC" });
    expect(classifyDevice(MAC)).toEqual({ deviceType: "computer", suggestedName: "Mac" });
    expect(classifyDevice(SMART_TV)).toEqual({ deviceType: "tv", suggestedName: "Smart TV" });
  });

  it("fails open to `other` for an empty or unrecognised User-Agent", () => {
    expect(classifyDevice("")).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice(null)).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice(undefined)).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice("curl/8.4.0")).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
  });

  it("treats an Android UA without `Mobile` as a tablet", () => {
    expect(classifyDevice(ANDROID_TABLET).deviceType).toBe("tablet");
    expect(classifyDevice(ANDROID_PHONE).deviceType).toBe("phone");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/device-classification.test.ts`
Expected: FAIL — cannot resolve `device-classification`.

- [ ] **Step 3: Create the classifier**

```ts
// src/modules/identity/domain/device-classification.ts
/**
 * The playback allow-list is expressed per tier over this closed set (`§4.1`). `other` is the
 * fail-open bucket: a UA we cannot confidently classify must never block playback (`D4`).
 */
export type DeviceType = "phone" | "tablet" | "computer" | "tv" | "other";

export type DeviceClassification = {
  deviceType: DeviceType;
  suggestedName: string;
};

const UNKNOWN: DeviceClassification = { deviceType: "other", suggestedName: "Unknown device" };

/**
 * Pure User-Agent → device classification. Deliberately conservative: a UA that does not clearly
 * match a known family returns `other` so the caller can fail open (`D4`).
 */
export function classifyDevice(userAgent: string | null | undefined): DeviceClassification {
  const ua = (userAgent ?? "").trim();

  if (!ua) return UNKNOWN;

  // Smart TV / set-top platforms (checked before phone/tablet — TV UAs can embed other tokens).
  if (/smart-?tv|hbbtv|appletv|googletv|androidtv|tizen|web0s|netcast|bravia|roku|crkey/i.test(ua)) {
    return { deviceType: "tv", suggestedName: "Smart TV" };
  }

  if (/ipad/i.test(ua)) return { deviceType: "tablet", suggestedName: "iPad" };
  if (/iphone|ipod/i.test(ua)) return { deviceType: "phone", suggestedName: "iPhone" };

  if (/android/i.test(ua)) {
    // Android tablets omit the `Mobile` token; phones include it.
    return /mobile/i.test(ua)
      ? { deviceType: "phone", suggestedName: "Android phone" }
      : { deviceType: "tablet", suggestedName: "Android tablet" };
  }

  if (/windows nt/i.test(ua)) return { deviceType: "computer", suggestedName: "Windows PC" };
  if (/macintosh|mac os x/i.test(ua)) return { deviceType: "computer", suggestedName: "Mac" };
  if (/cros /i.test(ua)) return { deviceType: "computer", suggestedName: "Chromebook" };
  if (/linux/i.test(ua)) return { deviceType: "computer", suggestedName: "Linux PC" };

  return UNKNOWN;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/device-classification.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```powershell
git add src/modules/identity/domain/device-classification.ts tests/unit/device-classification.test.ts
git commit -m "feat(identity): classify devices from user-agent into DeviceType"
```

---

### Task 2: Tier policy + playback device allow-list

**Files:**
- Create: `src/modules/membership/domain/membership-tiers.ts`
- Test: `tests/unit/membership-tiers.test.ts`

**Interfaces:**
- Consumes: `DeviceType` from `@/src/modules/identity/domain/device-classification` (Task 1).
- Produces: `MembershipTier = "mobile" | "standard" | "premium"`; `BillingTerm = "monthly" | "quarterly" | "annual"`; `MembershipTierPolicy = { tier; rank; label; maxConcurrentStreams; maxSignedInDevices; maxDownloads; allowedDeviceTypes: DeviceType[]; maxVideoHeight: 720 | 1080 | 2160 }`; `MEMBERSHIP_TIERS: Record<MembershipTier, MembershipTierPolicy>`; `resolveTierPolicy(tier: MembershipTier | string | undefined | null): MembershipTierPolicy`; `canPlayOnDevice(tier: MembershipTier | string | undefined | null, deviceType: DeviceType): boolean`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/membership-tiers.test.ts
import {
  MEMBERSHIP_TIERS,
  canPlayOnDevice,
  resolveTierPolicy,
} from "@/src/modules/membership/domain/membership-tiers";

describe("membership tier policy", () => {
  it("exposes three tiers ranked mobile < standard < premium", () => {
    expect(Object.keys(MEMBERSHIP_TIERS)).toEqual(["mobile", "standard", "premium"]);
    expect(MEMBERSHIP_TIERS.mobile.rank).toBe(0);
    expect(MEMBERSHIP_TIERS.standard.rank).toBe(1);
    expect(MEMBERSHIP_TIERS.premium.rank).toBe(2);
  });

  it("encodes the limit ladders", () => {
    expect(MEMBERSHIP_TIERS.mobile).toMatchObject({
      maxConcurrentStreams: 1,
      maxSignedInDevices: 1,
      maxDownloads: 1,
      maxVideoHeight: 720,
    });
    expect(MEMBERSHIP_TIERS.standard).toMatchObject({
      maxConcurrentStreams: 2,
      maxSignedInDevices: 3,
      maxDownloads: 2,
      maxVideoHeight: 1080,
    });
    expect(MEMBERSHIP_TIERS.premium).toMatchObject({
      maxConcurrentStreams: 4,
      maxSignedInDevices: 6,
      maxDownloads: 6,
      maxVideoHeight: 2160,
    });
    expect(MEMBERSHIP_TIERS.premium.allowedDeviceTypes).toEqual([
      "phone",
      "tablet",
      "computer",
      "tv",
      "other",
    ]);
  });

  it("resolves a policy and falls back to standard for an unknown tier", () => {
    expect(resolveTierPolicy("premium").tier).toBe("premium");
    expect(resolveTierPolicy(undefined).tier).toBe("standard");
    expect(resolveTierPolicy(null).tier).toBe("standard");
    expect(resolveTierPolicy("legacy").tier).toBe("standard");
  });

  it("blocks disallowed device types but always allows an unclassified `other` (D4)", () => {
    expect(canPlayOnDevice("mobile", "phone")).toBe(true);
    expect(canPlayOnDevice("mobile", "tablet")).toBe(true);
    expect(canPlayOnDevice("mobile", "computer")).toBe(false);
    expect(canPlayOnDevice("mobile", "tv")).toBe(false);
    expect(canPlayOnDevice("standard", "tv")).toBe(true);
    expect(canPlayOnDevice("premium", "computer")).toBe(true);

    // Fail-open: an unclassified device is always allowed, whatever the tier.
    expect(canPlayOnDevice("mobile", "other")).toBe(true);
    expect(canPlayOnDevice("standard", "other")).toBe(true);
    expect(canPlayOnDevice("premium", "other")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/membership-tiers.test.ts`
Expected: FAIL — cannot resolve `membership-tiers`.

- [ ] **Step 3: Create the tier policy**

```ts
// src/modules/membership/domain/membership-tiers.ts
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";

export type MembershipTier = "mobile" | "standard" | "premium";
export type BillingTerm = "monthly" | "quarterly" | "annual";

export type MembershipTierPolicy = {
  tier: MembershipTier;
  rank: number; // 0..2 — for upgrade/downgrade comparisons
  label: string;
  maxConcurrentStreams: number;
  maxSignedInDevices: number;
  maxDownloads: number;
  allowedDeviceTypes: DeviceType[]; // playback allow-list
  maxVideoHeight: 720 | 1080 | 2160;
};

export const MEMBERSHIP_TIERS: Record<MembershipTier, MembershipTierPolicy> = {
  mobile: {
    tier: "mobile",
    rank: 0,
    label: "Mobile",
    maxConcurrentStreams: 1,
    maxSignedInDevices: 1,
    maxDownloads: 1,
    allowedDeviceTypes: ["phone", "tablet"],
    maxVideoHeight: 720,
  },
  standard: {
    tier: "standard",
    rank: 1,
    label: "Standard",
    maxConcurrentStreams: 2,
    maxSignedInDevices: 3,
    maxDownloads: 2,
    allowedDeviceTypes: ["phone", "tablet", "computer", "tv"],
    maxVideoHeight: 1080,
  },
  premium: {
    tier: "premium",
    rank: 2,
    label: "Premium",
    maxConcurrentStreams: 4,
    maxSignedInDevices: 6,
    maxDownloads: 6,
    allowedDeviceTypes: ["phone", "tablet", "computer", "tv", "other"],
    maxVideoHeight: 2160,
  },
};

/** Unknown/unset tiers resolve to `standard` — the safe display/limit default (legacy members, `D11`). */
export function resolveTierPolicy(
  tier: MembershipTier | string | undefined | null,
): MembershipTierPolicy {
  if (tier === "mobile" || tier === "standard" || tier === "premium") {
    return MEMBERSHIP_TIERS[tier];
  }
  return MEMBERSHIP_TIERS.standard;
}

/**
 * Playback device gate (`§4.5`, `D3`/`OD2`). An unclassified `other` device is **always allowed**
 * (fail-open, `D4`) so a UA-classification failure can never lock a member out. Only confidently
 * classified types are checked against the tier allow-list — Mobile therefore blocks playback on
 * `computer`/`tv` while still allowing browsing, saving and free titles on any device (`D6`).
 */
export function canPlayOnDevice(
  tier: MembershipTier | string | undefined | null,
  deviceType: DeviceType,
): boolean {
  if (deviceType === "other") return true;
  return resolveTierPolicy(tier).allowedDeviceTypes.includes(deviceType);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/membership-tiers.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```powershell
git add src/modules/membership/domain/membership-tiers.ts tests/unit/membership-tiers.test.ts
git commit -m "feat(membership): add tier policy and playback device allow-list"
```

---

### Task 3: Re-price the plan catalog into tier × term

**Files:**
- Modify: `src/modules/membership/domain/membership-plans.ts`
- Test: `tests/unit/membership-plans.test.ts` (rewrite)

**Interfaces:**
- Consumes: `MembershipTier`, `BillingTerm` from `@/src/modules/membership/domain/membership-tiers` (Task 2).
- Produces: `MembershipPlan = { code; tier: MembershipTier; term: BillingTerm; label; termDays; amountMinor; currency }`; `MEMBERSHIP_PLANS: readonly MembershipPlan[]` (nine entries, `code = \`${tier}-${term}\``); `resolvePlanByCode(code: string): MembershipPlan | undefined` (accepts legacy `monthly`/`quarterly`/`annual` → `standard-<term>`, `D11`); `computeAccessWindow(paidAt: Date, termDays: number): { startsAt: string; endsAt: string }` (unchanged).

- [ ] **Step 1: Rewrite the failing test**

```ts
// tests/unit/membership-plans.test.ts
import {
  MEMBERSHIP_PLANS,
  computeAccessWindow,
  resolvePlanByCode,
} from "@/src/modules/membership/domain/membership-plans";

describe("membership plans", () => {
  it("exposes nine tier × term plans priced in BDT minor units", () => {
    expect(MEMBERSHIP_PLANS.map((plan) => plan.code)).toEqual([
      "mobile-monthly",
      "mobile-quarterly",
      "mobile-annual",
      "standard-monthly",
      "standard-quarterly",
      "standard-annual",
      "premium-monthly",
      "premium-quarterly",
      "premium-annual",
    ]);
    expect(MEMBERSHIP_PLANS.every((plan) => plan.currency === "BDT")).toBe(true);
  });

  it("derives code = `${tier}-${term}` and the correct term days", () => {
    for (const plan of MEMBERSHIP_PLANS) {
      expect(plan.code).toBe(`${plan.tier}-${plan.term}`);
    }
    expect(resolvePlanByCode("standard-annual")?.termDays).toBe(365);
  });

  it("prices the ladder per the spec table (§4.1)", () => {
    expect(resolvePlanByCode("mobile-monthly")?.amountMinor).toBe(14900);
    expect(resolvePlanByCode("standard-monthly")?.amountMinor).toBe(34900);
    expect(resolvePlanByCode("premium-monthly")?.amountMinor).toBe(54900);
    expect(resolvePlanByCode("mobile-quarterly")?.amountMinor).toBe(39900);
    expect(resolvePlanByCode("standard-quarterly")?.amountMinor).toBe(93900);
    expect(resolvePlanByCode("premium-quarterly")?.amountMinor).toBe(147900);
    expect(resolvePlanByCode("mobile-annual")?.amountMinor).toBe(149900);
    expect(resolvePlanByCode("standard-annual")?.amountMinor).toBe(349900);
    expect(resolvePlanByCode("premium-annual")?.amountMinor).toBe(549900);
  });

  it("makes the annual term the cheapest per day within every tier", () => {
    for (const tier of ["mobile", "standard", "premium"] as const) {
      const monthly = resolvePlanByCode(`${tier}-monthly`);
      const annual = resolvePlanByCode(`${tier}-annual`);
      expect(monthly).toBeDefined();
      expect(annual).toBeDefined();
      expect(annual!.amountMinor / annual!.termDays).toBeLessThan(
        monthly!.amountMinor / monthly!.termDays,
      );
    }
  });

  it("maps a legacy plan code onto the standard tier (D11)", () => {
    expect(resolvePlanByCode("annual")?.code).toBe("standard-annual");
    expect(resolvePlanByCode("monthly")?.tier).toBe("standard");
    expect(resolvePlanByCode("quarterly")?.term).toBe("quarterly");
  });

  it("rejects an unknown code", () => {
    expect(resolvePlanByCode("lifetime")).toBeUndefined();
    expect(resolvePlanByCode("gold-monthly")).toBeUndefined();
  });

  it("computes an access window that ends termDays after payment", () => {
    const window = computeAccessWindow(new Date("2026-01-01T00:00:00.000Z"), 30);
    expect(window).toEqual({
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-01-31T00:00:00.000Z",
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/membership-plans.test.ts`
Expected: FAIL — `MEMBERSHIP_PLANS.map(...)` returns three legacy codes, not nine; `plan.tier` is `undefined`.

- [ ] **Step 3: Rewrite the plan catalog**

```ts
// src/modules/membership/domain/membership-plans.ts
import type { BillingTerm, MembershipTier } from "@/src/modules/membership/domain/membership-tiers";

export type MembershipPlan = {
  code: string; // `${tier}-${term}`
  tier: MembershipTier;
  term: BillingTerm;
  label: string;
  termDays: number;
  amountMinor: number;
  currency: string;
};

const TERM_DAYS: Record<BillingTerm, number> = { monthly: 30, quarterly: 90, annual: 365 };

function plan(
  tier: MembershipTier,
  term: BillingTerm,
  amountMinor: number,
  label: string,
): MembershipPlan {
  return {
    code: `${tier}-${term}`,
    tier,
    term,
    label,
    termDays: TERM_DAYS[term],
    amountMinor,
    currency: "BDT",
  };
}

/**
 * Three tiers × three terms, priced explicitly in BDT minor units (`OD1`). Entry price is ৳149
 * (Mobile), Standard sits at ৳349, Premium at ৳549.
 */
export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  plan("mobile", "monthly", 14900, "Mobile · Monthly"),
  plan("mobile", "quarterly", 39900, "Mobile · Quarterly"),
  plan("mobile", "annual", 149900, "Mobile · Annual"),
  plan("standard", "monthly", 34900, "Standard · Monthly"),
  plan("standard", "quarterly", 93900, "Standard · Quarterly"),
  plan("standard", "annual", 349900, "Standard · Annual"),
  plan("premium", "monthly", 54900, "Premium · Monthly"),
  plan("premium", "quarterly", 147900, "Premium · Quarterly"),
  plan("premium", "annual", 549900, "Premium · Annual"),
];

/** Legacy single-tier codes resolve to the Standard tier at the matching term (`D11`). */
const LEGACY_PLAN_CODES: Record<string, string> = {
  monthly: "standard-monthly",
  quarterly: "standard-quarterly",
  annual: "standard-annual",
};

export function resolvePlanByCode(code: string): MembershipPlan | undefined {
  const normalized = LEGACY_PLAN_CODES[code] ?? code;
  return MEMBERSHIP_PLANS.find((plan) => plan.code === normalized);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeAccessWindow(
  paidAt: Date,
  termDays: number,
): { startsAt: string; endsAt: string } {
  return {
    startsAt: paidAt.toISOString(),
    endsAt: new Date(paidAt.getTime() + termDays * DAY_MS).toISOString(),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- tests/unit/membership-plans.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Typecheck and note the downstream test**

Run: `npm run typecheck`
Expected: no errors from `membership-plans.ts`. Other call sites consume `MembershipPlan` additively (`label`, `termDays`, `amountMinor`, `currency`, `code` all remain), so they still compile. **`tests/unit/membership-service.test.ts` will still reference the legacy `monthly`/`29900`/`249900` literals and is deliberately updated in WP2b Task 2** (where `membership-service.ts` gains `tier`/`planCode`); do not edit it here.

- [ ] **Step 6: Commit**

```powershell
git add src/modules/membership/domain/membership-plans.ts tests/unit/membership-plans.test.ts
git commit -m "feat(membership): re-price plans into three tiers x three terms"
```

---

## Self-Review

**1. Spec coverage (WP2 §4.1, §4.3 — domain layer only):**

- §4.1 `MembershipTier` / `BillingTerm` / `DeviceType` / `MembershipTierPolicy` / `MEMBERSHIP_TIERS` — Task 2 (types + policy table, limits, allow-lists, `maxVideoHeight`). ✅
- §4.1 `MembershipPlan` extension `{ code; tier; term; … }` with `code = \`${tier}-${term}\`` and legacy → `standard-<term>` (`D11`) — Task 3. ✅
- §4.1 prices (৳149/349/549 monthly; quarterly/annual ladder) — Task 3. ✅
- §4.3 `device-classification.ts` (pure UA → `DeviceType` + suggested name) — Task 1. ✅
- §4.3 `membership-tiers.ts` `resolveTierPolicy` + `canPlayOnDevice` — Task 2. ✅
- **Deferred to WP2b/WP2c** (by design, this part is pure domain): `resolvePlanByCode` legacy **persistence** mapping for existing member rows (`WP2b`), the `account_identity_hub` migration, `device-service.ts`, the playback gate, the §4.4 API and the §4.6 UI.

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete run command. No "TBD"/"TODO"/"similar to Task N".

**3. Type consistency:** `DeviceType` is defined once in `device-classification.ts` (Task 1) and used by `membership-tiers.ts` (Task 2) — the single cross-module edge flows `membership` → `identity` **types only**, satisfying the module-boundaries rule. `MembershipTier`/`BillingTerm` are defined once in `membership-tiers.ts` (Task 2) and consumed by `membership-plans.ts` (Task 3). `resolvePlanByCode` keeps its existing signature (consumed by `membership-service.ts` and the checkout route) while its return shape gains `tier`/`term` additively.

## Execution Handoff

Part A complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp2a.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

**Next:** Part B — `docs/superpowers/plans/2026-12-05-account-hub-wp2b.md` — the `20261205160000_account_identity_hub.cjs` migration (+ migration test), `MembershipRecord`/`MembershipRow`/`upsertMembership`/`getMembershipState` gaining `tier`/`plan_code`, `activateFromProviderEvent` writing the tier, the `membership-service.test.ts` update, the identity device-row columns (`device_type`/`device_name`/`user_agent`/`first_seen_at`/`last_ip`) + `device-service.ts`, and the `revoke-all` / `?history=1` session additions.
