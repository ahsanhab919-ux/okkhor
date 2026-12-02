# Plan: Okkhor Phase-One Launch — Paid Membership, Adaptive Streaming & Delivery

Source: `docs/superpowers/specs/2026-12-02-phase-one-launch-design.md`
Created: 2026-12-02
Status: draft

## Summary

This plan implements the approved phase-one launch design: a paid membership journey (hybrid SSLCommerz + Stripe), server-side access enforcement with signed HLS delivery on R2, a self-hosted ffmpeg HLS transcode pipeline, a measurement event stream, editorial source-paper metadata with post-publish corrections, a localized hls.js player with a data-saver mode, CDN-ized cover art, Redis pub/sub + SSE cross-device sync, and — post-launch — a SQL recommendation rail and an offline PWA shell. Every task is written to match the repository's existing conventions: `<module>/{domain,application,infrastructure,api}` layout, `*_STORAGE_DRIVER` selectors, memory stores for tests, `*Error` classes carrying HTTP status, and Vitest with the `@/` alias.

## Files (whole-plan)

- Create:
  - `migrations/20261202110000_add_membership_plan_code.cjs`
  - `migrations/20261202120000_create_media_transcode_jobs.cjs`
  - `migrations/20261202130000_create_analytics_events.cjs`
  - `src/modules/membership/domain/membership-types.ts`
  - `src/modules/membership/domain/membership-plans.ts`
  - `src/modules/membership/domain/membership-errors.ts`
  - `src/modules/membership/domain/membership-schemas.ts`
  - `src/modules/membership/domain/payment-provider.ts`
  - `src/modules/membership/infrastructure/membership-repository.ts`
  - `src/modules/membership/infrastructure/membership-store.ts`
  - `src/modules/membership/infrastructure/postgres-membership-repository.ts`
  - `src/modules/membership/infrastructure/providers/sslcommerz-provider.ts`
  - `src/modules/membership/infrastructure/providers/stripe-provider.ts`
  - `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`
  - `src/modules/membership/application/membership-service.ts`
  - `src/modules/membership/application/access-service.ts`
  - `src/modules/membership/api/membership-http.ts`
  - `src/modules/membership/ui/billing-screen.tsx`
  - `src/modules/episodes/application/playback-access.ts`
  - `src/modules/media/application/hls-playlist.ts`
  - `src/modules/media/application/ffmpeg-ladder.ts`
  - `src/modules/media/domain/transcode-types.ts`
  - `src/modules/media/infrastructure/transcode-jobs-repository.ts`
  - `src/modules/media/infrastructure/postgres-transcode-jobs-repository.ts`
  - `app/scheduler/transcode-runner.ts`
  - `app/api/membership/membership-actor.ts`
  - `app/api/membership/route.ts`
  - `app/api/payments/checkout/route.ts`
  - `app/api/payments/webhooks/[provider]/route.ts`
  - `app/api/media/hls/[episodeId]/master.m3u8/route.ts`
  - `src/modules/analytics/domain/analytics-types.ts`
  - `src/modules/analytics/domain/analytics-schemas.ts`
  - `src/modules/analytics/application/analytics-service.ts`
  - `src/modules/analytics/infrastructure/analytics-repository.ts`
  - `src/modules/analytics/infrastructure/analytics-store.ts`
  - `src/modules/analytics/infrastructure/postgres-analytics-repository.ts`
  - `src/modules/analytics/api/analytics-http.ts`
  - `app/api/analytics/events/route.ts`
  - `src/modules/experience/ui/consumer/playback-events.ts`
  - `src/modules/experience/ui/consumer/use-live-events.ts`
  - `src/modules/platform/infrastructure/redis-pubsub.ts`
  - `app/api/stream/events/route.ts`
  - `public/sw.js`
  - `src/modules/experience/ui/consumer/service-worker-registrar.tsx`
- Modify:
  - `src/modules/media/infrastructure/object-store.ts`
  - `src/modules/media/infrastructure/r2-object-store.ts`
  - `src/modules/media/infrastructure/memory-object-store.ts`
  - `src/modules/media/application/media-service.ts`
  - `src/modules/episodes/application/episode-service.ts`
  - `src/modules/content/domain/content-types.ts`
  - `src/modules/content/domain/content-schemas.ts`
  - `src/modules/content/infrastructure/postgres-content-repository.ts`
  - `src/modules/content/infrastructure/content-store.ts`
  - `src/modules/content/application/content-service.ts`
  - `src/modules/content/ui/content-views.tsx`
  - `src/modules/experience/ui/consumer/cover-art.ts`
  - `src/modules/experience/ui/consumer/watch-player.tsx`
  - `src/modules/experience/ui/consumer/playback-source.ts`
  - `src/modules/experience/ui/consumer/consumer-shell.tsx`
  - `src/modules/experience/i18n/messages/en/core.ts`
  - `src/modules/experience/i18n/messages/bn/core.ts`
  - `app/(okhor)/archive/[id]/page.tsx`
  - `app/(okhor)/settings/billing/page.tsx`
  - `app/scheduler/scheduled-jobs.ts`
  - `app/(okhor)/admin-console/analytics/page.tsx`
  - `src/modules/platform/domain/notification-channel-config.ts`
  - `.env.example`
  - `Dockerfile`
- Test:
  - `tests/unit/membership-plans.test.ts`
  - `tests/unit/membership-schemas.test.ts`
  - `tests/unit/membership-service.test.ts`
  - `tests/unit/sslcommerz-provider.test.ts`
  - `tests/unit/stripe-provider.test.ts`
  - `tests/integration/payment-checkout-route.test.ts`
  - `tests/integration/payment-webhook-route.test.ts`
  - `tests/unit/playback-access.test.ts`
  - `tests/integration/episode-detail-gating.test.ts`
  - `tests/unit/hls-playlist.test.ts`
  - `tests/unit/ffmpeg-ladder.test.ts`
  - `tests/unit/analytics-service.test.ts`
  - `tests/integration/analytics-events-route.test.ts`
  - `tests/unit/content-paper-metadata.test.ts`
  - `tests/unit/content-corrections.test.ts`
  - `tests/unit/notification-channel-config.test.ts`
  - `tests/unit/playback-source.test.ts`
  - `tests/unit/cover-art.test.ts`
  - `tests/unit/redis-pubsub.test.ts`
  - `tests/unit/recommendation-rail.test.ts`

## Decomposition (draft)

- Task 1: Membership domain types, plans, and errors — `code-implementer` — ~4 min — Files: `src/modules/membership/domain/membership-types.ts`, `membership-plans.ts`, `membership-errors.ts`, `tests/unit/membership-plans.test.ts`
- Task 2: Membership Zod schemas and HTTP helpers — `code-implementer` — ~3 min — Files: `membership-schemas.ts`, `api/membership-http.ts`, `tests/unit/membership-schemas.test.ts`
- Task 3: Membership memory store and repository selector — `code-implementer` — ~4 min — Files: `infrastructure/membership-repository.ts`, `membership-store.ts`, `tests/unit/membership-service.test.ts`
- Task 4: Membership Postgres repository and `plan_code` migration — `code-implementer` — ~5 min — Files: `migrations/20261202110000_add_membership_plan_code.cjs`, `infrastructure/postgres-membership-repository.ts`
- Task 5: Payment-provider port and SSLCommerz checkout adapter — `code-implementer` — ~5 min — Files: `domain/payment-provider.ts`, `infrastructure/providers/sslcommerz-provider.ts`, `tests/unit/sslcommerz-provider.test.ts`
- Task 6: Stripe adapter (checkout + signed webhook) — `code-implementer` — ~5 min — Files: `infrastructure/providers/stripe-provider.ts`, `tests/unit/stripe-provider.test.ts`
- Task 7: Provider selector — `code-implementer` — ~3 min — Files: `infrastructure/providers/payment-provider-selector.ts`, `tests/unit/membership-service.test.ts`
- Task 8: Checkout and idempotent activation service — `code-implementer` — ~5 min — Files: `application/membership-service.ts`, `tests/unit/membership-service.test.ts`
- Task 9: Access service (`hasActiveAccess`) — `code-implementer` — ~3 min — Files: `application/access-service.ts`, `tests/unit/membership-service.test.ts`
- Task 10: Checkout and webhook routes — `code-implementer` — ~5 min — Files: `app/api/membership/membership-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`, `tests/integration/payment-checkout-route.test.ts`, `tests/integration/payment-webhook-route.test.ts`
- Task 11: Membership state route and billing screen — `code-implementer` — ~5 min — Files: `app/api/membership/route.ts`, `src/modules/membership/ui/billing-screen.tsx`, `app/(okhor)/settings/billing/page.tsx`
- Task 12: `resolvePlaybackAccess` + server-side episode gating — `code-implementer` — ~5 min — Files: `src/modules/episodes/application/playback-access.ts`, `src/modules/episodes/application/episode-service.ts`, `tests/unit/playback-access.test.ts`
- Task 13: Episode detail contract change + archive page — `code-implementer` — ~4 min — Files: `app/api/episodes/[id]/route.ts`, `app/(okhor)/archive/[id]/page.tsx`, `tests/integration/episode-detail-gating.test.ts`
- Task 14: Object store `getObject`/`putObject` — `code-implementer` — ~4 min — Files: `src/modules/media/infrastructure/object-store.ts`, `r2-object-store.ts`, `memory-object-store.ts`
- Task 15: Signed HLS master-playlist rewriter — `code-implementer` — ~5 min — Files: `src/modules/media/application/hls-playlist.ts`, `tests/unit/hls-playlist.test.ts`
- Task 16: HLS master-playlist delivery route — `code-implementer` — ~4 min — Files: `app/api/media/hls/[episodeId]/master.m3u8/route.ts`
- Task 17: Transcode job types, migration, and repository — `code-implementer` — ~5 min — Files: `migrations/20261202120000_create_media_transcode_jobs.cjs`, `src/modules/media/domain/transcode-types.ts`, `src/modules/media/infrastructure/transcode-jobs-repository.ts`, `src/modules/media/infrastructure/postgres-transcode-jobs-repository.ts`, `tests/unit/transcode-jobs-repository.test.ts`
- Task 18: ffmpeg ladder-argument builder — `code-implementer` — ~4 min — Files: `src/modules/media/application/ffmpeg-ladder.ts`, `tests/unit/ffmpeg-ladder.test.ts`
- Task 19: Transcode runner job + enqueue on upload complete — `code-implementer` — ~5 min — Files: `app/scheduler/transcode-runner.ts`, `app/scheduler/scheduled-jobs.ts`, `src/modules/media/application/media-service.ts`, `tests/unit/transcode-runner.test.ts`
- Task 20: Install ffmpeg in the runtime image — `code-implementer` — ~3 min — Files: `Dockerfile`, `tests/unit/dockerfile-ffmpeg.test.ts`
- Task 21: Analytics module (types, schemas, store, repo, service, http) — `code-implementer` — ~5 min — Files: `migrations/20261202130000_create_analytics_events.cjs`, `src/modules/analytics/domain/analytics-types.ts`, `analytics-errors.ts`, `analytics-schemas.ts`, `infrastructure/analytics-store.ts`, `analytics-repository.ts`, `postgres-analytics-repository.ts`, `api/analytics-http.ts`, `application/analytics-service.ts`, `tests/unit/analytics-service.test.ts`
- Task 22: Analytics event route and emission wiring — `code-implementer` — ~5 min — Files: `app/api/analytics/events/route.ts`, `app/api/analytics/analytics-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`, `tests/integration/analytics-events-route.test.ts`
- Task 23: Analytics dashboard reads real events — `code-implementer` — ~4 min — Files: `src/modules/analytics/application/analytics-dashboard.ts`, `app/(okhor)/admin-console/analytics/page.tsx`, `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`, `tests/unit/analytics-dashboard.test.ts`
- Task 24: Content source-paper metadata across the layers — `code-implementer` — ~5 min — Files: `migrations/20261202140000_add_content_item_editorial_notes.cjs`, `src/modules/content/domain/content-types.ts`, `content-schemas.ts`, `infrastructure/postgres-content-repository.ts`, `application/content-service.ts`, `tests/unit/content-paper-metadata.test.ts`
- Task 25: Content UI — paper citation + editor fields — `code-implementer` — ~5 min — Files: `src/modules/content/ui/content-views.tsx`, `src/modules/content/ui/item-editor-form.tsx`, `tests/unit/content-paper-citation.test.tsx`
- Task 26: Publish gate strengthening + post-publish corrections — `code-implementer` — ~5 min — Files: `src/modules/content/domain/content-types.ts`, `content-schemas.ts`, `application/content-service.ts`, `tests/unit/content-corrections.test.ts`
- Task 27: Require configured delivery channels in production — `code-implementer` — ~4 min — Files: `src/modules/platform/domain/notification-channel-config.ts`, `instrumentation.ts`, `.env.example`, `tests/unit/notification-channel-config.test.ts`
- Task 28: Player overhaul — hls.js, data-saver, retry, events, i18n — `frontend-contract-builder` — ~8 min — Files: `src/modules/experience/ui/consumer/watch-player.tsx`, `playback-source.ts`, `playback-events.ts`, `package.json`, `tests/unit/playback-source.test.ts`, `tests/integration/watch-player.test.tsx`
- Task 29: CDN-ized cover art — `code-implementer` — ~3 min — Files: `src/modules/experience/ui/consumer/cover-art.ts`, `.env.example`, `tests/unit/cover-art.test.ts`
- Task 30: Redis pub/sub — port, publishers, and SSE stream endpoint — `code-implementer` — ~7 min — Files: `src/modules/platform/infrastructure/redis-pubsub.ts`, `app/api/stream/events/route.ts`, `src/modules/watch-progress/application/watch-progress-service.ts`, `src/modules/notifications/application/notification-service.ts`, `.env.example`, `tests/unit/redis-pubsub.test.ts`
- Task 31: Client live-events wiring + localized nav labels — `frontend-contract-builder` — ~6 min — Files: `src/modules/experience/ui/consumer/use-live-events.ts`, `consumer-shell.tsx`, `src/modules/experience/i18n/messages/en/core.ts`, `src/modules/experience/i18n/messages/bn/core.ts`, `tests/unit/use-live-events.test.ts`, `tests/integration/consumer-navigation.test.tsx`
- Task 32: Recommendation rail ("more in this discipline") — `code-implementer` — ~5 min — Files: `src/modules/content/application/content-service.ts`, `tests/unit/recommendation-rail.test.ts`
- Task 33: Offline PWA shell — `frontend-contract-builder` — ~4 min — Files: `public/sw.js`, `src/modules/experience/ui/consumer/service-worker-registrar.tsx`, `app/(okhor)/layout.tsx`, `tests/unit/service-worker.test.ts`

---

## Task 1: Membership domain types, plans, and errors

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/membership/domain/membership-types.ts`, `src/modules/membership/domain/membership-plans.ts`, `src/modules/membership/domain/membership-errors.ts`
- Modify: none
- Test: `tests/unit/membership-plans.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-plans.test.ts`

```typescript
import { MEMBERSHIP_PLANS, computeAccessWindow, resolvePlanByCode } from "@/src/modules/membership/domain/membership-plans";

describe("membership plans", () => {
  it("exposes three term tiers priced in BDT minor units", () => {
    expect(MEMBERSHIP_PLANS.map((plan) => plan.code)).toEqual(["monthly", "quarterly", "annual"]);
    expect(MEMBERSHIP_PLANS.map((plan) => plan.amountMinor)).toEqual([29900, 79900, 249900]);
    expect(MEMBERSHIP_PLANS.every((plan) => plan.currency === "BDT")).toBe(true);
  });

  it("makes the annual tier the cheapest per day", () => {
    const perDay = MEMBERSHIP_PLANS.map((plan) => plan.amountMinor / plan.termDays);
    const annual = perDay[perDay.length - 1];
    expect(annual).toBeLessThan(perDay[0]);
  });

  it("resolves a plan by code and rejects an unknown code", () => {
    expect(resolvePlanByCode("annual")?.termDays).toBe(365);
    expect(resolvePlanByCode("lifetime")).toBeUndefined();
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

Why: it locks the tier prices, the annual-anchor invariant, plan lookup, and the term→window arithmetic that every downstream activation depends on.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-plans.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/domain/membership-plans (resolved id: @/src/modules/membership/domain/membership-plans)
 ❯ tests/unit/membership-plans.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/domain/membership-types.ts`

```typescript
export type MembershipPaymentStatus =
  | "pending"
  | "confirmed"
  | "failed"
  | "cancelled"
  | "refunded";

export type MembershipRecord = {
  userId: string;
  accessStartsAt: string;
  accessEndsAt: string;
  revokedAt?: string;
  updatedAt: string;
};

export type MembershipPayment = {
  id: string;
  userId: string;
  provider: string;
  providerReference?: string;
  planCode?: string;
  amountMinor: number;
  currency: string;
  accessDays?: number;
  status: MembershipPaymentStatus;
  confirmedAt?: string;
  accessAppliedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type MembershipStatus =
  | "none"
  | "pending"
  | "active"
  | "expired"
  | "revoked";

export type MembershipState = {
  status: MembershipStatus;
  accessStartsAt?: string;
  accessEndsAt?: string;
  planCode?: string;
};

export type MembershipActor = { id: string };

export interface MembershipRepository {
  createPayment(payment: MembershipPayment): Promise<void>;
  getPaymentByReference(
    provider: string,
    providerReference: string,
  ): Promise<MembershipPayment | undefined>;
  updatePayment(payment: MembershipPayment): Promise<void>;
  getMembership(userId: string): Promise<MembershipRecord | undefined>;
  upsertMembership(record: MembershipRecord): Promise<void>;
}
```

- Create: `src/modules/membership/domain/membership-plans.ts`

```typescript
export type MembershipPlan = {
  code: string;
  label: string;
  termDays: number;
  amountMinor: number;
  currency: string;
};

export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  { code: "monthly", label: "Monthly", termDays: 30, amountMinor: 29900, currency: "BDT" },
  { code: "quarterly", label: "Quarterly", termDays: 90, amountMinor: 79900, currency: "BDT" },
  { code: "annual", label: "Annual", termDays: 365, amountMinor: 249900, currency: "BDT" },
];

export function resolvePlanByCode(code: string): MembershipPlan | undefined {
  return MEMBERSHIP_PLANS.find((plan) => plan.code === code);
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

- Create: `src/modules/membership/domain/membership-errors.ts`

```typescript
export type MembershipErrorCode =
  | "MEMBERSHIP_PLAN_NOT_FOUND"
  | "MEMBERSHIP_PROVIDER_INVALID"
  | "MEMBERSHIP_AMOUNT_MISMATCH"
  | "MEMBERSHIP_ALREADY_CONFIRMED"
  | "MEMBERSHIP_NOT_FOUND"
  | "MEMBERSHIP_VALIDATION_FAILED"
  | "MEMBERSHIP_FORBIDDEN";

export class MembershipError extends Error {
  constructor(
    message: string,
    public readonly code: MembershipErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "MembershipError";
  }
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-plans.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-plans.test.ts (4 tests)
   ✓ membership plans > exposes three term tiers priced in BDT minor units
   ✓ membership plans > makes the annual tier the cheapest per day
   ✓ membership plans > resolves a plan by code and rejects an unknown code
   ✓ membership plans > computes an access window that ends termDays after payment
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add plan catalog, term windows, and domain errors
```

Files staged: `src/modules/membership/domain/membership-types.ts`, `src/modules/membership/domain/membership-plans.ts`, `src/modules/membership/domain/membership-errors.ts`, `tests/unit/membership-plans.test.ts`

---

## Task 2: Membership Zod schemas and HTTP helpers

Owner: code-implementer
Estimated: 3 min

### Files

- Create: `src/modules/membership/domain/membership-schemas.ts`, `src/modules/membership/api/membership-http.ts`
- Modify: none
- Test: `tests/unit/membership-schemas.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-schemas.test.ts`

```typescript
import { checkoutSchema, providerEventSchema } from "@/src/modules/membership/domain/membership-schemas";

describe("membership schemas", () => {
  it("rejects a checkout with an empty plan code", () => {
    const result = checkoutSchema.safeParse({ planCode: "   " });
    expect(result.success).toBe(false);
  });

  it("accepts a checkout with a plan code and an optional next path", () => {
    const result = checkoutSchema.parse({ planCode: "annual", next: "/archive/abc" });
    expect(result).toEqual({ planCode: "annual", next: "/archive/abc" });
  });

  it("requires a positive integer amount on a provider event", () => {
    const result = providerEventSchema.safeParse({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 0,
      currency: "BDT",
    });
    expect(result.success).toBe(false);
  });

  it("accepts a well-formed confirmed provider event", () => {
    const result = providerEventSchema.parse({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 249900,
      currency: "BDT",
    });
    expect(result.status).toBe("confirmed");
  });
});
```

Why: it pins the two API payload contracts (checkout request and normalized provider event) before any route or adapter relies on them.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-schemas.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/domain/membership-schemas (resolved id: @/src/modules/membership/domain/membership-schemas)
 ❯ tests/unit/membership-schemas.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/domain/membership-schemas.ts`

```typescript
import { z } from "zod";

export const checkoutSchema = z.object({
  planCode: z.string().trim().min(1, "A membership plan is required.").max(40),
  next: z.string().trim().max(500).optional(),
});

export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const providerEventSchema = z.object({
  providerReference: z.string().trim().min(1),
  status: z.enum(["confirmed", "failed", "cancelled"]),
  amountMinor: z.number().int().positive(),
  currency: z.string().trim().regex(/^[A-Z]{3}$/, "Currency must be an ISO 4217 code."),
});

export type ProviderEvent = z.infer<typeof providerEventSchema>;
```

- Create: `src/modules/membership/api/membership-http.ts`

```typescript
import { NextResponse } from "next/server";

import { MembershipError } from "../domain/membership-errors";

export function membershipJson(body: unknown, init?: { status?: number }) {
  return NextResponse.json(body, { status: init?.status ?? 200 });
}

export function membershipErrorResponse(error: unknown) {
  if (error instanceof MembershipError) {
    return membershipJson(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  return membershipJson(
    { error: { code: "MEMBERSHIP_UNKNOWN", message: "Unexpected membership service failure." } },
    { status: 500 },
  );
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-schemas.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-schemas.test.ts (4 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add checkout and provider-event schemas with http helpers
```

Files staged: `src/modules/membership/domain/membership-schemas.ts`, `src/modules/membership/api/membership-http.ts`, `tests/unit/membership-schemas.test.ts`

---

## Task 3: Membership memory store and repository selector

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/membership/infrastructure/membership-repository.ts`, `src/modules/membership/infrastructure/membership-store.ts`
- Modify: none
- Test: `tests/unit/membership-service.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-service.test.ts`

```typescript
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

const PAYMENT: MembershipPayment = {
  id: "pay-1",
  userId: "user-1",
  provider: "stripe",
  providerReference: "cs_test_123",
  planCode: "monthly",
  amountMinor: 29900,
  currency: "BDT",
  accessDays: 30,
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("membership repository (memory)", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("stores a payment and reads it back by provider reference", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(PAYMENT);
    const found = await repo.getPaymentByReference("stripe", "cs_test_123");
    expect(found?.id).toBe("pay-1");
  });

  it("returns undefined for an unknown provider reference", async () => {
    const repo = getMembershipRepository();
    expect(await repo.getPaymentByReference("stripe", "missing")).toBeUndefined();
  });

  it("upserts a membership record keyed on the user", async () => {
    const repo = getMembershipRepository();
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2026-01-31T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-02-01T00:00:00.000Z",
      accessEndsAt: "2026-03-03T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    const record = await repo.getMembership("user-1");
    expect(record?.accessEndsAt).toBe("2026-03-03T00:00:00.000Z");
  });
});
```

Why: it verifies the repository contract (payment lookup and single-row membership upsert) that the service and routes will call.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-service.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/infrastructure/membership-repository (resolved id: @/src/modules/membership/infrastructure/membership-repository)
 ❯ tests/unit/membership-service.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/infrastructure/membership-store.ts`

```typescript
import type {
  MembershipPayment,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

let payments = new Map<string, MembershipPayment>();
let memberships = new Map<string, MembershipRecord>();

function paymentKey(provider: string, providerReference: string): string {
  return `${provider}::${providerReference}`;
}

export function getMemoryMembershipRepository(): MembershipRepository {
  return {
    async createPayment(payment) {
      payments.set(payment.id, payment);
      if (payment.providerReference) {
        payments.set(paymentKey(payment.provider, payment.providerReference), payment);
      }
    },
    async getPaymentByReference(provider, providerReference) {
      return payments.get(paymentKey(provider, providerReference));
    },
    async updatePayment(payment) {
      payments.set(payment.id, payment);
      if (payment.providerReference) {
        payments.set(paymentKey(payment.provider, payment.providerReference), payment);
      }
    },
    async getMembership(userId) {
      return memberships.get(userId);
    },
    async upsertMembership(record) {
      memberships.set(record.userId, record);
    },
  };
}

export function resetMembershipStoreForTesting(): void {
  payments = new Map();
  memberships = new Map();
}
```

- Create: `src/modules/membership/infrastructure/membership-repository.ts`

```typescript
import type { MembershipRepository } from "../domain/membership-types";

import { getMemoryMembershipRepository } from "./membership-store";
import { getPostgresMembershipRepository } from "./postgres-membership-repository";

type MembershipStorageDriver = "auto" | "memory" | "postgres";

function getMembershipStorageDriver(): MembershipStorageDriver {
  const driver = process.env.MEMBERSHIP_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getMembershipRepository(): MembershipRepository {
  const driver = getMembershipStorageDriver();

  if (driver === "memory") {
    return getMemoryMembershipRepository();
  }

  if (driver === "postgres") {
    return getPostgresMembershipRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryMembershipRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresMembershipRepository();
  }

  throw new Error(
    "Membership storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set MEMBERSHIP_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
```

Note: `postgres-membership-repository.ts` is created in Task 4; this task's test runs with `NODE_ENV=test`, so the Postgres branch is never imported at runtime, but the import statement still resolves. Create a minimal stub now and replace it in Task 4.

File: `src/modules/membership/infrastructure/postgres-membership-repository.ts`

```typescript
import type { MembershipRepository } from "../domain/membership-types";

export function getPostgresMembershipRepository(): MembershipRepository {
  throw new Error("Postgres membership repository is not implemented yet.");
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-service.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-service.test.ts (3 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add memory store and storage-driver selector
```

Files staged: `src/modules/membership/infrastructure/membership-repository.ts`, `src/modules/membership/infrastructure/membership-store.ts`, `src/modules/membership/infrastructure/postgres-membership-repository.ts`, `tests/unit/membership-service.test.ts`

## Task 4: Membership Postgres repository and `plan_code` migration

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `migrations/20261202110000_add_membership_plan_code.cjs`, `tests/postgres/membership-repository.test.ts`
- Modify: `src/modules/membership/infrastructure/postgres-membership-repository.ts`
- Test: `tests/postgres/membership-repository.test.ts`

### Step 1: Write the failing test

File: `tests/postgres/membership-repository.test.ts`

```typescript
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { closeSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("postgres membership repository", () => {
  let userId = "";

  beforeAll(async () => {
    process.env.MEMBERSHIP_STORAGE_DRIVER = "postgres";
    const result = await registerUser({
      phoneNumber: "01710000001",
      displayName: "Membership Test",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    userId = result.user.id;
  });

  afterAll(async () => {
    delete process.env.MEMBERSHIP_STORAGE_DRIVER;
    await closeSharedPostgresPool();
  });

  it("round-trips a pending payment including its plan code", async () => {
    const repo = getMembershipRepository();
    const reference = `test-${Date.now()}`;
    const now = new Date().toISOString();
    await repo.createPayment({
      id: crypto.randomUUID(),
      userId,
      provider: "stripe",
      providerReference: reference,
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    });
    const found = await repo.getPaymentByReference("stripe", reference);
    expect(found?.planCode).toBe("monthly");
  });
});
```

Why: it proves the Postgres adapter persists and reads a payment (including the new `plan_code` column) against a real database.

### Step 2: Run to confirm failure

Command: `npx vitest run tests/postgres/membership-repository.test.ts` (requires `DATABASE_URL`)

Expected output:
```
Error: Postgres membership repository is not implemented yet.
 ❯ src/modules/membership/infrastructure/postgres-membership-repository.ts
```

### Step 3: Implement

Files:
- Create: `migrations/20261202110000_add_membership_plan_code.cjs`

```javascript
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumn("membership_payments", {
    plan_code: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumn("membership_payments", "plan_code");
};
```

- Modify: `src/modules/membership/infrastructure/postgres-membership-repository.ts`

```typescript
import type { Pool } from "pg";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import type {
  MembershipPayment,
  MembershipPaymentStatus,
  MembershipRecord,
  MembershipRepository,
} from "../domain/membership-types";

type PaymentRow = {
  id: string;
  user_id: string;
  provider: string;
  provider_reference: string | null;
  plan_code: string | null;
  amount_minor: string;
  currency: string;
  access_days: number | null;
  status: string;
  confirmed_at: Date | string | null;
  access_applied_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type MembershipRow = {
  user_id: string;
  access_starts_at: Date | string;
  access_ends_at: Date | string;
  revoked_at: Date | string | null;
  updated_at: Date | string;
};

function toIso(value: Date | string | null): string | undefined {
  if (value === null) {
    return undefined;
  }
  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapPaymentRow(row: PaymentRow): MembershipPayment {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    providerReference: row.provider_reference ?? undefined,
    planCode: row.plan_code ?? undefined,
    amountMinor: Number.parseInt(row.amount_minor, 10),
    currency: row.currency,
    accessDays: row.access_days ?? undefined,
    status: row.status as MembershipPaymentStatus,
    confirmedAt: toIso(row.confirmed_at),
    accessAppliedAt: toIso(row.access_applied_at),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapMembershipRow(row: MembershipRow): MembershipRecord {
  return {
    userId: row.user_id,
    accessStartsAt: toIsoRequired(row.access_starts_at),
    accessEndsAt: toIsoRequired(row.access_ends_at),
    revokedAt: toIso(row.revoked_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function createPostgresMembershipRepository(pool: Pool): MembershipRepository {
  return {
    async createPayment(payment) {
      await pool.query(
        `INSERT INTO membership_payments
           (id, user_id, provider, provider_reference, plan_code, amount_minor, currency, access_days, status, confirmed_at, access_applied_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::timestamptz, $11::timestamptz, $12::timestamptz, $13::timestamptz)
         ON CONFLICT (provider, provider_reference) DO NOTHING`,
        [
          payment.id,
          payment.userId,
          payment.provider,
          payment.providerReference ?? null,
          payment.planCode ?? null,
          payment.amountMinor,
          payment.currency,
          payment.accessDays ?? null,
          payment.status,
          payment.confirmedAt ?? null,
          payment.accessAppliedAt ?? null,
          payment.createdAt,
          payment.updatedAt,
        ],
      );
    },

    async getPaymentByReference(provider, providerReference) {
      const { rows } = await pool.query<PaymentRow>(
        `SELECT * FROM membership_payments WHERE provider = $1 AND provider_reference = $2 LIMIT 1`,
        [provider, providerReference],
      );
      return rows[0] ? mapPaymentRow(rows[0]) : undefined;
    },

    async updatePayment(payment) {
      await pool.query(
        `UPDATE membership_payments
            SET plan_code = $2, amount_minor = $3, currency = $4, access_days = $5,
                status = $6, confirmed_at = $7::timestamptz, access_applied_at = $8::timestamptz, updated_at = $9::timestamptz
          WHERE id = $1`,
        [
          payment.id,
          payment.planCode ?? null,
          payment.amountMinor,
          payment.currency,
          payment.accessDays ?? null,
          payment.status,
          payment.confirmedAt ?? null,
          payment.accessAppliedAt ?? null,
          payment.updatedAt,
        ],
      );
    },

    async getMembership(userId) {
      const { rows } = await pool.query<MembershipRow>(
        `SELECT * FROM memberships WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      return rows[0] ? mapMembershipRow(rows[0]) : undefined;
    },

    async upsertMembership(record) {
      await pool.query(
        `INSERT INTO memberships (user_id, access_starts_at, access_ends_at, revoked_at, updated_at)
         VALUES ($1, $2::timestamptz, $3::timestamptz, $4::timestamptz, $5::timestamptz)
         ON CONFLICT (user_id) DO UPDATE SET
           access_starts_at = EXCLUDED.access_starts_at,
           access_ends_at = EXCLUDED.access_ends_at,
           revoked_at = EXCLUDED.revoked_at,
           updated_at = EXCLUDED.updated_at`,
        [
          record.userId,
          record.accessStartsAt,
          record.accessEndsAt,
          record.revokedAt ?? null,
          record.updatedAt,
        ],
      );
    },
  };
}

declare global {
  var __okkhorPostgresMembershipRepository: MembershipRepository | undefined;
}

export function getPostgresMembershipRepository(): MembershipRepository {
  if (!globalThis.__okkhorPostgresMembershipRepository) {
    globalThis.__okkhorPostgresMembershipRepository = createPostgresMembershipRepository(
      getSharedPostgresPool(),
    );
  }
  return globalThis.__okkhorPostgresMembershipRepository;
}
```

### Step 4: Run to verify pass

Command: `npx vitest run tests/postgres/membership-repository.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/postgres/membership-repository.test.ts (1 test)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add postgres repository and plan_code column
```

Files staged: `migrations/20261202110000_add_membership_plan_code.cjs`, `src/modules/membership/infrastructure/postgres-membership-repository.ts`, `tests/postgres/membership-repository.test.ts`

---

## Task 5: Payment-provider port and SSLCommerz checkout adapter

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/membership/domain/payment-provider.ts`, `src/modules/membership/infrastructure/providers/sslcommerz-provider.ts`
- Modify: none
- Test: `tests/unit/sslcommerz-provider.test.ts`

### Step 1: Write the failing test

File: `tests/unit/sslcommerz-provider.test.ts`

```typescript
import { createSslCommerzProvider } from "@/src/modules/membership/infrastructure/providers/sslcommerz-provider";

const CONFIG = { storeId: "test-store", storePassword: "test-pass", baseUrl: "https://sandbox.sslcommerz.test" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("sslcommerz provider", () => {
  it("returns the gateway URL and sends the tran id", async () => {
    let sentBody = "";
    const provider = createSslCommerzProvider(CONFIG, async (_url, init) => {
      sentBody = String(init?.body ?? "");
      return jsonResponse({ status: "SUCCESS", GatewayPageURL: "https://sandbox.sslcommerz.test/pay/abc" });
    });
    const result = await provider.createCheckout({
      paymentId: "pay-1",
      providerReference: "tran-1",
      amountMinor: 249900,
      currency: "BDT",
      planLabel: "Annual",
      successUrl: "https://okkhor.org/ok",
      failUrl: "https://okkhor.org/fail",
      cancelUrl: "https://okkhor.org/cancel",
      ipnUrl: "https://okkhor.org/ipn",
      customer: { name: "Rahim", phone: "01710000000" },
    });
    expect(result.url).toBe("https://sandbox.sslcommerz.test/pay/abc");
    expect(sentBody).toContain("tran_id=tran-1");
  });

  it("normalizes a validated callback to a confirmed event", async () => {
    const provider = createSslCommerzProvider(CONFIG, async () =>
      jsonResponse({ status: "VALID", tran_id: "tran-1", amount: "2499.00", currency: "BDT" }),
    );
    const event = await provider.parseWebhook({ rawBody: "val_id=v1&tran_id=tran-1", headers: {} });
    expect(event).toEqual({
      providerReference: "tran-1",
      status: "confirmed",
      amountMinor: 249900,
      currency: "BDT",
    });
  });
});
```

Why: it verifies the adapter creates a hosted checkout carrying our reference and converts SSLCommerz's validation response into a normalized confirmed event.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/sslcommerz-provider.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/infrastructure/providers/sslcommerz-provider (resolved id: @/src/modules/membership/infrastructure/providers/sslcommerz-provider)
 ❯ tests/unit/sslcommerz-provider.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/domain/payment-provider.ts`

```typescript
export type CheckoutRequest = {
  paymentId: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  planLabel: string;
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
  customer: { name: string; email?: string; phone: string };
};

export type CheckoutResult = { url: string; providerReference: string };

export type RawWebhookInput = {
  rawBody: string;
  headers: Record<string, string>;
};

export type NormalizedEvent = {
  providerReference: string;
  status: "confirmed" | "failed" | "cancelled";
  amountMinor: number;
  currency: string;
};

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PaymentProvider {
  readonly name: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
  parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent>;
}
```

- Create: `src/modules/membership/infrastructure/providers/sslcommerz-provider.ts`

```typescript
import { MembershipError } from "../../domain/membership-errors";
import type {
  CheckoutRequest,
  CheckoutResult,
  FetchLike,
  NormalizedEvent,
  PaymentProvider,
  RawWebhookInput,
} from "../../domain/payment-provider";

export type SslCommerzConfig = {
  storeId: string;
  storePassword: string;
  baseUrl: string;
};

export function createSslCommerzProvider(
  config: SslCommerzConfig,
  fetchImpl: FetchLike = fetch,
): PaymentProvider {
  async function createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const body = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePassword,
      total_amount: (request.amountMinor / 100).toFixed(2),
      currency: request.currency,
      tran_id: request.providerReference,
      success_url: request.successUrl,
      fail_url: request.failUrl,
      cancel_url: request.cancelUrl,
      ipn_url: request.ipnUrl,
      cus_name: request.customer.name,
      cus_email: request.customer.email ?? "noreply@okkhor.org",
      cus_phone: request.customer.phone,
      product_name: request.planLabel,
      product_category: "membership",
      shipping_method: "NO",
      num_of_item: "1",
    });

    const response = await fetchImpl(`${config.baseUrl}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new MembershipError(
        "SSLCommerz could not start a checkout session.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const payload = (await response.json()) as {
      GatewayPageURL?: string;
      failedreason?: string;
    };

    if (!payload.GatewayPageURL) {
      throw new MembershipError(
        payload.failedreason ?? "SSLCommerz returned no checkout URL.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    return { url: payload.GatewayPageURL, providerReference: request.providerReference };
  }

  async function parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent> {
    const params = new URLSearchParams(input.rawBody);
    const valId = params.get("val_id");
    const tranId = params.get("tran_id");

    if (!valId || !tranId) {
      throw new MembershipError(
        "SSLCommerz callback is missing val_id or tran_id.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    const query = new URLSearchParams({
      val_id: valId,
      store_id: config.storeId,
      store_passwd: config.storePassword,
      format: "json",
    });

    const response = await fetchImpl(
      `${config.baseUrl}/validator/api/validationserverAPI.php?${query.toString()}`,
    );

    if (!response.ok) {
      throw new MembershipError(
        "SSLCommerz validation request failed.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const validation = (await response.json()) as {
      status?: string;
      amount?: string;
      currency?: string;
      tran_id?: string;
    };

    const validated = validation.status === "VALID" || validation.status === "VALIDATED";
    const amount = Number(validation.amount);

    return {
      providerReference: validation.tran_id ?? tranId,
      status: validated ? "confirmed" : "failed",
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: (validation.currency ?? "BDT").toUpperCase(),
    };
  }

  return { name: "sslcommerz", createCheckout, parseWebhook };
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/sslcommerz-provider.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/sslcommerz-provider.test.ts (2 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add payment-provider port and sslcommerz adapter
```

Files staged: `src/modules/membership/domain/payment-provider.ts`, `src/modules/membership/infrastructure/providers/sslcommerz-provider.ts`, `tests/unit/sslcommerz-provider.test.ts`

---

## Task 6: Stripe adapter (checkout and signed webhook)

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/membership/infrastructure/providers/stripe-provider.ts`
- Modify: none
- Test: `tests/unit/stripe-provider.test.ts`

### Step 1: Write the failing test

File: `tests/unit/stripe-provider.test.ts`

```typescript
import { createHmac } from "node:crypto";

import { createStripeProvider } from "@/src/modules/membership/infrastructure/providers/stripe-provider";

const CONFIG = { secretKey: "sk_test_123", webhookSecret: "whsec_test_123" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("stripe provider", () => {
  it("returns the hosted checkout URL", async () => {
    const provider = createStripeProvider(CONFIG, async () =>
      jsonResponse({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }),
    );
    const result = await provider.createCheckout({
      paymentId: "pay-1",
      providerReference: "ref-1",
      amountMinor: 29900,
      currency: "BDT",
      planLabel: "Monthly",
      successUrl: "https://okkhor.org/ok",
      failUrl: "https://okkhor.org/fail",
      cancelUrl: "https://okkhor.org/cancel",
      ipnUrl: "https://okkhor.org/ipn",
      customer: { name: "Rahim", phone: "01710000000" },
    });
    expect(result.url).toBe("https://checkout.stripe.com/cs_1");
  });

  it("verifies a signed checkout.session.completed event", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-1" }, amount_total: 29900, currency: "bdt" } },
    });
    const timestamp = "1700000000";
    const signature = createHmac("sha256", CONFIG.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const event = await provider.parseWebhook({
      rawBody,
      headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
    });
    expect(event).toEqual({
      providerReference: "ref-1",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
  });

  it("rejects a tampered signature", async () => {
    const provider = createStripeProvider(CONFIG);
    const rawBody = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-1" } } },
    });
    await expect(
      provider.parseWebhook({ rawBody, headers: { "stripe-signature": "t=1,v1=deadbeef" } }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_VALIDATION_FAILED" });
  });
});
```

Why: it proves the Stripe adapter starts a Checkout Session, verifies the `Stripe-Signature` HMAC, and rejects tampered payloads.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/stripe-provider.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/infrastructure/providers/stripe-provider (resolved id: @/src/modules/membership/infrastructure/providers/stripe-provider)
 ❯ tests/unit/stripe-provider.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/infrastructure/providers/stripe-provider.ts`

```typescript
import { createHmac, timingSafeEqual } from "node:crypto";

import { MembershipError } from "../../domain/membership-errors";
import type {
  CheckoutRequest,
  CheckoutResult,
  FetchLike,
  NormalizedEvent,
  PaymentProvider,
  RawWebhookInput,
} from "../../domain/payment-provider";

export type StripeConfig = {
  secretKey: string;
  webhookSecret: string;
  baseUrl?: string;
};

export function createStripeProvider(
  config: StripeConfig,
  fetchImpl: FetchLike = fetch,
): PaymentProvider {
  const baseUrl = config.baseUrl ?? "https://api.stripe.com";

  async function createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const body = new URLSearchParams();
    body.set("mode", "payment");
    body.set("success_url", request.successUrl);
    body.set("cancel_url", request.cancelUrl);
    body.set("client_reference_id", request.providerReference);
    body.set("metadata[providerReference]", request.providerReference);
    body.set("line_items[0][quantity]", "1");
    body.set("line_items[0][price_data][currency]", request.currency.toLowerCase());
    body.set("line_items[0][price_data][unit_amount]", String(request.amountMinor));
    body.set("line_items[0][price_data][product_data][name]", request.planLabel);

    const response = await fetchImpl(`${baseUrl}/v1/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new MembershipError(
        "Stripe could not start a checkout session.",
        "MEMBERSHIP_PROVIDER_INVALID",
        502,
      );
    }

    const payload = (await response.json()) as { id?: string; url?: string };

    if (!payload.url) {
      throw new MembershipError("Stripe returned no checkout URL.", "MEMBERSHIP_PROVIDER_INVALID", 502);
    }

    return { url: payload.url, providerReference: request.providerReference };
  }

  function verifySignature(rawBody: string, header: string): void {
    const parts = header.split(",").reduce<Record<string, string>>((acc, part) => {
      const [key, value] = part.split("=");
      if (key && value) {
        acc[key] = value;
      }
      return acc;
    }, {});
    const timestamp = parts.t;
    const signature = parts.v1;

    if (!timestamp || !signature) {
      throw new MembershipError(
        "Stripe signature header is malformed.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    const expected = createHmac("sha256", config.webhookSecret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const expectedBuffer = Buffer.from(expected, "utf8");
    const actualBuffer = Buffer.from(signature, "utf8");

    if (
      expectedBuffer.length !== actualBuffer.length ||
      !timingSafeEqual(expectedBuffer, actualBuffer)
    ) {
      throw new MembershipError(
        "Stripe signature verification failed.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }
  }

  async function parseWebhook(input: RawWebhookInput): Promise<NormalizedEvent> {
    const header = input.headers["stripe-signature"];

    if (!header) {
      throw new MembershipError(
        "Stripe signature header is missing.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    verifySignature(input.rawBody, header);

    const event = JSON.parse(input.rawBody) as {
      type?: string;
      data?: {
        object?: {
          client_reference_id?: string;
          metadata?: { providerReference?: string };
          amount_total?: number;
          currency?: string;
        };
      };
    };

    const object = event.data?.object;
    const providerReference = object?.metadata?.providerReference ?? object?.client_reference_id;

    if (!providerReference) {
      throw new MembershipError(
        "Stripe event has no provider reference.",
        "MEMBERSHIP_VALIDATION_FAILED",
        400,
      );
    }

    const status =
      event.type === "checkout.session.completed"
        ? "confirmed"
        : event.type === "checkout.session.expired"
          ? "cancelled"
          : "failed";

    return {
      providerReference,
      status,
      amountMinor: object?.amount_total ?? 0,
      currency: (object?.currency ?? "bdt").toUpperCase(),
    };
  }

  return { name: "stripe", createCheckout, parseWebhook };
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/stripe-provider.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/stripe-provider.test.ts (3 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add stripe checkout and webhook adapter
```

Files staged: `src/modules/membership/infrastructure/providers/stripe-provider.ts`, `tests/unit/stripe-provider.test.ts`

---

## Task 7: Payment-provider selector

Owner: code-implementer
Estimated: 3 min

### Files

- Create: `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`
- Modify: none
- Test: `tests/unit/membership-service.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-service.test.ts` (append this block below the existing describe)

```typescript
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";

describe("payment provider selector", () => {
  it("returns the stripe provider when its secret key is configured", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_1";
    expect(getPaymentProvider("stripe").name).toBe("stripe");
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("throws a validation error for an unknown provider", () => {
    expect(() => getPaymentProvider("paypal")).toThrowError(
      expect.objectContaining({ code: "MEMBERSHIP_PROVIDER_INVALID" }),
    );
  });

  it("throws when stripe is requested without configuration", () => {
    delete process.env.STRIPE_SECRET_KEY;
    expect(() => getPaymentProvider("stripe")).toThrowError(
      expect.objectContaining({ code: "MEMBERSHIP_PROVIDER_INVALID" }),
    );
  });
});
```

Why: it verifies provider routing by name and the fail-fast behavior when a provider is unknown or unconfigured.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-service.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/infrastructure/providers/payment-provider-selector (resolved id: @/src/modules/membership/infrastructure/providers/payment-provider-selector)
 ❯ tests/unit/membership-service.test.ts
```

### Step 3: Implement

Files:
- Create: `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`

```typescript
import { MembershipError } from "../../domain/membership-errors";
import type { PaymentProvider } from "../../domain/payment-provider";

import { createSslCommerzProvider } from "./sslcommerz-provider";
import { createStripeProvider } from "./stripe-provider";

export function getPaymentProvider(name: string): PaymentProvider {
  if (name === "stripe") {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!secretKey || !webhookSecret) {
      throw new MembershipError(
        "Stripe is selected but STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is missing.",
        "MEMBERSHIP_PROVIDER_INVALID",
        500,
      );
    }

    return createStripeProvider({ secretKey, webhookSecret });
  }

  if (name === "sslcommerz") {
    const storeId = process.env.SSLCOMMERZ_STORE_ID;
    const storePassword = process.env.SSLCOMMERZ_STORE_PASSWORD;
    const baseUrl = process.env.SSLCOMMERZ_BASE_URL ?? "https://sandbox.sslcommerz.com";

    if (!storeId || !storePassword) {
      throw new MembershipError(
        "SSLCommerz is selected but SSLCOMMERZ_STORE_ID or SSLCOMMERZ_STORE_PASSWORD is missing.",
        "MEMBERSHIP_PROVIDER_INVALID",
        500,
      );
    }

    return createSslCommerzProvider({ storeId, storePassword, baseUrl });
  }

  throw new MembershipError(
    `Unknown payment provider: ${name}.`,
    "MEMBERSHIP_PROVIDER_INVALID",
    400,
  );
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-service.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-service.test.ts (6 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add payment-provider selector by name
```

Files staged: `src/modules/membership/infrastructure/providers/payment-provider-selector.ts`, `tests/unit/membership-service.test.ts`

## Task 8: Checkout and idempotent activation service

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/membership/application/membership-service.ts`
- Modify: none
- Test: `tests/unit/membership-service.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-service.test.ts`

Add these imports to the top import block of the file, and append this describe block below the
existing ones.

```typescript
import {
  activateFromProviderEvent,
  getMembershipState,
  startCheckout,
} from "@/src/modules/membership/application/membership-service";
import type { PaymentProvider } from "@/src/modules/membership/domain/payment-provider";

const FAKE_PROVIDER: PaymentProvider = {
  name: "fake",
  async createCheckout(request) {
    return { url: `https://pay.test/${request.providerReference}`, providerReference: request.providerReference };
  },
  async parseWebhook() {
    throw new Error("parseWebhook is not used in this test.");
  },
};

const CHECKOUT_CONTEXT = {
  provider: FAKE_PROVIDER,
  urls: {
    successUrl: "https://okkhor.org/ok",
    failUrl: "https://okkhor.org/fail",
    cancelUrl: "https://okkhor.org/cancel",
    ipnUrl: "https://okkhor.org/ipn",
  },
  customer: { name: "Rahim", phone: "01710000000" },
};

describe("membership service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("starts a checkout, records a pending payment, and returns the gateway url", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "annual" }, CHECKOUT_CONTEXT);
    expect(session.redirectUrl).toBe(`https://pay.test/${session.providerReference}`);
    const stored = await getMembershipRepository().getPaymentByReference("fake", session.providerReference);
    expect(stored?.status).toBe("pending");
    expect(stored?.amountMinor).toBe(249900);
  });

  it("activates access once and is idempotent on replay", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const first = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(first.status).toBe("activated");
    const state = await getMembershipState("user-1");
    expect(state.status).toBe("active");

    const replay = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(replay.status).toBe("already_confirmed");
    const replayState = await getMembershipState("user-1");
    expect(replayState.accessEndsAt).toBe(state.accessEndsAt);
  });

  it("rejects a confirmed event whose amount does not match the payment", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    await expect(
      activateFromProviderEvent("fake", {
        providerReference: session.providerReference,
        status: "confirmed",
        amountMinor: 1000,
        currency: "BDT",
      }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_AMOUNT_MISMATCH" });
  });

  it("ignores a provider event for an unknown reference", async () => {
    const result = await activateFromProviderEvent("fake", {
      providerReference: "missing",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(result.status).toBe("ignored");
  });

  it("records a failed payment without granting access", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const result = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "failed",
      amountMinor: 0,
      currency: "BDT",
    });
    expect(result.status).toBe("updated");
    const state = await getMembershipState("user-1");
    expect(state.status).toBe("none");
  });
});
```

Why: it pins the two money-critical behaviors — a checkout writes a pending payment carrying the plan, and a confirmed provider event activates access exactly once (replays are inert, amount mismatches are refused).

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-service.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/application/membership-service (resolved id: @/src/modules/membership/application/membership-service)
 ❯ tests/unit/membership-service.test.ts
```

### Step 3: Implement

File: `src/modules/membership/application/membership-service.ts`

```typescript
import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { MembershipError } from "../domain/membership-errors";
import { computeAccessWindow, resolvePlanByCode } from "../domain/membership-plans";
import { checkoutSchema } from "../domain/membership-schemas";
import type {
  MembershipActor,
  MembershipPayment,
  MembershipState,
} from "../domain/membership-types";
import type { NormalizedEvent, PaymentProvider } from "../domain/payment-provider";
import { getMembershipRepository } from "../infrastructure/membership-repository";

function parseInput<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Membership request failed validation.";
      throw new MembershipError(detail, "MEMBERSHIP_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

export type CheckoutUrls = {
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
};

export type CheckoutContext = {
  provider: PaymentProvider;
  urls: CheckoutUrls;
  customer: { name: string; phone: string; email?: string };
};

export type CheckoutSession = {
  paymentId: string;
  providerReference: string;
  redirectUrl: string;
};

/**
 * Starts a checkout: writes a `pending` payment carrying the resolved plan, then asks the provider
 * for a hosted gateway URL. The provider is injected by the composition root so this use case never
 * reads the environment or reaches the network directly.
 */
export async function startCheckout(
  actor: MembershipActor,
  input: unknown,
  context: CheckoutContext,
): Promise<CheckoutSession> {
  const parsed = parseInput(checkoutSchema, input);
  const plan = resolvePlanByCode(parsed.planCode);

  if (!plan) {
    throw new MembershipError(
      `Unknown membership plan: ${parsed.planCode}.`,
      "MEMBERSHIP_PLAN_NOT_FOUND",
      404,
    );
  }

  const now = new Date().toISOString();
  const paymentId = randomUUID();
  const providerReference = `${context.provider.name}-${paymentId}`;
  const payment: MembershipPayment = {
    id: paymentId,
    userId: actor.id,
    provider: context.provider.name,
    providerReference,
    planCode: plan.code,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    accessDays: plan.termDays,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  await getMembershipRepository().createPayment(payment);

  const checkout = await context.provider.createCheckout({
    paymentId,
    providerReference,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    planLabel: plan.label,
    successUrl: context.urls.successUrl,
    failUrl: context.urls.failUrl,
    cancelUrl: context.urls.cancelUrl,
    ipnUrl: context.urls.ipnUrl,
    customer: context.customer,
  });

  return { paymentId, providerReference, redirectUrl: checkout.url };
}

export type ActivationOutcome = {
  status: "activated" | "already_confirmed" | "updated" | "ignored";
};

/**
 * Applies a normalized provider event to the recorded payment. Idempotent by construction: a
 * payment already `confirmed` short-circuits, so a replayed webhook never moves the access window.
 * An unknown reference is reported as `ignored` (the route answers 200 so the provider stops
 * retrying). A confirmed event whose amount differs from the payment is refused.
 */
export async function activateFromProviderEvent(
  providerName: string,
  event: NormalizedEvent,
): Promise<ActivationOutcome> {
  const repository = getMembershipRepository();
  const payment = await repository.getPaymentByReference(providerName, event.providerReference);

  if (!payment) {
    return { status: "ignored" };
  }

  if (payment.status === "confirmed") {
    return { status: "already_confirmed" };
  }

  if (event.status !== "confirmed") {
    await repository.updatePayment({
      ...payment,
      status: event.status === "cancelled" ? "cancelled" : "failed",
      updatedAt: new Date().toISOString(),
    });

    return { status: "updated" };
  }

  if (event.amountMinor !== payment.amountMinor) {
    throw new MembershipError(
      "The confirmed amount does not match the recorded payment amount.",
      "MEMBERSHIP_AMOUNT_MISMATCH",
      409,
    );
  }

  const plan = payment.planCode ? resolvePlanByCode(payment.planCode) : undefined;
  const termDays = payment.accessDays ?? plan?.termDays;

  if (!termDays) {
    throw new MembershipError(
      "The payment has no resolvable term length.",
      "MEMBERSHIP_VALIDATION_FAILED",
      500,
    );
  }

  const existing = await repository.getMembership(payment.userId);
  const now = new Date();
  // An active membership is extended from its current end; otherwise the window starts now.
  const stillActive =
    existing && !existing.revokedAt && new Date(existing.accessEndsAt).getTime() > now.getTime();
  const window = computeAccessWindow(stillActive ? new Date(existing.accessEndsAt) : now, termDays);
  const confirmedAt = now.toISOString();

  await repository.updatePayment({
    ...payment,
    status: "confirmed",
    confirmedAt,
    accessAppliedAt: confirmedAt,
    updatedAt: confirmedAt,
  });

  await repository.upsertMembership({
    userId: payment.userId,
    accessStartsAt: window.startsAt,
    accessEndsAt: window.endsAt,
    updatedAt: confirmedAt,
  });

  return { status: "activated" };
}

/** The member's access state, for the billing surface and any server-side entitlement read. */
export async function getMembershipState(userId: string): Promise<MembershipState> {
  const record = await getMembershipRepository().getMembership(userId);

  if (!record) {
    return { status: "none" };
  }

  if (record.revokedAt) {
    return {
      status: "revoked",
      accessStartsAt: record.accessStartsAt,
      accessEndsAt: record.accessEndsAt,
    };
  }

  return {
    status:
      new Date(record.accessEndsAt).getTime() > Date.now() ? "active" : "expired",
    accessStartsAt: record.accessStartsAt,
    accessEndsAt: record.accessEndsAt,
  };
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-service.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-service.test.ts (11 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add checkout and idempotent activation service
```

Files staged: `src/modules/membership/application/membership-service.ts`, `tests/unit/membership-service.test.ts`

---

## Task 9: Access service (`hasActiveAccess`)

Owner: code-implementer
Estimated: 3 min

### Files

- Create: `src/modules/membership/application/access-service.ts`
- Modify: none
- Test: `tests/unit/membership-service.test.ts`

### Step 1: Write the failing test

File: `tests/unit/membership-service.test.ts`

Add this import to the top import block of the file, and append this describe block below the
existing ones.

```typescript
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";

describe("membership access service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("is true for a membership whose window is open", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-1")).toBe(true);
  });

  it("is false once the window has ended", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-2",
      accessStartsAt: "2020-01-01T00:00:00.000Z",
      accessEndsAt: "2020-02-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-2")).toBe(false);
  });

  it("is false when the membership is revoked", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-3",
      accessStartsAt: "2020-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      revokedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-3")).toBe(false);
  });

  it("is false when no membership exists", async () => {
    expect(await hasActiveAccess("user-4")).toBe(false);
  });
});
```

Why: it is the single entitlement predicate the episode gate and the HLS route both call, so its four outcomes (open, expired, revoked, absent) must be pinned.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/membership-service.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/membership/application/access-service (resolved id: @/src/modules/membership/application/access-service)
 ❯ tests/unit/membership-service.test.ts
```

### Step 3: Implement

File: `src/modules/membership/application/access-service.ts`

```typescript
import { getMembershipRepository } from "../infrastructure/membership-repository";

/**
 * Whether the member currently holds access. Active means: a membership record exists, it is not
 * revoked, and its end is still in the future. The start is not re-checked because the activation
 * use case anchors an extension at the previous end, so `now < endsAt` is complete on its own.
 */
export async function hasActiveAccess(userId: string): Promise<boolean> {
  const record = await getMembershipRepository().getMembership(userId);

  if (!record || record.revokedAt) {
    return false;
  }

  return new Date(record.accessEndsAt).getTime() > Date.now();
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/membership-service.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/membership-service.test.ts (15 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add active-access predicate
```

Files staged: `src/modules/membership/application/access-service.ts`, `tests/unit/membership-service.test.ts`

---

## Task 10: Checkout and webhook routes

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `app/api/membership/membership-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`
- Modify: none
- Test: `tests/integration/payment-checkout-route.test.ts`, `tests/integration/payment-webhook-route.test.ts`

### Step 1: Write the failing test

File: `tests/integration/payment-checkout-route.test.ts`

```typescript
import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as checkoutRoute } from "@/app/api/payments/checkout/route";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const CHECKOUT = "http://localhost/api/payments/checkout";

async function learnerToken() {
  return (
    await registerUser({
      phoneNumber: "01710000010",
      displayName: "Buyer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    })
  ).tokens.accessToken;
}

function checkoutRequest(body: unknown, token?: string) {
  const request = new NextRequest(CHECKOUT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

describe("payment checkout route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    delete process.env.MEMBERSHIP_PAYMENT_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    vi.restoreAllMocks();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await checkoutRoute(checkoutRequest({ planCode: "monthly" }));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns 404 for an unknown plan", async () => {
    const token = await learnerToken();
    const response = await checkoutRoute(checkoutRequest({ planCode: "lifetime" }, token));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("MEMBERSHIP_PLAN_NOT_FOUND");
  });

  it("starts a stripe checkout and returns the gateway url", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const response = await checkoutRoute(checkoutRequest({ planCode: "annual" }, token));
    const payload = (await response.json()) as { checkout: { redirectUrl: string } };

    expect(response.status).toBe(201);
    expect(payload.checkout.redirectUrl).toBe("https://checkout.stripe.com/cs_1");
  });
});
```

File: `tests/integration/payment-webhook-route.test.ts`

```typescript
import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";

import { POST as webhookRoute } from "@/app/api/payments/webhooks/[provider]/route";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const WEBHOOK = "http://localhost/api/payments/webhooks/stripe";

function webhookContext(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

function signedRequest(body: string, secret: string) {
  const timestamp = "1700000000";
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

  return new NextRequest(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
    body,
  });
}

describe("payment webhook route", () => {
  beforeEach(async () => {
    resetMembershipStoreForTesting();
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    await getMembershipRepository().createPayment({
      id: "pay-9",
      userId: "user-9",
      provider: "stripe",
      providerReference: "ref-9",
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  afterEach(() => {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("confirms a signed checkout.session.completed event", async () => {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });

    const response = await webhookRoute(signedRequest(body, "whsec_test_1"), webhookContext("stripe"));
    const payload = (await response.json()) as { outcome: string };

    expect(response.status).toBe(200);
    expect(payload.outcome).toBe("activated");

    const confirmed = await getMembershipRepository().getPaymentByReference("stripe", "ref-9");
    expect(confirmed?.status).toBe("confirmed");
  });

  it("refuses a tampered signature with 400", async () => {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });
    const request = new NextRequest(WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
      body,
    });

    const response = await webhookRoute(request, webhookContext("stripe"));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("MEMBERSHIP_VALIDATION_FAILED");
  });
});
```

Why: it proves the two public payment endpoints — the authenticated checkout that returns a gateway URL and the signature-verified webhook that confirms a payment — work end to end over the memory store.

### Step 2: Run to confirm failure

Command: `npm test -- tests/integration/payment-checkout-route.test.ts tests/integration/payment-webhook-route.test.ts`

Expected output:
```
Error: Failed to load url @/app/api/payments/checkout/route (resolved id: @/app/api/payments/checkout/route)
 ❯ tests/integration/payment-checkout-route.test.ts
```

### Step 3: Implement

File: `app/api/membership/membership-actor.ts`

```typescript
import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

/**
 * Composition-root helper: resolve the acting member from the access-token cookie through the
 * identity module's public surface. Throws an `AuthError` (401) when unauthenticated. The extra
 * contact fields are for the payment gateway only — the membership use cases treat the actor as an
 * opaque `{ id }`.
 */
export type MembershipActorContext = {
  id: string;
  displayName: string;
  phoneNumber: string;
};

export async function resolveMembershipActor(request: NextRequest): Promise<MembershipActorContext> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);

  return {
    id: session.user.id,
    displayName: session.user.displayName,
    phoneNumber: session.user.phoneNumber,
  };
}
```

File: `app/api/payments/checkout/route.ts`

```typescript
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { startCheckout } from "@/src/modules/membership/application/membership-service";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";

import { resolveMembershipActor } from "../../membership/membership-actor";

export const runtime = "nodejs";

function resolveProviderName(): string {
  return process.env.MEMBERSHIP_PAYMENT_PROVIDER ?? "sslcommerz";
}

/** Starts a hosted checkout for the signed-in member and returns the gateway URL to redirect to. */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const body = await request.json();
    const providerName = resolveProviderName();
    const provider = getPaymentProvider(providerName);
    const origin = new URL(request.url).origin;
    const billingUrl = `${origin}/settings/billing`;

    const session = await startCheckout(actor, body, {
      provider,
      urls: {
        successUrl: `${billingUrl}?status=success`,
        failUrl: `${billingUrl}?status=failed`,
        cancelUrl: `${billingUrl}?status=cancelled`,
        ipnUrl: `${origin}/api/payments/webhooks/${providerName}`,
      },
      customer: { name: actor.displayName, phone: actor.phoneNumber },
    });

    return membershipJson({ checkout: session }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return membershipErrorResponse(error);
  }
}
```

File: `app/api/payments/webhooks/[provider]/route.ts`

```typescript
import type { NextRequest } from "next/server";

import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { activateFromProviderEvent } from "@/src/modules/membership/application/membership-service";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";

export const runtime = "nodejs";

/**
 * The provider callback (SSLCommerz IPN / Stripe webhook). The raw body is read untouched so the
 * provider adapter can verify its signature over the exact bytes; an unknown reference answers 200
 * with `outcome: "ignored"` so the provider stops retrying.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ provider: string }> }) {
  try {
    const { provider: providerName } = await context.params;
    const rawBody = await request.text();
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const provider = getPaymentProvider(providerName);
    const event = await provider.parseWebhook({ rawBody, headers });
    const outcome = await activateFromProviderEvent(providerName, event);

    return membershipJson({ outcome: outcome.status });
  } catch (error) {
    return membershipErrorResponse(error);
  }
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/integration/payment-checkout-route.test.ts tests/integration/payment-webhook-route.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/integration/payment-checkout-route.test.ts (3 tests)
 ✓ tests/integration/payment-webhook-route.test.ts (2 tests)
 Test Files  2 passed (2)
```

### Step 5: Commit

Message:
```
feat(membership): add checkout and webhook routes
```

Files staged: `app/api/membership/membership-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`, `tests/integration/payment-checkout-route.test.ts`, `tests/integration/payment-webhook-route.test.ts`

---

## Task 11: Membership state route and billing screen

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `app/api/membership/route.ts`, `src/modules/membership/ui/billing-screen.tsx`, `app/settings/billing/page.tsx`
- Modify: none
- Test: `tests/integration/membership-state-route.test.ts`

### Step 1: Write the failing test

File: `tests/integration/membership-state-route.test.ts`

```typescript
import { NextRequest } from "next/server";

import { GET as membershipStateRoute } from "@/app/api/membership/route";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const STATE = "http://localhost/api/membership";

function stateRequest(token?: string) {
  const request = new NextRequest(STATE);

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learner() {
  return registerUser({
    phoneNumber: "01710000011",
    displayName: "Viewer",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });
}

describe("membership state route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await membershipStateRoute(stateRequest());
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns the plan catalog and a none state for a member without access", async () => {
    const session = await learner();
    const response = await membershipStateRoute(stateRequest(session.tokens.accessToken));
    const payload = (await response.json()) as {
      state: { status: string };
      plans: { code: string }[];
    };

    expect(response.status).toBe(200);
    expect(payload.state.status).toBe("none");
    expect(payload.plans.map((plan) => plan.code)).toEqual(["monthly", "quarterly", "annual"]);
  });

  it("reports an active state for a member with an open window", async () => {
    const session = await learner();
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const response = await membershipStateRoute(stateRequest(session.tokens.accessToken));
    const payload = (await response.json()) as { state: { status: string } };

    expect(payload.state.status).toBe("active");
  });
});
```

Why: it locks the billing read surface — the plan catalog the UI renders and the three state outcomes — behind an authenticated, member-scoped route.

### Step 2: Run to confirm failure

Command: `npm test -- tests/integration/membership-state-route.test.ts`

Expected output:
```
Error: Failed to load url @/app/api/membership/route (resolved id: @/app/api/membership/route)
 ❯ tests/integration/membership-state-route.test.ts
```

### Step 3: Implement

File: `app/api/membership/route.ts`

```typescript
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";

import { resolveMembershipActor } from "./membership-actor";

export const runtime = "nodejs";

/** The signed-in member's access state plus the plan catalog the billing surface offers. */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const state = await getMembershipState(actor.id);

    return membershipJson({ state, plans: MEMBERSHIP_PLANS });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return membershipErrorResponse(error);
  }
}
```

File: `src/modules/membership/ui/billing-screen.tsx`

```tsx
"use client";

import { useState } from "react";

import type { MembershipPlan } from "../domain/membership-plans";
import type { MembershipState } from "../domain/membership-types";

export type BillingScreenProps = {
  initialState: MembershipState;
  plans: readonly MembershipPlan[];
};

function formatBdt(amountMinor: number): string {
  return `৳${(amountMinor / 100).toLocaleString("en-BD")}`;
}

function statusCopy(state: MembershipState): string {
  if (state.status === "active") {
    const until = state.accessEndsAt ? ` until ${state.accessEndsAt.slice(0, 10)}` : "";
    return `Your membership is active${until}.`;
  }

  if (state.status === "expired") {
    return "Your membership has expired. Renew to keep watching members-only titles.";
  }

  if (state.status === "revoked") {
    return "Your membership access has been revoked.";
  }

  return "You do not have an active membership yet.";
}

/**
 * The billing island: it reads the server-resolved access state and the plan catalog, then starts a
 * checkout by POSTing a plan code and following the gateway URL the API returns. It holds no
 * entitlement logic — the server is the only authority on access.
 */
export function BillingScreen({ initialState, plans }: BillingScreenProps) {
  const [state] = useState(initialState);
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
        setError("We could not start the checkout. Please try again.");
        return;
      }

      window.location.assign(payload.checkout.redirectUrl);
    } catch {
      setError("We could not reach the payment service. Please try again.");
    } finally {
      setPendingPlan(null);
    }
  }

  return (
    <div className="billing-screen">
      <p className="billing-status">{statusCopy(state)}</p>

      {error && (
        <p role="alert" className="billing-error">
          {error}
        </p>
      )}

      <ul className="billing-plans">
        {plans.map((plan) => (
          <li key={plan.code} className="billing-plan">
            <span className="billing-plan__label">{plan.label}</span>
            <span className="billing-plan__price">{formatBdt(plan.amountMinor)}</span>
            <span className="billing-plan__term">{plan.termDays} days</span>
            <button
              type="button"
              onClick={() => void startCheckout(plan.code)}
              disabled={pendingPlan !== null}
              className="billing-plan__cta"
            >
              {pendingPlan === plan.code ? "Starting…" : "Subscribe"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

File: `app/settings/billing/page.tsx`

```tsx
import { redirect } from "next/navigation";
import React from "react";

import { t } from "@/src/modules/experience/i18n";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { BillingScreen } from "@/src/modules/membership/ui/billing-screen";
import { SettingsNav } from "@/src/modules/settings/ui/settings-nav";

import { getLocale } from "../../i18n";
import { getSettingsViewer } from "../../settings-session";

export const dynamic = "force-dynamic";

/**
 * The `/settings/billing` page: the member's membership state and the term plans, mirroring the
 * settings pages' shell. The access state is resolved server-side and passed to the island as
 * serializable props; the checkout itself is started from the island against the payments API.
 */
export default async function BillingSettingsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=/settings/billing");
  }

  const locale = await getLocale();
  const state = await getMembershipState(viewer.user.id);

  return (
    <section className="content-band settings-page">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow--blue">{t(locale, "settings.nav.account")}</p>
          <h2>Membership</h2>
        </div>
        <p>Manage your Okkhor membership and choose a plan.</p>
      </div>

      <SettingsNav
        active="account"
        labels={{
          ariaLabel: t(locale, "settings.nav.ariaLabel"),
          account: t(locale, "settings.nav.account"),
          security: t(locale, "settings.nav.security"),
        }}
      />
      <BillingScreen initialState={state} plans={MEMBERSHIP_PLANS} />
    </section>
  );
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/integration/membership-state-route.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/integration/membership-state-route.test.ts (3 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(membership): add membership state route and billing screen
```

Files staged: `app/api/membership/route.ts`, `src/modules/membership/ui/billing-screen.tsx`, `app/settings/billing/page.tsx`, `tests/integration/membership-state-route.test.ts`

## Task 12: `resolvePlaybackAccess` + server-side episode gating

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/episodes/application/playback-access.ts`
- Modify: `src/modules/episodes/application/episode-service.ts`
- Test: `tests/unit/playback-access.test.ts`

### Step 1: Write the failing test

File: `tests/unit/playback-access.test.ts`

```typescript
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";

describe("resolvePlaybackAccess", () => {
  it("allows a free episode for everyone", () => {
    expect(resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: false })).toEqual({
      allowed: true,
      accessLevel: "free",
      reason: "free",
    });
  });

  it("allows a members-only episode for a viewer with active access", () => {
    expect(
      resolvePlaybackAccess({ accessLevel: "members_only" }, { hasActiveAccess: true }),
    ).toEqual({
      allowed: true,
      accessLevel: "members_only",
      reason: "active_membership",
    });
  });

  it("locks a members-only episode for a viewer without access", () => {
    expect(
      resolvePlaybackAccess({ accessLevel: "members_only" }, { hasActiveAccess: false }),
    ).toEqual({
      allowed: false,
      accessLevel: "members_only",
      reason: "membership_required",
    });
  });

  it("keeps a free episode open even for an active member", () => {
    expect(resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: true }).allowed).toBe(
      true,
    );
  });
});
```

Why: it pins the single access decision the whole product depends on — free is open to everyone, members-only is open only to a viewer with active access — as a pure function so the route, the server page, and the HLS broker all share one authority.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/playback-access.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/episodes/application/playback-access (resolved id: @/src/modules/episodes/application/playback-access)
 ❯ tests/unit/playback-access.test.ts
```

### Step 3: Implement

File: `src/modules/episodes/application/playback-access.ts`

```typescript
import type { AccessLevel, Episode } from "../domain/episode-types";

/** Why a playback decision came out the way it did — surfaced to the UI so it can explain a lock. */
export type PlaybackAccessReason = "free" | "active_membership" | "membership_required";

export type PlaybackAccessDecision = {
  allowed: boolean;
  accessLevel: AccessLevel;
  reason: PlaybackAccessReason;
};

/** The viewer's access facts, resolved by the composition root. Anonymous visitors pass `false`. */
export type ViewerAccess = {
  hasActiveAccess: boolean;
};

/**
 * The single access decision for one episode and one viewer (`ADR-002`): `free` plays for anyone;
 * `members_only` requires an active membership. Pure and synchronous, so the HTTP route, the server
 * page, and the HLS broker can all call it without touching storage.
 */
export function resolvePlaybackAccess(
  episode: Pick<Episode, "accessLevel">,
  viewer: ViewerAccess,
): PlaybackAccessDecision {
  if (episode.accessLevel === "free") {
    return { allowed: true, accessLevel: "free", reason: "free" };
  }

  if (viewer.hasActiveAccess) {
    return { allowed: true, accessLevel: "members_only", reason: "active_membership" };
  }

  return { allowed: false, accessLevel: "members_only", reason: "membership_required" };
}
```

File: `src/modules/episodes/application/episode-service.ts` (add the import and the new function; keep everything else)

```typescript
// Add to the existing imports at the top of the file:
import {
  resolvePlaybackAccess,
  type PlaybackAccessDecision,
  type ViewerAccess,
} from "@/src/modules/episodes/application/playback-access";
```

```typescript
// Add after `getPublishedEpisode`:

/** One published episode plus the viewer's access decision for it. */
export type ViewerEpisode = {
  episode: Episode;
  playback: PlaybackAccessDecision;
};

/**
 * The access-aware public detail: the same public projection as `getPublishedEpisode`, but for a
 * members-only episode the video fields are stripped for a viewer who is not allowed to watch, so
 * the server never hands an unauthorized caller a playable reference (`ADR-002`).
 */
export async function getPublishedEpisodeForViewer(
  id: string,
  viewer: ViewerAccess,
): Promise<ViewerEpisode> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(id);

  if (!episode) {
    throw notFound();
  }

  const playback = resolvePlaybackAccess(episode, viewer);
  const projected = toPublicEpisode(episode);

  return {
    episode: playback.allowed
      ? projected
      : { ...projected, videoProvider: undefined, videoReference: undefined },
    playback,
  };
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/playback-access.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/playback-access.test.ts (4 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(episodes): add resolvePlaybackAccess and access-aware published detail
```

Files staged: `src/modules/episodes/application/playback-access.ts`, `src/modules/episodes/application/episode-service.ts`, `tests/unit/playback-access.test.ts`

## Task 13: Episode detail contract change + archive page gating

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `app/viewer-access.ts`
- Modify: `app/api/episodes/[id]/route.ts`, `app/(okhor)/archive/[id]/page.tsx`, `src/modules/experience/ui/consumer/watch-title-screen.tsx`
- Test: `tests/integration/episode-detail-gating.test.ts`

### Step 1: Write the failing test

File: `tests/integration/episode-detail-gating.test.ts`

```typescript
import { NextRequest } from "next/server";

import { GET as getEpisode } from "@/app/api/episodes/[id]/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

type DetailPayload = {
  episode: Episode;
  locked: boolean;
};

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function request(id: string, token?: string) {
  const req = new NextRequest(`http://localhost/api/episodes/${id}`);

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

function seedEpisode(id: string, accessLevel: "free" | "members_only"): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id,
    researchItemId: "paper-1",
    title: "Reading sediment cores",
    narrationLanguage: "en",
    accessLevel,
    videoProvider: "url",
    videoReference: "https://cdn.example.test/episode.mp4",
    durationSeconds: 420,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function memberWithAccess(phoneNumber = "01710000021") {
  const session = await registerUser({
    phoneNumber,
    displayName: "Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  await getMembershipRepository().upsertMembership({
    userId: session.user.id,
    accessStartsAt: "2026-01-01T00:00:00.000Z",
    accessEndsAt: "2999-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });

  return session;
}

describe("episode detail access gating", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("locks a members-only episode and hides the video from a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));

    const response = await getEpisode(request("ep-locked"), context("ep-locked"));
    const payload = (await response.json()) as DetailPayload;

    expect(response.status).toBe(200);
    expect(payload.locked).toBe(true);
    expect(payload.episode.videoReference).toBeUndefined();
    expect(payload.episode.videoProvider).toBeUndefined();
  });

  it("locks a members-only episode for a signed-in member without an active membership", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));
    const session = await registerUser({
      phoneNumber: "01710000022",
      displayName: "Free viewer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });

    const response = await getEpisode(
      request("ep-locked", session.tokens.accessToken),
      context("ep-locked"),
    );
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(true);
    expect(payload.episode.videoReference).toBeUndefined();
  });

  it("unlocks a members-only episode for a member with an active membership", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-locked", "members_only"));
    const session = await memberWithAccess();

    const response = await getEpisode(
      request("ep-locked", session.tokens.accessToken),
      context("ep-locked"),
    );
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(false);
    expect(payload.episode.videoReference).toBe("https://cdn.example.test/episode.mp4");
  });

  it("keeps a free episode open to a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(seedEpisode("ep-free", "free"));

    const response = await getEpisode(request("ep-free"), context("ep-free"));
    const payload = (await response.json()) as DetailPayload;

    expect(payload.locked).toBe(false);
    expect(payload.episode.videoReference).toBe("https://cdn.example.test/episode.mp4");
  });
});
```

Why: it proves the deliberate breaking change to the once-public endpoint — a members-only episode never returns `videoReference` to a non-member, and the endpoint now reports a `locked` flag the UI can act on.

### Step 2: Run to confirm failure

Command: `npm test -- tests/integration/episode-detail-gating.test.ts`

Expected output:
```
AssertionError: expected undefined to be true
 ❯ tests/integration/episode-detail-gating.test.ts
```

### Step 3: Implement

File: `app/viewer-access.ts`

```typescript
import type { NextRequest } from "next/server";

import type { ViewerAccess } from "@/src/modules/episodes/application/playback-access";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";

/**
 * Composition-root helper: resolves the viewer's membership facts for read paths that do not
 * require a session. A signed-out visitor — or a token that no longer resolves — has no access
 * (`hasActiveAccess` returns `false` for any member without an open window). Shared by the episode
 * detail route and the HLS playlist broker.
 */
export async function resolveViewerAccess(request: NextRequest): Promise<ViewerAccess> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return { hasActiveAccess: false };
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return { hasActiveAccess: await hasActiveAccess(session.user.id) };
  } catch {
    return { hasActiveAccess: false };
  }
}
```

File: `app/api/episodes/[id]/route.ts`

```typescript
import type { NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { episodeErrorResponse, episodeJson } from "@/src/modules/episodes/api/episode-http";
import { getPublishedEpisodeForViewer, updateEpisode } from "@/src/modules/episodes/application/episode-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveEpisodeActor } from "../episode-actor";

export const runtime = "nodejs";

/**
 * The public detail: a published episode only. The response carries the viewer-resolved `locked`
 * flag, and the video fields are stripped whenever the viewer may not watch (`ADR-002`), so a
 * members-only episode never leaks its `videoReference` to a non-member.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const viewer = await resolveViewerAccess(request);
    const { episode, playback } = await getPublishedEpisodeForViewer(id, viewer);

    return episodeJson({ episode, locked: !playback.allowed });
  } catch (error) {
    return episodeErrorResponse(error);
  }
}

/** A staff edit of a draft. Authenticated staff only. */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveEpisodeActor(request);
    const { id } = await context.params;
    const body = await request.json();
    const episode = await updateEpisode(actor, id, body);

    return episodeJson({ episode });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return episodeErrorResponse(error);
  }
}
```

File: `src/modules/experience/ui/consumer/watch-title-screen.tsx` (add the `canWatch` prop and fold it into the lock)

```tsx
// Add to the prop list in the component signature (after `isAuthenticated`):
  /** The server's access decision for this title; `false` renders the lock even for a signed-in member. */
  canWatch?: boolean;
```

```tsx
// Replace the existing `const locked = ...` line:
  const locked =
    canWatch === undefined
      ? title.accessLevel === "members_only" && !isAuthenticated
      : !canWatch;
```

File: `app/(okhor)/archive/[id]/page.tsx` (resolve the decision and gate the playback source)

```tsx
// Add to the existing imports:
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
```

```tsx
// After the `const [profiles, saved, resume] = await Promise.all([...])` block, add:
  const hasAccess = viewer ? await hasActiveAccess(viewer.user.id) : false;
  const playback = episode ? resolvePlaybackAccess(episode, { hasActiveAccess: hasAccess }) : undefined;
  const canWatch = playback?.allowed ?? false;
```

```tsx
// Replace the `isAuthenticated` prop and the `playback` prop on <WatchTitleScreen>:
        isAuthenticated={Boolean(viewer)}
        canWatch={canWatch}
        playback={
          canWatch
            ? resolvePlaybackSource({
                videoProvider: episode?.videoProvider,
                videoReference: episode?.videoReference,
              })
            : { kind: "unavailable" }
        }
```

### Step 4: Run to verify pass

Command: `npm test -- tests/integration/episode-detail-gating.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/integration/episode-detail-gating.test.ts (4 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(episodes): gate the public detail and archive page by membership access
```

Files staged: `app/viewer-access.ts`, `app/api/episodes/[id]/route.ts`, `app/(okhor)/archive/[id]/page.tsx`, `src/modules/experience/ui/consumer/watch-title-screen.tsx`, `tests/integration/episode-detail-gating.test.ts`

## Task 14: Object store `getObject` / `putObject`

Owner: code-implementer
Estimated: 4 min

### Files

- Create: none
- Modify: `src/modules/media/domain/media-types.ts`, `src/modules/media/infrastructure/memory-object-store.ts`, `src/modules/media/infrastructure/r2-object-store.ts`
- Test: `tests/unit/object-store.test.ts`

### Step 1: Write the failing test

File: `tests/unit/object-store.test.ts`

```typescript
import { createMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";

describe("memory object store", () => {
  it("round-trips bytes and content type", async () => {
    const store = createMemoryObjectStore();
    const bytes = new TextEncoder().encode("#EXTM3U\n");

    await store.putObject("media/ep-1/hls/master.m3u8", bytes, "application/vnd.apple.mpegurl");

    const fetched = await store.getObject("media/ep-1/hls/master.m3u8");

    expect(fetched?.contentType).toBe("application/vnd.apple.mpegurl");
    expect(Array.from(fetched?.bytes ?? [])).toEqual(Array.from(bytes));
  });

  it("reports the byte length through head", async () => {
    const store = createMemoryObjectStore();
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);

    await store.putObject("a.bin", bytes, "application/octet-stream");

    await expect(store.head("a.bin")).resolves.toEqual({ sizeBytes: 5 });
  });

  it("returns undefined for a missing object and after removal", async () => {
    const store = createMemoryObjectStore();

    await expect(store.getObject("missing.bin")).resolves.toBeUndefined();

    await store.putObject("gone.bin", new Uint8Array([9]), "text/plain");
    await store.remove("gone.bin");

    await expect(store.getObject("gone.bin")).resolves.toBeUndefined();
  });
});
```

Why: the HLS broker reads the stored master playlist and the transcode runner writes artifacts back, so the object-storage port must carry bytes, not just metadata — this pins that contract on the memory driver tests rely on.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/object-store.test.ts`

Expected output:
```
TypeError: store.putObject is not a function
 ❯ tests/unit/object-store.test.ts
```

### Step 3: Implement

File: `src/modules/media/domain/media-types.ts` (add the type and the two port methods)

```typescript
// Add near `ObjectMetadata`:
/** The bytes and content type of an object read back from storage. */
export type ObjectBody = {
  bytes: Uint8Array;
  contentType: string;
};
```

```typescript
// Add to the `ObjectStore` type, after `presignGet`:
  /** Reads an object's bytes and content type, or `undefined` when it is absent — the playlist-broker read. */
  getObject(key: string): Promise<ObjectBody | undefined>;
  /** Writes an object's bytes directly (server-side). Used by the transcode pipeline to store artifacts. */
  putObject(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
```

File: `src/modules/media/infrastructure/memory-object-store.ts`

```typescript
import type {
  ObjectBody,
  ObjectMetadata,
  ObjectStore,
  PresignedUploadInput,
  PresignedUrl,
} from "@/src/modules/media/domain/media-types";

/**
 * The memory object store: the dev/test driver for the object-storage port. It keeps byte content
 * for objects written through `putObject` and the byte size of "uploaded" objects, and the
 * `simulateUpload` helper stands in for the browser's direct `PUT` so a test can drive the
 * verify-then-publish flow end to end.
 */
export type MemoryObjectStore = ObjectStore & {
  simulateUpload(key: string, sizeBytes: number): void;
  has(key: string): boolean;
};

type StoredObject = {
  bytes: Uint8Array;
  contentType: string;
  sizeBytes: number;
};

declare global {
  var __okkhorMemoryObjectStore: MemoryObjectStore | undefined;
}

function buildMemoryUrl(key: string): string {
  return `memory://object-store/${key}`;
}

export function createMemoryObjectStore(): MemoryObjectStore {
  const objects = new Map<string, StoredObject>();

  return {
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return { url: buildMemoryUrl(input.key), expiresIn: input.expiresInSeconds };
    },
    async presignGet(key, expiresInSeconds) {
      return { url: buildMemoryUrl(key), expiresIn: expiresInSeconds };
    },
    async getObject(key): Promise<ObjectBody | undefined> {
      const stored = objects.get(key);

      return stored ? { bytes: stored.bytes, contentType: stored.contentType } : undefined;
    },
    async putObject(key, bytes, contentType) {
      objects.set(key, { bytes, contentType, sizeBytes: bytes.byteLength });
    },
    async head(key): Promise<ObjectMetadata | undefined> {
      const stored = objects.get(key);

      return stored ? { sizeBytes: stored.sizeBytes } : undefined;
    },
    async remove(key) {
      objects.delete(key);
    },
    publicUrl() {
      return undefined;
    },
    simulateUpload(key, sizeBytes) {
      objects.set(key, { bytes: new Uint8Array(0), contentType: "application/octet-stream", sizeBytes });
    },
    has(key) {
      return objects.has(key);
    },
  };
}

export function getMemoryObjectStore(): MemoryObjectStore {
  if (!globalThis.__okkhorMemoryObjectStore) {
    globalThis.__okkhorMemoryObjectStore = createMemoryObjectStore();
  }

  return globalThis.__okkhorMemoryObjectStore;
}

export function resetMemoryObjectStoreForTesting() {
  globalThis.__okkhorMemoryObjectStore = createMemoryObjectStore();
}
```

File: `src/modules/media/infrastructure/r2-object-store.ts` (add the two methods to the returned object)

```typescript
// Add after `presignGet` in the returned object:
    async getObject(key) {
      const response = await fetch(presign("GET", key, OPERATION_URL_TTL_SECONDS), { method: "GET" });

      if (response.status === 404) {
        return undefined;
      }

      if (!response.ok) {
        throw new Error(`R2 could not read the object (status ${response.status}).`);
      }

      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get("content-type") ?? "application/octet-stream",
      };
    },
    async putObject(key, bytes, contentType) {
      const response = await fetch(presign("PUT", key, OPERATION_URL_TTL_SECONDS, contentType), {
        method: "PUT",
        headers: { "content-type": contentType },
        body: bytes,
      });

      if (!response.ok) {
        throw new Error(`R2 could not write the object (status ${response.status}).`);
      }
    },
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/object-store.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/object-store.test.ts (3 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): add getObject and putObject to the object-storage port
```

Files staged: `src/modules/media/domain/media-types.ts`, `src/modules/media/infrastructure/memory-object-store.ts`, `src/modules/media/infrastructure/r2-object-store.ts`, `tests/unit/object-store.test.ts`

## Task 15: Signed HLS master-playlist rewriter

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `src/modules/media/application/hls-playlist.ts`
- Modify: none
- Test: `tests/unit/hls-playlist.test.ts`

### Step 1: Write the failing test

File: `tests/unit/hls-playlist.test.ts`

```typescript
import { rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";

const sign = async (key: string) => `https://cdn.test/${key}?sig=abc`;

const MASTER = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
  "240p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "",
].join("\n");

describe("rewriteHlsPlaylist", () => {
  it("signs each variant URI against the base prefix and leaves tags intact", async () => {
    const result = await rewriteHlsPlaylist({ playlist: MASTER, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain("#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240");
    expect(result).toContain("https://cdn.test/media/ep-1/hls/240p/index.m3u8?sig=abc");
    expect(result).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
  });

  it("rewrites URI attributes on an EXT-X-MEDIA line", async () => {
    const playlist = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",URI="audio/index.m3u8"\n';

    const result = await rewriteHlsPlaylist({ playlist, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain('URI="https://cdn.test/media/ep-1/hls/audio/index.m3u8?sig=abc"');
  });

  it("leaves an already-absolute URI untouched", async () => {
    const playlist = "#EXTM3U\nhttps://elsewhere.test/stream.m3u8\n";

    const result = await rewriteHlsPlaylist({ playlist, basePrefix: "media/ep-1/hls", sign });

    expect(result).toContain("https://elsewhere.test/stream.m3u8");
  });
});
```

Why: the playlist broker must hand the player short-lived signed segment URLs without rewriting the HLS structure; this pins the line-by-line rule that comments/tags pass through and every relative URI is signed.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/hls-playlist.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/media/application/hls-playlist (resolved id: @/src/modules/media/application/hls-playlist)
 ❯ tests/unit/hls-playlist.test.ts
```

### Step 3: Implement

File: `src/modules/media/application/hls-playlist.ts`

```typescript
/** The `videoProvider` key an episode carries once its HLS ladder is published (`§4.3`). */
export const HLS_VIDEO_PROVIDER = "hls";

/** Turns a storage key into a short-lived absolute URL. */
export type PlaylistSigner = (key: string) => Promise<string>;

export type RewriteHlsPlaylistInput = {
  playlist: string;
  /** The storage-key prefix the playlist's relative URIs resolve against (the playlist's directory). */
  basePrefix: string;
  sign: PlaylistSigner;
};

const ABSOLUTE_URI = /^[a-z][a-z0-9+.-]*:\/\//i;
const URI_ATTRIBUTE = /URI="([^"]*)"/g;

/** Joins the base prefix with a relative URI, or `undefined` when the URI is already absolute. */
function resolveKey(basePrefix: string, uri: string): string | undefined {
  if (ABSOLUTE_URI.test(uri)) {
    return undefined;
  }

  const prefix = basePrefix.endsWith("/") ? basePrefix.slice(0, -1) : basePrefix;
  const relative = uri.startsWith("/") ? uri.slice(1) : uri;

  return `${prefix}/${relative}`;
}

function isUriLine(line: string): boolean {
  const trimmed = line.trim();

  return trimmed.length > 0 && !trimmed.startsWith("#");
}

/** Signs each `URI="…"` attribute inside a tag line (e.g. `EXT-X-MEDIA` audio renditions). */
async function rewriteUriAttributes(
  line: string,
  basePrefix: string,
  sign: PlaylistSigner,
): Promise<string> {
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  URI_ATTRIBUTE.lastIndex = 0;

  while ((match = URI_ATTRIBUTE.exec(line)) !== null) {
    const key = resolveKey(basePrefix, match[1]);
    const replacement = key ? `URI="${await sign(key)}"` : match[0];

    result += line.slice(lastIndex, match.index) + replacement;
    lastIndex = match.index + match[0].length;
  }

  return result + line.slice(lastIndex);
}

/**
 * Rewrites an HLS master playlist so every relative variant/rendition URI becomes a short-lived
 * signed R2 GET URL. Comments, tags, and already-absolute URIs pass through unchanged; the HLS
 * structure is never altered — only the URIs are brokered (`§4.2`).
 */
export async function rewriteHlsPlaylist({
  playlist,
  basePrefix,
  sign,
}: RewriteHlsPlaylistInput): Promise<string> {
  const lines = playlist.split("\n");
  const rewritten: string[] = [];

  for (const line of lines) {
    if (line.includes('URI="')) {
      rewritten.push(await rewriteUriAttributes(line, basePrefix, sign));
      continue;
    }

    if (!isUriLine(line)) {
      rewritten.push(line);
      continue;
    }

    const key = resolveKey(basePrefix, line.trim());
    rewritten.push(key ? await sign(key) : line);
  }

  return rewritten.join("\n");
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/hls-playlist.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/hls-playlist.test.ts (3 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): add signed HLS master-playlist rewriter
```

Files staged: `src/modules/media/application/hls-playlist.ts`, `tests/unit/hls-playlist.test.ts`

## Task 16: HLS master-playlist delivery route

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `app/api/media/hls/[episodeId]/master.m3u8/route.ts`
- Modify: none
- Test: `tests/integration/hls-playlist-route.test.ts`

### Step 1: Write the failing test

File: `tests/integration/hls-playlist-route.test.ts`

```typescript
import { NextRequest } from "next/server";

import { GET as masterPlaylist } from "@/app/api/media/hls/[episodeId]/master.m3u8/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const MASTER = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240",
  "240p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "",
].join("\n");

function context(episodeId: string) {
  return { params: Promise.resolve({ episodeId }) };
}

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/hls/ep-1/master.m3u8");

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

function hlsEpisode(id: string, accessLevel: "free" | "members_only"): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id,
    researchItemId: "paper-1",
    title: "Adaptive stream",
    narrationLanguage: "en",
    accessLevel,
    videoProvider: "hls",
    videoReference: `media/${id}/hls/master.m3u8`,
    durationSeconds: 420,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function storeMaster(episode: Episode) {
  await getMemoryObjectStore().putObject(
    episode.videoReference as string,
    new TextEncoder().encode(MASTER),
    "application/vnd.apple.mpegurl",
  );
}

describe("HLS master-playlist route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetObjectStoreForTesting();
  });

  it("serves a signed playlist for a free episode to a signed-out visitor", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

    const response = await masterPlaylist(request(), context("ep-1"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
    expect(body).toContain("memory://object-store/media/ep-1/hls/240p/index.m3u8");
  });

  it("refuses a members-only playlist to a non-member with 403", async () => {
    const episode = hlsEpisode("ep-2", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

    const response = await masterPlaylist(request(), context("ep-2"));

    expect(response.status).toBe(403);
  });

  it("serves the playlist to a member with active access", async () => {
    const episode = hlsEpisode("ep-3", "members_only");
    await getEpisodeRepository().saveEpisode(episode);
    await storeMaster(episode);

    const session = await registerUser({
      phoneNumber: "01710000031",
      displayName: "Member",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    });
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const response = await masterPlaylist(request(session.tokens.accessToken), context("ep-3"));

    expect(response.status).toBe(200);
  });

  it("returns 404 for an episode that is not an HLS title", async () => {
    const episode = {
      ...hlsEpisode("ep-4", "free"),
      videoProvider: "url",
      videoReference: "https://cdn.test/x.mp4",
    };
    await getEpisodeRepository().saveEpisode(episode);

    const response = await masterPlaylist(request(), context("ep-4"));

    expect(response.status).toBe(404);
  });
});
```

Why: it proves the protected-delivery design — the playlist is brokered by the app behind the same access check as the detail page, while the segment bytes still resolve to signed CDN URLs.

### Step 2: Run to confirm failure

Command: `npm test -- tests/integration/hls-playlist-route.test.ts`

Expected output:
```
Error: Failed to load url @/app/api/media/hls/[episodeId]/master.m3u8/route (resolved id: @/app/api/media/hls/[episodeId]/master.m3u8/route)
 ❯ tests/integration/hls-playlist-route.test.ts
```

### Step 3: Implement

File: `app/api/media/hls/[episodeId]/master.m3u8/route.ts`

```typescript
import { NextResponse, type NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { HLS_VIDEO_PROVIDER, rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

export const runtime = "nodejs";

/** Long enough to watch one episode; short enough that a copied playlist expires quickly. */
const SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60;

function notFound() {
  return new NextResponse("HLS playlist not found.", { status: 404 });
}

/**
 * The membership-checked playlist broker (`§4.2`): only a published HLS episode is served, only to
 * a viewer the access decision allows, and the stored master playlist is rewritten so its variant
 * URIs become short-lived signed R2 GET URLs. Segment bytes still serve from the CDN edge.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (!episode || episode.videoProvider !== HLS_VIDEO_PROVIDER || !episode.videoReference) {
    return notFound();
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    return new NextResponse("An active membership is required to watch this episode.", { status: 403 });
  }

  const store = getObjectStore();
  const master = await store.getObject(episode.videoReference);

  if (!master) {
    return notFound();
  }

  const basePrefix = episode.videoReference.slice(0, episode.videoReference.lastIndexOf("/"));
  const playlist = await rewriteHlsPlaylist({
    playlist: new TextDecoder().decode(master.bytes),
    basePrefix,
    sign: async (key) => (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url,
  });

  return new NextResponse(playlist, {
    status: 200,
    headers: {
      "content-type": "application/vnd.apple.mpegurl",
      "cache-control": "private, no-store",
    },
  });
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/integration/hls-playlist-route.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/integration/hls-playlist-route.test.ts (4 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): broker signed HLS master playlists behind the access check
```

Files staged: `app/api/media/hls/[episodeId]/master.m3u8/route.ts`, `tests/integration/hls-playlist-route.test.ts`

## Task 17: Transcode job types, migration, and repository

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `migrations/20261202120000_create_media_transcode_jobs.cjs`
- Create: `src/modules/media/domain/transcode-types.ts`
- Create: `src/modules/media/infrastructure/transcode-jobs-repository.ts`
- Create: `src/modules/media/infrastructure/postgres-transcode-jobs-repository.ts`
- Modify: none
- Test: `tests/unit/transcode-jobs-repository.test.ts`

### Step 1: Write the failing test

File: `tests/unit/transcode-jobs-repository.test.ts`

```typescript
import { TRANSCODE_MAX_ATTEMPTS, type TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import {
  getTranscodeJobsRepository,
  resetTranscodeJobsStoreForTesting,
} from "@/src/modules/media/infrastructure/transcode-jobs-repository";

function queuedJob(overrides: Partial<TranscodeJob> = {}): TranscodeJob {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "job-1",
    assetId: "asset-1",
    sourceKey: "media/batch-1/asset-1/source.mp4",
    outputPrefix: "media/batch-1/asset-1/hls",
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("transcode jobs repository (memory)", () => {
  beforeEach(() => {
    resetTranscodeJobsStoreForTesting();
  });

  it("claims the least-attempted oldest queued job and flips it to running", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-early", createdAt: "2026-01-01T00:00:00.000Z" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-late", assetId: "asset-2", createdAt: "2026-01-02T00:00:00.000Z" }),
    );

    const claimed = await repository.claimNextQueued("2026-01-03T00:00:00.000Z");

    expect(claimed?.id).toBe("job-early");
    expect(claimed?.status).toBe("running");
    expect(claimed?.startedAt).toBe("2026-01-03T00:00:00.000Z");
  });

  it("returns undefined when nothing is queued", async () => {
    const repository = getTranscodeJobsRepository();

    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeUndefined();
  });

  it("does not hand the same job to a second worker", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());

    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeDefined();
    expect(await repository.claimNextQueued("2026-01-03T00:00:00.000Z")).toBeUndefined();
  });

  it("reuses a live job for the same asset instead of enqueuing a duplicate", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(queuedJob({ id: "job-2" }));

    const live = await repository.findLiveJobByAssetId("asset-1");

    expect(live?.id).toBe("job-1");
    expect(await repository.getJobById("job-2")).toBeUndefined();
  });

  it("requeues a failed attempt to the back, then marks it failed at the ceiling", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-2", assetId: "asset-2", createdAt: "2026-01-01T00:00:01.000Z" }),
    );

    await repository.claimNextQueued("2026-01-03T00:00:00.000Z");
    await repository.markFailed("job-1", "boom", "2026-01-03T00:00:00.000Z");

    // A retried job sorts behind a fresh one, so the queue is never head-of-line blocked.
    expect((await repository.claimNextQueued("2026-01-03T00:00:00.000Z"))?.id).toBe("job-2");

    for (let attempt = 2; attempt <= TRANSCODE_MAX_ATTEMPTS; attempt += 1) {
      await repository.markFailed("job-1", `boom ${attempt}`, "2026-01-03T00:00:00.000Z");
    }

    expect((await repository.getJobById("job-1"))?.status).toBe("failed");
    expect((await repository.getJobById("job-1"))?.attempts).toBe(TRANSCODE_MAX_ATTEMPTS);
  });
});
```

Why: it proves the queue's two load-bearing properties — a job is claimed by exactly one worker, and a failing job is retried without blocking healthy work — before any runner exists to depend on them.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/transcode-jobs-repository.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/media/infrastructure/transcode-jobs-repository (resolved id: @/src/modules/media/infrastructure/transcode-jobs-repository)
 ❯ tests/unit/transcode-jobs-repository.test.ts
```

### Step 3: Implement

File: `migrations/20261202120000_create_media_transcode_jobs.cjs`

```javascript
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("media_transcode_jobs", {
    id: { type: "text", primaryKey: true },
    asset_id: { type: "text", notNull: true },
    source_key: { type: "text", notNull: true },
    output_prefix: { type: "text", notNull: true },
    status: { type: "text", notNull: true, default: "queued" },
    attempts: { type: "integer", notNull: true, default: 0 },
    error: { type: "text" },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
    started_at: { type: "text" },
    completed_at: { type: "text" },
  });

  // The claim query reads the least-attempted, oldest queued job first.
  pgm.createIndex("media_transcode_jobs", ["attempts", "created_at", "id"], {
    name: "media_transcode_jobs_claim_idx",
  });

  // One live job per asset: a re-triggered upload reuses the existing job, never double-queues.
  pgm.createIndex("media_transcode_jobs", ["asset_id"], {
    name: "media_transcode_jobs_live_asset_uidx",
    unique: true,
    where: "status IN ('queued', 'running')",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("media_transcode_jobs", ["asset_id"], {
    ifExists: true,
    name: "media_transcode_jobs_live_asset_uidx",
  });
  pgm.dropIndex("media_transcode_jobs", ["attempts", "created_at", "id"], {
    ifExists: true,
    name: "media_transcode_jobs_claim_idx",
  });
  pgm.dropTable("media_transcode_jobs", { ifExists: true });
};
```

File: `src/modules/media/domain/transcode-types.ts`

```typescript
/**
 * The self-hosted transcode queue's domain (`§4.3`): one row per video asset awaiting an HLS
 * ladder. A job is `queued` when an upload completes, `running` while exactly one worker holds it,
 * then `succeeded` or `failed`. The repository — not the runner — owns the status machine.
 */
export type TranscodeJobStatus = "queued" | "running" | "succeeded" | "failed";

/** Every job status — the single source for validation and iteration. */
export const TRANSCODE_JOB_STATUSES: readonly TranscodeJobStatus[] = [
  "queued",
  "running",
  "succeeded",
  "failed",
];

/** How many times a job may fail before it is terminal. */
export const TRANSCODE_MAX_ATTEMPTS = 3;

/** A unit of transcode work: one uploaded video asset → one HLS ladder. */
export type TranscodeJob = {
  id: string;
  /** The media asset whose bytes are the mezzanine source. At most one live job per asset. */
  assetId: string;
  /** The object key of the uploaded source video. */
  sourceKey: string;
  /** The key prefix the ladder writes into; the master lands at `${outputPrefix}/master.m3u8`. */
  outputPrefix: string;
  status: TranscodeJobStatus;
  /** Failed attempts so far; only `markFailed` increments it. */
  attempts: number;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
};

/**
 * The transcode-queue port (`ADR-003`, `ADR-008`). Claim atomicity lives in the driver: the memory
 * driver is single-threaded, the postgres driver uses `FOR UPDATE SKIP LOCKED`.
 */
export type TranscodeJobsRepository = {
  /** Adds a queued job unless a live (`queued`/`running`) job already exists for the asset. */
  enqueueJob(job: TranscodeJob): Promise<void>;
  /**
   * Atomically claims the least-attempted, oldest `queued` job, flipping it to `running` and
   * stamping `startedAt`. Returns `undefined` when the queue is empty. Two workers never claim the
   * same job, so the runner is safe to run on every node.
   */
  claimNextQueued(now: string): Promise<TranscodeJob | undefined>;
  /** Marks a running job `succeeded` and records `completedAt`. */
  markSucceeded(jobId: string, now: string): Promise<void>;
  /**
   * Records a failed attempt: increments `attempts` and, while under `TRANSCODE_MAX_ATTEMPTS`,
   * returns the job to `queued`; at the ceiling it becomes `failed` and terminal.
   */
  markFailed(jobId: string, error: string, now: string): Promise<void>;
  getJobById(jobId: string): Promise<TranscodeJob | undefined>;
  /** The live (`queued`/`running`) job for an asset, if any — the enqueue idempotency read. */
  findLiveJobByAssetId(assetId: string): Promise<TranscodeJob | undefined>;
};
```

File: `src/modules/media/infrastructure/transcode-jobs-repository.ts`

```typescript
import { resolveMediaRepositoryDriver } from "@/src/modules/media/domain/media-config";
import {
  TRANSCODE_MAX_ATTEMPTS,
  type TranscodeJob,
  type TranscodeJobsRepository,
} from "@/src/modules/media/domain/transcode-types";

import { getPostgresTranscodeJobsRepository } from "./postgres-transcode-jobs-repository";

declare global {
  var __okkhorTranscodeJobsStore: Map<string, TranscodeJob> | undefined;
  var __okkhorMemoryTranscodeJobsRepository: TranscodeJobsRepository | undefined;
}

/** A `queued` or `running` job is live; `succeeded` and `failed` are terminal. */
function isLive(job: TranscodeJob): boolean {
  return job.status === "queued" || job.status === "running";
}

/** Least-attempted first, then oldest: a retried job yields to fresh work. */
function compareJobs(left: TranscodeJob, right: TranscodeJob): number {
  if (left.attempts !== right.attempts) {
    return left.attempts - right.attempts;
  }

  if (left.createdAt !== right.createdAt) {
    return left.createdAt < right.createdAt ? -1 : 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

function createMemoryTranscodeJobsRepository(): TranscodeJobsRepository {
  return {
    async enqueueJob(job) {
      const store = getTranscodeJobsStore();
      const live = Array.from(store.values()).find(
        (candidate) => candidate.assetId === job.assetId && isLive(candidate),
      );

      if (live) {
        return;
      }

      store.set(job.id, job);
    },
    async claimNextQueued(now) {
      const store = getTranscodeJobsStore();
      const queued = Array.from(store.values())
        .filter((job) => job.status === "queued")
        .sort(compareJobs)[0];

      if (!queued) {
        return undefined;
      }

      const claimed: TranscodeJob = { ...queued, status: "running", startedAt: now, updatedAt: now };
      store.set(claimed.id, claimed);

      return claimed;
    },
    async markSucceeded(jobId, now) {
      const store = getTranscodeJobsStore();
      const job = store.get(jobId);

      if (!job) {
        return;
      }

      store.set(jobId, { ...job, status: "succeeded", error: undefined, completedAt: now, updatedAt: now });
    },
    async markFailed(jobId, error, now) {
      const store = getTranscodeJobsStore();
      const job = store.get(jobId);

      if (!job) {
        return;
      }

      const attempts = job.attempts + 1;
      const terminal = attempts >= TRANSCODE_MAX_ATTEMPTS;

      store.set(jobId, {
        ...job,
        attempts,
        status: terminal ? "failed" : "queued",
        error,
        startedAt: terminal ? job.startedAt : undefined,
        completedAt: terminal ? now : undefined,
        updatedAt: now,
      });
    },
    async getJobById(jobId) {
      return getTranscodeJobsStore().get(jobId);
    },
    async findLiveJobByAssetId(assetId) {
      return Array.from(getTranscodeJobsStore().values()).find(
        (job) => job.assetId === assetId && isLive(job),
      );
    },
  };
}

function getTranscodeJobsStore(): Map<string, TranscodeJob> {
  if (!globalThis.__okkhorTranscodeJobsStore) {
    globalThis.__okkhorTranscodeJobsStore = new Map();
  }

  return globalThis.__okkhorTranscodeJobsStore;
}

export function getMemoryTranscodeJobsRepository(): TranscodeJobsRepository {
  if (!globalThis.__okkhorMemoryTranscodeJobsRepository) {
    globalThis.__okkhorMemoryTranscodeJobsRepository = createMemoryTranscodeJobsRepository();
  }

  return globalThis.__okkhorMemoryTranscodeJobsRepository;
}

/**
 * Resolves the transcode-queue repository, reusing the media driver selector
 * (`MEDIA_STORAGE_DRIVER`): `memory` and `postgres` force a driver; `auto` uses memory in tests,
 * postgres when `DATABASE_URL` is present, and memory otherwise.
 */
export function getTranscodeJobsRepository(): TranscodeJobsRepository {
  const driver = resolveMediaRepositoryDriver();

  if (driver === "memory") {
    return getMemoryTranscodeJobsRepository();
  }

  if (driver === "postgres") {
    return getPostgresTranscodeJobsRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryTranscodeJobsRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresTranscodeJobsRepository();
  }

  throw new Error(
    "Transcode storage misconfiguration: DATABASE_URL is required outside tests unless MEDIA_STORAGE_DRIVER=memory is explicitly set.",
  );
}

export function resetTranscodeJobsStoreForTesting() {
  globalThis.__okkhorTranscodeJobsStore = new Map();
  globalThis.__okkhorMemoryTranscodeJobsRepository = createMemoryTranscodeJobsRepository();
}
```

File: `src/modules/media/infrastructure/postgres-transcode-jobs-repository.ts`

```typescript
import type { Pool } from "pg";

import {
  TRANSCODE_JOB_STATUSES,
  TRANSCODE_MAX_ATTEMPTS,
  type TranscodeJob,
  type TranscodeJobStatus,
  type TranscodeJobsRepository,
} from "@/src/modules/media/domain/transcode-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresTranscodeJobRow = {
  id: string;
  asset_id: string;
  source_key: string;
  output_prefix: string;
  status: string;
  attempts: number;
  error: string | null;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
};

const COLUMNS =
  "id, asset_id, source_key, output_prefix, status, attempts, error, created_at, updated_at, started_at, completed_at";

/** Narrows a stored status string to the union; an unknown value reads back as `queued`. */
function mapStatus(status: string): TranscodeJobStatus {
  return (TRANSCODE_JOB_STATUSES as readonly string[]).includes(status)
    ? (status as TranscodeJobStatus)
    : "queued";
}

function mapRow(row: PostgresTranscodeJobRow): TranscodeJob {
  return {
    id: row.id,
    assetId: row.asset_id,
    sourceKey: row.source_key,
    outputPrefix: row.output_prefix,
    status: mapStatus(row.status),
    attempts: Number(row.attempts),
    error: row.error || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at || undefined,
    completedAt: row.completed_at || undefined,
  };
}

declare global {
  var __okkhorPostgresTranscodeJobsRepository: TranscodeJobsRepository | undefined;
}

function createPostgresTranscodeJobsRepository(pool: Pool): TranscodeJobsRepository {
  return {
    async enqueueJob(job) {
      // The partial unique index on live asset ids makes a re-trigger a no-op.
      await pool.query(
        `
          INSERT INTO media_transcode_jobs (${COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          ON CONFLICT DO NOTHING
        `,
        [
          job.id,
          job.assetId,
          job.sourceKey,
          job.outputPrefix,
          job.status,
          job.attempts,
          job.error ?? null,
          job.createdAt,
          job.updatedAt,
          job.startedAt ?? null,
          job.completedAt ?? null,
        ],
      );
    },
    async claimNextQueued(now) {
      // `FOR UPDATE SKIP LOCKED` + `RETURNING` makes the claim atomic across nodes (`ADR-008`).
      const result = await pool.query<PostgresTranscodeJobRow>(
        `
          UPDATE media_transcode_jobs
          SET status = 'running', started_at = $1, updated_at = $1
          WHERE id = (
            SELECT id FROM media_transcode_jobs
            WHERE status = 'queued'
            ORDER BY attempts ASC, created_at ASC, id ASC
            FOR UPDATE SKIP LOCKED
            LIMIT 1
          )
          RETURNING ${COLUMNS}
        `,
        [now],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
    async markSucceeded(jobId, now) {
      await pool.query(
        `
          UPDATE media_transcode_jobs
          SET status = 'succeeded', error = NULL, completed_at = $2, updated_at = $2
          WHERE id = $1
        `,
        [jobId, now],
      );
    },
    async markFailed(jobId, error, now) {
      await pool.query(
        `
          UPDATE media_transcode_jobs
          SET attempts = attempts + 1,
              status = CASE WHEN attempts + 1 >= $3 THEN 'failed' ELSE 'queued' END,
              error = $2,
              completed_at = CASE WHEN attempts + 1 >= $3 THEN $4 ELSE NULL END,
              updated_at = $4
          WHERE id = $1
        `,
        [jobId, error, TRANSCODE_MAX_ATTEMPTS, now],
      );
    },
    async getJobById(jobId) {
      const result = await pool.query<PostgresTranscodeJobRow>(
        `SELECT ${COLUMNS} FROM media_transcode_jobs WHERE id = $1 LIMIT 1`,
        [jobId],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
    async findLiveJobByAssetId(assetId) {
      const result = await pool.query<PostgresTranscodeJobRow>(
        `
          SELECT ${COLUMNS} FROM media_transcode_jobs
          WHERE asset_id = $1 AND status IN ('queued', 'running')
          ORDER BY created_at ASC, id ASC
          LIMIT 1
        `,
        [assetId],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },
  };
}

export function getPostgresTranscodeJobsRepository(): TranscodeJobsRepository {
  if (!globalThis.__okkhorPostgresTranscodeJobsRepository) {
    globalThis.__okkhorPostgresTranscodeJobsRepository = createPostgresTranscodeJobsRepository(
      getSharedPostgresPool(),
    );
  }

  return globalThis.__okkhorPostgresTranscodeJobsRepository;
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/transcode-jobs-repository.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/transcode-jobs-repository.test.ts (5 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): add the transcode job queue (types, migration, repository)
```

Files staged: `migrations/20261202120000_create_media_transcode_jobs.cjs`, `src/modules/media/domain/transcode-types.ts`, `src/modules/media/infrastructure/transcode-jobs-repository.ts`, `src/modules/media/infrastructure/postgres-transcode-jobs-repository.ts`, `tests/unit/transcode-jobs-repository.test.ts`

## Task 18: ffmpeg ladder-argument builder

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/media/application/ffmpeg-ladder.ts`
- Modify: none
- Test: `tests/unit/ffmpeg-ladder.test.ts`

### Step 1: Write the failing test

File: `tests/unit/ffmpeg-ladder.test.ts`

```typescript
import { HLS_LADDER, buildHlsTranscodeArgs } from "@/src/modules/media/application/ffmpeg-ladder";

describe("ffmpeg HLS ladder builder", () => {
  const args = buildHlsTranscodeArgs({ inputPath: "/tmp/in.mp4", outputDir: "/tmp/out" });

  it("keeps the ladder in ascending resolution", () => {
    const heights = HLS_LADDER.map((rendition) => rendition.height);

    expect(HLS_LADDER.length).toBeGreaterThanOrEqual(3);
    expect(heights).toEqual([...heights].sort((left, right) => left - right));
  });

  it("emits one x264 output per rendition with its bitrate cap", () => {
    HLS_LADDER.forEach((rendition, index) => {
      expect(args).toContain(`-b:v:${index}`);
      expect(args).toContain(`${rendition.videoBitrateKbps}k`);
      expect(args).toContain(`-maxrate:v:${index}`);
    });
  });

  it("writes a single-command VOD master playlist named master.m3u8", () => {
    expect(args).toContain("-master_pl_name");
    expect(args).toContain("master.m3u8");
    expect(args).toContain("vod");
    expect(args[args.indexOf("-hls_time") + 1]).toBe("6");
  });

  it("maps every variant and its audio into the stream map", () => {
    const streamMap = args[args.indexOf("-var_stream_map") + 1];

    expect(streamMap.split(" ")).toHaveLength(HLS_LADDER.length);
    expect(streamMap).toContain("v:0,a:0");
  });

  it("writes segments beneath the output directory", () => {
    expect(args[args.indexOf("-hls_segment_filename") + 1]).toBe("/tmp/out/%v/segment_%03d.ts");
  });
});
```

Why: the ladder is encoded as data, so the argv is a pure function of it — the transcode runner can shell out to a deterministic command that a reviewer can read without running ffmpeg.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/ffmpeg-ladder.test.ts`

Expected output:
```
Error: Failed to load url @/src/modules/media/application/ffmpeg-ladder (resolved id: @/src/modules/media/application/ffmpeg-ladder)
 ❯ tests/unit/ffmpeg-ladder.test.ts
```

### Step 3: Implement

File: `src/modules/media/application/ffmpeg-ladder.ts`

```typescript
/**
 * The HLS ladder (`§4.3`): a small, deterministic set of renditions every self-hosted transcode
 * produces. It is data, not code, so the ladder changes in one place and the ffmpeg argv is a pure
 * function of it (`buildHlsTranscodeArgs`).
 */
export type HlsRendition = {
  name: string;
  width: number;
  height: number;
  videoBitrateKbps: number;
  maxRateKbps: number;
  bufferSizeKbps: number;
  audioBitrateKbps: number;
};

/** Three rungs: a data-saver floor, a mid rung, and a desktop rung. Ascending by resolution. */
export const HLS_LADDER: readonly HlsRendition[] = [
  {
    name: "240p",
    width: 426,
    height: 240,
    videoBitrateKbps: 300,
    maxRateKbps: 330,
    bufferSizeKbps: 600,
    audioBitrateKbps: 64,
  },
  {
    name: "360p",
    width: 640,
    height: 360,
    videoBitrateKbps: 700,
    maxRateKbps: 770,
    bufferSizeKbps: 1400,
    audioBitrateKbps: 96,
  },
  {
    name: "480p",
    width: 854,
    height: 480,
    videoBitrateKbps: 1200,
    maxRateKbps: 1320,
    bufferSizeKbps: 2400,
    audioBitrateKbps: 128,
  },
];

/** 6s segments: short enough to start fast, long enough to keep request counts sane. */
export const HLS_SEGMENT_SECONDS = 6;

export type HlsTranscodeInput = {
  /** The local path of the downloaded mezzanine source. */
  inputPath: string;
  /** The local output directory; ffmpeg writes `<name>/index.m3u8` and segments beneath it. */
  outputDir: string;
};

/**
 * Builds the ffmpeg argv that turns one mezzanine into the full ladder plus a master playlist. A
 * single invocation splits the source, encodes every rendition, and writes `master.m3u8` with
 * `-var_stream_map`, so one process produces a coherent, self-referencing VOD (`§4.3`).
 */
export function buildHlsTranscodeArgs({ inputPath, outputDir }: HlsTranscodeInput): string[] {
  const splitOutputs = HLS_LADDER.map((_, index) => `[v${index}]`).join("");
  const scaleFilters = HLS_LADDER.map(
    (rendition, index) => `[v${index}]scale=w=${rendition.width}:h=${rendition.height}[v${index}out]`,
  ).join(";");
  const filterComplex = `[0:v]split=${HLS_LADDER.length}${splitOutputs};${scaleFilters}`;

  const args: string[] = ["-y", "-i", inputPath, "-filter_complex", filterComplex];

  HLS_LADDER.forEach((rendition, index) => {
    args.push(
      "-map",
      `[v${index}out]`,
      `-c:v:${index}`,
      "libx264",
      `-b:v:${index}`,
      `${rendition.videoBitrateKbps}k`,
      `-maxrate:v:${index}`,
      `${rendition.maxRateKbps}k`,
      `-bufsize:v:${index}`,
      `${rendition.bufferSizeKbps}k`,
    );
  });

  HLS_LADDER.forEach((rendition, index) => {
    args.push("-map", "a:0", `-c:a:${index}`, "aac", `-b:a:${index}`, `${rendition.audioBitrateKbps}k`);
  });

  args.push(
    "-var_stream_map",
    HLS_LADDER.map((_, index) => `v:${index},a:${index}`).join(" "),
    "-master_pl_name",
    "master.m3u8",
    "-f",
    "hls",
    "-hls_time",
    String(HLS_SEGMENT_SECONDS),
    "-hls_playlist_type",
    "vod",
    "-hls_segment_filename",
    `${outputDir}/%v/segment_%03d.ts`,
    `${outputDir}/%v/index.m3u8`,
  );

  return args;
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/ffmpeg-ladder.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/ffmpeg-ladder.test.ts (5 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): build the ffmpeg HLS ladder argv from ladder data
```

Files staged: `src/modules/media/application/ffmpeg-ladder.ts`, `tests/unit/ffmpeg-ladder.test.ts`

## Task 19: Transcode runner job + enqueue on upload complete

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `app/scheduler/transcode-runner.ts`
- Modify: `app/scheduler/scheduled-jobs.ts`, `src/modules/media/application/media-service.ts`
- Test: `tests/unit/transcode-runner.test.ts`

### Step 1: Write the failing test

File: `tests/unit/transcode-runner.test.ts`

```typescript
import { runTranscodeQueue } from "@/app/scheduler/transcode-runner";
import { completeAssetUpload, createBatch } from "@/src/modules/media/application/media-service";
import type { TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import { getMemoryObjectStore } from "@/src/modules/media/infrastructure/memory-object-store";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";
import { resetMediaRepositoryForTesting } from "@/src/modules/media/infrastructure/media-repository";
import {
  getTranscodeJobsRepository,
  resetTranscodeJobsStoreForTesting,
} from "@/src/modules/media/infrastructure/transcode-jobs-repository";

const ADMIN = { id: "admin-1", roles: ["admin"] as const };

function queuedJob(overrides: Partial<TranscodeJob> = {}): TranscodeJob {
  return {
    id: "job-1",
    assetId: "asset-1",
    sourceKey: "media/batch-1/asset-1/source.mp4",
    outputPrefix: "media/batch-1/asset-1/hls",
    status: "queued",
    attempts: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("runTranscodeQueue", () => {
  beforeEach(() => {
    resetObjectStoreForTesting();
    resetMediaRepositoryForTesting();
    resetTranscodeJobsStoreForTesting();
  });

  it("claims a queued job, uploads the outputs, and marks it succeeded", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob());

    const completed = await runTranscodeQueue(new Date("2026-01-01T00:00:00.000Z"), {
      execute: async (job) => [
        {
          key: `${job.outputPrefix}/master.m3u8`,
          bytes: new TextEncoder().encode("#EXTM3U"),
          contentType: "application/vnd.apple.mpegurl",
        },
      ],
    });

    expect(completed).toBe(1);
    expect((await repository.getJobById("job-1"))?.status).toBe("succeeded");
    expect(await getMemoryObjectStore().getObject("media/batch-1/asset-1/hls/master.m3u8")).toBeDefined();
  });

  it("contains a failing job, records the attempt, and keeps draining", async () => {
    const repository = getTranscodeJobsRepository();
    await repository.enqueueJob(queuedJob({ id: "job-1" }));
    await repository.enqueueJob(
      queuedJob({ id: "job-2", assetId: "asset-2", createdAt: "2026-01-01T00:00:01.000Z" }),
    );

    const completed = await runTranscodeQueue(new Date("2026-01-01T00:00:00.000Z"), {
      execute: async (job) => {
        if (job.id === "job-1") {
          throw new Error("ffmpeg exited with code 1");
        }

        return [];
      },
      batchSize: 2,
    });

    expect(completed).toBe(1);
    expect((await repository.getJobById("job-1"))?.attempts).toBe(1);
    expect((await repository.getJobById("job-2"))?.status).toBe("succeeded");
  });

  it("does nothing when the queue is empty", async () => {
    expect(await runTranscodeQueue(new Date(), { execute: async () => [] })).toBe(0);
  });

  it("enqueues a ladder when a video asset finishes uploading", async () => {
    const created = await createBatch(ADMIN, {
      files: [{ filename: "talk.mp4", contentType: "video/mp4", sizeBytes: 1024 }],
    });
    const asset = created.assets[0];
    getMemoryObjectStore().simulateUpload(asset.objectKey, 1024);

    await completeAssetUpload(ADMIN, asset.id);

    const job = await getTranscodeJobsRepository().findLiveJobByAssetId(asset.id);

    expect(job?.status).toBe("queued");
    expect(job?.sourceKey).toBe(asset.objectKey);
    expect(job?.outputPrefix.endsWith("/hls")).toBe(true);
  });
});
```

Why: it proves the runner's three behaviours — claim→execute→upload→mark, per-job failure containment, and the enqueue side-effect — against an injected executor, so no ffmpeg binary is needed in the test.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/transcode-runner.test.ts`

Expected output:
```
Error: Failed to load url @/app/scheduler/transcode-runner (resolved id: @/app/scheduler/transcode-runner)
 ❯ tests/unit/transcode-runner.test.ts
```

### Step 3: Implement

File: `app/scheduler/transcode-runner.ts`

```typescript
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, relative } from "node:path";

import { buildHlsTranscodeArgs } from "@/src/modules/media/application/ffmpeg-ladder";
import type { TranscodeJob } from "@/src/modules/media/domain/transcode-types";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";
import { getTranscodeJobsRepository } from "@/src/modules/media/infrastructure/transcode-jobs-repository";

import type { RecurringJob } from "./recurring-job-runner";

/**
 * The self-hosted transcode runner — the `ADR-008` consumer of the transcode queue (`§4.3`).
 *
 * It owns **cadence only**, like the roundup producer: claim the next job, run it, record the
 * outcome. Claim atomicity lives in the repository (`FOR UPDATE SKIP LOCKED`), so this file is safe
 * to run on **every node**; two nodes never transcode the same asset. Every failure is contained to
 * its own job, so one bad source never stops the queue.
 */

/** How many jobs one tick drains — small, so a tick stays short and the next tick picks up the rest. */
export const TRANSCODE_BATCH_SIZE = 2;

/** 30s: often enough to keep the queue moving, rarely enough to stay idle when it is empty. */
export const TRANSCODE_TICK_MS = 30_000;

/** One produced object the runner writes back to storage. */
export type TranscodeOutput = {
  key: string;
  bytes: Uint8Array;
  contentType: string;
};

/** The seam that turns a claimed job into outputs. The production one shells out to ffmpeg. */
export type TranscodeExecutor = (job: TranscodeJob) => Promise<TranscodeOutput[]>;

export type TranscodeRunnerDeps = {
  execute: TranscodeExecutor;
  /** How many jobs to drain this tick. Defaults to `TRANSCODE_BATCH_SIZE`. */
  batchSize?: number;
};

/**
 * Drains the transcode queue once: claim → execute → upload → mark. Uploading happens only after
 * the executor returns, so a half-written ladder is never published. Returns the number of jobs
 * that succeeded this tick.
 */
export async function runTranscodeQueue(now: Date, deps: TranscodeRunnerDeps): Promise<number> {
  const repository = getTranscodeJobsRepository();
  const store = getObjectStore();
  const timestamp = now.toISOString();
  const attempted = new Set<string>();
  let completed = 0;

  for (let index = 0; index < (deps.batchSize ?? TRANSCODE_BATCH_SIZE); index += 1) {
    const job = await repository.claimNextQueued(timestamp);

    // A requeued (retried) job sorts to the back but, when it is the only one left, would be
    // reclaimed within this tick; `attempted` stops that without losing later jobs.
    if (!job || attempted.has(job.id)) {
      break;
    }

    attempted.add(job.id);

    try {
      const outputs = await deps.execute(job);

      for (const output of outputs) {
        await store.putObject(output.key, output.bytes, output.contentType);
      }

      await repository.markSucceeded(job.id, timestamp);
      completed += 1;
    } catch (error) {
      await repository.markFailed(job.id, error instanceof Error ? error.message : String(error), timestamp);
    }
  }

  return completed;
}

/** Content types for the ladder's outputs; anything else is an opaque binary. */
const CONTENT_TYPES_BY_EXTENSION: Record<string, string> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".m4s": "video/iso.segment",
};

function spawnFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "ignore" });

    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}.`)),
    );
  });
}

/** Recursively lists every file beneath `dir`, as paths relative to `dir`. */
async function walkFiles(dir: string, base = dir): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name);

      return entry.isDirectory() ? walkFiles(path, base) : Promise.resolve([relative(base, path)]);
    }),
  );

  return nested.flat();
}

/**
 * The production executor: pull the mezzanine from object storage, run one ffmpeg ladder pass, and
 * return every playlist and segment as an output. The mezzanine is read through an application-side
 * `getObject`, so source bytes never need a public URL (`ADR-003`).
 */
export async function ffmpegTranscodeExecutor(job: TranscodeJob): Promise<TranscodeOutput[]> {
  const store = getObjectStore();
  const source = await store.getObject(job.sourceKey);

  if (!source) {
    throw new Error(`Transcode source ${job.sourceKey} is missing from storage.`);
  }

  const workDir = await mkdtemp(join(tmpdir(), "okkhor-transcode-"));

  try {
    const inputPath = join(workDir, `source${extname(job.sourceKey) || ".mp4"}`);
    await writeFile(inputPath, source.bytes);

    const outputDir = join(workDir, "hls");
    await mkdir(outputDir, { recursive: true });
    await spawnFfmpeg(buildHlsTranscodeArgs({ inputPath, outputDir }));

    const files = await walkFiles(outputDir);

    return Promise.all(
      files.map(async (file) => ({
        key: `${job.outputPrefix}/${file}`,
        bytes: await readFile(join(outputDir, file)),
        contentType:
          CONTENT_TYPES_BY_EXTENSION[extname(file).toLowerCase()] ?? "application/octet-stream",
      })),
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

/** The scheduled wiring: the queue drain, at its own cadence, with the ffmpeg executor. */
export function createTranscodeRecurringJob(
  execute: TranscodeExecutor = ffmpegTranscodeExecutor,
): RecurringJob {
  return {
    name: "media-transcode",
    intervalMs: TRANSCODE_TICK_MS,
    run: (now) => runTranscodeQueue(now, { execute }),
  };
}
```

File: `app/scheduler/scheduled-jobs.ts` (modify — add the import and the job)

```typescript
import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";

import type { RecurringJob } from "./recurring-job-runner";
import { createTranscodeRecurringJob } from "./transcode-runner";

/**
 * The composition-root schedule the recurring-job runner executes — the wiring that closes
 * `weekly-roundups-slice.md` §14 ("the W2 `ADR-008` scheduler calls the producer's hook").
 *
 * It lists the jobs only; cadence, isolation, and the timer belong to
 * `startRecurringJobs` (`recurring-job-runner.ts`), and the work itself belongs to each producer.
 * The ordering is producer → hook → schedule → runner: this file knows the hook's signature and
 * nothing about how a digest is composed (`weekly-roundups-slice.md` §4.1, §8).
 */

/** One ISO week — the weekly-roundups cadence (`weekly-roundups-slice.md` §4.1, §9.1). */
export const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const scheduledJobs: RecurringJob[] = [
  {
    name: "weekly-roundups",
    intervalMs: ONE_WEEK_MS,
    run: (now) => deliverWeeklyRoundups(now),
  },
  // The self-hosted HLS ladder (`§4.3`): claim one job at a time, on every node.
  createTranscodeRecurringJob(),
];
```

File: `src/modules/media/application/media-service.ts` (modify — add the import, the helper, and the enqueue call)

Add the import beside the other media imports:

```typescript
import { getTranscodeJobsRepository } from "@/src/modules/media/infrastructure/transcode-jobs-repository";
```

Add the helper above `completeAssetUpload`:

```typescript
/** The object key prefix a video asset's ladder is written under. */
function hlsOutputPrefix(objectKey: string): string {
  const slash = objectKey.lastIndexOf("/");
  const directory = slash === -1 ? objectKey : objectKey.slice(0, slash);

  return `${directory}/hls`;
}

/**
 * Enqueues the HLS ladder for a freshly-uploaded video asset (`§4.3`). Idempotent by asset: a
 * re-upload reuses the live job rather than queuing a duplicate (`transcode-types.ts`).
 */
async function enqueueTranscodeJobForAsset(asset: MediaAsset): Promise<void> {
  const repository = getTranscodeJobsRepository();
  const live = await repository.findLiveJobByAssetId(asset.id);

  if (live) {
    return;
  }

  const now = new Date().toISOString();

  await repository.enqueueJob({
    id: randomUUID(),
    assetId: asset.id,
    sourceKey: asset.objectKey,
    outputPrefix: hlsOutputPrefix(asset.objectKey),
    status: "queued",
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  });
}
```

Append the enqueue to `completeAssetUpload`, immediately before its `return uploaded;`:

```typescript
  await getMediaRepository().updateAsset(uploaded);

  // A verified video kicks off its ladder; the runner drains the queue on the next tick.
  if (uploaded.kind === "video") {
    await enqueueTranscodeJobForAsset(uploaded);
  }

  return uploaded;
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/transcode-runner.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/transcode-runner.test.ts (4 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(media): drain the transcode queue and enqueue ladders on upload
```

Files staged: `app/scheduler/transcode-runner.ts`, `app/scheduler/scheduled-jobs.ts`, `src/modules/media/application/media-service.ts`, `tests/unit/transcode-runner.test.ts`

## Task 20: Install ffmpeg in the runtime image

Owner: code-implementer
Estimated: 3 min

### Files

- Create: none
- Modify: `Dockerfile`
- Test: `tests/unit/dockerfile-ffmpeg.test.ts`

### Step 1: Write the failing test

File: `tests/unit/dockerfile-ffmpeg.test.ts`

```typescript
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("runtime image", () => {
  const dockerfile = readFileSync(join(process.cwd(), "Dockerfile"), "utf8");

  it("installs ffmpeg so the transcode runner can shell out to it", () => {
    expect(dockerfile).toMatch(/apk add[^\n]*ffmpeg/);
  });

  it("installs ffmpeg before switching to the unprivileged user", () => {
    expect(dockerfile.indexOf("ffmpeg")).toBeLessThan(dockerfile.indexOf("USER nextjs"));
  });
});
```

Why: the transcode runner shells out to a binary the base image does not ship; this guard fails loudly if a future Dockerfile edit drops the install, long before a production deploy discovers it.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/dockerfile-ffmpeg.test.ts`

Expected output:
```
 FAIL  tests/unit/dockerfile-ffmpeg.test.ts > runtime image > installs ffmpeg so the transcode runner can shell out to it
AssertionError: expected ... to match /apk add[^\n]*ffmpeg/
```

### Step 3: Implement

File: `Dockerfile` (modify — add the install to the runner stage, after the user is created and before `USER nextjs`)

```dockerfile
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# ffmpeg powers the self-hosted HLS transcode runner (`§4.3`); it is the only consumer.
RUN apk add --no-cache ffmpeg

# Copy full production node_modules first so release hooks (node-pg-migrate + glob/jiti/yargs)
# resolve cleanly inside the container, then overlay Next.js standalone output.
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/dockerfile-ffmpeg.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/dockerfile-ffmpeg.test.ts (2 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
build: install ffmpeg in the runtime image for the transcode runner
```

Files staged: `Dockerfile`, `tests/unit/dockerfile-ffmpeg.test.ts`

## Task 21: Analytics module (types, schemas, store, repo, service, http)

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `migrations/20261202130000_create_analytics_events.cjs`, `src/modules/analytics/domain/analytics-types.ts`, `src/modules/analytics/domain/analytics-errors.ts`, `src/modules/analytics/domain/analytics-schemas.ts`, `src/modules/analytics/infrastructure/analytics-store.ts`, `src/modules/analytics/infrastructure/analytics-repository.ts`, `src/modules/analytics/infrastructure/postgres-analytics-repository.ts`, `src/modules/analytics/api/analytics-http.ts`, `src/modules/analytics/application/analytics-service.ts`
- Modify: none
- Test: `tests/unit/analytics-service.test.ts`

### Step 1: Write the failing test

File: `tests/unit/analytics-service.test.ts`

```typescript
import {
  countDistinctSessions,
  countEventsByName,
  recordEvent,
} from "@/src/modules/analytics/application/analytics-service";
import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

describe("analytics service", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
  });

  it("records an event with a generated id, empty properties, and a timestamp", async () => {
    const event = await recordEvent({ name: "playback_start", sessionId: "sess-1", episodeId: "ep-1" });

    expect(event.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(event.name).toBe("playback_start");
    expect(event.userId).toBeNull();
    expect(event.episodeId).toBe("ep-1");
    expect(event.properties).toEqual({});
    expect(Number.isNaN(Date.parse(event.occurredAt))).toBe(false);
  });

  it("attributes the event to the actor id when one is passed", async () => {
    const event = await recordEvent({ name: "checkout_success", sessionId: "sess-1" }, "member-1");

    expect(event.userId).toBe("member-1");
  });

  it("counts events by name, ordered by count descending then name", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1" });
    await recordEvent({ name: "playback_start", sessionId: "s2" });
    await recordEvent({ name: "rebuffer", sessionId: "s1" });

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([
      { name: "playback_start", count: 2 },
      { name: "rebuffer", count: 1 },
    ]);
  });

  it("counts distinct sessions, collapsing repeated events from one viewer", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1" });
    await recordEvent({ name: "rebuffer", sessionId: "s1" });
    await recordEvent({ name: "playback_start", sessionId: "s2" });

    await expect(countDistinctSessions(FULL_WINDOW)).resolves.toBe(2);
  });

  it("excludes events outside the window", async () => {
    await recordEvent({ name: "playback_start", sessionId: "s1", occurredAt: "2020-01-01T00:00:00.000Z" });
    await recordEvent({ name: "playback_start", sessionId: "s2", occurredAt: "2026-06-01T00:00:00.000Z" });

    await expect(
      countEventsByName({ since: "2025-01-01T00:00:00.000Z", until: "2027-01-01T00:00:00.000Z" }),
    ).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });

  it("rejects an event name outside the launch taxonomy", async () => {
    await expect(recordEvent({ name: "made_up" as never, sessionId: "s1" })).rejects.toMatchObject({
      code: "ANALYTICS_VALIDATION_FAILED",
    });
  });

  it("covers the full nine-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(9);
  });
});
```

Why: measurement is the evidence base for the launch KPIs (`§4.8`); this pins the append-only contract, the window semantics, and the spoof-proof attribution (client never supplies `userId`) before any route or dashboard depends on them.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/analytics-service.test.ts`

Expected output:
```
 FAIL  tests/unit/analytics-service.test.ts
Error: Cannot find module '@/src/modules/analytics/application/analytics-service'
```

### Step 3: Implement

File: `migrations/20261202130000_create_analytics_events.cjs` (create)

```javascript
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("analytics_events", {
    id: { type: "text", primaryKey: true },
    name: { type: "text", notNull: true },
    user_id: { type: "text" },
    episode_id: { type: "text" },
    session_id: { type: "text", notNull: true },
    properties: { type: "jsonb", notNull: true, default: "{}" },
    occurred_at: { type: "text", notNull: true },
  });

  // The dashboard's per-name rollup reads by name within a window.
  pgm.createIndex("analytics_events", ["name", "occurred_at"], {
    name: "analytics_events_name_occurred_at_idx",
  });

  // Per-episode funnels read by episode within a window.
  pgm.createIndex("analytics_events", ["episode_id", "occurred_at"], {
    name: "analytics_events_episode_id_occurred_at_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropIndex("analytics_events", ["episode_id", "occurred_at"], {
    ifExists: true,
    name: "analytics_events_episode_id_occurred_at_idx",
  });
  pgm.dropIndex("analytics_events", ["name", "occurred_at"], {
    ifExists: true,
    name: "analytics_events_name_occurred_at_idx",
  });

  pgm.dropTable("analytics_events", { ifExists: true });
};
```

File: `src/modules/analytics/domain/analytics-types.ts` (create)

```typescript
/**
 * The launch analytics taxonomy (`§4.8`). Every emitted event name must be one of these; the tuple
 * is the single source for schema validation, the record route, and the dashboard rollups.
 */
export const ANALYTICS_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
  "resume_success",
  "returning_watcher",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

/**
 * A single measurement event. `sessionId` groups a viewer's events across a playthrough; `userId`
 * and `episodeId` are present only when the event is attributable to a signed-in member or a
 * specific episode.
 */
export type AnalyticsEvent = {
  id: string;
  name: AnalyticsEventName;
  userId: string | null;
  episodeId: string | null;
  sessionId: string;
  /** Free-form, already-validated event payload; kept opaque to the module. */
  properties: Record<string, unknown>;
  /** ISO-8601 instant the event occurred. */
  occurredAt: string;
};

/** The input to `recordEvent`; the id, `userId`, and `occurredAt` are filled in by the service. */
export type RecordEventInput = {
  name: AnalyticsEventName;
  sessionId: string;
  userId?: string | null;
  episodeId?: string | null;
  properties?: Record<string, unknown>;
  occurredAt?: string;
};

/** A half-open reporting window `[since, until)`, both ISO-8601 instants. */
export type AnalyticsWindow = {
  since: string;
  until: string;
};

/** A per-name tally inside a window. */
export type AnalyticsEventCount = {
  name: AnalyticsEventName;
  count: number;
};

/** The persistence port for measurement events, implemented by the memory and postgres drivers. */
export type AnalyticsRepository = {
  /** Appends an event. Measurement is append-only; nothing is ever updated or deleted. */
  recordEvent(event: AnalyticsEvent): Promise<AnalyticsEvent>;
  /** Per-name tallies within the window, ordered `count` descending then `name` ascending. */
  countEventsByName(window: AnalyticsWindow): Promise<AnalyticsEventCount[]>;
  /** The number of distinct `sessionId`s with at least one event inside the window. */
  countDistinctSessions(window: AnalyticsWindow): Promise<number>;
};

export type AnalyticsStore = {
  events: Map<string, AnalyticsEvent>;
};
```

File: `src/modules/analytics/domain/analytics-errors.ts` (create)

```typescript
export type AnalyticsErrorCode = "ANALYTICS_VALIDATION_FAILED";

export class AnalyticsError extends Error {
  constructor(
    message: string,
    public readonly code: AnalyticsErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AnalyticsError";
  }
}
```

File: `src/modules/analytics/domain/analytics-schemas.ts` (create)

```typescript
import { z } from "zod";

import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";

/**
 * The event payload a browser or server emits. `userId` is deliberately absent — the route resolves
 * it from the session so a viewer cannot attribute events to another member.
 */
export const recordEventSchema = z.object({
  name: z.enum(ANALYTICS_EVENT_NAMES, {
    message: "An event name must be one of the launch taxonomy.",
  }),
  sessionId: z
    .string()
    .trim()
    .min(1, "A session id is required.")
    .max(200, "The session id is too long."),
  episodeId: z
    .string()
    .trim()
    .min(1, "The episode id is empty.")
    .max(200, "The episode id is too long.")
    .optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  occurredAt: z.string().trim().min(1, "The timestamp is empty.").optional(),
});

export type RecordEventPayload = z.infer<typeof recordEventSchema>;
```

File: `src/modules/analytics/infrastructure/analytics-store.ts` (create)

```typescript
import type {
  AnalyticsEvent,
  AnalyticsEventCount,
  AnalyticsEventName,
  AnalyticsRepository,
  AnalyticsStore,
  AnalyticsWindow,
} from "@/src/modules/analytics/domain/analytics-types";

declare global {
  var __okkhorAnalyticsStore: AnalyticsStore | undefined;
  var __okkhorMemoryAnalyticsRepository: AnalyticsRepository | undefined;
}

function createStore(): AnalyticsStore {
  return { events: new Map() };
}

function isWithinWindow(event: AnalyticsEvent, window: AnalyticsWindow): boolean {
  return event.occurredAt >= window.since && event.occurredAt < window.until;
}

/** Orders tallies by `count` descending, then `name` ascending — a stable dashboard order. */
function compareTallies(left: AnalyticsEventCount, right: AnalyticsEventCount): number {
  if (left.count !== right.count) {
    return right.count - left.count;
  }

  if (left.name === right.name) {
    return 0;
  }

  return left.name < right.name ? -1 : 1;
}

function createMemoryAnalyticsRepository(): AnalyticsRepository {
  return {
    async recordEvent(event) {
      getAnalyticsStore().events.set(event.id, event);
      return event;
    },
    async countEventsByName(window) {
      const tallies = new Map<string, number>();

      for (const event of getAnalyticsStore().events.values()) {
        if (isWithinWindow(event, window)) {
          tallies.set(event.name, (tallies.get(event.name) ?? 0) + 1);
        }
      }

      return Array.from(tallies.entries())
        .map(([name, count]) => ({ name: name as AnalyticsEventName, count }))
        .sort(compareTallies);
    },
    async countDistinctSessions(window) {
      const sessions = new Set<string>();

      for (const event of getAnalyticsStore().events.values()) {
        if (isWithinWindow(event, window)) {
          sessions.add(event.sessionId);
        }
      }

      return sessions.size;
    },
  };
}

export function getAnalyticsStore(): AnalyticsStore {
  if (!globalThis.__okkhorAnalyticsStore) {
    globalThis.__okkhorAnalyticsStore = createStore();
  }

  return globalThis.__okkhorAnalyticsStore;
}

export function getMemoryAnalyticsRepository(): AnalyticsRepository {
  if (!globalThis.__okkhorMemoryAnalyticsRepository) {
    globalThis.__okkhorMemoryAnalyticsRepository = createMemoryAnalyticsRepository();
  }

  return globalThis.__okkhorMemoryAnalyticsRepository;
}

export function resetAnalyticsStoreForTesting() {
  globalThis.__okkhorAnalyticsStore = createStore();
  globalThis.__okkhorMemoryAnalyticsRepository = createMemoryAnalyticsRepository();
}
```

File: `src/modules/analytics/infrastructure/analytics-repository.ts` (create)

```typescript
import type { AnalyticsRepository } from "@/src/modules/analytics/domain/analytics-types";
import { getMemoryAnalyticsRepository } from "@/src/modules/analytics/infrastructure/analytics-store";
import { getPostgresAnalyticsRepository } from "@/src/modules/analytics/infrastructure/postgres-analytics-repository";

type AnalyticsStorageDriver = "auto" | "memory" | "postgres";

function getAnalyticsStorageDriver(): AnalyticsStorageDriver {
  const driver = process.env.ANALYTICS_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getAnalyticsRepository(): AnalyticsRepository {
  const driver = getAnalyticsStorageDriver();

  if (driver === "memory") {
    return getMemoryAnalyticsRepository();
  }

  if (driver === "postgres") {
    return getPostgresAnalyticsRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryAnalyticsRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresAnalyticsRepository();
  }

  throw new Error(
    "Analytics storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set ANALYTICS_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
```

File: `src/modules/analytics/infrastructure/postgres-analytics-repository.ts` (create)

```typescript
import type { Pool } from "pg";

import type {
  AnalyticsEvent,
  AnalyticsEventName,
  AnalyticsRepository,
} from "@/src/modules/analytics/domain/analytics-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresAnalyticsEventRow = {
  id: string;
  name: string;
  user_id: string | null;
  episode_id: string | null;
  session_id: string;
  properties: Record<string, unknown> | null;
  occurred_at: string;
};

declare global {
  var __okkhorPostgresAnalyticsRepository: AnalyticsRepository | undefined;
}

function mapEventRow(row: PostgresAnalyticsEventRow): AnalyticsEvent {
  return {
    id: row.id,
    name: row.name as AnalyticsEventName,
    userId: row.user_id,
    episodeId: row.episode_id,
    sessionId: row.session_id,
    properties: row.properties ?? {},
    occurredAt: row.occurred_at,
  };
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresAnalyticsRepository(pool: Pool): AnalyticsRepository {
  return {
    async recordEvent(event) {
      await pool.query(
        `
          INSERT INTO analytics_events (id, name, user_id, episode_id, session_id, properties, occurred_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          event.id,
          event.name,
          event.userId,
          event.episodeId,
          event.sessionId,
          JSON.stringify(event.properties),
          event.occurredAt,
        ],
      );

      return event;
    },
    async countEventsByName({ since, until }) {
      const result = await pool.query<{ name: string; count: string }>(
        `
          SELECT name, COUNT(*)::text AS count
          FROM analytics_events
          WHERE occurred_at >= $1 AND occurred_at < $2
          GROUP BY name
          ORDER BY COUNT(*) DESC, name ASC
        `,
        [since, until],
      );

      return result.rows.map((row) => ({ name: row.name as AnalyticsEventName, count: Number(row.count) }));
    },
    async countDistinctSessions({ since, until }) {
      const result = await pool.query<{ count: string }>(
        `
          SELECT COUNT(DISTINCT session_id)::text AS count
          FROM analytics_events
          WHERE occurred_at >= $1 AND occurred_at < $2
        `,
        [since, until],
      );

      return Number(result.rows[0]?.count ?? 0);
    },
  };
}

export function getPostgresAnalyticsRepository(): AnalyticsRepository {
  if (!globalThis.__okkhorPostgresAnalyticsRepository) {
    globalThis.__okkhorPostgresAnalyticsRepository = createPostgresAnalyticsRepository(getPool());
  }

  return globalThis.__okkhorPostgresAnalyticsRepository;
}
```

File: `src/modules/analytics/api/analytics-http.ts` (create)

```typescript
import { NextResponse } from "next/server";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";

export function analyticsJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function analyticsErrorResponse(error: unknown) {
  if (error instanceof AnalyticsError) {
    return analyticsJson(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.status },
    );
  }

  return analyticsJson(
    {
      error: {
        code: "ANALYTICS_UNKNOWN",
        message: "Unexpected analytics service failure.",
      },
    },
    { status: 500 },
  );
}
```

File: `src/modules/analytics/application/analytics-service.ts` (create)

```typescript
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";

import { AnalyticsError } from "@/src/modules/analytics/domain/analytics-errors";
import { recordEventSchema } from "@/src/modules/analytics/domain/analytics-schemas";
import type {
  AnalyticsEvent,
  AnalyticsEventCount,
  AnalyticsWindow,
  RecordEventInput,
} from "@/src/modules/analytics/domain/analytics-types";
import { getAnalyticsRepository } from "@/src/modules/analytics/infrastructure/analytics-repository";

function parseAnalyticsSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Analytics request failed validation.";
      throw new AnalyticsError(detail, "ANALYTICS_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

export function parseRecordEventInput(input: unknown) {
  return parseAnalyticsSchema(recordEventSchema, input);
}

/**
 * Records a measurement event. The client payload never carries `userId`; the caller passes the
 * resolved member id (or `null`) separately so event attribution cannot be spoofed.
 */
export async function recordEvent(
  input: RecordEventInput,
  actorId: string | null = null,
): Promise<AnalyticsEvent> {
  const parsed = parseRecordEventInput(input);
  const event: AnalyticsEvent = {
    id: randomUUID(),
    name: parsed.name,
    userId: actorId,
    episodeId: parsed.episodeId ?? null,
    sessionId: parsed.sessionId,
    properties: parsed.properties ?? {},
    occurredAt: parsed.occurredAt ?? new Date().toISOString(),
  };

  return getAnalyticsRepository().recordEvent(event);
}

/** Per-name tallies for the window — the dashboard's event rollup. */
export async function countEventsByName(window: AnalyticsWindow): Promise<AnalyticsEventCount[]> {
  return getAnalyticsRepository().countEventsByName(window);
}

/** The number of distinct viewing sessions inside the window. */
export async function countDistinctSessions(window: AnalyticsWindow): Promise<number> {
  return getAnalyticsRepository().countDistinctSessions(window);
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/analytics-service.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/analytics-service.test.ts (7 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(analytics): add the measurement module, taxonomy, and storage drivers
```

Files staged: `migrations/20261202130000_create_analytics_events.cjs`, `src/modules/analytics/domain/analytics-types.ts`, `src/modules/analytics/domain/analytics-errors.ts`, `src/modules/analytics/domain/analytics-schemas.ts`, `src/modules/analytics/infrastructure/analytics-store.ts`, `src/modules/analytics/infrastructure/analytics-repository.ts`, `src/modules/analytics/infrastructure/postgres-analytics-repository.ts`, `src/modules/analytics/api/analytics-http.ts`, `src/modules/analytics/application/analytics-service.ts`, `tests/unit/analytics-service.test.ts`

## Task 22: Analytics event route and emission wiring

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `app/api/analytics/events/route.ts`, `app/api/analytics/analytics-actor.ts`
- Modify: `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`
- Test: `tests/integration/analytics-events-route.test.ts`

### Step 1: Write the failing test

File: `tests/integration/analytics-events-route.test.ts`

```typescript
import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { vi } from "vitest";

import { POST as eventsRoute } from "@/app/api/analytics/events/route";
import { POST as checkoutRoute } from "@/app/api/payments/checkout/route";
import { POST as webhookRoute } from "@/app/api/payments/webhooks/[provider]/route";
import { countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { getAnalyticsStore, resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const EVENTS = "http://localhost/api/analytics/events";
const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

function eventRequest(body: unknown, token?: string) {
  const request = new NextRequest(EVENTS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learnerToken() {
  return (
    await registerUser({
      phoneNumber: "01710000020",
      displayName: "Viewer",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: ["learner"],
    })
  ).tokens.accessToken;
}

describe("analytics events route", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    delete process.env.MEMBERSHIP_PAYMENT_PROVIDER;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    vi.restoreAllMocks();
  });

  it("records an anonymous player event with 202", async () => {
    const response = await eventsRoute(
      eventRequest({ name: "playback_start", sessionId: "sess-1", episodeId: "ep-1" }),
    );
    const payload = (await response.json()) as { event: { id: string } };

    expect(response.status).toBe(202);
    expect(payload.event.id).toMatch(/^[0-9a-f-]{36}$/);
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });

  it("attributes the event to the signed-in member and never trusts a body userId", async () => {
    const token = await learnerToken();
    await eventsRoute(
      eventRequest({ name: "resume_success", sessionId: "sess-1", userId: "attacker" }, token),
    );

    const stored = Array.from(getAnalyticsStore().events.values());
    expect(stored).toHaveLength(1);
    expect(stored[0]?.name).toBe("resume_success");
    expect(stored[0]?.userId).toEqual(expect.any(String));
    expect(stored[0]?.userId).not.toBe("attacker");
  });

  it("rejects an event name outside the taxonomy with 400", async () => {
    const response = await eventsRoute(eventRequest({ name: "not_a_real_event", sessionId: "sess-1" }));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("ANALYTICS_VALIDATION_FAILED");
  });

  it("emits checkout_start when a checkout begins", async () => {
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "cs_1", url: "https://checkout.stripe.com/cs_1" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const token = await learnerToken();
    const request = new NextRequest("http://localhost/api/payments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planCode: "monthly" }),
    });
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);

    await checkoutRoute(request);

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "checkout_start", count: 1 }]);
  });

  it("emits checkout_success when a webhook activates a membership", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_1";
    await getMembershipRepository().createPayment({
      id: "pay-9",
      userId: "user-9",
      provider: "stripe",
      providerReference: "ref-9",
      planCode: "monthly",
      amountMinor: 29900,
      currency: "BDT",
      accessDays: 30,
      status: "pending",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: { object: { metadata: { providerReference: "ref-9" }, amount_total: 29900, currency: "bdt" } },
    });
    const timestamp = "1700000000";
    const signature = createHmac("sha256", "whsec_test_1").update(`${timestamp}.${body}`).digest("hex");
    const request = new NextRequest("http://localhost/api/payments/webhooks/stripe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
      body,
    });

    await webhookRoute(request, { params: Promise.resolve({ provider: "stripe" }) });

    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "checkout_success", count: 1 }]);
  });
});
```

Why: `checkout_start` and `checkout_success` are the two server-authoritative commerce events (`§4.8`) — a browser can close before the gateway redirect, so the server must be the emitter. The route is public by design (a signed-out viewer still generates player events) yet resolves attribution from the cookie only, never the body.

### Step 2: Run to confirm failure

Command: `npm test -- tests/integration/analytics-events-route.test.ts`

Expected output:
```
 FAIL  tests/integration/analytics-events-route.test.ts
Error: Failed to load url @/app/api/analytics/events/route
```

### Step 3: Implement

File: `app/api/analytics/analytics-actor.ts` (create)

```typescript
import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

/**
 * Resolves the acting member from the access-token cookie, or `null` when the request is anonymous.
 * Analytics emission is public, so a missing or invalid token degrades to anonymous rather than 401.
 */
export async function resolveOptionalAnalyticsActor(request: NextRequest): Promise<{ id: string } | null> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return null;
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);
    return { id: session.user.id };
  } catch {
    return null;
  }
}
```

File: `app/api/analytics/events/route.ts` (create)

```typescript
import type { NextRequest } from "next/server";

import { analyticsErrorResponse, analyticsJson } from "@/src/modules/analytics/api/analytics-http";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";

import { resolveOptionalAnalyticsActor } from "../analytics-actor";

export const runtime = "nodejs";

/**
 * Records a measurement event. Public by design: player events must land even when the viewer is
 * signed out. The acting member is resolved from the cookie — never from the body — so attribution
 * cannot be spoofed.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOptionalAnalyticsActor(request);
    const body = await request.json();
    const event = await recordEvent(body, actor?.id ?? null);

    return analyticsJson({ event: { id: event.id } }, { status: 202 });
  } catch (error) {
    return analyticsErrorResponse(error);
  }
}
```

File: `app/api/payments/checkout/route.ts` (modify — add the analytics import and the `checkout_start` emission after `startCheckout`)

Add to the import block:

```typescript
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
```

Replace the success path of `POST` with:

```typescript
    const session = await startCheckout(actor, body, {
      provider,
      urls: {
        successUrl: `${billingUrl}?status=success`,
        failUrl: `${billingUrl}?status=failed`,
        cancelUrl: `${billingUrl}?status=cancelled`,
        ipnUrl: `${origin}/api/payments/webhooks/${providerName}`,
      },
      customer: { name: actor.displayName, phone: actor.phoneNumber },
    });

    // `checkout_start` is server-authoritative: the browser may close before the gateway redirect,
    // and a server-emitted event always uses a stable per-member session id.
    await recordEvent(
      { name: "checkout_start", sessionId: `server:${actor.id}`, properties: { planCode: body.planCode } },
      actor.id,
    );

    return membershipJson({ checkout: session }, { status: 201 });
```

File: `app/api/payments/webhooks/[provider]/route.ts` (modify — add the analytics + membership-repository imports and the `checkout_success` emission after activation)

Add to the import block:

```typescript
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
```

Replace the body of `POST` after `const event = ...` with:

```typescript
    const provider = getPaymentProvider(providerName);
    const event = await provider.parseWebhook({ rawBody, headers });
    const outcome = await activateFromProviderEvent(providerName, event);

    // `checkout_success` is emitted only on a fresh activation, so a provider retry cannot inflate it.
    if (outcome.status === "activated") {
      const payment = await getMembershipRepository().getPaymentByReference(
        providerName,
        event.providerReference,
      );

      if (payment) {
        await recordEvent(
          { name: "checkout_success", sessionId: `server:${payment.userId}`, properties: { planCode: payment.planCode } },
          payment.userId,
        );
      }
    }

    return membershipJson({ outcome: outcome.status });
```

### Step 4: Run to verify pass

Command: `npm test -- tests/integration/analytics-events-route.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/integration/analytics-events-route.test.ts (5 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(analytics): add the public event route and commerce emission wiring
```

Files staged: `app/api/analytics/events/route.ts`, `app/api/analytics/analytics-actor.ts`, `app/api/payments/checkout/route.ts`, `app/api/payments/webhooks/[provider]/route.ts`, `tests/integration/analytics-events-route.test.ts`

## Task 23: Analytics dashboard reads real events

Owner: code-implementer
Estimated: 4 min

### Files

- Create: `src/modules/analytics/application/analytics-dashboard.ts`
- Modify: `app/(okhor)/admin-console/analytics/page.tsx`, `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`
- Test: `tests/unit/analytics-dashboard.test.ts`

### Step 1: Write the failing test

File: `tests/unit/analytics-dashboard.test.ts`

```typescript
import { buildActivationMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

describe("activation metrics", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
  });

  it("builds the funnel in fixed step order, zero-filling steps with no events", async () => {
    await recordEvent({ name: "checkout_start", sessionId: "s1" });
    await recordEvent({ name: "checkout_start", sessionId: "s2" });
    await recordEvent({ name: "checkout_success", sessionId: "s2" });

    const metrics = await buildActivationMetrics(WINDOW);

    expect(metrics.funnel).toEqual([
      { step: "sample_start", count: 0 },
      { step: "checkout_start", count: 2 },
      { step: "checkout_success", count: 1 },
      { step: "first_paid_playback", count: 0 },
    ]);
    expect(metrics.sessions).toBe(2);
    expect(metrics.events).toEqual([
      { label: "checkout_start", count: 2 },
      { label: "checkout_success", count: 1 },
    ]);
  });
});
```

Why: the dashboard must show real conversions, not editorial counts; pinning the funnel shape (fixed step order, zero-fill) keeps the commerce funnel stable as new event names are added to the taxonomy.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/analytics-dashboard.test.ts`

Expected output:
```
 FAIL  tests/unit/analytics-dashboard.test.ts
Error: Cannot find module '@/src/modules/analytics/application/analytics-dashboard'
```

### Step 3: Implement

File: `src/modules/analytics/application/analytics-dashboard.ts` (create)

```typescript
import { countDistinctSessions, countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import type { AnalyticsEventName, AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";

/** The commerce funnel, in delivery order. Steps with no events report `0`. */
export const ACTIVATION_FUNNEL_STEPS = [
  "sample_start",
  "checkout_start",
  "checkout_success",
  "first_paid_playback",
] as const satisfies readonly AnalyticsEventName[];

export type ActivationFunnelRow = { step: AnalyticsEventName; count: number };

export type ActivationMetrics = {
  /** Every event with a non-zero tally in the window, `count` descending. */
  events: { label: AnalyticsEventName; count: number }[];
  /** The fixed commerce funnel, zero-filled. */
  funnel: ActivationFunnelRow[];
  /** Distinct viewing sessions in the window. */
  sessions: number;
};

/** Rolls the raw event log into the shapes the admin dashboard renders. */
export async function buildActivationMetrics(window: AnalyticsWindow): Promise<ActivationMetrics> {
  const [counts, sessions] = await Promise.all([
    countEventsByName(window),
    countDistinctSessions(window),
  ]);
  const byName = new Map(counts.map((entry) => [entry.name, entry.count]));

  return {
    events: counts.map((entry) => ({ label: entry.name, count: entry.count })),
    funnel: ACTIVATION_FUNNEL_STEPS.map((step) => ({ step, count: byName.get(step) ?? 0 })),
    sessions,
  };
}
```

File: `app/(okhor)/admin-console/analytics/page.tsx` (modify — read real events for a rolling 30-day window and pass them to the screen)

```typescript
import { buildActivationMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import { listDistinctCategories } from "@/src/modules/community/application/community-service";
import { listItemsForReview } from "@/src/modules/content/application/content-service";
import { AdminAnalyticsConsoleScreen } from "@/src/modules/experience/ui/admin-console";
import { listApplicationsForReview } from "@/src/modules/verification/application/verification-service";

import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

const ROLLING_WINDOW_DAYS = 30;
const MS_PER_DAY = 86_400_000;

export default async function AdminConsoleAnalyticsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer || !viewer.user.roles.includes("admin")) {
    return null;
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles };
  const until = new Date();
  const since = new Date(until.getTime() - ROLLING_WINDOW_DAYS * MS_PER_DAY);
  const window = { since: since.toISOString(), until: until.toISOString() };
  const [items, categories, applications, metrics] = await Promise.all([
    listItemsForReview(actor),
    listDistinctCategories(),
    listApplicationsForReview(actor),
    buildActivationMetrics(window),
  ]);

  const statusMap = new Map<string, number>();
  const tagMap = new Map<string, number>();

  for (const item of items) {
    statusMap.set(item.status, (statusMap.get(item.status) ?? 0) + 1);
    for (const tag of item.tags) {
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }
  }

  const verMap = new Map<string, number>();
  for (const app of applications) {
    verMap.set(app.status, (verMap.get(app.status) ?? 0) + 1);
  }

  return (
    <AdminAnalyticsConsoleScreen
      activationFunnel={metrics.funnel}
      eventCounts={metrics.events}
      sessionCount={metrics.sessions}
      communityCategories={categories.map((c) => ({ category: c.category, count: c.count }))}
      contentByStatus={Array.from(statusMap.entries()).map(([label, count]) => ({ label, count }))}
      topTags={Array.from(tagMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([tag, count]) => ({ tag, count }))}
      verificationByStatus={Array.from(verMap.entries()).map(([label, count]) => ({ label, count }))}
    />
  );
}
```

File: `src/modules/experience/ui/admin-console/admin-ops-screens.tsx` (modify — accept and render the new props)

Widen the destructured props and their type:

```tsx
export function AdminAnalyticsConsoleScreen({
  contentByStatus,
  topTags,
  communityCategories,
  verificationByStatus,
  activationFunnel,
  eventCounts,
  sessionCount,
}: {
  contentByStatus: { label: string; count: number }[];
  topTags: { tag: string; count: number }[];
  communityCategories: { category: string; count: number }[];
  verificationByStatus: { label: string; count: number }[];
  activationFunnel: { step: string; count: number }[];
  eventCounts: { label: string; count: number }[];
  sessionCount: number;
}) {
```

Insert two sections immediately before the grid's closing `</div>`:

```tsx
        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Activation Funnel · {sessionCount} sessions
          </h2>
          <div className="space-y-2.5">
            {activationFunnel.map((row) => (
              <div
                key={row.step}
                className="flex items-center justify-between p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
              >
                <span className="capitalize">{row.step.replace(/_/g, " ")}</span>
                <span className="font-extrabold text-primary">{row.count}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">Live Events</h2>
          {eventCounts.length === 0 ? (
            <p className="text-xs text-on-surface-variant">No events recorded in the last 30 days.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {eventCounts.map((row) => (
                <span
                  key={row.label}
                  className="px-3 py-1.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface"
                >
                  {row.label.replace(/_/g, " ")} · <span className="text-primary">{row.count}</span>
                </span>
              ))}
            </div>
          )}
        </section>
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/analytics-dashboard.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/analytics-dashboard.test.ts (1 test)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(analytics): surface the live activation funnel on the admin dashboard
```

Files staged: `src/modules/analytics/application/analytics-dashboard.ts`, `app/(okhor)/admin-console/analytics/page.tsx`, `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`, `tests/unit/analytics-dashboard.test.ts`

## Task 24: Content source-paper metadata across the layers

Owner: code-implementer
Estimated: 5 min

### Files

- Create: `migrations/20261202140000_add_content_item_editorial_notes.cjs`
- Modify: `src/modules/content/domain/content-types.ts`, `src/modules/content/domain/content-schemas.ts`, `src/modules/content/infrastructure/postgres-content-repository.ts`, `src/modules/content/application/content-service.ts`
- Test: `tests/unit/content-paper-metadata.test.ts`

The `content_items` paper columns (`paper_doi`, `paper_authors`, `paper_venue`, `paper_year`, `paper_publication_status`, `paper_pdf_asset_id`, `paper_pdf_redistribution_allowed`) already exist — added by migration `20261130153300_complete_phase_one_database.cjs`. The `notes_en`/`notes_bn` columns do **not**: that migration added them only to `episodes`. This task therefore adds them to `content_items` so a research item can carry the editorial notes the post-publish correction action edits (`§4.9`, Task 26), then surfaces every field through the domain type, the schemas, the Postgres mapping, and the create/update service paths.

### Step 1: Write the failing test

File: `tests/unit/content-paper-metadata.test.ts`

```typescript
import {
  createContentItem,
  getContentItem,
  updateContentItem,
} from "@/src/modules/content/application/content-service";
import { createItemSchema } from "@/src/modules/content/domain/content-schemas";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";

const scholar: ContentAuthor = { id: "user-scholar", roles: ["scholar"] };

describe("content source-paper metadata", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("parses and trims the paper and notes fields on the create payload", () => {
    const parsed = createItemSchema.parse({
      title: "T",
      abstract: "A",
      summaryBn: "S",
      notesEn: "Editorial notes",
      notesBn: "সম্পাদকীয় নোট",
      paperDoi: "10.1000/xyz",
      paperAuthors: ["  Ada Lovelace  "],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });

    expect(parsed.paperAuthors).toEqual(["Ada Lovelace"]);
    expect(parsed.paperYear).toBe(2024);
    expect(parsed.paperPdfRedistributionAllowed).toBe(true);
    expect(parsed.notesBn).toBe("সম্পাদকীয় নোট");
  });

  it("rejects a paper year outside the 1–9999 range", () => {
    const base = { title: "T", abstract: "A", summaryBn: "S" };

    expect(createItemSchema.safeParse({ ...base, paperYear: 0 }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...base, paperYear: 10000 }).success).toBe(false);
  });

  it("persists paper metadata when an author creates an item", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      paperDoi: "10.1000/xyz",
      paperAuthors: ["Ada Lovelace", "Alan Turing"],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });

    await expect(getContentItem(created.id)).resolves.toMatchObject({
      paperDoi: "10.1000/xyz",
      paperAuthors: ["Ada Lovelace", "Alan Turing"],
      paperVenue: "Nature",
      paperYear: 2024,
      paperPdfAssetId: "asset-1",
      paperPdfRedistributionAllowed: true,
    });
  });

  it("edits one paper field without dropping the untouched ones", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      paperDoi: "10.1000/xyz",
      paperYear: 2024,
    });

    const updated = await updateContentItem(scholar, created.id, { paperVenue: "Science" });

    expect(updated.paperVenue).toBe("Science");
    expect(updated.paperDoi).toBe("10.1000/xyz");
    expect(updated.paperYear).toBe(2024);
  });
});
```

Why: the paper citation is the editorial spine of "research comprehension" (`§4.9`) — an episode without a resolvable DOI/canonical link cannot pass the publish gate. This pins the field contract (bounds on `paperYear`, trimmed authors) and the merge semantics (a partial edit must not null an untouched citation field) before the UI and publish gate depend on them.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/content-paper-metadata.test.ts`

Expected output:
```
 FAIL  tests/unit/content-paper-metadata.test.ts
AssertionError: expected undefined to deeply equal [ 'Ada Lovelace' ]
```

### Step 3: Implement

File: `migrations/20261202140000_add_content_item_editorial_notes.cjs` (create)

```javascript
exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns("content_items", {
    notes_en: { type: "text" },
    notes_bn: { type: "text" },
  });
};

exports.down = (pgm) => {
  pgm.dropColumns("content_items", ["notes_en", "notes_bn"], { ifExists: true });
};
```

File: `src/modules/content/domain/content-types.ts` (modify)

Inside `export type ResearchItem = { ... }`, add after `sourceUrl?: string;`:

```typescript
  /** Optional editorial notes shown alongside the item; English and Bangla. */
  notesEn?: string;
  notesBn?: string;
  /** The source-paper citation. The SQL columns already exist (migration `20261130153300`). */
  paperDoi?: string;
  paperAuthors?: string[];
  paperVenue?: string;
  paperYear?: number;
  /** The stored PDF asset; the UI offers a download only when redistribution is allowed. */
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: boolean;
```

Add the same eight optional fields to both `CreateItemInput` and `UpdateItemInput`:

```typescript
  notesEn?: string;
  notesBn?: string;
  paperDoi?: string;
  paperAuthors?: string[];
  paperVenue?: string;
  paperYear?: number;
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: boolean;
```

File: `src/modules/content/domain/content-schemas.ts` (modify)

Add the field schemas below `safeSourceUrlSchema`:

```typescript
/** Optional editorial notes; trimmed and length-capped. */
const notesSchema = z.string().trim().max(5000, "The notes are too long.").optional();

/** The source-paper citation fields. `paperYear` mirrors the SQL `smallint` check (1–9999). */
const paperAuthorsSchema = z.array(z.string().trim().min(1).max(200)).max(50);
const paperDoiSchema = z.string().trim().max(200).optional();
const paperVenueSchema = z.string().trim().max(300).optional();
const paperYearSchema = z
  .number()
  .int()
  .min(1, "A paper year must be between 1 and 9999.")
  .max(9999, "A paper year must be between 1 and 9999.")
  .optional();
const paperPdfAssetIdSchema = z.string().trim().max(200).optional();
const paperPdfRedistributionAllowedSchema = z.boolean().optional();
```

Add these keys to `createItemSchema` (after `sourceUrl: safeSourceUrlSchema,`):

```typescript
  notesEn: notesSchema,
  notesBn: notesSchema,
  paperDoi: paperDoiSchema,
  paperAuthors: paperAuthorsSchema.optional(),
  paperVenue: paperVenueSchema,
  paperYear: paperYearSchema,
  paperPdfAssetId: paperPdfAssetIdSchema,
  paperPdfRedistributionAllowed: paperPdfRedistributionAllowedSchema,
```

Add the identical keys to `updateItemSchema` (after its `sourceUrl: safeSourceUrlSchema,`).

File: `src/modules/content/infrastructure/postgres-content-repository.ts` (modify)

Add to the `PostgresContentItemRow` type:

```typescript
  notes_en: string | null;
  notes_bn: string | null;
  paper_doi: string | null;
  paper_authors: string[];
  paper_venue: string | null;
  paper_year: number | null;
  paper_pdf_asset_id: string | null;
  paper_pdf_redistribution_allowed: boolean;
```

Add to `mapContentItemRow` (after `sourceUrl: row.source_url || undefined,`):

```typescript
    notesEn: row.notes_en || undefined,
    notesBn: row.notes_bn || undefined,
    paperDoi: row.paper_doi || undefined,
    paperAuthors: row.paper_authors,
    paperVenue: row.paper_venue || undefined,
    paperYear: row.paper_year ?? undefined,
    paperPdfAssetId: row.paper_pdf_asset_id || undefined,
    paperPdfRedistributionAllowed: row.paper_pdf_redistribution_allowed,
```

In `createItem`, append the eight columns to the `INSERT` list, extend the `VALUES` placeholders to `$25`, and add the matching `ON CONFLICT ... DO UPDATE SET` lines:

```sql
          INSERT INTO content_items (
            id, title, abstract, summary_bn, source_language, tags, status, source_url,
            published_at, author_id, updated_by, review_note, reviewed_by, submitted_at,
            reviewed_at, created_at, updated_at,
            notes_en, notes_bn, paper_doi, paper_authors, paper_venue, paper_year,
            paper_pdf_asset_id, paper_pdf_redistribution_allowed
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
                    $18, $19, $20, $21, $22, $23, $24, $25)
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            abstract = EXCLUDED.abstract,
            summary_bn = EXCLUDED.summary_bn,
            source_language = EXCLUDED.source_language,
            tags = EXCLUDED.tags,
            status = EXCLUDED.status,
            source_url = EXCLUDED.source_url,
            published_at = EXCLUDED.published_at,
            author_id = EXCLUDED.author_id,
            updated_by = EXCLUDED.updated_by,
            review_note = EXCLUDED.review_note,
            reviewed_by = EXCLUDED.reviewed_by,
            submitted_at = EXCLUDED.submitted_at,
            reviewed_at = EXCLUDED.reviewed_at,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at,
            notes_en = EXCLUDED.notes_en,
            notes_bn = EXCLUDED.notes_bn,
            paper_doi = EXCLUDED.paper_doi,
            paper_authors = EXCLUDED.paper_authors,
            paper_venue = EXCLUDED.paper_venue,
            paper_year = EXCLUDED.paper_year,
            paper_pdf_asset_id = EXCLUDED.paper_pdf_asset_id,
            paper_pdf_redistribution_allowed = EXCLUDED.paper_pdf_redistribution_allowed
```

Append to that call's parameter array (after `item.updatedAt,`):

```typescript
          item.notesEn ?? null,
          item.notesBn ?? null,
          item.paperDoi ?? null,
          item.paperAuthors ?? [],
          item.paperVenue ?? null,
          item.paperYear ?? null,
          item.paperPdfAssetId ?? null,
          item.paperPdfRedistributionAllowed ?? false,
```

In `updateItemIfUnchanged`, extend the `SET` list and renumber the trailing guard:

```sql
          UPDATE content_items
          SET title = $2,
              abstract = $3,
              summary_bn = $4,
              source_language = $5,
              tags = $6::jsonb,
              status = $7,
              source_url = $8,
              published_at = $9,
              author_id = $10,
              updated_by = $11,
              review_note = $12,
              reviewed_by = $13,
              submitted_at = $14,
              reviewed_at = $15,
              created_at = $16,
              updated_at = $17,
              notes_en = $18,
              notes_bn = $19,
              paper_doi = $20,
              paper_authors = $21,
              paper_venue = $22,
              paper_year = $23,
              paper_pdf_asset_id = $24,
              paper_pdf_redistribution_allowed = $25
          WHERE id = $1 AND updated_at = $26
```

Append the same eight values to that call's parameter array, keeping `expectedUpdatedAt` as the final element:

```typescript
          item.notesEn ?? null,
          item.notesBn ?? null,
          item.paperDoi ?? null,
          item.paperAuthors ?? [],
          item.paperVenue ?? null,
          item.paperYear ?? null,
          item.paperPdfAssetId ?? null,
          item.paperPdfRedistributionAllowed ?? false,
          expectedUpdatedAt,
```

File: `src/modules/content/application/content-service.ts` (modify)

In `createContentItem`, extend the `const item: ResearchItem = { ... }` literal (after `sourceUrl: parsed.sourceUrl || undefined,`):

```typescript
    notesEn: parsed.notesEn || undefined,
    notesBn: parsed.notesBn || undefined,
    paperDoi: parsed.paperDoi || undefined,
    paperAuthors: parsed.paperAuthors,
    paperVenue: parsed.paperVenue || undefined,
    paperYear: parsed.paperYear,
    paperPdfAssetId: parsed.paperPdfAssetId || undefined,
    paperPdfRedistributionAllowed: parsed.paperPdfRedistributionAllowed,
```

In `updateContentItem`, extend the `updated` literal (after `sourceUrl: parsed.sourceUrl !== undefined ? parsed.sourceUrl || undefined : existing.sourceUrl,`):

```typescript
    notesEn: parsed.notesEn !== undefined ? parsed.notesEn || undefined : existing.notesEn,
    notesBn: parsed.notesBn !== undefined ? parsed.notesBn || undefined : existing.notesBn,
    paperDoi: parsed.paperDoi !== undefined ? parsed.paperDoi || undefined : existing.paperDoi,
    paperAuthors: parsed.paperAuthors ?? existing.paperAuthors,
    paperVenue: parsed.paperVenue !== undefined ? parsed.paperVenue || undefined : existing.paperVenue,
    paperYear: parsed.paperYear ?? existing.paperYear,
    paperPdfAssetId:
      parsed.paperPdfAssetId !== undefined ? parsed.paperPdfAssetId || undefined : existing.paperPdfAssetId,
    paperPdfRedistributionAllowed:
      parsed.paperPdfRedistributionAllowed ?? existing.paperPdfRedistributionAllowed,
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/content-paper-metadata.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/content-paper-metadata.test.ts (4 tests)
 Test Files  1 passed (1)
```

Then confirm the existing content suites still pass:
```
npm test -- tests/unit/content-service.test.ts tests/unit/content-authoring.test.ts tests/unit/content-repository.test.ts
```
```
 ✓ tests/unit/content-service.test.ts
 ✓ tests/unit/content-authoring.test.ts
 ✓ tests/unit/content-repository.test.ts
```

### Step 5: Commit

Message:
```
feat(content): surface source-paper metadata and editorial notes
```

Files staged: `src/modules/content/domain/content-types.ts`, `src/modules/content/domain/content-schemas.ts`, `src/modules/content/infrastructure/postgres-content-repository.ts`, `src/modules/content/application/content-service.ts`, `tests/unit/content-paper-metadata.test.ts`

## Task 25: Content UI — paper citation + editor fields

Owner: code-implementer
Estimated: 5 min

### Files

- Create: none
- Modify: `src/modules/content/ui/content-views.tsx`, `src/modules/content/ui/item-editor-form.tsx`
- Test: `tests/unit/content-paper-citation.test.tsx`

Task 24 surfaced the paper fields through the domain and persistence layers; this task makes them visible to readers (the detail page citation) and enterable by authors (the editor form). The new label keys are optional on both label types, so existing callers (`app/content/[id]/page.tsx`, `app/studio/{new,[id]}/page.tsx`, and `tests/integration/studio-pages.test.tsx`) keep compiling; the views fall back to English until a localization pass hoists them.

### Step 1: Write the failing test

File: `tests/unit/content-paper-citation.test.tsx`

```tsx
import React from "react";
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  ContentItemDetail,
  formatPaperCitation,
  paperCanonicalUrl,
} from "@/src/modules/content/ui/content-views";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/studio",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function paperItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Sediment cores",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

const detailLabels = {
  categoryFallback: "General",
  unpublished: "Unpublished",
  readTime: "{minutes} min read",
  published: "Published {date}",
  viewSource: "View source",
  overview: "Overview",
  abstract: "Abstract",
  expertContext: "Expert",
  viewProfile: "View profile",
  related: "Related",
};

const editorLabels: ItemEditorFormLabels = {
  error: "Something went wrong",
  lockedTitle: "Locked",
  lockedLead: "This item is {status}.",
  reviewNote: "Note: {note}",
  backToStudio: "Back to studio",
  headingEdit: "Edit",
  headingNew: "New",
  lead: "Lead",
  fieldTitle: "Title",
  sourceLanguage: "Language",
  status: "Status",
  optionDraft: "Draft",
  optionSubmitted: "Submitted",
  tags: "Tags",
  sourceUrl: "Source URL",
  abstract: "Abstract",
  summaryBn: "Bangla summary",
  saving: "Saving",
  saveChanges: "Save",
  create: "Create",
  previewTitle: "Preview",
  previewLead: "Preview lead",
  continueToStudio: "Continue",
};

describe("paper citation", () => {
  it("formats authors, venue and year, dropping the missing parts", () => {
    expect(
      formatPaperCitation(paperItem({ id: "a", paperAuthors: ["Ada", "Alan"], paperVenue: "Nature", paperYear: 2024 })),
    ).toBe("Ada, Alan · Nature · 2024");
    expect(formatPaperCitation(paperItem({ id: "b", paperYear: 2024 }))).toBe("2024");
    expect(formatPaperCitation(paperItem({ id: "c" }))).toBe("");
  });

  it("prefers the DOI URL over the stored source URL", () => {
    expect(paperCanonicalUrl(paperItem({ id: "a", paperDoi: "10.1/x", sourceUrl: "https://example.com" }))).toBe(
      "https://doi.org/10.1/x",
    );
    expect(paperCanonicalUrl(paperItem({ id: "b", sourceUrl: "https://example.com" }))).toBe("https://example.com");
  });

  it("shows the citation and a PDF download when redistribution is allowed", () => {
    render(
      <ContentItemDetail
        item={paperItem({
          id: "a",
          paperAuthors: ["Ada"],
          paperVenue: "Nature",
          paperYear: 2024,
          paperDoi: "10.1/x",
          paperPdfAssetId: "asset-1",
          paperPdfRedistributionAllowed: true,
        })}
        labels={detailLabels}
      />,
    );

    expect(screen.getByText("Ada · Nature · 2024")).toBeInTheDocument();
    expect(screen.getByText("Download PDF")).toBeInTheDocument();
  });

  it("shows the restricted note instead of a download when redistribution is not allowed", () => {
    render(
      <ContentItemDetail
        item={paperItem({
          id: "b",
          sourceUrl: "https://example.com/paper",
          paperPdfAssetId: "asset-2",
          paperPdfRedistributionAllowed: false,
        })}
        labels={detailLabels}
      />,
    );

    expect(screen.queryByText("Download PDF")).not.toBeInTheDocument();
    expect(screen.getByText(/redistribution not permitted/i)).toBeInTheDocument();
  });

  it("renders the paper fields in the authoring form", () => {
    render(<ItemEditorForm labels={editorLabels} />);

    expect(screen.getByText("DOI")).toBeInTheDocument();
    expect(screen.getByText("Paper authors")).toBeInTheDocument();
    expect(screen.getByText("Paper year")).toBeInTheDocument();
    expect(screen.getByText("Editorial notes (EN)")).toBeInTheDocument();
  });
});
```

Why: the citation is the reader-facing payoff of `§4.9` — a paper-backed item must show *what it cites*, and the redistribution flag decides whether we offer a download or only point at the authorized copy. Making the label keys optional keeps this task from rippling into the two studio pages and the chrome catalog while still being fully testable.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/content-paper-citation.test.tsx`

Expected output:
```
 FAIL  tests/unit/content-paper-citation.test.tsx
TypeError: formatPaperCitation is not a function
```

### Step 3: Implement

File: `src/modules/content/ui/content-views.tsx` (modify)

Add the two exported pure helpers above `export type ContentItemDetailLabels`:

```typescript
/**
 * The one-line citation for a research item: `authors · venue · year`. Missing parts are dropped;
 * an item with no citation metadata returns an empty string and the caller hides the row.
 */
export function formatPaperCitation(item: ResearchItem): string {
  const parts: string[] = [];

  if (item.paperAuthors && item.paperAuthors.length > 0) {
    parts.push(item.paperAuthors.join(", "));
  }

  if (item.paperVenue) {
    parts.push(item.paperVenue);
  }

  if (item.paperYear) {
    parts.push(String(item.paperYear));
  }

  return parts.join(" · ");
}

/** The canonical link for a paper: the DOI resolver when a DOI is set, otherwise the source URL. */
export function paperCanonicalUrl(item: ResearchItem): string | undefined {
  if (item.paperDoi) {
    return `https://doi.org/${item.paperDoi}`;
  }

  return item.sourceUrl;
}
```

Extend `ContentItemDetailLabels` with four optional keys (English fallbacks are used in the view):

```typescript
  sourcePaper?: string;
  viewPaper?: string;
  downloadPdf?: string;
  redistributionRestricted?: string;
```

In `ContentItemDetail`, compute the citation once and render the paper section between the abstract section and `<ItemTags ... />`. Add near the top of the component body:

```typescript
  const citation = formatPaperCitation(item);
  const canonicalUrl = paperCanonicalUrl(item);
```

Then, after the abstract `</div>`:

```tsx
          {citation || canonicalUrl || item.paperPdfAssetId ? (
            <div className="detail-section">
              <h2 className="detail-section__title detail-section__title--muted">
                {labels.sourcePaper ?? "Source paper"}
              </h2>
              {citation ? <p className="detail-paper__citation">{citation}</p> : null}
              <div className="detail-paper__actions">
                {canonicalUrl ? (
                  <a className="inline-link" href={canonicalUrl} rel="noreferrer" target="_blank">
                    {labels.viewPaper ?? "View paper"}
                    <Icon className="icon-sm" name="arrow-right" />
                  </a>
                ) : null}
                {item.paperPdfAssetId && item.paperPdfRedistributionAllowed && canonicalUrl ? (
                  <a className="inline-link" href={canonicalUrl} rel="noreferrer" target="_blank">
                    {labels.downloadPdf ?? "Download PDF"}
                  </a>
                ) : null}
                {item.paperPdfAssetId && !item.paperPdfRedistributionAllowed ? (
                  <span className="detail-paper__restricted">
                    {labels.redistributionRestricted ?? "Authorized copy only — redistribution not permitted."}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
```

File: `src/modules/content/ui/item-editor-form.tsx` (modify)

Extend `ItemEditorFormLabels` with eight optional keys:

```typescript
  paperDoi?: string;
  paperAuthors?: string;
  paperVenue?: string;
  paperYear?: string;
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: string;
  notesEn?: string;
  notesBn?: string;
```

Add the field state beside the existing `useState` calls:

```typescript
  const [paperDoi, setPaperDoi] = useState(item?.paperDoi ?? "");
  const [paperAuthors, setPaperAuthors] = useState((item?.paperAuthors ?? []).join(", "));
  const [paperVenue, setPaperVenue] = useState(item?.paperVenue ?? "");
  const [paperYear, setPaperYear] = useState(item?.paperYear ? String(item.paperYear) : "");
  const [paperPdfAssetId, setPaperPdfAssetId] = useState(item?.paperPdfAssetId ?? "");
  const [redistributionAllowed, setRedistributionAllowed] = useState(item?.paperPdfRedistributionAllowed ?? false);
  const [notesEn, setNotesEn] = useState(item?.notesEn ?? "");
  const [notesBn, setNotesBn] = useState(item?.notesBn ?? "");
```

Extend the `payload` object in `handleSubmit` (after `...(trimmedSummary ? { summaryBn: trimmedSummary } : {}),`):

```typescript
      ...(paperDoi.trim() ? { paperDoi: paperDoi.trim() } : {}),
      ...(paperAuthors.split(",").map((author) => author.trim()).filter(Boolean).length > 0
        ? { paperAuthors: paperAuthors.split(",").map((author) => author.trim()).filter(Boolean) }
        : {}),
      ...(paperVenue.trim() ? { paperVenue: paperVenue.trim() } : {}),
      ...(Number.isFinite(Number.parseInt(paperYear, 10)) ? { paperYear: Number.parseInt(paperYear, 10) } : {}),
      ...(paperPdfAssetId.trim() ? { paperPdfAssetId: paperPdfAssetId.trim() } : {}),
      ...(redistributionAllowed ? { paperPdfRedistributionAllowed: true } : {}),
      ...(notesEn.trim() ? { notesEn: notesEn.trim() } : {}),
      ...(notesBn.trim() ? { notesBn: notesBn.trim() } : {}),
```

Add the inputs inside the `<div className="field-grid">`, after the `sourceUrl` field:

```tsx
        <label className="field">
          <span>{labels.paperDoi ?? "DOI"}</span>
          <input name="paperDoi" onChange={(event) => setPaperDoi(event.target.value)} value={paperDoi} />
        </label>

        <label className="field">
          <span>{labels.paperVenue ?? "Paper venue"}</span>
          <input name="paperVenue" onChange={(event) => setPaperVenue(event.target.value)} value={paperVenue} />
        </label>

        <label className="field">
          <span>{labels.paperYear ?? "Paper year"}</span>
          <input
            inputMode="numeric"
            name="paperYear"
            onChange={(event) => setPaperYear(event.target.value)}
            value={paperYear}
          />
        </label>

        <label className="field">
          <span>{labels.paperPdfAssetId ?? "PDF asset id"}</span>
          <input
            name="paperPdfAssetId"
            onChange={(event) => setPaperPdfAssetId(event.target.value)}
            value={paperPdfAssetId}
          />
        </label>

        <label className="field field--full">
          <span>{labels.paperAuthors ?? "Paper authors"}</span>
          <input
            name="paperAuthors"
            onChange={(event) => setPaperAuthors(event.target.value)}
            value={paperAuthors}
          />
        </label>

        <label className="field field--full">
          <span>{labels.paperPdfRedistributionAllowed ?? "Redistribution allowed"}</span>
          <input
            checked={redistributionAllowed}
            name="paperPdfRedistributionAllowed"
            onChange={(event) => setRedistributionAllowed(event.target.checked)}
            type="checkbox"
          />
        </label>

        <label className="field field--full">
          <span>{labels.notesEn ?? "Editorial notes (EN)"}</span>
          <textarea
            lang="en"
            name="notesEn"
            onChange={(event) => setNotesEn(event.target.value)}
            rows={3}
            value={notesEn}
          />
        </label>

        <label className="field field--full">
          <span>{labels.notesBn ?? "Editorial notes (BN)"}</span>
          <textarea
            lang="bn"
            name="notesBn"
            onChange={(event) => setNotesBn(event.target.value)}
            rows={3}
            value={notesBn}
          />
        </label>
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/content-paper-citation.test.tsx` (same as Step 2)

Expected output:
```
 ✓ tests/unit/content-paper-citation.test.tsx (5 tests)
 Test Files  1 passed (1)
```

Then confirm the studio and content-page suites still pass (they build the label objects that gained optional keys):
```
npm test -- tests/integration/studio-pages.test.tsx tests/integration/content-pages.test.tsx
```
```
 ✓ tests/integration/studio-pages.test.tsx
 ✓ tests/integration/content-pages.test.tsx
```

### Step 5: Commit

Message:
```
feat(content): show the paper citation and add editor fields for it
```

Files staged: `src/modules/content/ui/content-views.tsx`, `src/modules/content/ui/item-editor-form.tsx`, `tests/unit/content-paper-citation.test.tsx`

## Task 26: Publish gate strengthening + post-publish corrections

Owner: code-implementer
Estimated: 5 min

### Files

- Create: none
- Modify: `src/modules/content/domain/content-types.ts`, `src/modules/content/domain/content-schemas.ts`, `src/modules/content/application/content-service.ts`
- Test: `tests/unit/content-corrections.test.ts`

### Step 1: Write the failing test

File: `tests/unit/content-corrections.test.ts`

```typescript
import {
  correctPublishedNotes,
  createContentItem,
  reviewContentItem,
} from "@/src/modules/content/application/content-service";
import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resetContentStoreForTesting } from "@/src/modules/content/infrastructure/content-store";

const scholar: ContentAuthor = { id: "user-scholar", roles: ["scholar"] };
const admin: ContentAuthor = { id: "user-admin", roles: ["admin"] };

/** Take an item all the way to `published`, with the given citation fields. */
async function publishedItem(citation: { paperDoi?: string; sourceUrl?: string } = {}) {
  const created = await createContentItem(scholar, {
    title: "T",
    abstract: "A",
    summaryBn: "S",
    status: "submitted",
    ...citation,
  });

  return reviewContentItem(admin, created.id, { status: "published" });
}

describe("content publish gate", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("refuses to publish an item with neither a DOI nor a source URL", async () => {
    const created = await createContentItem(scholar, {
      title: "T",
      abstract: "A",
      summaryBn: "S",
      status: "submitted",
    });

    await expect(reviewContentItem(admin, created.id, { status: "published" })).rejects.toMatchObject({
      code: "CONTENT_VALIDATION_FAILED",
      status: 400,
    });
  });

  it("publishes when the item carries a DOI", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    expect(item.status).toBe("published");
  });

  it("publishes when the item carries only a source URL", async () => {
    const item = await publishedItem({ sourceUrl: "https://example.com/paper" });

    expect(item.status).toBe("published");
  });
});

describe("post-publish corrections", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("lets an administrator correct the notes without reopening review", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    const corrected = await correctPublishedNotes(admin, item.id, { notesEn: "Corrected note" });

    expect(corrected.status).toBe("published");
    expect(corrected.notesEn).toBe("Corrected note");
    expect(corrected.publishedAt).toBe(item.publishedAt);
    expect(corrected.updatedBy).toBe(admin.id);
  });

  it("keeps the citation on the corrected item", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    const corrected = await correctPublishedNotes(admin, item.id, { notesBn: "নোট" });

    expect(corrected.paperDoi).toBe("10.1000/xyz");
    expect(corrected.notesBn).toBe("নোট");
  });

  it("denies a non-admin with a 403 content error", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    await expect(correctPublishedNotes(scholar, item.id, { notesEn: "x" })).rejects.toMatchObject({
      code: "CONTENT_FORBIDDEN",
      status: 403,
    });
  });

  it("refuses to correct an item that is not published", async () => {
    const created = await createContentItem(scholar, { title: "T", abstract: "A", summaryBn: "S" });

    await expect(correctPublishedNotes(admin, created.id, { notesEn: "x" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT",
      status: 409,
    });
  });

  it("rejects a correction against a stale timestamp", async () => {
    const item = await publishedItem({ paperDoi: "10.1000/xyz" });

    await expect(
      correctPublishedNotes(admin, item.id, { notesEn: "x", updatedAt: "1999-01-01T00:00:00.000Z" }),
    ).rejects.toMatchObject({ code: "CONTENT_CONFLICT", status: 409 });
  });
});
```

Why: `§4.9` fixes two editorial invariants. First, publishing must not create a dead-end citation — an item with neither a DOI nor a source URL can never offer the reader a link to the paper, so the gate refuses it. Second, the editorial team must be able to fix published notes and the paper link *without* pushing the item back through review; the `correctPublishedNotes` action is deliberately narrow (notes + `paperDoi`/`sourceUrl` only) and re-checks the citation invariant so a correction can never strip the very link the gate guaranteed.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/content-corrections.test.ts`

Expected output:
```
 FAIL  tests/unit/content-corrections.test.ts
TypeError: correctPublishedNotes is not a function
```

### Step 3: Implement

File: `src/modules/content/domain/content-types.ts` (modify)

Add the correction input type directly below `ReviewItemInput`:

```typescript
/**
 * The narrow post-publish correction (`§4.9`): the editorial notes and the paper link only.
 * A correction never reopens review, so it cannot touch the title, abstract, tags, or status.
 */
export type CorrectNotesInput = {
  notesEn?: string;
  notesBn?: string;
  paperDoi?: string;
  sourceUrl?: string;
  /** The value the client last read; used for the optimistic-concurrency check. */
  updatedAt?: string;
};
```

File: `src/modules/content/domain/content-schemas.ts` (modify)

Add the correction schema at the end, after `reviewItemSchema`:

```typescript
/**
 * The narrow post-publish correction payload. Reuses the create field schemas so a correction is
 * bounded exactly like an authoring edit, but exposes only the fields a publisher may fix.
 */
export const correctNotesSchema = z.object({
  notesEn: notesSchema,
  notesBn: notesSchema,
  paperDoi: paperDoiSchema,
  sourceUrl: safeSourceUrlSchema,
  updatedAt: z.string().trim().min(1).optional(),
});

export type CorrectNotesPayload = z.infer<typeof correctNotesSchema>;
```

File: `src/modules/content/application/content-service.ts` (modify)

Extend the schema import to include `correctNotesSchema`:

```typescript
import {
  correctNotesSchema,
  createItemSchema,
  reviewItemSchema,
  updateItemSchema,
} from "@/src/modules/content/domain/content-schemas";
```

Add `CorrectNotesInput` to the type import block from `content-types`:

```typescript
  type ContentAuthor,
  type ContentCursor,
  type CorrectNotesInput,
  type CreateItemInput,
```

Add the citation invariant directly below `assertPublishableSummary`:

```typescript
/**
 * The publish invariant for the source citation (`§4.9`): a published item must resolve to at
 * least one canonical link — a DOI or a source URL — so every episode that links it can offer the
 * reader a way to the paper. Placed on the content item, not the episode, because the item is the
 * source of truth the episode references; a gate on the episode would need a cross-module read.
 */
function assertPublishableCitation(status: string, paperDoi: string | undefined, sourceUrl: string | undefined) {
  if (status === "published" && !paperDoi && !sourceUrl) {
    throw new ContentError(
      "A published item must carry a DOI or a source URL.",
      "CONTENT_VALIDATION_FAILED",
      400,
    );
  }
}
```

In `reviewContentItem`, add the citation check beside the existing summary check:

```typescript
  assertPublishableSummary(updated.status, updated.summaryBn);
  assertPublishableCitation(updated.status, updated.paperDoi, updated.sourceUrl);
```

Append the new action at the end of the file:

```typescript
/**
 * The narrow post-publish correction (`§4.9`): an administrator may fix the editorial notes and the
 * paper link on a `published` item without reopening full review. Only the corrected fields,
 * `updatedBy`, and the correction timestamp (`updatedAt`) change — the status, the author, and the
 * `publishedAt`/`reviewedBy`/`reviewedAt` audit stamps are left intact.
 */
export async function correctPublishedNotes(
  actor: ContentAuthor,
  id: string,
  input: CorrectNotesInput,
): Promise<ResearchItem> {
  assertCanReview(actor);

  const parsed = parseContentSchema(correctNotesSchema, input);
  const repository = getContentRepository();
  const existing = await repository.getItemById(id);

  if (!existing) {
    throw new ContentError("Content item was not found.", "CONTENT_ITEM_NOT_FOUND", 404);
  }

  if (existing.status !== "published") {
    throw conflict("Only a published item can be corrected; edit it through review instead.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The item was changed by another editor. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    notesEn: parsed.notesEn ?? existing.notesEn,
    notesBn: parsed.notesBn ?? existing.notesBn,
    paperDoi: parsed.paperDoi ?? existing.paperDoi,
    sourceUrl: parsed.sourceUrl !== undefined ? parsed.sourceUrl || undefined : existing.sourceUrl,
    updatedBy: actor.id,
    updatedAt: now,
  };

  // A correction must not strip the citation the publish gate guaranteed.
  assertPublishableCitation(updated.status, updated.paperDoi, updated.sourceUrl);

  const written = await repository.updateItemIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The item was changed by another editor. Reload it and try again.");
  }

  return updated;
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/content-corrections.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/content-corrections.test.ts (8 tests)
 Test Files  1 passed (1)
```

Then confirm the existing authoring suite still passes (it asserts the publish path):

```
npm test -- tests/unit/content-authoring.test.ts tests/unit/content-paper-metadata.test.ts
```
```
 ✓ tests/unit/content-authoring.test.ts
 ✓ tests/unit/content-paper-metadata.test.ts
```

### Step 5: Commit

Message:
```
feat(content): require a DOI or source URL to publish and allow post-publish note corrections
```

Files staged: `src/modules/content/domain/content-types.ts`, `src/modules/content/domain/content-schemas.ts`, `src/modules/content/application/content-service.ts`, `tests/unit/content-corrections.test.ts`

## Task 27: Require configured delivery channels in production

Owner: code-implementer
Estimated: 4 min

### Files

- Create: none
- Modify: `src/modules/platform/domain/notification-channel-config.ts`, `instrumentation.ts`, `.env.example`
- Test: `tests/unit/notification-channel-config.test.ts`

### Step 1: Write the failing test

File: `tests/unit/notification-channel-config.test.ts`

```typescript
import { vi } from "vitest";

import { assertNotificationDeliveryConfigured } from "@/src/modules/platform/domain/notification-channel-config";

/** Start every case from an explicit, fully-specified environment. */
function configure(env: Record<string, string>) {
  vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", env.NOTIFICATION_CHANNEL_DRIVER ?? "auto");
  vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", env.NOTIFICATION_SMS_WEBHOOK_URL ?? "");
  vi.stubEnv("NOTIFICATION_EMAIL_WEBHOOK_URL", env.NOTIFICATION_EMAIL_WEBHOOK_URL ?? "");
}

describe("notification delivery production guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is a no-op outside production even with nothing configured", () => {
    vi.stubEnv("NODE_ENV", "development");
    configure({});

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("throws in production when auto resolves to no channel", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({});

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/not configured for production/i);
  });

  it("passes in production once an email gateway is configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_EMAIL_WEBHOOK_URL: "https://mail.example/send" });

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("passes in production once an sms gateway is configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_SMS_WEBHOOK_URL: "https://sms.example/send" });

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("throws when a forced channel has no gateway to reach", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_CHANNEL_DRIVER: "email" });

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/NOTIFICATION_EMAIL_WEBHOOK_URL/);
  });

  it("throws when the log channel is forced in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_CHANNEL_DRIVER: "log" });

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/not configured for production/i);
  });
});
```

Why: `§4.7` is a launch blocker — with the default config, production resolves to *no* delivery channel, so a member who resets their password never receives the code and the failure is invisible. The guard turns that silent drop into a boot-time failure: outside production it does nothing, but in production it demands that every resolved channel have a reachable gateway (and refuses the `log` channel, which never delivers in production). Wiring it into `instrumentation.ts` means a misconfigured instance fails loudly on boot instead of after the first lost reset.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/notification-channel-config.test.ts`

Expected output:
```
 FAIL  tests/unit/notification-channel-config.test.ts
TypeError: assertNotificationDeliveryConfigured is not a function
```

### Step 3: Implement

File: `src/modules/platform/domain/notification-channel-config.ts` (modify)

Append the guard at the end of the file:

```typescript
/**
 * The production delivery guard (`§4.7`). Outside production it is a no-op: the `log` channel keeps
 * local and test runs working. In production the `log` channel never runs, so delivery is real
 * only when every resolved channel has a reachable gateway; this throws with the exact variables to
 * set otherwise. The server bootstrap calls it so a misconfigured instance fails on boot rather
 * than silently dropping password-reset codes.
 */
export function assertNotificationDeliveryConfigured(): void {
  if (process.env.NODE_ENV !== "production") {
    return;
  }

  const kinds = resolveNotificationChannelKinds();
  const missing: string[] = [];

  if (kinds.length === 0) {
    missing.push("NOTIFICATION_EMAIL_WEBHOOK_URL or NOTIFICATION_SMS_WEBHOOK_URL");
  }

  if (kinds.includes("log")) {
    missing.push("a real channel instead of NOTIFICATION_CHANNEL_DRIVER=log");
  }

  if (kinds.includes("sms") && !process.env.NOTIFICATION_SMS_WEBHOOK_URL) {
    missing.push("NOTIFICATION_SMS_WEBHOOK_URL");
  }

  if (kinds.includes("email") && !process.env.NOTIFICATION_EMAIL_WEBHOOK_URL) {
    missing.push("NOTIFICATION_EMAIL_WEBHOOK_URL");
  }

  if (missing.length > 0) {
    throw new Error(`Notification delivery is not configured for production: set ${missing.join("; ")}.`);
  }
}
```

File: `instrumentation.ts` (modify)

Add a second guarded block inside `register()`, after the scheduler block, so the delivery guard runs on every Node boot but never during a build:

```typescript
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { assertNotificationDeliveryConfigured } = await import(
      "@/src/modules/platform/domain/notification-channel-config"
    );

    assertNotificationDeliveryConfigured();
  }
```

File: `.env.example` (modify)

Add a comment above the notification block (dotenv ignores `#` lines) so an operator deploying to production sees the requirement:

```
# Production requires a real gateway: set NOTIFICATION_EMAIL_WEBHOOK_URL and/or
# NOTIFICATION_SMS_WEBHOOK_URL, otherwise the server refuses to boot in production (§4.7).
NOTIFICATION_CHANNEL_DRIVER=auto
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/notification-channel-config.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/notification-channel-config.test.ts (6 tests)
 Test Files  1 passed (1)
```

Then confirm the existing channel-selection suite still passes (it shares the resolver):

```
npm test -- tests/unit/notification-channel.test.ts
```
```
 ✓ tests/unit/notification-channel.test.ts
```

### Step 5: Commit

Message:
```
feat(platform): refuse to boot production without a delivery gateway
```

Files staged: `src/modules/platform/domain/notification-channel-config.ts`, `instrumentation.ts`, `.env.example`, `tests/unit/notification-channel-config.test.ts`

## Task 28: Player overhaul — hls.js, data-saver, retry, events, i18n

Owner: frontend-contract-builder
Estimated: 8 min

### Files

- Create: `src/modules/experience/ui/consumer/playback-events.ts`
- Modify: `src/modules/experience/ui/consumer/playback-source.ts`, `watch-player.tsx`, `package.json`
- Test: `tests/unit/playback-source.test.ts`, `tests/integration/watch-player.test.tsx`

### Step 1: Write the failing test

File: `tests/unit/playback-source.test.ts` (extend — the existing four cases stay)

Add three cases after the `"returns unavailable when no provider is recorded"` case, before the closing `});`:

```typescript
  it("resolves an hls provider to the gated master-playlist delivery route", () => {
    expect(
      resolvePlaybackSource({ videoProvider: "hls", videoReference: "media/ep-7/hls/master.m3u8" }),
    ).toEqual({ kind: "hls", src: "/api/media/hls/ep-7/master.m3u8" });
  });

  it("returns unavailable for an hls reference that is not a master playlist", () => {
    expect(
      resolvePlaybackSource({ videoProvider: "hls", videoReference: "media/ep-7/hls/index.m3u8" }),
    ).toEqual({ kind: "unavailable" });
  });

  it("returns unavailable for an hls provider with no reference", () => {
    expect(resolvePlaybackSource({ videoProvider: "hls" })).toEqual({ kind: "unavailable" });
  });
```

Why: the ladder built in Task 18 does not write a progressive file — an accepted episode carries `videoProvider = HLS_VIDEO_PROVIDER` (`"hls"`) and `videoReference = media/{episodeId}/hls/master.m3u8` (the storage key Task 16 turns into the access-checked delivery URL). Without an `hls` variant, `resolvePlaybackSource` returns `unavailable` for every paid episode, so the gated route that guards paid playback is never even reached.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/playback-source.test.ts`

Expected output:
```
 FAIL  tests/unit/playback-source.test.ts
AssertionError: expected { kind: 'unavailable' } to deeply equal { kind: 'hls', src: '/api/media/hls/ep-7/master.m3u8' }
```

### Step 3: Implement

File: `src/modules/experience/ui/consumer/playback-source.ts` (replace the whole file)

```typescript
/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 *
 * - `url` → a progressive file the `<video>` element plays directly.
 * - `hls` → the gated master-playlist route (`§4.3`). The episode's reference is the storage key
 *   `media/{episodeId}/hls/master.m3u8`; it is turned into the access-checked delivery URL the
 *   player attaches to (hls.js, or native HLS on Safari).
 */
export type PlaybackSource =
  | { kind: "file"; src: string }
  | { kind: "hls"; src: string }
  | { kind: "unavailable" };

/**
 * Mirrors `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) without importing
 * server code into the client bundle.
 */
const HLS_PROVIDER = "hls";

/** `media/{episodeId}/hls/master.m3u8` → the episode id. */
const MASTER_REFERENCE = /^media\/(.+)\/hls\/master\.m3u8$/;

export function resolvePlaybackSource(episode: {
  videoProvider?: string;
  videoReference?: string;
}): PlaybackSource {
  if (episode.videoProvider === HLS_PROVIDER && episode.videoReference) {
    const match = MASTER_REFERENCE.exec(episode.videoReference);

    if (match) {
      return { kind: "hls", src: `/api/media/hls/${match[1]}/master.m3u8` };
    }
  }

  if (episode.videoProvider === "url" && episode.videoReference) {
    return { kind: "file", src: episode.videoReference };
  }

  return { kind: "unavailable" };
}
```

File: `src/modules/experience/ui/consumer/playback-events.ts` (create)

```typescript
/**
 * The player's measurement client (`§4.8`). Player events are sent with `navigator.sendBeacon` so
 * they still leave the page during a navigation or a tab close; `fetch(..., { keepalive: true })`
 * is the fallback where the Beacon API is unavailable. Nothing here is authoritative — the server
 * resolves the acting member from the cookie (`POST /api/analytics/events`) — so a dropped event is
 * swallowed and never allowed to interrupt playback.
 */
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
] as const;

export type PlaybackEventName = (typeof PLAYBACK_EVENT_NAMES)[number];

const ENDPOINT = "/api/analytics/events";

/** Groups a viewer's events across one playthrough (one player mount). */
export function createPlaybackSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `sess-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export type PlaybackEventInput = {
  name: PlaybackEventName;
  sessionId: string;
  episodeId?: string;
  properties?: Record<string, unknown>;
};

/** Fire-and-forget: a failed send is swallowed, because telemetry must never disturb playback. */
export function emitPlaybackEvent(input: PlaybackEventInput): void {
  if (typeof window === "undefined") {
    return;
  }

  const payload = JSON.stringify({
    name: input.name,
    sessionId: input.sessionId,
    ...(input.episodeId ? { episodeId: input.episodeId } : {}),
    ...(input.properties ? { properties: input.properties } : {}),
  });

  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    const sent = navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: "application/json" }));

    if (sent) {
      return;
    }
  }

  void fetch(ENDPOINT, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    keepalive: true,
    body: payload,
  }).catch(() => undefined);
}
```

File: `package.json` (modify) — add the streaming engine to `dependencies` (hls.js ships its own types, so no `@types` entry is needed):

```json
    "hls.js": "^1.5.20",
```

Then run `npm install` once to record the lockfile.

File: `src/modules/experience/ui/consumer/watch-player.tsx` (modify)

Add the events import beside the existing `playback-source` import:

```typescript
import { createPlaybackSessionId, emitPlaybackEvent } from "./playback-events";
```

Add the label type and the two props immediately after the `WatchPlayerProps` type:

```typescript
/**
 * Every user-facing string in the player, so the island can be localized (`§4.10`). All keys are
 * optional: the English default is used when a key is absent, so existing call sites (and the
 * integration test) keep working without a catalog.
 */
export type WatchPlayerLabels = {
  unavailable?: string;
  playbackFailed?: string;
  retry?: string;
  backToWatch?: string;
  rewind?: string;
  forward?: string;
  play?: string;
  pause?: string;
  mute?: string;
  unmute?: string;
  seek?: string;
  volume?: string;
  captions?: string;
  captionsUnavailable?: string;
  pictureInPicture?: string;
  fullscreen?: string;
  dataSaver?: string;
  buffering?: string;
  stalled?: string;
  nextUp?: string;
};
```

Add two keys to `WatchPlayerProps` (after `episodeId`):

```typescript
  /** Localized player strings; any missing key falls back to its English default (`§4.10`). */
  labels?: WatchPlayerLabels;
  /** Marks a free-sample playthrough so the first play reports `sample_start` (`§4.8`). */
  isSample?: boolean;
```

Add the rebuffer throttle and the default label map after `const NEXT_UP_WINDOW_SECONDS = 20;`:

```typescript
/** How often a stall may report `rebuffer` (`§4.8`); a flapping connection must not spam events. */
const REBUFFER_REPORT_INTERVAL_MS = 10000;

const DEFAULT_LABELS: Required<WatchPlayerLabels> = {
  unavailable: "This video is not available yet.",
  playbackFailed: "Playback failed. Check your connection and try again.",
  retry: "Retry",
  backToWatch: "Back to Watch",
  rewind: "Rewind 10 seconds",
  forward: "Forward 10 seconds",
  play: "Play",
  pause: "Pause",
  mute: "Mute",
  unmute: "Unmute",
  seek: "Seek",
  volume: "Volume",
  captions: "Captions and subtitles",
  captionsUnavailable: "Captions and subtitles (unavailable)",
  pictureInPicture: "Picture in picture",
  fullscreen: "Fullscreen",
  dataSaver: "Data saver",
  buffering: "Buffering",
  stalled: "Still loading. Your connection may be slow.",
  nextUp: "Next up",
};
```

Destructure the two new props (after `episodeId,`):

```typescript
  labels: labelOverrides,
  isSample = false,
```

and resolve the labels as the first statement in the component body (before `const router = useRouter();`):

```typescript
  const labels = { ...DEFAULT_LABELS, ...labelOverrides };
```

Add the engine refs and state beside the existing refs (after `const latestRef = useRef(...)`):

```typescript
  const startedRef = useRef(false);
  const lastRebufferRef = useRef(0);
  const hlsRef = useRef<{ destroy: () => void; autoLevelCapping: number } | null>(null);
  const [sessionId] = useState(() => createPlaybackSessionId());
```

Change the `playable` line so an HLS source is playable too:

```typescript
  const playable = (source.kind === "file" || source.kind === "hls") && !failed;
```

Add the HLS attach effect and the data-saver effect after the resume effect:

```typescript
  // HLS attach (`§4.4`): native HLS on Safari plays the master playlist directly; everywhere else
  // hls.js drives the ladder. A `file` source needs no engine and keeps its plain `src` attribute.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || source.kind !== "hls" || failed) {
      return;
    }

    const src = source.src;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = src;

      return;
    }

    let cancelled = false;

    void import("hls.js").then(({ default: Hls }) => {
      if (cancelled) {
        return;
      }

      if (!Hls.isSupported()) {
        setFailed(true);

        return;
      }

      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          emitPlaybackEvent({
            name: "playback_start_failure",
            sessionId,
            episodeId,
            properties: { engine: "hls.js", type: data.type },
          });
          setFailed(true);
        }
      });
    });

    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [source, failed, episodeId, sessionId]);

  // "Data saver" caps playback to the lowest rendition (level 0) of the ladder (`§4.4`).
  useEffect(() => {
    if (hlsRef.current) {
      hlsRef.current.autoLevelCapping = dataSaver ? 0 : -1;
    }
  }, [dataSaver]);
```

Add the `dataSaver` state beside the other `useState` calls (after `const [stalled, setStalled] = useState(false);`):

```typescript
  const [dataSaver, setDataSaver] = useState(false);
```

Add the retry handler after `togglePlay`:

```typescript
  /** Clears the failure so the attach effect re-runs and the source is fetched again (`§4.4`). */
  const retry = useCallback(() => {
    setFailed(false);
  }, []);
```

Replace the `if (source.kind === "unavailable" || failed)` early-return block with two branches — the unavailable card unchanged except for the label, and a new retry card:

```tsx
  if (source.kind === "unavailable") {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-surface-container">
        <Image
          src={posterSrc}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 42vw"
          className="object-cover opacity-30"
        />
        <div className="relative flex h-full items-center justify-center px-6 text-center">
          <div>
            <span className="material-symbols-outlined text-4xl text-on-surface-variant">
              movie_off
            </span>
            <p className="mt-2 text-sm text-on-surface-variant">{labels.unavailable}</p>
          </div>
        </div>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-3xl border border-outline-variant/25 bg-black">
        <Image
          src={posterSrc}
          alt={title}
          fill
          sizes="(max-width: 1024px) 100vw, 42vw"
          className="object-cover opacity-40"
        />
        <div className="relative flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant">error</span>
          <p className="text-sm text-on-surface-variant">{labels.playbackFailed}</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary-container"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            {labels.retry}
          </button>
        </div>
      </div>
    );
  }
```

Change the `<video>` `src` so a `file` source keeps the attribute and an HLS source is attached by the effect:

```tsx
        src={source.kind === "file" ? source.src : undefined}
```

Replace the `<video>` event handlers so the player reports the `§4.8` taxonomy:

```tsx
        onPlay={() => {
          setPlaying(true);

          if (startedRef.current) {
            return;
          }

          startedRef.current = true;
          emitPlaybackEvent({
            name: isSample ? "sample_start" : "playback_start",
            sessionId,
            episodeId,
          });

          if ((videoRef.current?.currentTime ?? 0) > 0) {
            emitPlaybackEvent({ name: "resume_success", sessionId, episodeId });
          }
        }}
```

```tsx
        onWaiting={() => {
          const now = Date.now();
          if (now - lastRebufferRef.current >= REBUFFER_REPORT_INTERVAL_MS) {
            lastRebufferRef.current = now;
            emitPlaybackEvent({ name: "rebuffer", sessionId, episodeId });
          }

          scheduleBuffer(seekingRef.current ? BUFFER_SEEK_DELAY_MS : BUFFER_SHOW_DELAY_MS);
        }}
```

```tsx
        onError={() => {
          hideBuffer();
          emitPlaybackEvent({
            name: "playback_start_failure",
            sessionId,
            episodeId,
            properties: { engine: "file" },
          });
          setFailed(true);
        }}
```

Add the Data saver control to the control bar, immediately before the Picture-in-picture button:

```tsx
            {source.kind === "hls" && (
              <button
                type="button"
                onClick={() => setDataSaver((value) => !value)}
                aria-pressed={dataSaver}
                aria-label={labels.dataSaver}
                title={labels.dataSaver}
                className={CONTROL_CLASS}
              >
                <span className="material-symbols-outlined">
                  {dataSaver ? "signal_cellular_alt_1_bar" : "signal_cellular_alt"}
                </span>
              </button>
            )}
```

Finally, replace every remaining hardcoded player string with its label: the back link `aria-label` → `labels.backToWatch`; the centre and bottom transport buttons → `labels.rewind` / `labels.forward` / `labels.play` / `labels.pause`; the seek input → `labels.seek`; the volume input → `labels.volume`; the mute button → `muted ? labels.unmute : labels.mute`; the captions button → `captions.length > 0 ? labels.captions : labels.captionsUnavailable`; picture-in-picture and fullscreen → `labels.pictureInPicture` / `labels.fullscreen`; the next-up heading → `labels.nextUp`; the stalled text → `labels.stalled`; the buffering status text → `labels.buffering`. Then delete the now-dead `{!playable && (…)}` block (and the `playable` constant) at the end of the component — with `unavailable` and `failed` both returning early, it can never render.

File: `tests/integration/watch-player.test.tsx` (modify)

In the `"drops the ring and fails the player on a media error"` case, replace the assertion (the failed state is now the retry card):

```typescript
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/playback-source.test.ts`

Expected output:
```
 ✓ tests/unit/playback-source.test.ts (7 tests)
 Test Files  1 passed (1)
```

Then confirm the player suite still passes with the new retry state and the localized defaults:
```
npm test -- tests/integration/watch-player.test.tsx
```
```
 ✓ tests/integration/watch-player.test.tsx
```

Then type-check, because the new `PlaybackSource` variant is consumed by three call sites (`app/(okhor)/archive/[id]/page.tsx`, `watch-title-screen.tsx`, `watch-screen.tsx`):
```
npm run typecheck
```
```
Found 0 errors.
```

### Step 5: Commit

Message:
```
feat(experience): adaptive HLS playback with data saver, retry, and play events
```

Files staged: `src/modules/experience/ui/consumer/playback-source.ts`, `playback-events.ts`, `watch-player.tsx`, `package.json`, `package-lock.json`, `tests/unit/playback-source.test.ts`, `tests/integration/watch-player.test.tsx`

## Task 29: CDN-ized cover art

Owner: code-implementer
Estimated: 3 min

### Files

- Create: none
- Modify: `src/modules/experience/ui/consumer/cover-art.ts`, `.env.example`
- Test: `tests/unit/cover-art.test.ts`

### Step 1: Write the failing test

File: `tests/unit/cover-art.test.ts` (extend — the existing three cases stay)

Add `afterEach` to the imports and a new describe block at the end of the file:

```typescript
import { afterEach, describe, expect, it, vi } from "vitest";
```

```typescript
/*
 * §4.5 — cover art is served from the Cloudflare-fronted R2 origin in production. The resolver stays
 * same-origin when no base is configured, so local dev and every existing call site are unchanged.
 */
describe("research cover CDN base", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefixes the configured CDN origin", () => {
    expect(
      resolveResearchCover(
        { id: "a", title: "The Atlantic overturning", tags: [] },
        "https://media.okkhor.org",
      ),
    ).toBe("https://media.okkhor.org/images/archive-ocean.webp");
  });

  it("normalizes a trailing slash on the origin", () => {
    expect(
      resolveResearchCover({ id: "b", title: "Neural scaling laws", tags: [] }, "https://media.okkhor.org/"),
    ).toBe("https://media.okkhor.org/images/archive-neural.webp");
  });

  it("stays same-origin when no CDN base is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_BASE_URL", "");

    expect(resolveResearchCover({ id: "c", title: "Untitled", tags: [] })).toMatch(/^\/images\//);
  });

  it("reads the CDN base from `NEXT_PUBLIC_CDN_BASE_URL` by default", () => {
    vi.stubEnv("NEXT_PUBLIC_CDN_BASE_URL", "https://media.okkhor.org");

    expect(resolveResearchCover({ id: "d", title: "The Atlantic overturning", tags: [] })).toBe(
      "https://media.okkhor.org/images/archive-ocean.webp",
    );
  });
});
```

Why: production serves covers from the R2 custom domain (`media.okkhor.org`, already allow-listed in `next.config.ts` `remotePatterns`), but `resolveResearchCover` returns a same-origin `/images/...` path — so the CDN is bypassed and every cover is fetched from the app node. The override is an explicit second argument *and* an env default, so the unit tests and any caller that passes no base keep their current same-origin behavior.

### Step 2: Run to confirm failure

Command: `npm test -- tests/unit/cover-art.test.ts`

Expected output:
```
 FAIL  tests/unit/cover-art.test.ts > research cover CDN base > prefixes the configured CDN origin
AssertionError: expected '/images/archive-ocean.webp' to be 'https://media.okkhor.org/images/archive-ocean.webp'
```

### Step 3: Implement

File: `src/modules/experience/ui/consumer/cover-art.ts` (replace the whole file)

```typescript
const COVER_BY_KEYWORD: readonly [RegExp, string][] = [
  [/quantum|physics|math|compute/i, "/images/scholar-os-cover.webp"],
  [/ai|agi|neural|ml|data|education/i, "/images/archive-neural.webp"],
  [/ocean|atlantic|circulation|amoc|climate|glacial|marine|deep.?sea/i, "/images/archive-ocean.webp"],
  [/bio|genet|neuro|med|health/i, "/images/archive-biotech.webp"],
  [/history|archaeo|vellum|manuscript|ling|bangla|script/i, "/images/archive-vellum.webp"],
];

const FALLBACK_COVERS = [
  "/images/archive-hero.webp",
  "/images/scholar-os-cover.webp",
  "/images/archive-vellum.webp",
  "/images/archive-neural.webp",
  "/images/archive-biotech.webp",
] as const;

/**
 * The public CDN origin that fronts the R2 bucket (`§4.5`), or `undefined` when unset so covers stay
 * same-origin. `NEXT_PUBLIC_` is intentional: the resolver runs inside client islands too, so the
 * origin is inlined at build time rather than read from a server-only secret.
 */
export function resolveCoverBaseUrl(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_CDN_BASE_URL?.trim();

  return raw && raw.length > 0 ? raw.replace(/\/+$/, "") : undefined;
}

/** Picks a deterministic local cover image for a research item based on its tags/title/id. */
function pickResearchCover(input: { id: string; title: string; tags: readonly string[] }): string {
  const haystack = `${input.title} ${input.tags.join(" ")}`;

  for (const [pattern, src] of COVER_BY_KEYWORD) {
    if (pattern.test(haystack)) {
      return src;
    }
  }

  let hash = 0;

  for (let i = 0; i < input.id.length; i += 1) {
    hash = (hash * 31 + input.id.charCodeAt(i)) >>> 0;
  }

  return FALLBACK_COVERS[hash % FALLBACK_COVERS.length];
}

/**
 * Resolves a cover to an absolute CDN URL when a base is configured, otherwise the same-origin path.
 * The base defaults to `NEXT_PUBLIC_CDN_BASE_URL`; tests and callers that pass no base are unchanged.
 */
export function resolveResearchCover(
  input: { id: string; title: string; tags: readonly string[] },
  baseUrl: string | undefined = resolveCoverBaseUrl(),
): string {
  const asset = pickResearchCover(input);

  return baseUrl ? `${baseUrl}${asset}` : asset;
}
```

File: `.env.example` (modify) — add the public CDN origin beside the other public/media settings:

```
# Public CDN origin that fronts the R2 bucket for cover art and brand assets (§4.5). Leave blank to
# serve assets same-origin; set to the Cloudflare custom domain in production.
NEXT_PUBLIC_CDN_BASE_URL=
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/cover-art.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/cover-art.test.ts (7 tests)
 Test Files  1 passed (1)
```

### Step 5: Commit

Message:
```
feat(experience): serve cover art from the configured CDN origin
```

Files staged: `src/modules/experience/ui/consumer/cover-art.ts`, `.env.example`, `tests/unit/cover-art.test.ts`

## Task 30: Redis pub/sub — port, publishers, and SSE stream endpoint

Owner: code-implementer
Estimated: 7 min

### Files

- Create: `src/modules/platform/infrastructure/redis-pubsub.ts`, `app/api/stream/events/route.ts`
- Modify: `src/modules/watch-progress/application/watch-progress-service.ts`, `src/modules/notifications/application/notification-service.ts`, `.env.example`
- Test: `tests/unit/redis-pubsub.test.ts`

### Step 1: Write the failing test

File: `tests/unit/redis-pubsub.test.ts` (create)

```typescript
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import {
  getEventPublisher,
  getEventSubscriber,
  resetEventStreamForTesting,
  userChannel,
} from "@/src/modules/platform/infrastructure/redis-pubsub";
import { recordWatchProgress } from "@/src/modules/watch-progress/application/watch-progress-service";
import { resetWatchProgressStoreForTesting } from "@/src/modules/watch-progress/infrastructure/watch-progress-store";

/*
 * §4.6 — cross-device sync rides on Redis pub/sub, the in-stack answer that replaces the "Durable
 * Objects" line item (D5). The port this task adds must behave identically on the memory driver
 * (tests, Redis-less deploys) and the redis driver, so the SSE route and this test exercise one
 * contract.
 */
describe("event stream pub/sub", () => {
  const originalDriver = process.env.EVENT_STREAM_DRIVER;
  const originalRedisUrl = process.env.REDIS_URL;

  beforeEach(() => {
    resetEventStreamForTesting();
    resetNotificationStoreForTesting();
    resetWatchProgressStoreForTesting();
    delete process.env.EVENT_STREAM_DRIVER;
    delete process.env.REDIS_URL;
  });

  afterEach(() => {
    resetEventStreamForTesting();

    if (originalDriver === undefined) {
      delete process.env.EVENT_STREAM_DRIVER;
    } else {
      process.env.EVENT_STREAM_DRIVER = originalDriver;
    }

    if (originalRedisUrl === undefined) {
      delete process.env.REDIS_URL;
    } else {
      process.env.REDIS_URL = originalRedisUrl;
    }
  });

  it("namespaces every channel by user id", () => {
    expect(userChannel("user-1")).toBe("user:user-1");
  });

  it("delivers a published event to a subscriber on the same channel", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await getEventPublisher().publish(userChannel("user-1"), {
      type: "watch-progress",
      payload: { episodeId: "ep-1", positionSeconds: 42 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([
      {
        type: "watch-progress",
        payload: { episodeId: "ep-1", positionSeconds: 42 },
        occurredAt: "2026-12-02T00:00:00.000Z",
      },
    ]);

    await unsubscribe();
  });

  it("does not leak events across user channels", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await getEventPublisher().publish(userChannel("user-2"), {
      type: "notification",
      payload: { id: "n-1" },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([]);

    await unsubscribe();
  });

  it("stops delivery once a subscriber unsubscribes", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event);
    });

    await unsubscribe();
    await getEventPublisher().publish(userChannel("user-1"), {
      type: "unread-count",
      payload: { unread: 3 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([]);
  });

  it("publishes a watch-progress event when progress is saved", async () => {
    const received: string[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push(event.type);
    });

    await recordWatchProgress(
      { id: "user-1", roles: [] },
      { episodeId: "ep-1", positionSeconds: 30 },
    );

    expect(received).toEqual(["watch-progress"]);

    await unsubscribe();
  });

  it("publishes an unread-count event when a notification is created", async () => {
    const received: unknown[] = [];
    const unsubscribe = await getEventSubscriber().subscribe(userChannel("user-1"), (event) => {
      received.push({ type: event.type, payload: event.payload });
    });

    await createNotification({
      recipientId: "user-1",
      type: "announcement",
      title: "Welcome to the archive",
      body: "New research is live this week.",
      href: "/notifications",
      dedupeKey: "welcome:user-1",
    });

    expect(received).toEqual([{ type: "unread-count", payload: { unread: 1 } }]);

    await unsubscribe();
  });

  it("surfaces an error when the redis driver is forced without a connection url", async () => {
    process.env.EVENT_STREAM_DRIVER = "redis";

    await expect(
      getEventSubscriber().subscribe(userChannel("user-1"), () => {}),
    ).rejects.toThrow("REDIS_URL is required");
  });
});
```

### Step 2: Run to verify it fails

Command:
```
npm test -- tests/unit/redis-pubsub.test.ts
```

Expected output:
```
 ❯ tests/unit/redis-pubsub.test.ts
   Error: Failed to resolve import "@/src/modules/platform/infrastructure/redis-pubsub"
```

### Step 3: Implement

File: `src/modules/platform/infrastructure/redis-pubsub.ts` (create)

```typescript
import { createClient } from "redis";

/**
 * Cross-device sync rides on Redis pub/sub (§4.6, ADR-005). This is a transport port, not a store:
 * events are fire-and-forget and are never replayed, so a dropped subscriber re-fetches
 * authoritative state over HTTP instead of expecting the stream to be durable.
 */
export type StreamEvent = {
  type: string;
  payload: unknown;
  occurredAt: string;
};

export type EventPublisher = {
  publish(channel: string, event: StreamEvent): Promise<void>;
};

export type EventSubscriber = {
  /** Subscribes to `channel`; resolves with an idempotent unsubscribe function. */
  subscribe(channel: string, onEvent: (event: StreamEvent) => void): Promise<() => Promise<void>>;
};

type EventStreamDriver = "auto" | "memory" | "redis";

type Listener = (event: StreamEvent) => void;

declare global {
  var __okkhorMemoryEventBus: Map<string, Set<Listener>> | undefined;
  var __okkhorRedisPubClient: ReturnType<typeof createClient> | undefined;
  var __okkhorRedisConnectPromise: Promise<unknown> | undefined;
}

/** The per-user channel every cross-device event is published on. */
export function userChannel(userId: string): string {
  return `user:${userId}`;
}

function getDriver(): EventStreamDriver {
  const driver = process.env.EVENT_STREAM_DRIVER;

  if (driver === "memory" || driver === "redis") {
    return driver;
  }

  return "auto";
}

function getMemoryBus(): Map<string, Set<Listener>> {
  if (!globalThis.__okkhorMemoryEventBus) {
    globalThis.__okkhorMemoryEventBus = new Map();
  }

  return globalThis.__okkhorMemoryEventBus;
}

async function getRedisPublisherClient() {
  const url = process.env.REDIS_URL;

  if (!url) {
    throw new Error("REDIS_URL is required when EVENT_STREAM_DRIVER=redis.");
  }

  let client = globalThis.__okkhorRedisPubClient;

  if (!client) {
    client = createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 2000,
        reconnectStrategy: (retries) => Math.min(retries * 100, 2000),
      },
    });
    client.on("error", (error) => {
      console.error("[redis] Event stream client error.", error);
    });
    globalThis.__okkhorRedisPubClient = client;
  }

  if (!client.isOpen) {
    if (!globalThis.__okkhorRedisConnectPromise) {
      globalThis.__okkhorRedisConnectPromise = client.connect().finally(() => {
        globalThis.__okkhorRedisConnectPromise = undefined;
      });
    }

    await globalThis.__okkhorRedisConnectPromise;
  }

  return client;
}

function createMemoryPublisher(): EventPublisher {
  return {
    async publish(channel, event) {
      const listeners = getMemoryBus().get(channel);

      if (!listeners) {
        return;
      }

      for (const listener of [...listeners]) {
        listener(event);
      }
    },
  };
}

function createMemorySubscriber(): EventSubscriber {
  return {
    async subscribe(channel, onEvent) {
      const bus = getMemoryBus();
      const listeners = bus.get(channel) ?? new Set<Listener>();
      listeners.add(onEvent);
      bus.set(channel, listeners);

      return async () => {
        listeners.delete(onEvent);

        if (listeners.size === 0) {
          bus.delete(channel);
        }
      };
    },
  };
}

function createRedisPublisher(): EventPublisher {
  return {
    async publish(channel, event) {
      const client = await getRedisPublisherClient();
      await client.publish(channel, JSON.stringify(event));
    },
  };
}

function createRedisSubscriber(): EventSubscriber {
  return {
    async subscribe(channel, onEvent) {
      const client = await getRedisPublisherClient();
      // A subscribed node-redis connection cannot run other commands, so each subscription gets its
      // own dedicated connection.
      const subscriber = client.duplicate();

      subscriber.on("error", (error) => {
        console.error("[redis] Event stream subscriber error.", error);
      });
      await subscriber.connect();
      await subscriber.subscribe(channel, (message) => {
        try {
          onEvent(JSON.parse(message) as StreamEvent);
        } catch (error) {
          console.error("[redis] Dropped malformed stream event.", error);
        }
      });

      return async () => {
        await subscriber.unsubscribe(channel);

        if (subscriber.isOpen) {
          await subscriber.quit();
        }
      };
    },
  };
}

let memoryPublisher: EventPublisher | undefined;
let memorySubscriber: EventSubscriber | undefined;
let redisPublisher: EventPublisher | undefined;
let redisSubscriber: EventSubscriber | undefined;

function useRedis(): boolean {
  const driver = getDriver();

  if (driver === "memory") {
    return false;
  }

  if (driver === "redis") {
    return true;
  }

  if (process.env.NODE_ENV === "test") {
    return false;
  }

  // Redis is optional by design: without REDIS_URL the stream runs in-process only.
  return Boolean(process.env.REDIS_URL);
}

export function getEventPublisher(): EventPublisher {
  if (useRedis()) {
    redisPublisher ??= createRedisPublisher();

    return redisPublisher;
  }

  memoryPublisher ??= createMemoryPublisher();

  return memoryPublisher;
}

export function getEventSubscriber(): EventSubscriber {
  if (useRedis()) {
    redisSubscriber ??= createRedisSubscriber();

    return redisSubscriber;
  }

  memorySubscriber ??= createMemorySubscriber();

  return memorySubscriber;
}

export function resetEventStreamForTesting() {
  globalThis.__okkhorMemoryEventBus = new Map();
  memoryPublisher = undefined;
  memorySubscriber = undefined;
  redisPublisher = undefined;
  redisSubscriber = undefined;
}
```

File: `app/api/stream/events/route.ts` (create)

```typescript
import { type NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  getEventSubscriber,
  type StreamEvent,
  userChannel,
} from "@/src/modules/platform/infrastructure/redis-pubsub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEARTBEAT_INTERVAL_MS = 25_000;

/**
 * §4.6 — the authenticated SSE stream. Each connection subscribes to the caller's own `user:{id}`
 * channel; the browser re-fetches authoritative state on reconnect, so the stream carries hints
 * rather than a replayable log.
 */
export async function GET(request: NextRequest) {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return authErrorResponse(new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401));
  }

  let userId: string;

  try {
    const session = await getSessionFromAccessToken(accessToken);
    userId = session.user.id;
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    throw error;
  }

  const encoder = new TextEncoder();
  const channel = userChannel(userId);
  let cleanup: (() => Promise<void>) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The client disconnected mid-write; cancellation performs teardown.
        }
      };

      // An initial comment flushes the response headers so `EventSource` fires `open` promptly.
      write(": connected\n\n");

      const unsubscribe = await getEventSubscriber().subscribe(channel, (event: StreamEvent) => {
        write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      });

      const heartbeat = setInterval(() => {
        write(": heartbeat\n\n");
      }, HEARTBEAT_INTERVAL_MS);

      cleanup = async () => {
        clearInterval(heartbeat);
        await unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        void cleanup?.();
      });
    },
    async cancel() {
      await cleanup?.();
      cleanup = undefined;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
```

File: `src/modules/watch-progress/application/watch-progress-service.ts` (modify) — publish the member's own `watch-progress` hint after the upsert. Add the import and replace the body of `recordWatchProgress`:

```typescript
import { getEventPublisher, userChannel } from "@/src/modules/platform/infrastructure/redis-pubsub";
```

```typescript
/**
 * Records the acting member's progress on an episode. The write is an idempotent upsert on
 * `(userId, episodeId)`; completion, once set, is sticky so a later partial write never clears it.
 * A best-effort `watch-progress` hint is published to the member's other devices (§4.6).
 */
export async function recordWatchProgress(
  actor: WatchProgressActor,
  input: RecordWatchProgressInput,
): Promise<WatchProgressRecord> {
  const parsed = parseRecordWatchProgressInput(input);
  const now = new Date().toISOString();

  const record = await getWatchProgressRepository().saveProgress({
    userId: actor.id,
    episodeId: parsed.episodeId,
    positionSeconds: Math.round(parsed.positionSeconds),
    completedAt: parsed.completed ? now : undefined,
    updatedAt: now,
  });

  // The stream is best-effort: a transport failure must never fail an otherwise-successful write.
  await getEventPublisher()
    .publish(userChannel(actor.id), {
      type: "watch-progress",
      payload: {
        episodeId: record.episodeId,
        positionSeconds: record.positionSeconds,
        completedAt: record.completedAt,
      },
      occurredAt: record.updatedAt,
    })
    .catch(() => {});

  return record;
}
```

File: `src/modules/notifications/application/notification-service.ts` (modify) — publish the recipient's refreshed unread count when a row is newly created, so the live badge updates. Add the import and replace the body of `createNotification`:

```typescript
import { getEventPublisher, userChannel } from "@/src/modules/platform/infrastructure/redis-pubsub";
```

```typescript
export async function createNotification(input: CreateNotificationInput): Promise<CreateNotificationResult> {
  const result = await getNotificationRepository().createNotification({
    id: randomUUID(),
    recipientId: input.recipientId,
    type: input.type,
    title: input.title,
    body: input.body,
    href: input.href,
    dedupeKey: input.dedupeKey,
    params: input.params,
    createdAt: new Date().toISOString(),
  });

  if (result.created) {
    if (input.destination) {
      await deliverNotification(getNotificationChannels(), {
        destination: input.destination,
        subject: result.notification.title,
        body: result.notification.body,
      });
    }

    // §4.6 — the unread badge updates live on the member's other devices. Best-effort, and only on
    // a genuinely new row, so a retried create never re-publishes.
    const unread = await getNotificationRepository().countUnread(input.recipientId);

    await getEventPublisher()
      .publish(userChannel(input.recipientId), {
        type: "unread-count",
        payload: { unread },
        occurredAt: new Date().toISOString(),
      })
      .catch(() => {});
  }

  return result;
}
```

File: `.env.example` (modify) — document the new driver selector beside the other Redis settings:

```
EPHEMERAL_STORAGE_DRIVER=auto
REDIS_URL=redis://localhost:6379
EVENT_STREAM_DRIVER=auto
NOTIFICATION_CHANNEL_DRIVER=auto
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/redis-pubsub.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/redis-pubsub.test.ts (7 tests)
 Test Files  1 passed (1)
```

Then confirm the two services this task touched still pass their own suites, since the publisher call now sits on their hot paths:
```
npm test -- tests/unit/notifications.test.ts tests/unit/watch-progress.test.ts
```

Then type-check, because the route imports the new port and the identity composition-root helper:
```
npm run typecheck
```
```
Found 0 errors.
```

### Step 5: Commit

Message:
```
feat(platform): add Redis pub/sub, live publishers, and the authenticated SSE stream
```

Files staged: `src/modules/platform/infrastructure/redis-pubsub.ts`, `app/api/stream/events/route.ts`, `src/modules/watch-progress/application/watch-progress-service.ts`, `src/modules/notifications/application/notification-service.ts`, `.env.example`, `tests/unit/redis-pubsub.test.ts`

## Task 31: Client live-events wiring + localized nav labels

Owner: frontend-contract-builder
Estimated: 6 min

### Files

- Create: `src/modules/experience/ui/consumer/use-live-events.ts`
- Modify: `src/modules/experience/ui/consumer/consumer-shell.tsx`, `src/modules/experience/i18n/messages/en/core.ts`, `src/modules/experience/i18n/messages/bn/core.ts`
- Test: `tests/unit/use-live-events.test.ts`, `tests/integration/consumer-navigation.test.tsx`

### Step 1: Write the failing test

File: `tests/unit/use-live-events.test.ts` (create)

```tsx
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  LIVE_EVENTS_ENDPOINT,
  type LiveEvent,
  useLiveEvents,
} from "@/src/modules/experience/ui/consumer/use-live-events";

/** A minimal `EventSource` stand-in so the hook is exercised without a real connection. */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly listeners = new Map<string, Set<(event: MessageEvent<string>) => void>>();
  closed = false;

  constructor(
    readonly url: string,
    readonly init?: EventSourceInit,
  ) {
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: EventListener) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as (event: MessageEvent<string>) => void);
    this.listeners.set(type, set);
  }

  emit(type: string, payload: unknown) {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new MessageEvent(type, { data: JSON.stringify(payload) }));
    }
  }

  close() {
    this.closed = true;
  }
}

/*
 * §4.6 — the shell subscribes to the authenticated SSE stream instead of polling the unread badge.
 * The hook owns the `EventSource` lifecycle; the transport is stubbed here so the contract is exact.
 */
describe("useLiveEvents", () => {
  afterEach(() => {
    FakeEventSource.instances = [];
    vi.unstubAllGlobals();
  });

  it("opens the stream and forwards named events to the handler", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const received: LiveEvent[] = [];

    renderHook(() => useLiveEvents({ enabled: true, onEvent: (event) => received.push(event) }));

    const source = FakeEventSource.instances[0];
    expect(source.url).toBe(LIVE_EVENTS_ENDPOINT);

    source.emit("unread-count", {
      type: "unread-count",
      payload: { unread: 4 },
      occurredAt: "2026-12-02T00:00:00.000Z",
    });

    expect(received).toEqual([
      { type: "unread-count", payload: { unread: 4 }, occurredAt: "2026-12-02T00:00:00.000Z" },
    ]);
  });

  it("does not open a stream when disabled", () => {
    vi.stubGlobal("EventSource", FakeEventSource);

    renderHook(() => useLiveEvents({ enabled: false, onEvent: () => {} }));

    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("closes the stream on unmount", () => {
    vi.stubGlobal("EventSource", FakeEventSource);

    const { unmount } = renderHook(() =>
      useLiveEvents({ enabled: true, onEvent: () => {} }),
    );

    const source = FakeEventSource.instances[0];
    expect(source.closed).toBe(false);

    unmount();

    expect(source.closed).toBe(true);
  });

  it("ignores a malformed frame instead of tearing down the stream", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const received: LiveEvent[] = [];

    renderHook(() => useLiveEvents({ enabled: true, onEvent: (event) => received.push(event) }));

    const source = FakeEventSource.instances[0];

    for (const listener of source.listeners.get("unread-count") ?? []) {
      listener(new MessageEvent("unread-count", { data: "not-json" }));
    }

    expect(received).toEqual([]);
  });
});
```

File: `tests/integration/consumer-navigation.test.tsx` (extend) — add one case inside the existing `describe("consumer navigation", …)` block, after the "keeps the six remaining destinations" case:

```tsx
  it("renders localized nav labels when the composition root supplies them", () => {
    render(
      <OkkhorConsumerShell
        viewer={{ id: "u-1", name: "Samira Karim", initials: "SK", roles: ["member"] }}
        unreadCount={0}
        theme="dark"
        labels={{ home: "হোম", watch: "দেখুন" }}
      >
        <p>body</p>
      </OkkhorConsumerShell>,
    );

    expect(screen.getAllByRole("link", { name: "হোম" })[0]).toHaveAttribute("href", "/home");
    expect(screen.getAllByRole("link", { name: "দেখুন" })[0]).toHaveAttribute("href", "/archive");
  });
```

### Step 2: Run to verify it fails

Command:
```
npm test -- tests/unit/use-live-events.test.ts tests/integration/consumer-navigation.test.tsx
```

Expected output (the hook module does not exist yet, and the shell ignores an unknown `labels` prop):
```
 ❯ tests/unit/use-live-events.test.ts
   Error: Failed to resolve import "@/src/modules/experience/ui/consumer/use-live-events"
```

### Step 3: Implement

File: `src/modules/experience/ui/consumer/use-live-events.ts` (create)

```tsx
"use client";

import { useEffect, useRef } from "react";

/** §4.6 — the named SSE events the stream can deliver, one per `publisher` in the server. */
export const LIVE_EVENT_TYPES = ["watch-progress", "notification", "unread-count"] as const;
export type LiveEventType = (typeof LIVE_EVENT_TYPES)[number];

export type LiveEvent = {
  type: string;
  payload: unknown;
  occurredAt: string;
};

export const LIVE_EVENTS_ENDPOINT = "/api/stream/events";

/**
 * Subscribes the island to the authenticated SSE stream (§4.6). `EventSource` is cookie-authenticated
 * by the browser and reconnects on its own; the connection is torn down when the island unmounts or
 * `enabled` flips false. Frames are handed to `onEvent`; a malformed frame is ignored.
 */
export function useLiveEvents({
  enabled,
  onEvent,
}: {
  enabled: boolean;
  onEvent: (event: LiveEvent) => void;
}): void {
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") {
      return;
    }

    const source = new EventSource(LIVE_EVENTS_ENDPOINT, { withCredentials: true });

    const handle = (event: MessageEvent<string>) => {
      try {
        handlerRef.current(JSON.parse(event.data) as LiveEvent);
      } catch {
        // Ignore a malformed frame rather than tearing down the stream.
      }
    };

    for (const type of LIVE_EVENT_TYPES) {
      source.addEventListener(type, handle as EventListener);
    }

    return () => {
      source.close();
    };
  }, [enabled]);
}
```

File: `src/modules/experience/ui/consumer/consumer-shell.tsx` (modify)

Add the import beside the other local imports:

```tsx
import { useLiveEvents } from "./use-live-events";
```

Replace the `NAV_LINKS` declaration with label keys and add the label contract:

```tsx
export type ConsumerShellLabels = {
  home: string;
  watch: string;
  scholars: string;
  community: string;
  sessions: string;
  library: string;
};

const DEFAULT_SHELL_LABELS: ConsumerShellLabels = {
  home: "Home",
  watch: "Watch",
  scholars: "Scholars",
  community: "Community",
  sessions: "Sessions",
  library: "Library",
};

const NAV_LINKS: readonly {
  href: string;
  labelKey: keyof ConsumerShellLabels;
  icon: string;
  requiresAuth: boolean;
}[] = [
  { href: "/home", labelKey: "home", icon: "home", requiresAuth: true },
  { href: "/archive", labelKey: "watch", icon: "play_circle", requiresAuth: false },
  { href: "/scholars", labelKey: "scholars", icon: "school", requiresAuth: false },
  { href: "/community", labelKey: "community", icon: "forum", requiresAuth: true },
  { href: "/sessions", labelKey: "sessions", icon: "event", requiresAuth: true },
  { href: "/library", labelKey: "library", icon: "bookmark", requiresAuth: true },
];
```

Widen the component props and resolve the labels (the localized strings are resolved server-side and passed as plain props, so the catalog never enters the client bundle — `ADR-002`):

```tsx
export function OkkhorConsumerShell({
  viewer,
  unreadCount,
  theme: initialTheme,
  labels: labelOverrides,
  children,
}: {
  viewer?: ConsumerShellViewer;
  unreadCount: number;
  theme: "dark" | "light";
  labels?: Partial<ConsumerShellLabels>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const labels: ConsumerShellLabels = { ...DEFAULT_SHELL_LABELS, ...labelOverrides };
  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
  const [unread, setUnread] = useState(unreadCount);
```

Wire the live unread badge, immediately after the `useState` block:

```tsx
  useLiveEvents({
    enabled: Boolean(viewer),
    onEvent: (event) => {
      if (event.type !== "unread-count") {
        return;
      }

      const payload = event.payload as { unread?: number } | undefined;

      if (typeof payload?.unread === "number") {
        setUnread(payload.unread);
      }
    },
  });
```

Render each nav label from the resolved map — change `{item.label}` to `{labels[item.labelKey]}` in **both** the desktop `<nav>` loop and the mobile drawer loop:

```tsx
{labels[item.labelKey]}
```

And drive the badge from the live value — change `unreadCount > 0` to `unread > 0` in the notifications link:

```tsx
{unread > 0 && (
  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-tertiary" />
)}
```

File: `src/modules/experience/i18n/messages/en/core.ts` (modify) — complete the nav key set at the top of the `nav.*` block:

```
  "nav.home": "Home",
  "nav.watch": "Watch",
  "nav.allEpisodes": "All Episodes",
```

File: `src/modules/experience/i18n/messages/bn/core.ts` (modify) — the matching Bangla entries:

```
  "nav.home": "হোম",
  "nav.watch": "দেখুন",
  "nav.allEpisodes": "সব পর্ব",
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/use-live-events.test.ts tests/integration/consumer-navigation.test.tsx` (same as Step 2)

Expected output:
```
 ✓ tests/unit/use-live-events.test.ts (4 tests)
 ✓ tests/integration/consumer-navigation.test.tsx (3 tests)
 Test Files  2 passed (2)
```

Then type-check, because the shell's props and the shared `ConsumerShellViewer` are consumed across routes:
```
npm run typecheck
```
```
Found 0 errors.
```

### Step 5: Commit

Message:
```
feat(experience): live unread badge via SSE and a localized shell nav
```

Files staged: `src/modules/experience/ui/consumer/use-live-events.ts`, `src/modules/experience/ui/consumer/consumer-shell.tsx`, `src/modules/experience/i18n/messages/en/core.ts`, `src/modules/experience/i18n/messages/bn/core.ts`, `tests/unit/use-live-events.test.ts`, `tests/integration/consumer-navigation.test.tsx`

## Task 32: Recommendation rail ("more in this discipline")

Owner: code-implementer
Estimated: 5 min

### Files

- Modify: `src/modules/content/application/content-service.ts`
- Test: `tests/unit/recommendation-rail.test.ts`

### Step 1: Write the failing test

File: `tests/unit/recommendation-rail.test.ts` (create)

```ts
import { getRecommendationsForItem } from "@/src/modules/content/application/content-service";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";

function item(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: `Title ${overrides.id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("recommendation rail", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("ranks items that share more tags first and excludes the source item", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics", "ethics"] }));
    await repository.createItem(item({ id: "one-match", tags: ["genomics"] }));
    await repository.createItem(item({ id: "two-match", tags: ["ethics", "genomics"] }));

    const rail = await getRecommendationsForItem("source");

    expect(rail.map((entry) => entry.id)).toEqual(["two-match", "one-match"]);
  });

  it("returns an empty rail for an unknown or unpublished source id", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "draft", status: "draft", tags: ["genomics"] }));

    expect(await getRecommendationsForItem("missing")).toEqual([]);
    expect(await getRecommendationsForItem("draft")).toEqual([]);
  });

  it("falls back to the same author's other published items when no tag matches", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", authorId: "author-1", tags: ["genomics"] }));
    await repository.createItem(item({ id: "by-author", authorId: "author-1", tags: ["ecology"] }));
    await repository.createItem(item({ id: "by-other", authorId: "author-2", tags: ["ecology"] }));

    const rail = await getRecommendationsForItem("source");

    expect(rail.map((entry) => entry.id)).toEqual(["by-author"]);
  });

  it("caps the rail at the requested limit", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(item({ id: "a", tags: ["genomics"], publishedAt: "2026-02-01T00:00:00.000Z" }));
    await repository.createItem(item({ id: "b", tags: ["genomics"], publishedAt: "2026-03-01T00:00:00.000Z" }));

    const rail = await getRecommendationsForItem("source", { limit: 1 });

    expect(rail.map((entry) => entry.id)).toEqual(["b"]);
  });
});
```

### Step 2: Run to verify it fails

Command:
```
npm test -- tests/unit/recommendation-rail.test.ts
```

Expected output (the export does not exist yet):
```
 ❯ tests/unit/recommendation-rail.test.ts (4 tests | 4 failed)
   → (0 , import_content_service.getRecommendationsForItem) is not a function
```

### Step 3: Implement

File: `src/modules/content/application/content-service.ts` (modify) — add the constants beside the existing page-size limits:

```ts
export const DEFAULT_RECOMMENDATION_LIMIT = 6;
const MAX_RECOMMENDATION_TAGS = 5;
```

Add the rail just after `listPublishedItemsByTag` (it composes the two existing published-read seams — `listPublishedItemsByTag` and `listPublishedItemsByAuthor` — so no new table or repository method is needed, per `§4.11`):

```ts
export type RecommendationRailInput = {
  limit?: number;
};

/**
 * The "more in this discipline" rail for a published item (§4.11). Other published items are
 * ranked by how many of the source item's tags they share, then by recency, then by id; the
 * source item itself never appears. When its tags yield nothing the rail falls back to the same
 * author's other published work. Built entirely on the existing published-read seam — no new
 * table, no Qdrant (ADR-006 stays deferred to phase two).
 */
export async function getRecommendationsForItem(
  itemId: string,
  input: RecommendationRailInput = {},
): Promise<ResearchItem[]> {
  const limit = normalizeLimit(input.limit ?? DEFAULT_RECOMMENDATION_LIMIT);
  const repository = getContentRepository();
  const source = await repository.getPublishedItemById(itemId);

  if (!source) {
    return [];
  }

  const ranked = new Map<string, { item: ResearchItem; score: number }>();

  for (const tag of source.tags.slice(0, MAX_RECOMMENDATION_TAGS)) {
    const items = await repository.listPublishedItemsByTag(tag, { limit });

    for (const item of items) {
      if (item.id === source.id) {
        continue;
      }

      const existing = ranked.get(item.id);

      if (existing) {
        existing.score += 1;
      } else {
        ranked.set(item.id, { item, score: 1 });
      }
    }
  }

  if (ranked.size === 0 && source.authorId) {
    const authored = await repository.listPublishedItemsByAuthor(source.authorId, { limit });

    for (const item of authored) {
      if (item.id !== source.id) {
        ranked.set(item.id, { item, score: 0 });
      }
    }
  }

  return Array.from(ranked.values())
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }

      const leftAt = left.item.publishedAt ?? "";
      const rightAt = right.item.publishedAt ?? "";

      if (leftAt !== rightAt) {
        return rightAt.localeCompare(leftAt);
      }

      return right.item.id.localeCompare(left.item.id);
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/recommendation-rail.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/recommendation-rail.test.ts (4 tests)
 Test Files  1 passed (1)
```

Then type-check, because the new export is added to a service consumed across routes:
```
npm run typecheck
```
```
Found 0 errors.
```

### Step 5: Commit

Message:
```
feat(content): add a tag/author recommendation rail for published items
```

Files staged: `src/modules/content/application/content-service.ts`, `tests/unit/recommendation-rail.test.ts`

## Task 33: Offline PWA shell

Owner: frontend-contract-builder
Estimated: 4 min

### Files

- Create: `public/sw.js`, `src/modules/experience/ui/consumer/service-worker-registrar.tsx`
- Modify: `app/(okhor)/layout.tsx`
- Test: `tests/unit/service-worker.test.ts`

### Step 1: Write the failing test

File: `tests/unit/service-worker.test.ts` (create)

```tsx
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";

describe("offline app shell", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
  });

  it("ships a worker that caches navigations but never the API or media", () => {
    const source = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");

    expect(source).toContain('addEventListener("install"');
    expect(source).toContain('addEventListener("activate"');
    expect(source).toContain('addEventListener("fetch"');
    expect(source).toContain('request.mode === "navigate"');
    expect(source).toContain('startsWith("/api/")');
  });

  it("registers /sw.js when the browser supports a service worker", () => {
    const register = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    vi.stubEnv("NODE_ENV", "production");

    render(<ServiceWorkerRegistrar />);

    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("stays inert outside production and without service-worker support", () => {
    const register = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });

    render(<ServiceWorkerRegistrar />);

    expect(register).not.toHaveBeenCalled();
  });
});
```

### Step 2: Run to verify it fails

Command:
```
npm test -- tests/unit/service-worker.test.ts
```

Expected output (the module does not exist yet):
```
 ❯ tests/unit/service-worker.test.ts
   Error: Failed to resolve import "@/src/modules/experience/ui/consumer/service-worker-registrar"
```

### Step 3: Implement

File: `public/sw.js` (create) — a versioned app-shell worker. Navigations are network-first with a cached fallback; immutable build assets are cache-first; `/api/` and cross-origin requests are never intercepted. There is deliberately **no offline write queue** — that stays deferred (`ADR-007`, spec `§4.12`).

```js
// Okkhor offline app shell (ADR-007, P2). Bump CACHE_NAME on every deploy so activate() evicts
// superseded shells. No offline write queue: the app is read-through-cache only, per spec §4.12.
const CACHE_NAME = "okkhor-shell-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            return response;
          }),
      ),
    );
  }
});
```

File: `src/modules/experience/ui/consumer/service-worker-registrar.tsx` (create) — the client island that installs the worker. It renders nothing and is a no-op outside production or on browsers without service-worker support, so tests and the server render are untouched:

```tsx
"use client";

import { useEffect } from "react";

/**
 * Installs the offline app-shell service worker (`ADR-007`, P2). Mounted once from the okhor shell
 * layout; renders nothing. Skipped outside production and where the browser has no `serviceWorker`,
 * so the server render and the test environment are unaffected. Shell caching only — no offline
 * write queue (spec §4.12).
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return null;
}
```

File: `app/(okhor)/layout.tsx` (modify) — mount the registrar inside the shell root so every okhor route installs it:

```tsx
import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";
```

```tsx
      <div className="okhor-shell-root min-h-screen font-body antialiased">
        <ServiceWorkerRegistrar />
        {children}
      </div>
```

### Step 4: Run to verify pass

Command: `npm test -- tests/unit/service-worker.test.ts` (same as Step 2)

Expected output:
```
 ✓ tests/unit/service-worker.test.ts (3 tests)
 Test Files  1 passed (1)
```

Then type-check, because the layout is a shared server component:
```
npm run typecheck
```
```
Found 0 errors.
```

### Step 5: Commit

Message:
```
feat(experience): install an offline app-shell service worker
```

Files staged: `public/sw.js`, `src/modules/experience/ui/consumer/service-worker-registrar.tsx`, `app/(okhor)/layout.tsx`, `tests/unit/service-worker.test.ts`

<!-- END-OF-PLAN -->



