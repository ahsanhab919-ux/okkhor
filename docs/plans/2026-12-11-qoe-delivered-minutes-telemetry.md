# Plan: Playback QoE + Delivered-Minutes Telemetry (TQ)

Source: [2026-12-11-qoe-delivered-minutes-telemetry-design.md](../superpowers/specs/2026-12-11-qoe-delivered-minutes-telemetry-design.md) (the approved design; §4 the decisions log D1–D13, §6.1 the end-to-end flow, §6.2 the measurement schema, §6.3 the K2 stream, §6.4 the produce path, §6.5 the consumer, §6.6 the Postgres data model, §6.7 the cost model, §6.8 the admin surface, §7 the failure modes, §8 the testing posture, §10 the open questions, §11 the deferred work).
Created: 2026-12-11
Status: draft

## Summary

This plan delivers the **measurement layer** for the hybrid video split: a lane-tagged QoE summary per
playback session, durable through Cloudflare **K2**, and materialized into queryable Postgres rollups
the admin dashboard reads. It extends the existing `analytics` module rather than adding a parallel
stack — the same `qoe_summary` event name rides the existing beacon (`emitPlaybackEvent` →
`POST /api/analytics/events`), but a QoE record is **produced to K2 server-side** instead of written to
`analytics_events` (D6, D9). A leader-locked recurring job drains the K2 subscription, dedupes by a
deterministic session id, and upserts `qoe_sessions` plus `qoe_rollup_{minute,hour}` (D5, D10, D11).

The plan is thirteen file-disjoint tasks: the taxonomy and lane vocabulary, the numeric zod payload,
the config/rate seam, the K2 producer, the `recordEvent` branch, the route's server-stamped
`expectedLane`, the rollup math, the rollup repository, the K2 consumer, the recurring runner, the
migration with its RLS backstop, the dashboard panels, and the client emission. Every task is
independently shippable and each QoE path is **dark unless `QOE_K2_*` is configured** (§7, §9): the
route still answers `202`, the consumer tick is a no-op, and the dashboard shows no QoE — mirroring the
Stream lane's dark-unless-configured posture. Funnel events are untouched; a non-QoE event records
exactly as today (D9).

## Files (whole-plan)

- Create:
  - `src/modules/analytics/domain/qoe-types.ts` — `QOE_LANES`, `QoeLane`, `providerToLane`, `QoeSessionRecord`, `QoeRollupBucket` (Task 1)
  - `src/modules/analytics/domain/qoe-schemas.ts` — the numeric `qoe_summary` payload schema (Task 2)
  - `src/modules/analytics/domain/qoe-config.ts` — `resolveQoeConfig`, `resolveQoeEndpoint`, `resolveQoeRates` (Task 3)
  - `src/modules/analytics/domain/qoe-cost.ts` — `laneCost`, `deliveredHourCost` (Task 3)
  - `src/modules/analytics/infrastructure/qoe-k2-sink.ts` — the K2 producer and `getQoeSink` (Task 4)
  - `src/modules/episodes/application/episode-provider.ts` — `resolveEpisodeVideoProvider` (Task 6)
  - `src/modules/analytics/application/qoe-rollup.ts` — `minuteBucketStart`, `hourBucketStart`, `emptyRollupBucket`, `applyRecordToBucket` (Task 7)
  - `src/modules/analytics/infrastructure/qoe-rollup-repository.ts` — the `QoeRollupRepository` port, memory + Postgres drivers, `getQoeRollupRepository` (Task 8)
  - `src/modules/analytics/infrastructure/qoe-k2-consumer.ts` — `createQoeK2Consumer`, `getQoeConsumer` (Task 9)
  - `app/scheduler/qoe-rollup-runner.ts` — `runQoeRollup`, `createQoeRollupRecurringJob` (Task 10)
  - `supabase/migrations/20261211000000_qoe_telemetry.sql` — `qoe_sessions`, `qoe_rollup_minute`, `qoe_rollup_hour` with the RLS backstop (Task 11)
  - `src/modules/experience/ui/consumer/qoe-accumulator.ts` — the client-side QoE counters (Task 13)
- Modify:
  - `src/modules/analytics/domain/analytics-types.ts` — add `"qoe_summary"` to the taxonomy (Task 1)
  - `src/modules/analytics/domain/analytics-schemas.ts` — conditional QoE validation on `recordEventSchema` (Task 2)
  - `src/modules/analytics/application/analytics-service.ts` — the `qoe_summary` produce branch (Task 5)
  - `app/api/analytics/events/route.ts` — stamp `expectedLane` server-side (Task 6)
  - `app/scheduler/scheduled-jobs.ts` — register the QoE rollup job (Task 10)
  - `src/modules/analytics/application/analytics-dashboard.ts` — `buildQoeMetrics` (Task 12)
  - `src/modules/experience/ui/admin-console/admin-ops-screens.tsx` — the QoE panel on `AdminAnalyticsConsoleScreen` (Task 12)
  - `app/(staff)/admin-console/analytics/page.tsx` — await `buildQoeMetrics` and pass `qoe` (Task 12)
  - `src/modules/experience/ui/consumer/playback-events.ts` — add `"qoe_summary"` to `PLAYBACK_EVENT_NAMES` (Task 13)
  - `src/modules/experience/ui/consumer/watch-player.tsx` — accumulate the §6.2 counters and emit one summary (Task 13)
- Test:
  - `tests/unit/analytics-service.test.ts` — extend the taxonomy-length assertion 13 → 14 (Task 1)
  - `tests/unit/analytics-qoe-taxonomy.test.ts` — create (Task 1)
  - `tests/unit/analytics-qoe-schema.test.ts` — create (Task 2)
  - `tests/unit/qoe-config.test.ts` — create (Task 3)
  - `tests/unit/qoe-cost.test.ts` — create (Task 3)
  - `tests/unit/qoe-k2-sink.test.ts` — create (Task 4)
  - `tests/unit/analytics-qoe-service.test.ts` — create (Task 5)
  - `tests/integration/qoe-events-route.test.ts` — create (Task 6)
  - `tests/unit/qoe-rollup.test.ts` — create (Task 7)
  - `tests/unit/qoe-rollup-repository.test.ts` — create (Task 8)
  - `tests/unit/qoe-k2-consumer.test.ts` — create (Task 9)
  - `tests/integration/qoe-rollup-runner.test.ts` — create (Task 10)
  - `tests/postgres/rls-access-control.test.ts` — extend `BUSINESS_TABLES` (Task 11)
  - `tests/unit/analytics-dashboard-qoe.test.ts` — create (Task 12)
  - `tests/unit/qoe-accumulator.test.ts` — create (Task 13)
  - `tests/unit/analytics-dashboard.test.ts`, `tests/integration/analytics-events-route.test.ts` — **must stay green** through Tasks 1–12 (no change to the non-QoE path until the taxonomy grows in Task 1, and no behavior change there).

## Execution notes

- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]` —
  `app/(staff)/admin-console/analytics/page.tsx` and `app/api/.../[episodeId]/...` need quoting in a
  shell, though the `npm run test -- <path>` arguments below are test paths and are safe unquoted.
- **Order and parallelism.** Tasks 1, 3, 7, 11 touch disjoint files and can start immediately.
  **Task 2 depends on Task 1** (`QOE_LANES`); **Task 4 depends on Tasks 1 and 3** (`QoeLane`,
  `resolveQoeConfig`); **Task 5 depends on Tasks 1, 2, and 4** (the record type, the payload schema,
  the sink); **Task 6 depends on Tasks 1 and 5** (`providerToLane`, the `options` argument); **Task 8
  depends on Tasks 1 and 7** (`QoeSessionRecord`, the bucket math); **Task 9 depends on Task 3**
  (`resolveQoeConfig`); **Task 10 depends on Tasks 8 and 9** (the repository and the consumer); **Task
  12 depends on Tasks 3 and 8** (`QoeLaneSummary`, the cost math); **Task 13 depends on Task 1**
  (`QoeLane`). Run each task only after the ones it depends on are merged; within a dependency level
  the tasks are parallel-safe because no file appears in two tasks.
- **`ci` must not change colour.** Task 1 widens the taxonomy, so the pre-existing
  `expect(ANALYTICS_EVENT_NAMES).toHaveLength(13)` assertion in `tests/unit/analytics-service.test.ts`
  moves to `14` in the same task. Every other task is additive on the non-QoE path: the beacon, the
  record route, and the Postgres event log behave **exactly** as today for a non-QoE name (D9), and the
  existing analytics integration and unit suites stay green throughout.
- **API work (AGENTS.md).** Tasks 6 touches the `POST /api/analytics/events` contract. Read
  `postman/skills/api-engineer/SKILL.md` first. The route's contract is settled by the design: a
  `qoe_summary` still answers `202` with `{ event: { id } }`, a non-QoE event is unchanged, and a
  malformed QoE payload is the existing `400 ANALYTICS_VALIDATION_FAILED`. No Postman collection is
  checked in today; if one is added, this route joins it.
- **Coverage.** New source under `src/**` and `app/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`). Each task adds the test that exercises its
  new code; the K2 client, the rollup math, the cost math, and the accumulator are pure and fully
  unit-tested.
- **Secrets never reach a response, the client, or the bundle.** `resolveQoeConfig` and the K2
  producer/consumer are server-only; the resolved config (`QOE_K2_STREAM_ID`, `QOE_K2_SUBSCRIPTION_ID`,
  `QOE_K2_API_TOKEN`) is never returned, and `QOE_K2_API_TOKEN` is sent only in the server's
  `Authorization` header. The browser never carries `userId` (the route resolves it from the
  cookie) and never carries the K2 token. The client emits only the numeric §6.2 payload.
- **No commit beyond the task steps.** Each task ends in its own commit; the standing "never commit
  unless asked" still governs — treat the Step 5 messages as the intended history, not an instruction
  to push.

---

## Task 1: The QoE lane vocabulary and the `qoe_summary` taxonomy entry (D3, §6.2)

**Owner: backend-engineer**

`ANALYTICS_EVENT_NAMES` is the thirteen-name launch taxonomy with no numeric measurement, so a lane is
not even a value the schema can accept. This task adds the `qoe_summary` event name and, in a new
`qoe-types.ts`, the two-lane vocabulary (`hls`, `stream`) and the `provider → lane` mapping the route
and the rollup both need. Widening the taxonomy to fourteen names also breaks the pinned length
assertion, which this task updates in the same commit.

### Files

- Create `src/modules/analytics/domain/qoe-types.ts`
- Modify `src/modules/analytics/domain/analytics-types.ts`
- Modify `tests/unit/analytics-service.test.ts`
- Create `tests/unit/analytics-qoe-taxonomy.test.ts`

### Step 1: the failing test

**File:** `tests/unit/analytics-qoe-taxonomy.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { describe, expect, it } from "vitest";

import { providerToLane, QOE_LANES } from "@/src/modules/analytics/domain/qoe-types";

describe("the QoE lane vocabulary", () => {
  it("names exactly the two instrumented delivery lanes", () => {
    expect(QOE_LANES).toEqual(["hls", "stream"]);
  });

  it("maps a provider to the lane it is served on", () => {
    expect(providerToLane("hls")).toBe("hls");
    expect(providerToLane("stream")).toBe("stream");
  });

  it("has no lane for an uninstrumented provider", () => {
    expect(providerToLane("url")).toBeNull();
    expect(providerToLane(undefined)).toBeNull();
    expect(providerToLane(null)).toBeNull();
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/analytics-qoe-taxonomy.test.ts
```

Expected: the file fails to resolve `@/src/modules/analytics/domain/qoe-types` — the module does not
exist yet.

### Step 3: add the lane types and the taxonomy entry

**File:** `src/modules/analytics/domain/qoe-types.ts`

```ts
/**
 * The QoE lane vocabulary (TQ design §6.2). A lane is the delivery path a player mounted: the R2
 * self-hosted lane (`hls`) or the Cloudflare Stream lane (`stream`). The deprecated direct-URL
 * `file` lane is deliberately absent — it is not instrumented (§3).
 */
export const QOE_LANES = ["hls", "stream"] as const;

export type QoeLane = (typeof QOE_LANES)[number];

/**
 * Maps a stored `Episode.videoProvider` to the lane it should be served on (§6.2, §6.7). Anything
 * else — a plain `url`, or no provider — has no lane and is not measured.
 */
export function providerToLane(provider: string | null | undefined): QoeLane | null {
  if (provider === "hls") {
    return "hls";
  }

  if (provider === "stream") {
    return "stream";
  }

  return null;
}

/**
 * One playback session's QoE measurement (§6.2, §6.6). The client reports the numeric counters; the
 * route stamps `expectedLane` (from the episode's provider) and derives `laneMismatch`, and the
 * service resolves `userId` from the cookie — never from the client. `id` is the deterministic
 * session id, so a replayed K2 record is deduped (§6.5).
 */
export type QoeSessionRecord = {
  /** Deterministic id (the client `sessionId`); the `qoe_sessions` primary key (§6.5). */
  id: string;
  /** Groups the session; equals `id` today, kept explicit for a future client sequence. */
  sessionId: string;
  /** The acting member resolved from the cookie, or `null` for an anonymous viewer. */
  userId: string | null;
  episodeId: string | null;
  /** The lane the player reported it mounted. */
  lane: QoeLane;
  /** The lane the episode's provider implies, stamped server-side; `null` when the episode is unknown. */
  expectedLane: QoeLane | null;
  /** `true` when the played lane differs from the expected lane (§6.2, D7). */
  laneMismatch: boolean;
  startupMs: number;
  playedSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  renditionHeight: number;
  renditionSwitches: number;
  failures: number;
  completed: boolean;
  occurredAt: string;
};

/** A single `(bucket_start, lane, episode_id)` aggregate (§6.6). `episodeId: null` is the platform rollup. */
export type QoeRollupBucket = {
  bucketStart: string;
  lane: QoeLane;
  episodeId: string | null;
  sessions: number;
  deliveredSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};
```

**File:** `src/modules/analytics/domain/analytics-types.ts`

Append `"qoe_summary"` as the last entry of the taxonomy array (L5–19), so the enum accepts it:

```ts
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
  "playback_recovery",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
  "qoe_summary",
] as const;
```

**File:** `tests/unit/analytics-service.test.ts`

Update the pinned length assertion (L67–69) so the taxonomy now has fourteen names:

```ts
  it("covers the full fourteen-name launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(14);
  });
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/analytics-qoe-taxonomy.test.ts tests/unit/analytics-service.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the lane vocabulary passes, the taxonomy-length case now reads 14, and
`tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): add the QoE lane vocabulary and the qoe_summary taxonomy entry

Introduce the two-lane QoE vocabulary (`hls`, `stream`), the provider→lane mapping, and the
QoeSessionRecord/QoeRollupBucket domain types, and add `qoe_summary` to the launch taxonomy so a
numeric, lane-tagged measurement is valid (TQ design D3, §6.2).
```

**Files staged:**
`src/modules/analytics/domain/qoe-types.ts`,
`src/modules/analytics/domain/analytics-types.ts`,
`tests/unit/analytics-service.test.ts`,
`tests/unit/analytics-qoe-taxonomy.test.ts`

---

## Task 2: The `qoe_summary` payload schema (D7, §6.2)

**Owner: backend-engineer**

`recordEventSchema` accepts `properties` as an opaque record, so a QoE beacon could carry a string
`startupMs` or an unknown lane and still persist as `NaN`. This task adds a numeric payload schema and
folds a conditional check into `recordEventSchema`: when `name === "qoe_summary"` the properties must
match the §6.2 shape, and every other event's free-form properties stay untouched.

### Files

- Create `src/modules/analytics/domain/qoe-schemas.ts`
- Modify `src/modules/analytics/domain/analytics-schemas.ts`
- Create `tests/unit/analytics-qoe-schema.test.ts`

### Step 1: the failing test

**File:** `tests/unit/analytics-qoe-schema.test.ts`

Create the file with this content. It fails because the conditional check does not exist yet, so the
missing-field and non-numeric cases currently pass validation.

```ts
import { describe, expect, it } from "vitest";

import { recordEventSchema } from "@/src/modules/analytics/domain/analytics-schemas";

const VALID = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 2,
  rebufferSeconds: 3.5,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function parse(properties: unknown) {
  return recordEventSchema.safeParse({ name: "qoe_summary", sessionId: "s1", properties });
}

describe("the qoe_summary payload schema", () => {
  it("accepts a fully numeric payload", () => {
    expect(parse(VALID).success).toBe(true);
  });

  it("rejects a payload missing a required numeric field", () => {
    const rest = { ...VALID } as Record<string, unknown>;
    delete rest.startupMs;
    expect(parse(rest).success).toBe(false);
  });

  it("rejects a non-numeric startupMs", () => {
    expect(parse({ ...VALID, startupMs: "fast" }).success).toBe(false);
  });

  it("rejects an unknown lane", () => {
    expect(parse({ ...VALID, lane: "url" }).success).toBe(false);
  });

  it("rejects a negative counter", () => {
    expect(parse({ ...VALID, deliveredBytes: -1 }).success).toBe(false);
  });

  it("leaves a non-QoE event's free-form properties untouched", () => {
    expect(
      recordEventSchema.safeParse({
        name: "playback_start",
        sessionId: "s1",
        properties: { anything: true },
      }).success,
    ).toBe(true);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/analytics-qoe-schema.test.ts
```

Expected: the missing-field, non-numeric, unknown-lane, and negative-counter cases fail — the opaque
`properties` record accepts all of them today.

### Step 3: add the payload schema and its conditional validation

**File:** `src/modules/analytics/domain/qoe-schemas.ts`

```ts
import { z } from "zod";

import { QOE_LANES } from "@/src/modules/analytics/domain/qoe-types";

const nonNegativeNumber = z.number().finite().min(0);
const nonNegativeInteger = z.number().int().min(0);

/**
 * The `qoe_summary` event's numeric payload (TQ design §6.2). Every counter is a non-negative finite
 * number, so a malformed beacon is rejected at the route rather than persisted as `NaN`/`Infinity`;
 * `lane` is the lane the player mounted and `completed` is a boolean.
 */
export const qoeSummaryPropertiesSchema = z.object({
  lane: z.enum(QOE_LANES, { message: "A QoE lane must be one of hls, stream." }),
  startupMs: nonNegativeNumber,
  playedSeconds: nonNegativeNumber,
  deliveredBytes: nonNegativeNumber,
  rebufferCount: nonNegativeInteger,
  rebufferSeconds: nonNegativeNumber,
  renditionHeight: nonNegativeInteger,
  renditionSwitches: nonNegativeInteger,
  failures: nonNegativeInteger,
  completed: z.boolean(),
});

export type QoeSummaryProperties = z.infer<typeof qoeSummaryPropertiesSchema>;
```

**File:** `src/modules/analytics/domain/analytics-schemas.ts`

Add the import and fold a conditional check into `recordEventSchema`, so the whole file becomes:

```ts
import { z } from "zod";

import { ANALYTICS_EVENT_NAMES } from "@/src/modules/analytics/domain/analytics-types";
import { qoeSummaryPropertiesSchema } from "@/src/modules/analytics/domain/qoe-schemas";

/**
 * The event payload a browser or server emits. `userId` is deliberately absent — the route resolves
 * it from the session so a viewer cannot attribute events to another member. A `qoe_summary` carries
 * its numeric §6.2 measurement in `properties`, which is validated here; every other event keeps its
 * free-form, opaque properties.
 */
export const recordEventSchema = z
  .object({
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
  })
  .superRefine((value, ctx) => {
    if (value.name !== "qoe_summary") {
      return;
    }

    const result = qoeSummaryPropertiesSchema.safeParse(value.properties ?? {});

    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: "custom",
          message: `Invalid QoE property ${issue.path.join(".") || "(root)"}: ${issue.message}`,
          path: ["properties", ...issue.path],
        });
      }
    }
  });

export type RecordEventPayload = z.infer<typeof recordEventSchema>;
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/analytics-qoe-schema.test.ts tests/unit/analytics-service.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — every QoE case passes, the non-QoE case is untouched, and `tsc --noEmit` and
ESLint exit 0.

### Step 5: Commit

```
feat(analytics): validate the qoe_summary payload as a numeric §6.2 measurement

Add `qoeSummaryPropertiesSchema` and fold a conditional check into `recordEventSchema`, so a
`qoe_summary` must carry non-negative numeric counters and a `hls`/`stream` lane while every other
event keeps its free-form properties (TQ design D7, §6.2).
```

**Files staged:**
`src/modules/analytics/domain/qoe-schemas.ts`,
`src/modules/analytics/domain/analytics-schemas.ts`,
`tests/unit/analytics-qoe-schema.test.ts`

---

## Task 3: The QoE config resolver and the cost seam (D8, §6.7)

**Owner: backend-engineer**

The K2 sink and consumer need a stream id and a `K2 Produce`-scoped token, and the dashboard needs a
`$/delivered-hour`. Neither exists. This task adds `resolveQoeConfig` (mirroring `resolveStreamConfig`,
dark unless configured) and the pure cost math behind a seam, so a real Cloudflare billing feed can
replace the rate table later without touching callers.

### Files

- Create `src/modules/analytics/domain/qoe-config.ts`
- Create `src/modules/analytics/domain/qoe-cost.ts`
- Create `tests/unit/qoe-config.test.ts`
- Create `tests/unit/qoe-cost.test.ts`

### Step 1: the failing tests

**File:** `tests/unit/qoe-config.test.ts`

Create the file with this content.

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  resolveQoeConfig,
  resolveQoeEndpoint,
  resolveQoeRates,
} from "@/src/modules/analytics/domain/qoe-config";

describe("resolveQoeConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is undefined until the stream id, subscription id, and token are all set", () => {
    vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
    vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "");
    vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
    expect(resolveQoeConfig()).toBeUndefined();

    vi.stubEnv("QOE_K2_API_TOKEN", "");
    vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
    expect(resolveQoeConfig()).toBeUndefined();

    vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
    expect(resolveQoeConfig()).toEqual({
      streamId: "stream-1",
      subscriptionId: "sub-1",
      apiToken: "token-1",
    });
  });

  it("derives the K2 endpoint host from the stream id", () => {
    expect(resolveQoeEndpoint({ streamId: "abc123", subscriptionId: "sub-1", apiToken: "t" })).toBe(
      "https://abc123.k2.cloudflarestorage.com",
    );
  });
});

describe("resolveQoeRates", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults both rates to 0 when unset", () => {
    expect(resolveQoeRates()).toEqual({ r2EgressUsdPerGb: 0, streamUsdPerMinute: 0 });
  });

  it("reads both rates from the environment", () => {
    vi.stubEnv("QOE_R2_EGRESS_USD_PER_GB", "0.01");
    vi.stubEnv("QOE_STREAM_USD_PER_MINUTE", "0.005");
    expect(resolveQoeRates()).toEqual({ r2EgressUsdPerGb: 0.01, streamUsdPerMinute: 0.005 });
  });

  it("falls back to 0 on a malformed rate", () => {
    vi.stubEnv("QOE_R2_EGRESS_USD_PER_GB", "free");
    expect(resolveQoeRates().r2EgressUsdPerGb).toBe(0);
  });
});
```

**File:** `tests/unit/qoe-cost.test.ts`

Create the file with this content.

```ts
import { describe, expect, it } from "vitest";

import { deliveredHourCost, laneCost } from "@/src/modules/analytics/domain/qoe-cost";

const RATES = { r2EgressUsdPerGb: 0.01, streamUsdPerMinute: 0.005 };

describe("laneCost", () => {
  it("prices the R2 lane by delivered gigabytes", () => {
    // 2 GB × $0.01 = $0.02
    expect(laneCost("hls", { deliveredBytes: 2_000_000_000, deliveredSeconds: 600 }, RATES)).toBeCloseTo(
      0.02,
      10,
    );
  });

  it("prices the Stream lane by delivered minutes", () => {
    // 600 s = 10 min × $0.005 = $0.05
    expect(laneCost("stream", { deliveredBytes: 0, deliveredSeconds: 600 }, RATES)).toBeCloseTo(0.05, 10);
  });
});

describe("deliveredHourCost", () => {
  it("divides a lane's cost by its delivered hours", () => {
    // 3600 s = 1 h, 1 GB on the R2 lane = $0.01 → $0.01/h
    expect(
      deliveredHourCost("hls", { deliveredBytes: 1_000_000_000, deliveredSeconds: 3600 }, RATES),
    ).toBeCloseTo(0.01, 10);
  });

  it("reads as 0 for an empty window rather than NaN", () => {
    expect(deliveredHourCost("stream", { deliveredBytes: 0, deliveredSeconds: 0 }, RATES)).toBe(0);
  });
});
```

### Step 2: run them and watch them fail

```powershell
npm run test -- tests/unit/qoe-config.test.ts tests/unit/qoe-cost.test.ts
```

Expected: both files fail to resolve their modules — neither `qoe-config` nor `qoe-cost` exists yet.

### Step 3: add the config resolvers and the cost math

**File:** `src/modules/analytics/domain/qoe-config.ts`

```ts
/**
 * The QoE ingest configuration, resolved from the environment (TQ design §6.3). The QoE path is
 * dark unless this resolves, mirroring the Stream lane's dark-unless-configured posture: an
 * unconfigured environment records no QoE rather than failing at request time.
 */
export type QoeConfig = {
  /** The K2 stream id; the produce/consume host is derived from it. */
  streamId: string;
  /** The K2 subscription the rollup consumer drains (§6.5); created once on the stream. */
  subscriptionId: string;
  /** A `K2`-scoped API token (produce for the sink, consume for the runner); server-only. */
  apiToken: string;
};

export function resolveQoeConfig(): QoeConfig | undefined {
  const streamId = process.env.QOE_K2_STREAM_ID?.trim();
  const subscriptionId = process.env.QOE_K2_SUBSCRIPTION_ID?.trim();
  const apiToken = process.env.QOE_K2_API_TOKEN?.trim();

  if (!streamId || !subscriptionId || !apiToken) {
    return undefined;
  }

  return { streamId, subscriptionId, apiToken };
}

/** The K2 HTTP endpoint root for a stream (`§6.3`); the caller appends `/produce`, `/consume`, …. */
export function resolveQoeEndpoint(config: QoeConfig): string {
  return `https://${config.streamId}.k2.cloudflarestorage.com`;
}

/**
 * The cost rate table behind a seam (TQ design §6.7, D8); a real Cloudflare billing feed replaces
 * these later. Both rates default to `0` so an unconfigured environment computes a zero estimate
 * rather than throwing.
 */
export type QoeRates = {
  /** R2 egress price, US dollars per gigabyte delivered. */
  r2EgressUsdPerGb: number;
  /** Cloudflare Stream price, US dollars per delivered minute. */
  streamUsdPerMinute: number;
};

function readNonNegative(value: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(value ?? "");

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function resolveQoeRates(): QoeRates {
  return {
    r2EgressUsdPerGb: readNonNegative(process.env.QOE_R2_EGRESS_USD_PER_GB, 0),
    streamUsdPerMinute: readNonNegative(process.env.QOE_STREAM_USD_PER_MINUTE, 0),
  };
}
```

**File:** `src/modules/analytics/domain/qoe-cost.ts`

```ts
import { resolveQoeRates, type QoeRates } from "@/src/modules/analytics/domain/qoe-config";
import type { QoeLane } from "@/src/modules/analytics/domain/qoe-types";

const BYTES_PER_GIGABYTE = 1_000_000_000;

/** The delivered volume a lane's cost is computed over (§6.7). */
export type QoeTotals = {
  deliveredBytes: number;
  deliveredSeconds: number;
};

/**
 * The delivered cost of one lane for a period (TQ design §6.7, D8): the R2 lane is priced per
 * gigabyte delivered, the Stream lane per delivered minute. Bytes are retained on both lanes but
 * price only the R2 lane (the Stream lane's bytes are for cross-lane volume comparison).
 */
export function laneCost(lane: QoeLane, totals: QoeTotals, rates: QoeRates = resolveQoeRates()): number {
  if (lane === "stream") {
    return (totals.deliveredSeconds / 60) * rates.streamUsdPerMinute;
  }

  return (totals.deliveredBytes / BYTES_PER_GIGABYTE) * rates.r2EgressUsdPerGb;
}

/**
 * `$/delivered-hour` for a lane (TQ design §6.7): the lane's cost divided by its delivered hours.
 * `0` when nothing was delivered, so an empty window reads as free rather than `NaN`/`Infinity`.
 */
export function deliveredHourCost(
  lane: QoeLane,
  totals: QoeTotals,
  rates: QoeRates = resolveQoeRates(),
): number {
  if (totals.deliveredSeconds <= 0) {
    return 0;
  }

  return laneCost(lane, totals, rates) / (totals.deliveredSeconds / 3600);
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-config.test.ts tests/unit/qoe-cost.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): resolve the QoE ingest config and the delivered-cost seam

Add `resolveQoeConfig`/`resolveQoeEndpoint` (dark unless `QOE_K2_*` is set) and the config-driven
`resolveQoeRates` plus the pure `laneCost`/`deliveredHourCost` math, behind a seam a real billing feed
replaces later (TQ design D8, §6.3, §6.7).
```

**Files staged:**
`src/modules/analytics/domain/qoe-config.ts`,
`src/modules/analytics/domain/qoe-cost.ts`,
`tests/unit/qoe-config.test.ts`,
`tests/unit/qoe-cost.test.ts`

---

## Task 4: The K2 producer sink (D4, D6, §6.4)

**Owner: backend-engineer**

Nothing talks to K2 today. This task adds the thin producer that the `recordEvent` branch produces
through: it base64-encodes the record as the K2 record `content`, tags it with routing headers
(`event-type`, `lane`), reads K2's `{ success, error: { code, message, retryable } }` envelope, and
retries **only** when K2 reports `error.retryable === true` (e.g. `10211`) — never `10212`
(`retryable: false`, the unknown-outcome code), because a blind retry of an unknown-outcome request
risks a duplicate (K2 does not deduplicate). It is injectable, so tests mock `fetch`.

### Files

- Create `src/modules/analytics/infrastructure/qoe-k2-sink.ts`
- Create `tests/unit/qoe-k2-sink.test.ts`

### Step 1: the failing test

**File:** `tests/unit/qoe-k2-sink.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createQoeK2Sink } from "@/src/modules/analytics/infrastructure/qoe-k2-sink";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const CONFIG = { streamId: "stream-1", subscriptionId: "sub-1", apiToken: "token-1" };

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: "member-1",
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T00:00:00.000Z",
};

function okResponse() {
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}

function errorResponse(code: number, retryable: boolean, status: number) {
  return new Response(
    JSON.stringify({ success: false, error: { code, message: `K2 ${code}`, retryable } }),
    { status },
  );
}

describe("createQoeK2Sink", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("base64-encodes the record and tags it with the lane header", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(okResponse());

    await createQoeK2Sink(CONFIG).produce(RECORD);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] ?? [];
    expect(call[0]).toBe("https://stream-1.k2.cloudflarestorage.com/produce");
    const headers = (call[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer token-1");
    const body = JSON.parse((call[1]?.body as string) ?? "{}") as {
      records: { content: string; headers: Record<string, string> }[];
    };
    expect(body.records[0]?.headers).toEqual({ "event-type": "qoe_summary", lane: "hls" });
    const decoded = JSON.parse(
      Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
    ) as QoeSessionRecord;
    expect(decoded.id).toBe("sess-1");
  });

  it("retries a retryable K2 failure (10211) and then succeeds", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(errorResponse(10211, true, 503))
      .mockResolvedValueOnce(okResponse());

    await createQoeK2Sink(CONFIG).produce(RECORD);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry the unknown-outcome code (10212)", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(errorResponse(10212, false, 503));

    await expect(createQoeK2Sink(CONFIG).produce(RECORD)).rejects.toThrow(/K2 produce failed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("surfaces a terminal failure without retrying", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(errorResponse(10204, false, 400));

    await expect(createQoeK2Sink(CONFIG).produce(RECORD)).rejects.toThrow(/K2 produce failed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/qoe-k2-sink.test.ts
```

Expected: the file fails to resolve `@/src/modules/analytics/infrastructure/qoe-k2-sink` — the module
does not exist yet.

### Step 3: add the K2 producer sink

**File:** `src/modules/analytics/infrastructure/qoe-k2-sink.ts`

```ts
import { Buffer } from "node:buffer";

import { resolveQoeConfig, resolveQoeEndpoint, type QoeConfig } from "@/src/modules/analytics/domain/qoe-config";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

/** How many times a retryable produce is retried before it is surfaced as an error. */
export const QOE_SINK_MAX_ATTEMPTS = 3;

/** The QoE sink port — the one method the service calls, so tests inject a fake (§6.4). */
export type QoeSink = {
  produce(record: QoeSessionRecord): Promise<void>;
};

/** K2's produce error body (§6.4): `{ success: false, error: { code, message, retryable } }`. */
type ProduceError = { code?: number; message?: string; retryable?: boolean };
type ProduceBody = { success?: boolean; error?: ProduceError };

type ProduceAttempt = { ok: true } | { ok: false; retryable: boolean; detail: string };

/**
 * `true` when K2 says a failed produce may be retried unchanged. K2 states the decision explicitly
 * (`error.retryable`): `10212` ("unknown outcome" — the batch may or may not have been stored)
 * reports `retryable: false` and must **never** be retried, since K2 does not deduplicate (§6.4).
 * Only when K2 returns no error object do we fall back to the HTTP status for a transport-level
 * failure.
 */
function isRetryable(status: number, error: ProduceError | undefined): boolean {
  return error?.retryable ?? (status >= 500 || status === 408 || status === 429);
}

async function produceOnce(config: QoeConfig, record: QoeSessionRecord): Promise<ProduceAttempt> {
  const content = Buffer.from(JSON.stringify(record), "utf8").toString("base64");

  const response = await fetch(`${resolveQoeEndpoint(config)}/produce`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.apiToken}`,
    },
    body: JSON.stringify({
      records: [{ content, headers: { "event-type": "qoe_summary", lane: record.lane } }],
    }),
  });

  let body: ProduceBody = {};

  try {
    body = (await response.json()) as ProduceBody;
  } catch {
    // A non-JSON body is treated as an unlabelled transport failure.
  }

  if (response.ok && body.success !== false) {
    return { ok: true };
  }

  const error = body.error;
  const labelled = error?.code !== undefined ? ` (K2 ${error.code})` : "";

  return {
    ok: false,
    retryable: isRetryable(response.status, error),
    detail: error?.message || `HTTP ${response.status}${labelled}`,
  };
}

/**
 * The K2 producer for QoE records (TQ design §6.4). It base64-encodes the record as the K2 record
 * `content`, tags it with routing headers, and retries **only** a retryable failure (`10211`) — never
 * the unknown-outcome code (`10212`). It throws on a terminal failure, which the service surfaces.
 */
export function createQoeK2Sink(config: QoeConfig): QoeSink {
  return {
    async produce(record) {
      let lastDetail = "";

      for (let attempt = 1; attempt <= QOE_SINK_MAX_ATTEMPTS; attempt += 1) {
        const result = await produceOnce(config, record);

        if (result.ok) {
          return;
        }

        lastDetail = result.detail;

        if (!result.retryable) {
          break;
        }
      }

      throw new Error(`K2 produce failed: ${lastDetail}`);
    },
  };
}

/**
 * The process's QoE sink, or `null` when K2 is unconfigured (§7). A `null` sink leaves the QoE path
 * dark: the beacon is still accepted, but nothing is produced.
 */
export function getQoeSink(): QoeSink | null {
  const config = resolveQoeConfig();

  return config ? createQoeK2Sink(config) : null;
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-k2-sink.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the encode/tag case, the retry-then-succeed case, and the two no-retry cases
pass; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): produce QoE records to Cloudflare K2

Add the injectable K2 producer: base64-encode the record as the K2 `content`, tag it with the
`event-type`/`lane` routing headers, and retry only a retryable failure (`10211`) — never the
unknown-outcome code (`10212`) (TQ design D4, D6, §6.4).
```

**Files staged:**
`src/modules/analytics/infrastructure/qoe-k2-sink.ts`,
`tests/unit/qoe-k2-sink.test.ts`

---

## Task 5: Branch `recordEvent` onto the K2 sink (D9, §6.4)

**Owner: backend-engineer**

`recordEvent` writes every event to the Postgres event log. A `qoe_summary` must instead produce to
K2 and never touch `analytics_events` (D9). This task branches on the event name: a non-QoE event is
unchanged; a QoE event builds the durable `QoeSessionRecord` (computing `laneMismatch`) and produces
it, returning an event-shaped object whose `id` is the deterministic session id.

### Files

- Modify `src/modules/analytics/application/analytics-service.ts`
- Create `tests/unit/analytics-qoe-service.test.ts`

### Step 1: the failing test

**File:** `tests/unit/analytics-qoe-service.test.ts`

Create the file with this content. It fails because `recordEvent` currently writes a `qoe_summary` to
the analytics store and never calls the sink.

```ts
import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";

const PROPERTIES = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function configureSink() {
  vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
  vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
  vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
}

function producedRecord(fetchMock: { mock: { calls: unknown[][] } }, index = 0) {
  const call = (fetchMock.mock.calls[index] ?? []) as [string, { body?: string }?];
  const body = JSON.parse(call[1]?.body ?? "{}") as { records: { content: string }[] };
  return JSON.parse(
    Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
  ) as Record<string, unknown>;
}

describe("recordEvent (qoe_summary)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetAnalyticsStoreForTesting();
  });

  it("produces the record to K2 and never writes the analytics store", async () => {
    configureSink();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));

    const event = await recordEvent(
      { name: "qoe_summary", sessionId: "sess-1", episodeId: "ep-1", properties: PROPERTIES },
      "member-1",
      { expectedLane: "hls" },
    );

    expect(event.id).toBe("sess-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const record = producedRecord(fetchMock);
    expect(record.userId).toBe("member-1");
    expect(record.lane).toBe("hls");
    expect(record.expectedLane).toBe("hls");
    expect(record.laneMismatch).toBe(false);
  });

  it("flags a lane mismatch when the played lane differs from the expected lane", async () => {
    configureSink();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));

    await recordEvent(
      { name: "qoe_summary", sessionId: "sess-2", episodeId: "ep-1", properties: PROPERTIES },
      null,
      { expectedLane: "stream" },
    );

    expect(producedRecord(fetchMock).laneMismatch).toBe(true);
  });

  it("stays dark when the K2 sink is unconfigured", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const event = await recordEvent({
      name: "qoe_summary",
      sessionId: "sess-3",
      properties: PROPERTIES,
    });

    expect(event.id).toBe("sess-3");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed QoE payload before producing", async () => {
    configureSink();
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(
      recordEvent({ name: "qoe_summary", sessionId: "sess-4", properties: { lane: "hls" } }),
    ).rejects.toMatchObject({ code: "ANALYTICS_VALIDATION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/analytics-qoe-service.test.ts
```

Expected: the first two cases fail — `fetch` is never called and no record is produced (the event is
recorded to the in-memory analytics store instead); the dark and malformed cases already pass.

### Step 3: branch `recordEvent` onto the K2 sink

**File:** `src/modules/analytics/application/analytics-service.ts`

Replace the file's imports and `recordEvent` with the following (the parse helpers,
`countEventsByName`, and `countDistinctSessions` are unchanged). Add these imports beside the existing
ones:

```ts
import { qoeSummaryPropertiesSchema } from "@/src/modules/analytics/domain/qoe-schemas";
import type { QoeLane, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getQoeSink } from "@/src/modules/analytics/infrastructure/qoe-k2-sink";
```

`RecordEventPayload` is imported from the schemas module (add it to the existing type import from
`analytics-schemas`). Then add the option type and the record builder, and rewrite `recordEvent`:

```ts
/** Options the route passes for a `qoe_summary`: the lane the episode's provider implies (§6.2). */
export type RecordEventOptions = {
  expectedLane?: QoeLane | null;
};

/**
 * Builds the durable QoE record from a validated payload, stamping the server-authoritative lane
 * (§6.2). The payload was already validated by `recordEventSchema`; this re-parses it only to narrow
 * `properties` to its typed shape.
 */
export function buildQoeSessionRecord(
  parsed: RecordEventPayload,
  actorId: string | null,
  expectedLane: QoeLane | null,
): QoeSessionRecord {
  const properties = qoeSummaryPropertiesSchema.parse(parsed.properties ?? {});

  return {
    id: parsed.sessionId,
    sessionId: parsed.sessionId,
    userId: actorId,
    episodeId: parsed.episodeId ?? null,
    lane: properties.lane,
    expectedLane,
    laneMismatch: expectedLane !== null && properties.lane !== expectedLane,
    startupMs: properties.startupMs,
    playedSeconds: properties.playedSeconds,
    deliveredBytes: properties.deliveredBytes,
    rebufferCount: properties.rebufferCount,
    rebufferSeconds: properties.rebufferSeconds,
    renditionHeight: properties.renditionHeight,
    renditionSwitches: properties.renditionSwitches,
    failures: properties.failures,
    completed: properties.completed,
    occurredAt: parsed.occurredAt ?? new Date().toISOString(),
  };
}

/**
 * Records a measurement event. The client payload never carries `userId`; the caller passes the
 * resolved member id (or `null`) separately so event attribution cannot be spoofed.
 *
 * A `qoe_summary` takes a different path (D9): it is produced to K2 rather than written to the event
 * log. An unconfigured sink leaves the path dark — the beacon is accepted, nothing is produced. A
 * non-QoE event is recorded exactly as before.
 */
export async function recordEvent(
  input: RecordEventInput,
  actorId: string | null = null,
  options: RecordEventOptions = {},
): Promise<AnalyticsEvent> {
  const parsed = parseRecordEventInput(input);

  if (parsed.name === "qoe_summary") {
    const record = buildQoeSessionRecord(parsed, actorId, options.expectedLane ?? null);

    await getQoeSink()?.produce(record);

    return {
      id: record.id,
      name: "qoe_summary",
      userId: actorId,
      episodeId: record.episodeId,
      sessionId: record.sessionId,
      properties: parsed.properties ?? {},
      occurredAt: record.occurredAt,
    };
  }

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
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/analytics-qoe-service.test.ts tests/unit/analytics-service.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the QoE branch produces to K2, stays dark when unconfigured, rejects a malformed
payload, and the pre-existing service suite still passes; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): produce a qoe_summary to K2 instead of the event log

Branch `recordEvent` on the event name: a `qoe_summary` builds the deterministic QoeSessionRecord
(stamping `expectedLane` and `laneMismatch`) and produces it to K2, while every non-QoE event records
to Postgres exactly as before (TQ design D9, §6.4).
```

**Files staged:**
`src/modules/analytics/application/analytics-service.ts`,
`tests/unit/analytics-qoe-service.test.ts`

---

## Task 6: Server-stamp `expectedLane` on the record route (D7, §6.2)

**Owner: integration-engineer**

The route accepts a beacon and records it, but the server-authoritative `expectedLane` — the lane the
episode's provider implies — is unknown to it. This task adds a small episode lookup and stamps the
expected lane onto a `qoe_summary` before recording, so a viewer cannot claim an expected lane and a
silent fallback is observable. A non-QoE event passes through unchanged.

**Read `postman/skills/api-engineer/SKILL.md` first** — this task changes a JSON route's contract.

### Files

- Create `src/modules/episodes/application/episode-provider.ts`
- Modify `app/api/analytics/events/route.ts`
- Create `tests/integration/qoe-events-route.test.ts`

### Step 1: the failing test

**File:** `tests/integration/qoe-events-route.test.ts`

Create the file with this content. It fails because the route does not yet stamp `expectedLane`, so the
produced record has no `expectedLane`.

```ts
import { Buffer } from "node:buffer";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as eventsRoute } from "@/app/api/analytics/events/route";
import { countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { resetAnalyticsStoreForTesting } from "@/src/modules/analytics/infrastructure/analytics-store";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const EVENTS = "http://localhost/api/analytics/events";
const FULL_WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

const PROPERTIES = {
  lane: "hls",
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
};

function episode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Title",
    narrationLanguage: "en",
    accessLevel: "free",
    videoProvider: "stream",
    videoReference: "uid-1",
    durationSeconds: 300,
    discipline: "oceanography",
    notesEn: "Notes.",
    notesBn: "নোট।",
    tags: [],
    captionTracks: [],
    status: "published",
    approvedBy: "publisher-1",
    publishedAt: now,
    reviewedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function eventRequest(body: unknown) {
  return new NextRequest(EVENTS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function okResponse() {
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}

function configureSink() {
  vi.stubEnv("QOE_K2_STREAM_ID", "stream-1");
  vi.stubEnv("QOE_K2_SUBSCRIPTION_ID", "sub-1");
  vi.stubEnv("QOE_K2_API_TOKEN", "token-1");
}

function producedRecord(fetchMock: { mock: { calls: unknown[][] } }) {
  const call = (fetchMock.mock.calls[0] ?? []) as [string, { body?: string }?];
  const body = JSON.parse(call[1]?.body ?? "{}") as { records: { content: string }[] };
  return JSON.parse(
    Buffer.from(body.records[0]?.content ?? "", "base64").toString("utf8"),
  ) as Record<string, unknown>;
}

describe("qoe_summary over the analytics events route", () => {
  beforeEach(() => {
    resetAnalyticsStoreForTesting();
    resetEpisodeStoreForTesting();
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("stamps expectedLane from the episode provider and produces to K2 with 202", async () => {
    await getEpisodeRepository().saveEpisode(episode({ videoProvider: "stream" }));
    configureSink();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(okResponse());

    const response = await eventsRoute(
      eventRequest({ name: "qoe_summary", sessionId: "sess-1", episodeId: "ep-1", properties: PROPERTIES }),
    );

    expect(response.status).toBe(202);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const record = producedRecord(fetchMock);
    expect(record.expectedLane).toBe("stream");
    expect(record.laneMismatch).toBe(true); // the client reported "hls", the episode is on "stream"
    // It never touches the Postgres event log.
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([]);
  });

  it("still writes a non-QoE event straight to Postgres", async () => {
    const response = await eventsRoute(
      eventRequest({ name: "playback_start", sessionId: "sess-2", episodeId: "ep-1" }),
    );

    expect(response.status).toBe(202);
    await expect(countEventsByName(FULL_WINDOW)).resolves.toEqual([{ name: "playback_start", count: 1 }]);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/integration/qoe-events-route.test.ts
```

Expected: the first case fails — the produced record has `expectedLane: null` (the route does not look
the episode up); the non-QoE case already passes.

### Step 3: stamp the expected lane in the route

**File:** `src/modules/episodes/application/episode-provider.ts`

```ts
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";

/**
 * The `videoProvider` of an episode, or `null` when the episode does not exist. The QoE route uses it
 * to stamp the server-authoritative `expectedLane` onto a record (§6.2) — the client never reports
 * which lane the episode is *meant* to be served on.
 */
export async function resolveEpisodeVideoProvider(episodeId: string): Promise<string | null> {
  const episode = await getEpisodeRepository().getEpisodeById(episodeId);

  return episode?.videoProvider ?? null;
}
```

**File:** `app/api/analytics/events/route.ts`

Replace the whole file with:

```ts
import type { NextRequest } from "next/server";

import { analyticsErrorResponse, analyticsJson } from "@/src/modules/analytics/api/analytics-http";
import { recordEvent } from "@/src/modules/analytics/application/analytics-service";
import { providerToLane, type QoeLane } from "@/src/modules/analytics/domain/qoe-types";
import { resolveEpisodeVideoProvider } from "@/src/modules/episodes/application/episode-provider";

import { resolveOptionalAnalyticsActor } from "../analytics-actor";

export const runtime = "nodejs";

/** The body guard: only a `qoe_summary` needs the episode lookup that stamps `expectedLane`. */
function qoeSummaryEpisodeId(body: unknown): string | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }

  const candidate = body as { name?: unknown; episodeId?: unknown };

  if (candidate.name !== "qoe_summary" || typeof candidate.episodeId !== "string") {
    return null;
  }

  return candidate.episodeId;
}

/**
 * Records a measurement event. Public by design: player events must land even when the viewer is
 * signed out. The acting member is resolved from the cookie — never from the body — so attribution
 * cannot be spoofed. A `qoe_summary` additionally gets its `expectedLane` stamped from the episode's
 * provider, resolved server-side (§6.2).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveOptionalAnalyticsActor(request);
    const body = await request.json();
    const episodeId = qoeSummaryEpisodeId(body);
    const expectedLane: QoeLane | null = episodeId
      ? providerToLane(await resolveEpisodeVideoProvider(episodeId))
      : null;

    const event = await recordEvent(body, actor?.id ?? null, { expectedLane });

    return analyticsJson({ event: { id: event.id } }, { status: 202 });
  } catch (error) {
    return analyticsErrorResponse(error, request);
  }
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/integration/qoe-events-route.test.ts tests/integration/analytics-events-route.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the QoE case stamps `expectedLane: "stream"` and produces to K2, the non-QoE case
is unchanged, and the pre-existing analytics route suite still passes; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): stamp the server-authoritative expected lane on a qoe_summary

Look the episode's provider up in the route and stamp `expectedLane` onto a QoE record before
producing it, so a viewer cannot claim an expected lane and a silent lane fallback is observable
(TQ design D7, §6.2).
```

**Files staged:**
`src/modules/episodes/application/episode-provider.ts`,
`app/api/analytics/events/route.ts`,
`tests/integration/qoe-events-route.test.ts`

---

## Task 7: The QoE rollup math (D10, D11, §6.6)

**Owner: backend-engineer**

The consumer materializes each session into `(bucket_start, lane, episode_id)` aggregates (§6.6), but
nothing computes those buckets yet. This task adds the pure bucket math — truncate an instant to its
minute and hour, seed an empty bucket, and fold one session's measurement into a bucket — so the
repository and the runner share one definition of what a rollup row is. It is pure and fully unit
tested, so a wrong counter is caught here rather than after a tick.

### Files

- Create `src/modules/analytics/application/qoe-rollup.ts`
- Create `tests/unit/qoe-rollup.test.ts`

### Step 1: the failing test

**File:** `tests/unit/qoe-rollup.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { describe, expect, it } from "vitest";

import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
  minuteBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: null,
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 2,
  rebufferSeconds: 3.5,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T10:37:42.000Z",
};

describe("the bucket start", () => {
  it("truncates an instant to the minute", () => {
    expect(minuteBucketStart("2026-12-11T10:37:42.789Z")).toBe("2026-12-11T10:37:00.000Z");
  });

  it("truncates an instant to the hour", () => {
    expect(hourBucketStart("2026-12-11T10:37:42.789Z")).toBe("2026-12-11T10:00:00.000Z");
  });
});

describe("emptyRollupBucket", () => {
  it("starts every counter at zero", () => {
    expect(emptyRollupBucket("2026-12-11T10:37:00.000Z", "stream", null)).toEqual({
      bucketStart: "2026-12-11T10:37:00.000Z",
      lane: "stream",
      episodeId: null,
      sessions: 0,
      deliveredSeconds: 0,
      deliveredBytes: 0,
      rebufferCount: 0,
      rebufferSeconds: 0,
      failures: 0,
      completions: 0,
      mismatches: 0,
    });
  });
});

describe("applyRecordToBucket", () => {
  it("sums the delivered volume and tallies the quality events", () => {
    const bucket = applyRecordToBucket(
      emptyRollupBucket("2026-12-11T10:37:00.000Z", "hls", "ep-1"),
      RECORD,
    );

    expect(bucket.sessions).toBe(1);
    expect(bucket.deliveredSeconds).toBe(300);
    expect(bucket.deliveredBytes).toBe(2048);
    expect(bucket.rebufferCount).toBe(2);
    expect(bucket.rebufferSeconds).toBe(3.5);
    expect(bucket.completions).toBe(1);
    expect(bucket.mismatches).toBe(0);
  });

  it("is additive across two sessions and does not mutate the input", () => {
    const first = emptyRollupBucket("2026-12-11T10:37:00.000Z", "hls", "ep-1");
    const once = applyRecordToBucket(first, RECORD);
    const twice = applyRecordToBucket(once, {
      ...RECORD,
      id: "sess-2",
      laneMismatch: true,
      completed: false,
    });

    expect(first.sessions).toBe(0);
    expect(twice.sessions).toBe(2);
    expect(twice.deliveredSeconds).toBe(600);
    expect(twice.completions).toBe(1);
    expect(twice.mismatches).toBe(1);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/qoe-rollup.test.ts
```

Expected: the file fails to resolve `@/src/modules/analytics/application/qoe-rollup` — the module does
not exist yet.

### Step 3: add the bucket math

**File:** `src/modules/analytics/application/qoe-rollup.ts`

```ts
import type { QoeLane, QoeRollupBucket, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

/** Truncates an instant to the start of its minute (UTC), as an ISO-8601 string (§6.6). */
export function minuteBucketStart(occurredAt: string): string {
  const ms = Date.parse(occurredAt);

  return new Date(Math.floor(ms / MS_PER_MINUTE) * MS_PER_MINUTE).toISOString();
}

/** Truncates an instant to the start of its hour (UTC), as an ISO-8601 string (§6.6). */
export function hourBucketStart(occurredAt: string): string {
  const ms = Date.parse(occurredAt);

  return new Date(Math.floor(ms / MS_PER_HOUR) * MS_PER_HOUR).toISOString();
}

/**
 * A zeroed bucket for one `(bucket_start, lane, episode_id)` key (§6.6); `episodeId: null` is the
 * platform-wide rollup.
 */
export function emptyRollupBucket(
  bucketStart: string,
  lane: QoeLane,
  episodeId: string | null,
): QoeRollupBucket {
  return {
    bucketStart,
    lane,
    episodeId,
    sessions: 0,
    deliveredSeconds: 0,
    deliveredBytes: 0,
    rebufferCount: 0,
    rebufferSeconds: 0,
    failures: 0,
    completions: 0,
    mismatches: 0,
  };
}

/**
 * Folds one session's measurement into its bucket (§6.6): the session count and the delivered volume
 * are summed, and each quality event is tallied. Returns a new bucket (the input is not mutated), so
 * the caller always holds a deterministic value to upsert.
 */
export function applyRecordToBucket(
  bucket: QoeRollupBucket,
  record: QoeSessionRecord,
): QoeRollupBucket {
  return {
    ...bucket,
    sessions: bucket.sessions + 1,
    deliveredSeconds: bucket.deliveredSeconds + record.playedSeconds,
    deliveredBytes: bucket.deliveredBytes + record.deliveredBytes,
    rebufferCount: bucket.rebufferCount + record.rebufferCount,
    rebufferSeconds: bucket.rebufferSeconds + record.rebufferSeconds,
    failures: bucket.failures + record.failures,
    completions: bucket.completions + (record.completed ? 1 : 0),
    mismatches: bucket.mismatches + (record.laneMismatch ? 1 : 0),
  };
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-rollup.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the truncation, empty-seed, and fold cases pass; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): add the QoE rollup bucket math

Add the pure bucket math the consumer materializes with — `minuteBucketStart`/`hourBucketStart`,
`emptyRollupBucket`, and `applyRecordToBucket` — so one definition of a `(bucket_start, lane,
episode_id)` aggregate is shared by the repository and the runner (TQ design D10, D11, §6.6).
```

**Files staged:**
`src/modules/analytics/application/qoe-rollup.ts`,
`tests/unit/qoe-rollup.test.ts`

---

## Task 8: The QoE rollup repository (D11, §6.5, §6.6)

**Owner: backend-engineer**

The runner needs to dedupe by the deterministic session id (an at-least-once K2 subscription re-delivers
a batch, §6.5) and to materialize the rollups the dashboard reads (§6.8). This task adds the
`QoeRollupRepository` port with an in-memory driver and a Postgres driver selected by env, mirroring the
analytics repository's driver seam: `upsertSession` inserts a new session once (`ON CONFLICT DO NOTHING`)
and `incrementRollups` adds bucket deltas into the minute and hour tables.

### Files

- Create `src/modules/analytics/infrastructure/qoe-rollup-repository.ts`
- Create `tests/unit/qoe-rollup-repository.test.ts`

### Step 1: the failing test

**File:** `tests/unit/qoe-rollup-repository.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { beforeEach, describe, expect, it } from "vitest";

import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
  type QoeRollupWrite,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

function record(overrides: Partial<QoeSessionRecord> = {}): QoeSessionRecord {
  return {
    id: "sess-1",
    sessionId: "sess-1",
    userId: "member-1",
    episodeId: "ep-1",
    lane: "hls",
    expectedLane: "hls",
    laneMismatch: false,
    startupMs: 1200,
    playedSeconds: 300,
    deliveredBytes: 2048,
    rebufferCount: 1,
    rebufferSeconds: 2,
    renditionHeight: 720,
    renditionSwitches: 1,
    failures: 0,
    completed: true,
    occurredAt: "2026-12-11T10:37:42.000Z",
    ...overrides,
  };
}

/** The hourly deltas one session contributes: its own episode and the platform rollup. */
function hourWrites(value: QoeSessionRecord): QoeRollupWrite[] {
  const start = hourBucketStart(value.occurredAt);

  return [
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(start, value.lane, value.episodeId), value),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(start, value.lane, null), value),
    },
  ];
}

describe("the QoE rollup repository", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("inserts a session once and reports a replay", async () => {
    const repository = getQoeRollupRepository();

    expect(await repository.upsertSession(record())).toBe(true);
    expect(await repository.upsertSession(record())).toBe(false);
  });

  it("folds sessions into the platform rollup and the per-episode rollup", async () => {
    const repository = getQoeRollupRepository();
    const first = record();
    await repository.upsertSession(first);
    await repository.incrementRollups(hourWrites(first));

    const second = record({ id: "sess-2", completed: false, laneMismatch: true });
    await repository.upsertSession(second);
    await repository.incrementRollups(hourWrites(second));

    const summary = await repository.qoeSummary(WINDOW);

    expect(summary.platform).toHaveLength(1);
    expect(summary.platform[0]).toMatchObject({
      lane: "hls",
      episodeId: null,
      sessions: 2,
      deliveredSeconds: 600,
      deliveredBytes: 4096,
      completions: 1,
      mismatches: 1,
    });
    expect(summary.sessions).toHaveLength(2);

    expect(await repository.perEpisodeQoe(WINDOW)).toEqual([
      {
        episodeId: "ep-1",
        sessions: 2,
        deliveredSeconds: 600,
        deliveredBytes: 4096,
        rebufferCount: 2,
        rebufferSeconds: 4,
        failures: 0,
        completions: 1,
        mismatches: 1,
      },
    ]);
  });

  it("narrows the summary to one lane", async () => {
    const repository = getQoeRollupRepository();
    const hls = record();
    await repository.upsertSession(hls);
    await repository.incrementRollups(hourWrites(hls));

    const stream = record({ id: "sess-2", lane: "stream" });
    await repository.upsertSession(stream);
    await repository.incrementRollups(hourWrites(stream));

    const summary = await repository.qoeSummary(WINDOW, "stream");

    expect(summary.platform).toHaveLength(1);
    expect(summary.platform[0]?.lane).toBe("stream");
    expect(summary.sessions).toHaveLength(1);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/qoe-rollup-repository.test.ts
```

Expected: the file fails to resolve `@/src/modules/analytics/infrastructure/qoe-rollup-repository` — the
module does not exist yet.

### Step 3: add the rollup repository

**File:** `src/modules/analytics/infrastructure/qoe-rollup-repository.ts`

```ts
import type { Pool } from "pg";

import { emptyRollupBucket } from "@/src/modules/analytics/application/qoe-rollup";
import type { AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";
import type { QoeLane, QoeRollupBucket, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

/**
 * The stored stand-in for a platform-wide rollup row. Postgres treats `NULL`s as distinct in a unique
 * key, so `episode_id` is `NOT NULL` and this sentinel marks the platform rollup; it is mapped back to
 * `null` on read, so the domain type keeps `episodeId: string | null` (§6.6).
 */
export const PLATFORM_EPISODE_SENTINEL = "\u0000platform";

/** Which rollup table a delta targets (§6.6). */
export type QoeRollupGranularity = "minute" | "hour";

/** One bucket delta to add into a rollup table. */
export type QoeRollupWrite = {
  granularity: QoeRollupGranularity;
  bucket: QoeRollupBucket;
};

/** The platform-wide rollup plus the raw sessions overlapping a window (§6.8). */
export type QoeSummary = {
  /** The `episode_id IS NULL` hourly rollup, one bucket per lane. */
  platform: QoeRollupBucket[];
  /** The raw session measurements in the window — the source of the startup/rendition percentiles. */
  sessions: QoeSessionRecord[];
};

/** One episode's QoE totals across the window (§6.8) — a drill-down row. */
export type QoeEpisodeSummary = {
  episodeId: string;
  sessions: number;
  deliveredSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};

/** The persistence port for materialized QoE (§6.5, §6.6, §6.8). */
export type QoeRollupRepository = {
  /** Inserts a session if its deterministic id is new; returns whether it was inserted (§6.5). */
  upsertSession(record: QoeSessionRecord): Promise<boolean>;
  /** Adds one or more bucket deltas into their rollup tables (§6.6). */
  incrementRollups(writes: QoeRollupWrite[]): Promise<void>;
  /** The platform rollup and the raw sessions overlapping the window, optionally one lane. */
  qoeSummary(window: AnalyticsWindow, lane?: QoeLane): Promise<QoeSummary>;
  /** Per-episode totals over the window, optionally limited to `episodeIds` (§6.8). */
  perEpisodeQoe(window: AnalyticsWindow, episodeIds?: string[]): Promise<QoeEpisodeSummary[]>;
};

type QoeRollupStore = {
  sessions: Map<string, QoeSessionRecord>;
  minute: Map<string, QoeRollupBucket>;
  hour: Map<string, QoeRollupBucket>;
};

declare global {
  var __okkhorQoeRollupStore: QoeRollupStore | undefined;
  var __okkhorMemoryQoeRollupRepository: QoeRollupRepository | undefined;
  var __okkhorPostgresQoeRollupRepository: QoeRollupRepository | undefined;
}

function createStore(): QoeRollupStore {
  return { sessions: new Map(), minute: new Map(), hour: new Map() };
}

/** A deterministic key for a bucket; the platform rollup keys on the sentinel. */
function rollupKey(bucket: QoeRollupBucket): string {
  return `${bucket.bucketStart}|${bucket.lane}|${bucket.episodeId ?? PLATFORM_EPISODE_SENTINEL}`;
}

/** Adds a delta bucket's counters onto a base bucket, leaving the identity fields intact. */
function addBuckets(base: QoeRollupBucket, delta: QoeRollupBucket): QoeRollupBucket {
  return {
    ...base,
    sessions: base.sessions + delta.sessions,
    deliveredSeconds: base.deliveredSeconds + delta.deliveredSeconds,
    deliveredBytes: base.deliveredBytes + delta.deliveredBytes,
    rebufferCount: base.rebufferCount + delta.rebufferCount,
    rebufferSeconds: base.rebufferSeconds + delta.rebufferSeconds,
    failures: base.failures + delta.failures,
    completions: base.completions + delta.completions,
    mismatches: base.mismatches + delta.mismatches,
  };
}

/** A half-open `[since, until)` test on a stored instant or bucket-start string. */
function inWindow(instant: string, window: AnalyticsWindow): boolean {
  return instant >= window.since && instant < window.until;
}

/** Sorts per-episode rows by `episodeId` ascending — a stable dashboard order. */
function compareEpisodeRows(left: QoeEpisodeSummary, right: QoeEpisodeSummary): number {
  if (left.episodeId === right.episodeId) {
    return 0;
  }

  return left.episodeId < right.episodeId ? -1 : 1;
}

function createMemoryQoeRollupRepository(): QoeRollupRepository {
  return {
    async upsertSession(record) {
      const store = getQoeRollupStore();

      if (store.sessions.has(record.id)) {
        return false;
      }

      store.sessions.set(record.id, record);

      return true;
    },
    async incrementRollups(writes) {
      const store = getQoeRollupStore();

      for (const { granularity, bucket } of writes) {
        const table = granularity === "hour" ? store.hour : store.minute;
        const key = rollupKey(bucket);
        const base =
          table.get(key) ?? emptyRollupBucket(bucket.bucketStart, bucket.lane, bucket.episodeId);
        table.set(key, addBuckets(base, bucket));
      }
    },
    async qoeSummary(window, lane) {
      const store = getQoeRollupStore();
      const platform = Array.from(store.hour.values()).filter(
        (bucket) =>
          bucket.episodeId === null &&
          inWindow(bucket.bucketStart, window) &&
          (lane === undefined || bucket.lane === lane),
      );
      const sessions = Array.from(store.sessions.values()).filter(
        (session) =>
          inWindow(session.occurredAt, window) && (lane === undefined || session.lane === lane),
      );

      return { platform, sessions };
    },
    async perEpisodeQoe(window, episodeIds) {
      const store = getQoeRollupStore();
      const totals = new Map<string, QoeEpisodeSummary>();

      for (const bucket of store.hour.values()) {
        const episodeId = bucket.episodeId;

        if (episodeId === null || !inWindow(bucket.bucketStart, window)) {
          continue;
        }

        if (episodeIds !== undefined && !episodeIds.includes(episodeId)) {
          continue;
        }

        const current =
          totals.get(episodeId) ?? {
            episodeId,
            sessions: 0,
            deliveredSeconds: 0,
            deliveredBytes: 0,
            rebufferCount: 0,
            rebufferSeconds: 0,
            failures: 0,
            completions: 0,
            mismatches: 0,
          };

        current.sessions += bucket.sessions;
        current.deliveredSeconds += bucket.deliveredSeconds;
        current.deliveredBytes += bucket.deliveredBytes;
        current.rebufferCount += bucket.rebufferCount;
        current.rebufferSeconds += bucket.rebufferSeconds;
        current.failures += bucket.failures;
        current.completions += bucket.completions;
        current.mismatches += bucket.mismatches;
        totals.set(episodeId, current);
      }

      return Array.from(totals.values()).sort(compareEpisodeRows);
    },
  };
}

type QoeSessionRow = {
  id: string;
  user_id: string | null;
  episode_id: string | null;
  lane: string;
  expected_lane: string | null;
  lane_mismatch: boolean;
  startup_ms: number;
  played_seconds: number;
  delivered_bytes: number;
  rebuffer_count: number;
  rebuffer_seconds: number;
  rendition_height: number;
  rendition_switches: number;
  failures: number;
  completed: boolean;
  occurred_at: Date | string;
};

type QoeRollupRow = {
  bucket_start: Date | string;
  lane: string;
  episode_id: string;
  sessions: number;
  delivered_seconds: number;
  delivered_bytes: number;
  rebuffer_count: number;
  rebuffer_seconds: number;
  failures: number;
  completions: number;
  mismatches: number;
};

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapSessionRow(row: QoeSessionRow): QoeSessionRecord {
  return {
    id: row.id,
    sessionId: row.id,
    userId: row.user_id,
    episodeId: row.episode_id,
    lane: row.lane as QoeLane,
    expectedLane: (row.expected_lane as QoeLane | null) ?? null,
    laneMismatch: row.lane_mismatch,
    startupMs: Number(row.startup_ms),
    playedSeconds: Number(row.played_seconds),
    deliveredBytes: Number(row.delivered_bytes),
    rebufferCount: row.rebuffer_count,
    rebufferSeconds: Number(row.rebuffer_seconds),
    renditionHeight: row.rendition_height,
    renditionSwitches: row.rendition_switches,
    failures: row.failures,
    completed: row.completed,
    occurredAt: toIso(row.occurred_at),
  };
}

function mapRollupRow(row: QoeRollupRow): QoeRollupBucket {
  return {
    bucketStart: toIso(row.bucket_start),
    lane: row.lane as QoeLane,
    episodeId: row.episode_id === PLATFORM_EPISODE_SENTINEL ? null : row.episode_id,
    sessions: row.sessions,
    deliveredSeconds: Number(row.delivered_seconds),
    deliveredBytes: Number(row.delivered_bytes),
    rebufferCount: row.rebuffer_count,
    rebufferSeconds: Number(row.rebuffer_seconds),
    failures: row.failures,
    completions: row.completions,
    mismatches: row.mismatches,
  };
}

function createPostgresQoeRollupRepository(pool: Pool): QoeRollupRepository {
  return {
    async upsertSession(record) {
      const result = await pool.query(
        `
          INSERT INTO qoe_sessions (
            id, user_id, episode_id, lane, expected_lane, lane_mismatch, startup_ms,
            played_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, rendition_height,
            rendition_switches, failures, completed, occurred_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
          ON CONFLICT (id) DO NOTHING
        `,
        [
          record.id,
          record.userId,
          record.episodeId,
          record.lane,
          record.expectedLane,
          record.laneMismatch,
          record.startupMs,
          record.playedSeconds,
          record.deliveredBytes,
          record.rebufferCount,
          record.rebufferSeconds,
          record.renditionHeight,
          record.renditionSwitches,
          record.failures,
          record.completed,
          record.occurredAt,
        ],
      );

      return (result.rowCount ?? 0) > 0;
    },
    async incrementRollups(writes) {
      for (const { granularity, bucket } of writes) {
        const table = granularity === "hour" ? "qoe_rollup_hour" : "qoe_rollup_minute";

        await pool.query(
          `
            INSERT INTO ${table} (
              bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
              rebuffer_count, rebuffer_seconds, failures, completions, mismatches
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            ON CONFLICT (bucket_start, lane, episode_id) DO UPDATE SET
              sessions = ${table}.sessions + EXCLUDED.sessions,
              delivered_seconds = ${table}.delivered_seconds + EXCLUDED.delivered_seconds,
              delivered_bytes = ${table}.delivered_bytes + EXCLUDED.delivered_bytes,
              rebuffer_count = ${table}.rebuffer_count + EXCLUDED.rebuffer_count,
              rebuffer_seconds = ${table}.rebuffer_seconds + EXCLUDED.rebuffer_seconds,
              failures = ${table}.failures + EXCLUDED.failures,
              completions = ${table}.completions + EXCLUDED.completions,
              mismatches = ${table}.mismatches + EXCLUDED.mismatches
          `,
          [
            bucket.bucketStart,
            bucket.lane,
            bucket.episodeId ?? PLATFORM_EPISODE_SENTINEL,
            bucket.sessions,
            bucket.deliveredSeconds,
            bucket.deliveredBytes,
            bucket.rebufferCount,
            bucket.rebufferSeconds,
            bucket.failures,
            bucket.completions,
            bucket.mismatches,
          ],
        );
      }
    },
    async qoeSummary({ since, until }, lane) {
      const rollupParams: unknown[] = [since, until, PLATFORM_EPISODE_SENTINEL];
      let rollupLaneFilter = "";

      if (lane) {
        rollupParams.push(lane);
        rollupLaneFilter = ` AND lane = $${rollupParams.length}`;
      }

      const rollups = await pool.query<QoeRollupRow>(
        `
          SELECT bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
                 rebuffer_count, rebuffer_seconds, failures, completions, mismatches
          FROM qoe_rollup_hour
          WHERE bucket_start >= $1 AND bucket_start < $2 AND episode_id = $3${rollupLaneFilter}
          ORDER BY bucket_start ASC, lane ASC
        `,
        rollupParams,
      );

      const sessionParams: unknown[] = [since, until];
      let sessionLaneFilter = "";

      if (lane) {
        sessionParams.push(lane);
        sessionLaneFilter = ` AND lane = $${sessionParams.length}`;
      }

      const sessions = await pool.query<QoeSessionRow>(
        `
          SELECT id, user_id, episode_id, lane, expected_lane, lane_mismatch, startup_ms,
                 played_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, rendition_height,
                 rendition_switches, failures, completed, occurred_at
          FROM qoe_sessions
          WHERE occurred_at >= $1 AND occurred_at < $2${sessionLaneFilter}
          ORDER BY occurred_at ASC
        `,
        sessionParams,
      );

      return {
        platform: rollups.rows.map(mapRollupRow),
        sessions: sessions.rows.map(mapSessionRow),
      };
    },
    async perEpisodeQoe({ since, until }, episodeIds) {
      const params: unknown[] = [since, until, PLATFORM_EPISODE_SENTINEL];
      let episodeFilter = "";

      if (episodeIds !== undefined) {
        params.push(episodeIds);
        episodeFilter = ` AND episode_id = ANY($${params.length}::text[])`;
      }

      const { rows } = await pool.query<QoeRollupRow>(
        `
          SELECT bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes,
                 rebuffer_count, rebuffer_seconds, failures, completions, mismatches
          FROM qoe_rollup_hour
          WHERE bucket_start >= $1 AND bucket_start < $2 AND episode_id <> $3${episodeFilter}
        `,
        params,
      );

      const totals = new Map<string, QoeEpisodeSummary>();

      for (const bucket of rows.map(mapRollupRow)) {
        const episodeId = bucket.episodeId;

        if (episodeId === null) {
          continue;
        }

        const current =
          totals.get(episodeId) ?? {
            episodeId,
            sessions: 0,
            deliveredSeconds: 0,
            deliveredBytes: 0,
            rebufferCount: 0,
            rebufferSeconds: 0,
            failures: 0,
            completions: 0,
            mismatches: 0,
          };

        current.sessions += bucket.sessions;
        current.deliveredSeconds += bucket.deliveredSeconds;
        current.deliveredBytes += bucket.deliveredBytes;
        current.rebufferCount += bucket.rebufferCount;
        current.rebufferSeconds += bucket.rebufferSeconds;
        current.failures += bucket.failures;
        current.completions += bucket.completions;
        current.mismatches += bucket.mismatches;
        totals.set(episodeId, current);
      }

      return Array.from(totals.values()).sort(compareEpisodeRows);
    },
  };
}

function getQoeRollupStore(): QoeRollupStore {
  if (!globalThis.__okkhorQoeRollupStore) {
    globalThis.__okkhorQoeRollupStore = createStore();
  }

  return globalThis.__okkhorQoeRollupStore;
}

export function getMemoryQoeRollupRepository(): QoeRollupRepository {
  if (!globalThis.__okkhorMemoryQoeRollupRepository) {
    globalThis.__okkhorMemoryQoeRollupRepository = createMemoryQoeRollupRepository();
  }

  return globalThis.__okkhorMemoryQoeRollupRepository;
}

export function getPostgresQoeRollupRepository(): QoeRollupRepository {
  if (!globalThis.__okkhorPostgresQoeRollupRepository) {
    globalThis.__okkhorPostgresQoeRollupRepository = createPostgresQoeRollupRepository(
      getSharedPostgresPool(),
    );
  }

  return globalThis.__okkhorPostgresQoeRollupRepository;
}

type QoeRollupStorageDriver = "auto" | "memory" | "postgres";

function getQoeRollupStorageDriver(): QoeRollupStorageDriver {
  const driver = process.env.QOE_ROLLUP_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getQoeRollupRepository(): QoeRollupRepository {
  const driver = getQoeRollupStorageDriver();

  if (driver === "memory") {
    return getMemoryQoeRollupRepository();
  }

  if (driver === "postgres") {
    return getPostgresQoeRollupRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryQoeRollupRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresQoeRollupRepository();
  }

  throw new Error(
    "QoE rollup storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set QOE_ROLLUP_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}

export function resetQoeRollupStoreForTesting(): void {
  globalThis.__okkhorQoeRollupStore = createStore();
  globalThis.__okkhorMemoryQoeRollupRepository = createMemoryQoeRollupRepository();
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-rollup-repository.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the idempotency, rollup-fold, and lane-filter cases pass; `tsc --noEmit` and
ESLint exit 0.

### Step 5: Commit

```
feat(analytics): materialize QoE into a memory/Postgres rollup repository

Add the `QoeRollupRepository` port — an idempotent `upsertSession` (ON CONFLICT DO NOTHING), an
additive `incrementRollups`, and the `qoeSummary`/`perEpisodeQoe` reads — with memory and Postgres
drivers selected by env, so a replayed K2 batch never double-counts (TQ design D11, §6.5, §6.6).
```

**Files staged:**
`src/modules/analytics/infrastructure/qoe-rollup-repository.ts`,
`tests/unit/qoe-rollup-repository.test.ts`

---

## Task 9: The K2 consumer client (D5, §6.5)

**Owner: backend-engineer**

The producer writes to K2 but nothing reads it back. This task adds the consumer: one bounded
`/consume` call that decodes the base64 records, a `null` batch token when the stream is empty (so the
runner has nothing to settle), and `ack`/`nack` for the runner to settle a batch. It reads its
configuration from the same env via `resolveQoeConfig`, so it is dark unless K2 is configured, and its
tests mock `fetch`.

### Files

- Create `src/modules/analytics/infrastructure/qoe-k2-consumer.ts`
- Create `tests/unit/qoe-k2-consumer.test.ts`

### Step 1: the failing test

**File:** `tests/unit/qoe-k2-consumer.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { Buffer } from "node:buffer";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  createQoeK2Consumer,
  QOE_CONSUMER_WORKER_ID,
} from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";

const CONFIG = { streamId: "stream-1", subscriptionId: "sub-1", apiToken: "token-1" };

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: "member-1",
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T00:00:00.000Z",
};

function content(value: QoeSessionRecord): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

function consumeResponse(records: { content: string }[], batchId: string | null = "batch-1") {
  return new Response(
    JSON.stringify({
      result: { batch_id: batchId, leased_until_ms: 1790165100000, records },
      success: true,
      errors: [],
      messages: [],
    }),
    { status: 200 },
  );
}

describe("createQoeK2Consumer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("decodes a batch's base64 records and returns the batch token", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(consumeResponse([{ content: content(RECORD) }]));

    const batch = await createQoeK2Consumer(CONFIG).consume();

    expect(batch.batchId).toBe("batch-1");
    expect(batch.records).toHaveLength(1);
    expect(batch.records[0]?.id).toBe("sess-1");
    const call = fetchMock.mock.calls[0] ?? [];
    expect(call[0]).toBe("https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/consume");
    const headers = (call[1]?.headers ?? {}) as Record<string, string>;
    expect(headers.authorization).toBe("Bearer token-1");
    const body = JSON.parse((call[1]?.body as string) ?? "{}") as Record<string, unknown>;
    expect(body).toEqual({ worker_id: QOE_CONSUMER_WORKER_ID, max_records: 10_000 });
  });

  it("returns a null batch token when the stream is empty", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(consumeResponse([], null));

    const batch = await createQoeK2Consumer(CONFIG).consume();

    expect(batch.batchId).toBeNull();
    expect(batch.records).toEqual([]);
  });

  it("settles a batch by worker id on the subscription's ack and nack paths", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const consumer = createQoeK2Consumer(CONFIG);

    await consumer.ack("batch-1");
    await consumer.nack("batch-1");

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/batches/batch-1/ack",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://stream-1.k2.cloudflarestorage.com/subscriptions/sub-1/batches/batch-1/nack",
    );
    const body = JSON.parse(
      ((fetchMock.mock.calls[0]?.[1] as { body: string }).body),
    ) as Record<string, unknown>;
    expect(body).toEqual({ worker_id: QOE_CONSUMER_WORKER_ID });
  });

  it("surfaces a transport failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 503 }));

    await expect(createQoeK2Consumer(CONFIG).consume()).rejects.toThrow(/K2 consume failed/);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/qoe-k2-consumer.test.ts
```

Expected: the file fails to resolve `@/src/modules/analytics/infrastructure/qoe-k2-consumer` — the
module does not exist yet.

### Step 3: add the K2 consumer

**File:** `src/modules/analytics/infrastructure/qoe-k2-consumer.ts`

```ts
import { Buffer } from "node:buffer";

import {
  resolveQoeConfig,
  resolveQoeEndpoint,
  type QoeConfig,
} from "@/src/modules/analytics/domain/qoe-config";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";

/**
 * One bounded consume (§6.5): the records decoded from K2 and the token that acknowledges the batch.
 * `batchId` is `null` when the stream returned no records, so the caller has nothing to settle.
 */
export type QoeBatch = {
  batchId: string | null;
  records: QoeSessionRecord[];
};

/** The read half of the K2 seam (§6.5): drain a batch, then ack or nack it. */
export type QoeConsumer = {
  /** Drains one bounded batch from the K2 subscription (§6.5). */
  consume(): Promise<QoeBatch>;
  /** Settles a fully-handled batch, so K2 removes it from the subscription. */
  ack(batchId: string): Promise<void>;
  /** Returns a batch for redelivery after a transient failure. */
  nack(batchId: string): Promise<void>;
};

/** K2 caps a consume response at 10 MB and 10 000 records (§6.5), so one tick drains one batch. */
export const QOE_CONSUME_MAX_RECORDS = 10_000;

/** The single rollup consumer's worker id; K2 leases a batch to one worker at a time (§6.5). */
export const QOE_CONSUMER_WORKER_ID = "okkhor-qoe-rollup";

/** The K2 consume envelope: records and the batch token live under `result` (§6.5). */
type ConsumeResult = {
  batch_id?: string | null;
  records?: { content?: string }[];
};
type ConsumeResponse = { result?: ConsumeResult };

/**
 * The K2 consumer (§6.5). It requests a bounded batch from the K2 subscription
 * (`POST /subscriptions/<id>/consume`), base64-decodes each record's `content` back into a
 * `QoeSessionRecord`, and returns the batch token. It never retries here — the runner decides
 * whether to ack or nack — so a failed batch is redelivered rather than silently dropped.
 */
export function createQoeK2Consumer(config: QoeConfig): QoeConsumer {
  const subscription = `${resolveQoeEndpoint(config)}/subscriptions/${config.subscriptionId}`;
  const authHeaders = { authorization: `Bearer ${config.apiToken}` };

  async function settle(path: "ack" | "nack", batchId: string): Promise<void> {
    await fetch(`${subscription}/batches/${batchId}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...authHeaders },
      body: JSON.stringify({ worker_id: QOE_CONSUMER_WORKER_ID }),
    });
  }

  return {
    async consume() {
      const response = await fetch(`${subscription}/consume`, {
        method: "POST",
        headers: { "content-type": "application/json", ...authHeaders },
        body: JSON.stringify({
          worker_id: QOE_CONSUMER_WORKER_ID,
          max_records: QOE_CONSUME_MAX_RECORDS,
        }),
      });

      if (!response.ok) {
        throw new Error(`K2 consume failed: HTTP ${response.status}`);
      }

      const body = (await response.json()) as ConsumeResponse;
      const raw = body.result?.records ?? [];

      if (raw.length === 0) {
        return { batchId: null, records: [] };
      }

      const records = raw.map(
        (entry) =>
          JSON.parse(Buffer.from(entry.content ?? "", "base64").toString("utf8")) as QoeSessionRecord,
      );

      return { batchId: body.result?.batch_id ?? null, records };
    },
    async ack(batchId) {
      await settle("ack", batchId);
    },
    async nack(batchId) {
      await settle("nack", batchId);
    },
  };
}

/**
 * The process's QoE consumer, or `null` when K2 is unconfigured (§7). A `null` consumer leaves the
 * rollup tick a no-op, mirroring the producer's dark-unless-configured posture.
 */
export function getQoeConsumer(): QoeConsumer | null {
  const config = resolveQoeConfig();

  return config ? createQoeK2Consumer(config) : null;
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-k2-consumer.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the decode/token, empty-batch, ack/nack, and transport-failure cases pass;
`tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): consume QoE batches from Cloudflare K2

Add the K2 consumer: one bounded `/consume` that base64-decodes each record, a `null` batch token for
an empty stream, and `ack`/`nack` so the runner settles a batch after materializing it (TQ design D5,
§6.5).
```

**Files staged:**
`src/modules/analytics/infrastructure/qoe-k2-consumer.ts`,
`tests/unit/qoe-k2-consumer.test.ts`

---

## Task 10: The QoE rollup runner and its registration (D5, D10, §6.5)

**Owner: integration-engineer**

The repository can materialize a batch and the consumer can drain one, but nothing wires them into a
tick. This task adds `runQoeRollup` — one bounded batch drained, each session deduped by its
deterministic id before its rollups increment, then the batch acked (or nacked on failure) — and
`createQoeRollupRecurringJob`, registered in `scheduled-jobs.ts` alongside the transcode drain. The
tick is a no-op when K2 is unconfigured, so the scheduler stays dark until the stream exists.

### Files

- Create `app/scheduler/qoe-rollup-runner.ts`
- Modify `app/scheduler/scheduled-jobs.ts`
- Create `tests/integration/qoe-rollup-runner.test.ts`

### Step 1: the failing test

**File:** `tests/integration/qoe-rollup-runner.test.ts`

Create the file with this content. It fails to resolve the not-yet-created runner module.

```ts
import { beforeEach, describe, expect, it } from "vitest";

import { runQoeRollup } from "@/app/scheduler/qoe-rollup-runner";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import type { QoeConsumer } from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
  type QoeRollupRepository,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };

const RECORD: QoeSessionRecord = {
  id: "sess-1",
  sessionId: "sess-1",
  userId: "member-1",
  episodeId: "ep-1",
  lane: "hls",
  expectedLane: "hls",
  laneMismatch: false,
  startupMs: 1200,
  playedSeconds: 300,
  deliveredBytes: 2048,
  rebufferCount: 1,
  rebufferSeconds: 2,
  renditionHeight: 720,
  renditionSwitches: 1,
  failures: 0,
  completed: true,
  occurredAt: "2026-12-11T10:37:42.000Z",
};

/** A consumer that replays a fixed list of batches, recording what the runner settles. */
function fakeConsumer(batches: { batchId: string; records: QoeSessionRecord[] }[]) {
  const acked: string[] = [];
  const nacked: string[] = [];
  let index = 0;

  const consumer: QoeConsumer = {
    async consume() {
      const batch = batches[index];
      index += 1;

      return batch ? { batchId: batch.batchId, records: batch.records } : { batchId: null, records: [] };
    },
    async ack(batchId) {
      acked.push(batchId);
    },
    async nack(batchId) {
      nacked.push(batchId);
    },
  };

  return { consumer, acked, nacked };
}

describe("runQoeRollup", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("materializes one batch into the rollups and acks it", async () => {
    const { consumer, acked } = fakeConsumer([{ batchId: "b1", records: [RECORD] }]);

    expect(await runQoeRollup({ consumer })).toBe(1);
    expect(acked).toEqual(["b1"]);

    const summary = await getQoeRollupRepository().qoeSummary(WINDOW);
    expect(summary.platform[0]?.sessions).toBe(1);
    expect(summary.platform[0]?.deliveredSeconds).toBe(300);
  });

  it("does not double-count a replayed batch", async () => {
    const { consumer, acked } = fakeConsumer([
      { batchId: "b1", records: [RECORD] },
      { batchId: "b2", records: [RECORD] },
    ]);

    expect(await runQoeRollup({ consumer })).toBe(1);
    expect(await runQoeRollup({ consumer })).toBe(0);
    expect(acked).toEqual(["b1", "b2"]);

    const summary = await getQoeRollupRepository().qoeSummary(WINDOW);
    expect(summary.platform[0]?.sessions).toBe(1);
    expect(summary.platform[0]?.deliveredSeconds).toBe(300);
  });

  it("nacks a batch whose materialization fails", async () => {
    const { consumer, acked, nacked } = fakeConsumer([{ batchId: "b1", records: [RECORD] }]);
    const failing: QoeRollupRepository = {
      async upsertSession() {
        throw new Error("db down");
      },
      async incrementRollups() {},
      async qoeSummary() {
        return { platform: [], sessions: [] };
      },
      async perEpisodeQoe() {
        return [];
      },
    };

    await expect(runQoeRollup({ consumer, repository: failing })).rejects.toThrow(/db down/);
    expect(nacked).toEqual(["b1"]);
    expect(acked).toEqual([]);
  });

  it("stays dark when no consumer is configured", async () => {
    expect(await runQoeRollup({ consumer: null })).toBe(0);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/integration/qoe-rollup-runner.test.ts
```

Expected: the file fails to resolve `@/app/scheduler/qoe-rollup-runner` — the module does not exist yet.

### Step 3: add the runner and register it

**File:** `app/scheduler/qoe-rollup-runner.ts`

```ts
import {
  applyRecordToBucket,
  emptyRollupBucket,
  hourBucketStart,
  minuteBucketStart,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeRollupBucket, QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import { getQoeConsumer, type QoeConsumer } from "@/src/modules/analytics/infrastructure/qoe-k2-consumer";
import {
  getQoeRollupRepository,
  type QoeRollupRepository,
  type QoeRollupWrite,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

import type { RecurringJob } from "./recurring-job-runner";

/**
 * The K2 QoE rollup — the consumer of the QoE subscription (§6.5), owning **cadence only** like the
 * transcode drain. One tick drains one bounded batch, dedupes each session by its deterministic id
 * (only a newly-inserted session is rolled up, so a redelivered batch never double-counts), and
 * settles the batch. Correctness lives in the repository's `ON CONFLICT DO NOTHING` and the additive
 * rollups, so this file is safe to run on every node.
 */

/** 30s: often enough to keep the rollups current, rarely enough to stay idle when K2 is empty. */
export const QOE_ROLLUP_TICK_MS = 30_000;

export type QoeRollupRunnerDeps = {
  /** The K2 consumer; `null` is explicitly dark, `undefined` resolves it from the environment. */
  consumer?: QoeConsumer | null;
  /** The rollup repository; defaults to the env-selected one. */
  repository?: QoeRollupRepository;
};

/** The four deltas one session contributes: `(minute, hour) × (episode, platform)` (§6.6). */
function rollupWrites(record: QoeSessionRecord): QoeRollupWrite[] {
  const minute = minuteBucketStart(record.occurredAt);
  const hour = hourBucketStart(record.occurredAt);

  return [
    {
      granularity: "minute",
      bucket: applyRecordToBucket(emptyRollupBucket(minute, record.lane, record.episodeId), record),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(hour, record.lane, record.episodeId), record),
    },
    {
      granularity: "minute",
      bucket: applyRecordToBucket(emptyRollupBucket(minute, record.lane, null), record),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(hour, record.lane, null), record),
    },
  ];
}

/**
 * Drains one bounded K2 batch and materializes it (§6.5): decode → dedupe → increment rollups → ack.
 * A batch whose materialization throws is nacked for redelivery. Returns the number of newly-recorded
 * sessions (a replay contributes zero).
 */
export async function runQoeRollup(deps: QoeRollupRunnerDeps = {}): Promise<number> {
  const consumer = deps.consumer === undefined ? getQoeConsumer() : deps.consumer;

  if (!consumer) {
    return 0;
  }

  const repository = deps.repository ?? getQoeRollupRepository();
  const batch = await consumer.consume();

  if (batch.records.length === 0) {
    if (batch.batchId) {
      await consumer.ack(batch.batchId);
    }

    return 0;
  }

  let recorded = 0;

  try {
    for (const record of batch.records) {
      if (await repository.upsertSession(record)) {
        await repository.incrementRollups(rollupWrites(record));
        recorded += 1;
      }
    }
  } catch (error) {
    if (batch.batchId) {
      await consumer.nack(batch.batchId);
    }

    throw error;
  }

  if (batch.batchId) {
    await consumer.ack(batch.batchId);
  }

  return recorded;
}

/** The scheduled wiring: the K2 rollup drain, at its own cadence, resolving the consumer each tick. */
export function createQoeRollupRecurringJob(): RecurringJob {
  return {
    name: "qoe-rollup",
    intervalMs: QOE_ROLLUP_TICK_MS,
    run: () => runQoeRollup(),
  };
}
```

**File:** `app/scheduler/scheduled-jobs.ts`

Add the import and the array entry, so the file's import block and job list become:

```ts
import { deliverMembershipExpiryReminders } from "@/app/api/membership/notify-producers";
import { deliverWeeklyRoundups } from "@/app/api/notifications/roundup-producers";

import { createQoeRollupRecurringJob } from "./qoe-rollup-runner";
import type { RecurringJob } from "./recurring-job-runner";
import { createTranscodeRecurringJob } from "./transcode-runner";
```

and

```ts
export const scheduledJobs: RecurringJob[] = [
  {
    name: "weekly-roundups",
    intervalMs: ONE_WEEK_MS,
    run: (now) => deliverWeeklyRoundups(now),
  },
  // The membership-expiry sweep (`§5.4`): one reminder per member per expiry date, idempotent.
  createMembershipExpiryJob(),
  // The self-hosted HLS ladder (`§4.3`): claim one job at a time, on every node.
  createTranscodeRecurringJob(),
  // The K2 QoE rollup (`§6.5`): drain one bounded batch and materialize it, on every node.
  createQoeRollupRecurringJob(),
];
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/integration/qoe-rollup-runner.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the materialize/ack, replay-idempotency, nack-on-failure, and dark cases pass, and
the scheduler still type-checks with the extra job; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): drain and materialize QoE batches on the recurring scheduler

Add `runQoeRollup` — one bounded K2 batch deduped by deterministic id before its rollups increment,
then acked (or nacked on failure) — and register its recurring job alongside the transcode drain, so
the subscription is materialized every tick without a second system (TQ design D5, D10, §6.5).
```

**Files staged:**
`app/scheduler/qoe-rollup-runner.ts`,
`app/scheduler/scheduled-jobs.ts`,
`tests/integration/qoe-rollup-runner.test.ts`

---

## Task 11: The QoE migration and its RLS backstop (D10, D11, §6.6)

**Owner: backend-engineer**

The `qoe_sessions` and `qoe_rollup_{minute,hour}` tables do not exist, and the RLS guard does not yet
list them. This task adds the migration — the three tables with the exact `okkhor_app` backstop the
rest of the schema uses — and extends `BUSINESS_TABLES`, so a table that reaches Postgres without the
app role is denied, exactly like every other module. The composite key stores the platform rollup
under the sentinel the repository writes, since Postgres treats `NULL`s as distinct.

### Files

- Create `supabase/migrations/20261211000000_qoe_telemetry.sql`
- Modify `tests/postgres/rls-access-control.test.ts`

### Step 1: the failing test

**File:** `tests/postgres/rls-access-control.test.ts`

Insert the three tables into `BUSINESS_TABLES`, alphabetically after `playback_streams` (L56) and
before `revenue_entries` (L57):

```ts
  "playback_streams",
  "qoe_rollup_hour",
  "qoe_rollup_minute",
  "qoe_sessions",
  "revenue_entries",
```

### Step 2: run it and watch it fail

```powershell
npm run test:postgres -- tests/postgres/rls-access-control.test.ts
```

Expected: with a reachable `DATABASE_URL`, "gives okkhor_app at least one policy on every business
table" and "grants okkhor_app SELECT on every business table" fail — the three new names are listed
but the tables do not exist yet. Without a database the file skips rather than fails
(`describe.skipIf`), so use the local throwaway stack (`npm run supabase:start`).

### Step 3: add the migration

**File:** `supabase/migrations/20261211000000_qoe_telemetry.sql`

```sql
-- Playback QoE + delivered-minutes telemetry (TQ §6.6).
--
-- `qoe_sessions` is the raw, 90-day session measurement; `qoe_rollup_minute` / `qoe_rollup_hour` are
-- the indefinite aggregates the admin dashboard reads. Each mirrors the schema conventions of the
-- baseline (`revenue_entries`, `payout_requests`): RLS enabled, the `okkhor_app` ALL policy, the
-- per-role GRANT/REVOKE block, and a lookup index — so the analytics module reads and writes through
-- the same `okkhor_app` role as every other module.
--
-- The rollup `episode_id` is `NOT NULL`: a platform-wide row is stored under the sentinel
-- `E'\\x00platform'` (TQ repository `PLATFORM_EPISODE_SENTINEL`) because Postgres treats `NULL`s as
-- distinct inside a unique key, which would let a platform row be inserted more than once.

CREATE TABLE "public"."qoe_sessions" (
  "id"                 text                     NOT NULL,
  "user_id"            text,
  "episode_id"         text,
  "lane"               text                     NOT NULL,
  "expected_lane"      text,
  "lane_mismatch"      boolean                  NOT NULL,
  "startup_ms"         double precision         NOT NULL,
  "played_seconds"     double precision         NOT NULL,
  "delivered_bytes"    double precision         NOT NULL,
  "rebuffer_count"     integer                  NOT NULL,
  "rebuffer_seconds"   double precision         NOT NULL,
  "rendition_height"   integer                  NOT NULL,
  "rendition_switches" integer                  NOT NULL,
  "failures"           integer                  NOT NULL,
  "completed"          boolean                  NOT NULL,
  "occurred_at"        timestamp with time zone NOT NULL,
  CONSTRAINT "qoe_sessions_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_sessions_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."qoe_sessions"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_sessions" FROM "anon", "authenticated";

CREATE INDEX qoe_sessions_occurred_idx ON public.qoe_sessions USING btree (occurred_at DESC, id DESC);
CREATE INDEX qoe_sessions_episode_occurred_idx ON public.qoe_sessions USING btree (episode_id, occurred_at DESC);

CREATE POLICY "qoe_sessions_app_all" ON "public"."qoe_sessions"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_sessions" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_sessions" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_sessions" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_sessions" TO "service_role";

CREATE TABLE "public"."qoe_rollup_minute" (
  "bucket_start"      timestamp with time zone NOT NULL,
  "lane"              text                     NOT NULL,
  "episode_id"        text                     NOT NULL,
  "sessions"          integer                  NOT NULL,
  "delivered_seconds" double precision         NOT NULL,
  "delivered_bytes"   double precision         NOT NULL,
  "rebuffer_count"    integer                  NOT NULL,
  "rebuffer_seconds"  double precision         NOT NULL,
  "failures"          integer                  NOT NULL,
  "completions"       integer                  NOT NULL,
  "mismatches"        integer                  NOT NULL,
  CONSTRAINT "qoe_rollup_minute_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_rollup_minute_pkey" PRIMARY KEY (bucket_start, lane, episode_id)
);

ALTER TABLE "public"."qoe_rollup_minute"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_rollup_minute" FROM "anon", "authenticated";

CREATE INDEX qoe_rollup_minute_bucket_idx ON public.qoe_rollup_minute USING btree (bucket_start DESC, lane);

CREATE POLICY "qoe_rollup_minute_app_all" ON "public"."qoe_rollup_minute"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_rollup_minute" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_minute" TO "service_role";

CREATE TABLE "public"."qoe_rollup_hour" (
  "bucket_start"      timestamp with time zone NOT NULL,
  "lane"              text                     NOT NULL,
  "episode_id"        text                     NOT NULL,
  "sessions"          integer                  NOT NULL,
  "delivered_seconds" double precision         NOT NULL,
  "delivered_bytes"   double precision         NOT NULL,
  "rebuffer_count"    integer                  NOT NULL,
  "rebuffer_seconds"  double precision         NOT NULL,
  "failures"          integer                  NOT NULL,
  "completions"       integer                  NOT NULL,
  "mismatches"        integer                  NOT NULL,
  CONSTRAINT "qoe_rollup_hour_lane_check" CHECK (lane IN ('hls', 'stream')),
  CONSTRAINT "qoe_rollup_hour_pkey" PRIMARY KEY (bucket_start, lane, episode_id)
);

ALTER TABLE "public"."qoe_rollup_hour"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."qoe_rollup_hour" FROM "anon", "authenticated";

CREATE INDEX qoe_rollup_hour_bucket_idx ON public.qoe_rollup_hour USING btree (bucket_start DESC, lane);

CREATE POLICY "qoe_rollup_hour_app_all" ON "public"."qoe_rollup_hour"
  FOR ALL
  TO "okkhor_app"
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, SELECT, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "okkhor_app";

REVOKE ALL ON TABLE "public"."qoe_rollup_hour" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."qoe_rollup_hour" TO "service_role";
```

### Step 4: run the suite and the gates

```powershell
npm run db:migrate ; npm run test:postgres -- tests/postgres/rls-access-control.test.ts
```

Expected: the migration applies, then every RLS case passes — RLS is enabled, `okkhor_app` holds a
policy and `SELECT`, and `anon`/`authenticated` hold nothing, on all three new tables.

### Step 5: Commit

```
feat(analytics): add the QoE telemetry tables and their RLS backstop

Create `qoe_sessions` (90-day measurements) and the `qoe_rollup_{minute,hour}` aggregates with the
`okkhor_app` RLS policy, grant/revoke block, and lookup indexes, and register the three tables in the
RLS guard. The rollup `episode_id` is NOT NULL and stores the platform row under a sentinel, because
Postgres treats NULLs as distinct in a unique key (TQ design D10, D11, §6.6).
```

**Files staged:**
`supabase/migrations/20261211000000_qoe_telemetry.sql`,
`tests/postgres/rls-access-control.test.ts`

---

## Task 12: The dashboard QoE metrics and panels (D8, §6.7, §6.8)

**Owner: frontend-specialist**

The admin analytics page shows the activation funnel and event counts but nothing about delivered
minutes, cost, or playback quality. This task adds `buildQoeMetrics` — per-lane delivered minutes,
`$/delivered-hour` through the §6.7 seam, startup percentiles, failure/completion rates, the
lane-mismatch count, and a per-episode drill-down — then threads it through the analytics screen and
the page. The screen is a client component, so only the plain metric values cross the boundary.

### Files

- Modify `src/modules/analytics/application/analytics-dashboard.ts`
- Modify `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`
- Modify `app/(staff)/admin-console/analytics/page.tsx`
- Create `tests/unit/analytics-dashboard-qoe.test.ts`

### Step 1: the failing test

**File:** `tests/unit/analytics-dashboard-qoe.test.ts`

Create the file with this content. It fails to resolve `buildQoeMetrics`.

```ts
import { beforeEach, describe, expect, it } from "vitest";

import { buildQoeMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
import {
  applyRecordToBucket,
  emptyRollupBucket,
} from "@/src/modules/analytics/application/qoe-rollup";
import type { QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import {
  getQoeRollupRepository,
  resetQoeRollupStoreForTesting,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

const WINDOW = { since: "2000-01-01T00:00:00.000Z", until: "2100-01-01T00:00:00.000Z" };
const BUCKET_START = "2026-12-11T10:00:00.000Z";

function record(overrides: Partial<QoeSessionRecord> = {}): QoeSessionRecord {
  return {
    id: "sess-1",
    sessionId: "sess-1",
    userId: "member-1",
    episodeId: "ep-1",
    lane: "hls",
    expectedLane: "hls",
    laneMismatch: false,
    startupMs: 100,
    playedSeconds: 300,
    deliveredBytes: 2_000_000_000,
    rebufferCount: 1,
    rebufferSeconds: 2,
    renditionHeight: 720,
    renditionSwitches: 1,
    failures: 0,
    completed: true,
    occurredAt: BUCKET_START,
    ...overrides,
  };
}

async function seed(value: QoeSessionRecord) {
  const repository = getQoeRollupRepository();
  await repository.upsertSession(value);
  await repository.incrementRollups([
    {
      granularity: "hour",
      bucket: applyRecordToBucket(
        emptyRollupBucket(BUCKET_START, value.lane, value.episodeId),
        value,
      ),
    },
    {
      granularity: "hour",
      bucket: applyRecordToBucket(emptyRollupBucket(BUCKET_START, value.lane, null), value),
    },
  ]);
}

describe("buildQoeMetrics", () => {
  beforeEach(() => {
    resetQoeRollupStoreForTesting();
  });

  it("reports both lanes, zeroed, when there is no telemetry", async () => {
    const metrics = await buildQoeMetrics(WINDOW);

    expect(metrics.hasData).toBe(false);
    expect(metrics.lanes.map((lane) => lane.lane)).toEqual(["hls", "stream"]);
    expect(metrics.lanes[0]).toMatchObject({
      sessions: 0,
      deliveredMinutes: 0,
      startupP95Ms: 0,
      completionRate: 0,
      deliveredHourUsd: 0,
    });
  });

  it("reports per-lane delivered minutes, rates, and startup percentiles", async () => {
    await seed(record({ id: "s1", startupMs: 100 }));
    await seed(record({ id: "s2", startupMs: 200 }));
    await seed(record({ id: "s3", startupMs: 300 }));
    await seed(record({ id: "s4", startupMs: 400, completed: false }));

    const metrics = await buildQoeMetrics(WINDOW);
    const hls = metrics.lanes.find((lane) => lane.lane === "hls");

    expect(metrics.hasData).toBe(true);
    expect(hls?.sessions).toBe(4);
    expect(hls?.deliveredMinutes).toBe(20);
    expect(hls?.startupP50Ms).toBe(200);
    expect(hls?.startupP95Ms).toBe(400);
    expect(hls?.completionRate).toBeCloseTo(0.75, 10);
  });

  it("lists the per-episode drill-down, most-delivered first", async () => {
    await seed(record({ id: "s1" }));
    await seed(record({ id: "s2", episodeId: "ep-2", playedSeconds: 600 }));

    const metrics = await buildQoeMetrics(WINDOW);

    expect(metrics.episodes.map((row) => row.episodeId)).toEqual(["ep-2", "ep-1"]);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/analytics-dashboard-qoe.test.ts
```

Expected: the file fails to resolve `buildQoeMetrics` — it is not exported from the dashboard module
yet.

### Step 3: add the QoE metrics and the panels

**File:** `src/modules/analytics/application/analytics-dashboard.ts`

Replace the whole file with:

```ts
import { countDistinctSessions, countEventsByName } from "@/src/modules/analytics/application/analytics-service";
import { deliveredHourCost } from "@/src/modules/analytics/domain/qoe-cost";
import { QOE_LANES, type QoeLane, type QoeSessionRecord } from "@/src/modules/analytics/domain/qoe-types";
import type { AnalyticsEventName, AnalyticsWindow } from "@/src/modules/analytics/domain/analytics-types";
import {
  getQoeRollupRepository,
  type QoeEpisodeSummary,
} from "@/src/modules/analytics/infrastructure/qoe-rollup-repository";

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

/** One lane's QoE performance in the window (§6.8). */
export type QoeLaneMetrics = {
  lane: QoeLane;
  sessions: number;
  deliveredMinutes: number;
  deliveredBytes: number;
  /** The p50/p95 startup latency across the window's sessions, in milliseconds. */
  startupP50Ms: number;
  startupP95Ms: number;
  /** Failure events per session. */
  failuresPerSession: number;
  /** Completed sessions as a share of all sessions, 0–1. */
  completionRate: number;
  mismatches: number;
  /** A lane's estimated cost per delivered hour, from the §6.7 rate seam. */
  deliveredHourUsd: number;
};

export type QoeMetrics = {
  /** Always both lanes, in `QOE_LANES` order; a lane with no data reports zeros. */
  lanes: QoeLaneMetrics[];
  /** Per-episode drill-down rows, most-delivered first. */
  episodes: QoeEpisodeSummary[];
  /** `true` when the window contains at least one measured session. */
  hasData: boolean;
};

/** Nearest-rank percentile; `0` for an empty sample, so an empty lane reads as free, not `NaN`. */
function percentile(values: number[], fraction: number): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.ceil(fraction * sorted.length);

  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))] ?? 0;
}

/** Rolls the K2-materialized QoE telemetry into the shapes the admin dashboard renders (§6.8). */
export async function buildQoeMetrics(window: AnalyticsWindow): Promise<QoeMetrics> {
  const repository = getQoeRollupRepository();
  const [summary, episodes] = await Promise.all([
    repository.qoeSummary(window),
    repository.perEpisodeQoe(window),
  ]);

  const sessionsByLane = new Map<QoeLane, QoeSessionRecord[]>();

  for (const session of summary.sessions) {
    const list = sessionsByLane.get(session.lane) ?? [];
    list.push(session);
    sessionsByLane.set(session.lane, list);
  }

  const lanes = QOE_LANES.map((lane): QoeLaneMetrics => {
    const bucket = summary.platform.find((row) => row.lane === lane);
    const startup = (sessionsByLane.get(lane) ?? []).map((session) => session.startupMs);
    const sessionCount = bucket?.sessions ?? 0;
    const totals = {
      deliveredBytes: bucket?.deliveredBytes ?? 0,
      deliveredSeconds: bucket?.deliveredSeconds ?? 0,
    };

    return {
      lane,
      sessions: sessionCount,
      deliveredMinutes: totals.deliveredSeconds / 60,
      deliveredBytes: totals.deliveredBytes,
      startupP50Ms: percentile(startup, 0.5),
      startupP95Ms: percentile(startup, 0.95),
      failuresPerSession: sessionCount > 0 ? (bucket?.failures ?? 0) / sessionCount : 0,
      completionRate: sessionCount > 0 ? (bucket?.completions ?? 0) / sessionCount : 0,
      mismatches: bucket?.mismatches ?? 0,
      deliveredHourUsd: deliveredHourCost(lane, totals),
    };
  });

  return {
    lanes,
    episodes: [...episodes].sort((left, right) => right.deliveredSeconds - left.deliveredSeconds),
    hasData: summary.platform.some((row) => row.sessions > 0),
  };
}
```

**File:** `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`

Add a `qoe` prop to `AdminAnalyticsConsoleScreen` by replacing the destructure (L57–73) with:

```tsx
export function AdminAnalyticsConsoleScreen({
  contentByStatus,
  topTags,
  communityCategories,
  verificationByStatus,
  activationFunnel,
  eventCounts,
  sessionCount,
  qoe,
}: {
  contentByStatus: { label: string; count: number }[];
  topTags: { tag: string; count: number }[];
  communityCategories: { category: string; count: number }[];
  verificationByStatus: { label: string; count: number }[];
  activationFunnel: { step: string; count: number }[];
  eventCounts: { label: string; count: number }[];
  sessionCount: number;
  qoe: {
    lane: string;
    sessions: number;
    deliveredMinutes: number;
    deliveredBytes: number;
    startupP50Ms: number;
    startupP95Ms: number;
    failuresPerSession: number;
    completionRate: number;
    mismatches: number;
    deliveredHourUsd: number;
  }[];
}) {
```

Then insert the QoE section immediately after the closing `</section>` of the "Live Events" panel
(after L198, still inside the grid `<div>`):

```tsx
        <section className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 lg:col-span-2">
          <h2 className="font-headline font-bold text-base text-on-surface mb-4">
            Playback QoE · Delivered Minutes
          </h2>
          {!qoe.some((row) => row.sessions > 0) ? (
            <p className="text-xs text-on-surface-variant">
              No QoE telemetry in the last 30 days.
            </p>
          ) : (
            <div className="space-y-2.5">
              {qoe.map((row) => (
                <div
                  key={row.lane}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3 rounded-xl bg-surface-container-low text-xs font-semibold"
                >
                  <span className="uppercase font-extrabold text-primary">{row.lane}</span>
                  <span>{row.deliveredMinutes.toFixed(1)} min delivered</span>
                  <span>startup p95 {Math.round(row.startupP95Ms)} ms</span>
                  <span>{(row.completionRate * 100).toFixed(0)}% completed</span>
                  <span>{row.failuresPerSession.toFixed(2)} fails/session</span>
                  <span className="text-tertiary">${row.deliveredHourUsd.toFixed(4)}/delivered-hr</span>
                </div>
              ))}
            </div>
          )}
        </section>
```

**File:** `app/(staff)/admin-console/analytics/page.tsx`

Add `buildQoeMetrics` to the dashboard import:

```tsx
import { buildActivationMetrics, buildQoeMetrics } from "@/src/modules/analytics/application/analytics-dashboard";
```

Then await it inside the existing `Promise.all` and pass it to the screen, so the body becomes:

```tsx
  const [items, categories, applications, metrics, qoe] = await Promise.all([
    listItemsForReview(actor),
    listDistinctCategories(),
    listApplicationsForReview(actor),
    buildActivationMetrics(window),
    buildQoeMetrics(window),
  ]);
```

and the returning element becomes:

```tsx
  return (
    <AdminAnalyticsConsoleScreen
      activationFunnel={metrics.funnel}
      eventCounts={metrics.events}
      sessionCount={metrics.sessions}
      qoe={qoe.lanes}
      communityCategories={categories.map((c) => ({ category: c.category, count: c.count }))}
      contentByStatus={Array.from(statusMap.entries()).map(([label, count]) => ({ label, count }))}
      topTags={Array.from(tagMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([tag, count]) => ({ tag, count }))}
      verificationByStatus={Array.from(verMap.entries()).map(([label, count]) => ({ label, count }))}
    />
  );
```

> Note: `metrics.episodes` is deliberately not rendered as a table in this task — the per-lane panel
> is the acceptance surface; the drill-down rows are returned by `buildQoeMetrics` for the next
> dashboard slice and are covered by the unit test.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/analytics-dashboard-qoe.test.ts tests/unit/analytics-dashboard.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the QoE cases pass, the pre-existing activation-metrics suite still passes,
and `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(analytics): show per-lane QoE and delivered-minute cost on the admin dashboard

Add `buildQoeMetrics` (delivered minutes, `$/delivered-hour`, startup percentiles, failure and
completion rates, lane mismatches, per-episode drill-down), render a QoE panel on the analytics
screen, and pass the metrics from the page (TQ design D8, §6.7, §6.8).
```

**Files staged:**
`src/modules/analytics/application/analytics-dashboard.ts`,
`src/modules/experience/ui/admin-console/admin-ops-screens.tsx`,
`app/(staff)/admin-console/analytics/page.tsx`,
`tests/unit/analytics-dashboard-qoe.test.ts`

---

## Task 13: The client QoE emission (D7, §6.2)

**Owner: frontend-specialist**

The player emits discrete events but never a single lane-tagged measurement of what the viewer
experienced. This task adds a pure accumulator — played seconds from timeupdate deltas, delivered
bytes from `FRAG_LOADED`, rebuffer count/seconds from waiting→playing, rendition height/switches from
`LEVEL_SWITCHED`, startup latency, failures, and completion — and wires it into the player so one
`qoe_summary` is flushed on `pagehide` or unmount. Nothing new crosses the wire except the numeric
§6.2 payload.

### Files

- Create `src/modules/experience/ui/consumer/qoe-accumulator.ts`
- Modify `src/modules/experience/ui/consumer/playback-events.ts`
- Modify `src/modules/experience/ui/consumer/watch-player.tsx`
- Create `tests/unit/qoe-accumulator.test.ts`

### Step 1: the failing test

**File:** `tests/unit/qoe-accumulator.test.ts`

Create the file with this content. It fails to resolve the not-yet-created module.

```ts
import { describe, expect, it } from "vitest";

import { createQoeAccumulator } from "@/src/modules/experience/ui/consumer/qoe-accumulator";

describe("createQoeAccumulator", () => {
  it("measures startup latency from the play intent to the first playing", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(1_000);
    accumulator.playing(2_600);

    expect(accumulator.snapshot("hls").startupMs).toBe(1_600);
  });

  it("sums played seconds from forward ticks and never counts a seek", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.timeUpdate(0.5);
    accumulator.timeUpdate(1);
    accumulator.timeUpdate(60);
    accumulator.timeUpdate(60.5);

    expect(accumulator.snapshot("hls").playedSeconds).toBeCloseTo(1.5, 10);
  });

  it("counts a rebuffer and the seconds it lasted", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.waiting(1_000);
    accumulator.playing(3_500);

    const snapshot = accumulator.snapshot("hls");
    expect(snapshot.rebufferCount).toBe(1);
    expect(snapshot.rebufferSeconds).toBeCloseTo(2.5, 10);
  });

  it("tracks delivered bytes, rendition switches, failures, and completion", () => {
    const accumulator = createQoeAccumulator();

    accumulator.intent(0);
    accumulator.playing(0);
    accumulator.bytes(1_024);
    accumulator.bytes(2_048);
    accumulator.rendition(720);
    accumulator.rendition(720);
    accumulator.rendition(1_080);
    accumulator.failure();
    accumulator.ended();

    const snapshot = accumulator.snapshot("stream");
    expect(snapshot.lane).toBe("stream");
    expect(snapshot.deliveredBytes).toBe(3_072);
    expect(snapshot.renditionHeight).toBe(1_080);
    expect(snapshot.renditionSwitches).toBe(1);
    expect(snapshot.failures).toBe(1);
    expect(snapshot.completed).toBe(true);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/qoe-accumulator.test.ts
```

Expected: the file fails to resolve `@/src/modules/experience/ui/consumer/qoe-accumulator` — the
module does not exist yet.

### Step 3: add the accumulator and wire the player

**File:** `src/modules/experience/ui/consumer/qoe-accumulator.ts`

```ts
/**
 * The client-side QoE counters (TQ design §6.2). Pure and framework-free: the player feeds it the
 * hls.js/`<video>` events and reads one `snapshot()` at flush time. Nothing here is authoritative —
 * the route resolves the member and stamps the expected lane — so it only measures the served lane's
 * own view of the session.
 */

/** The largest forward gap between two timeupdates that counts as watched time (a seek is larger). */
const MAX_TICK_SECONDS = 5;

/** The §6.2 counters plus the lane the player mounted. */
export type QoeSnapshot = {
  lane: "hls" | "stream";
  startupMs: number;
  playedSeconds: number;
  deliveredBytes: number;
  rebufferCount: number;
  rebufferSeconds: number;
  renditionHeight: number;
  renditionSwitches: number;
  failures: number;
  completed: boolean;
};

export type QoeAccumulator = {
  /** The play intent (a `play`), used to measure startup latency; idempotent. */
  intent(nowMs: number): void;
  /** The first `playing`, or the end of a rebuffer; starts the startup clock once. */
  playing(nowMs: number): void;
  /** A `pause`; later timeupdates no longer count as watched time. */
  paused(): void;
  /** A `waiting`; opens a rebuffer window if none is open. */
  waiting(nowMs: number): void;
  /** A `timeupdate`'s `currentTime`, in seconds. */
  timeUpdate(position: number): void;
  /** Bytes delivered by one fragment (`FRAG_LOADED`). */
  bytes(delivered: number): void;
  /** The rendition height now playing (`LEVEL_SWITCHED`); a change counts as a switch. */
  rendition(height: number): void;
  /** A fatal error or a `<video>` error. */
  failure(): void;
  /** Playback reached the end (`ended`). */
  ended(): void;
  /** The final §6.2 measurement for the given lane. */
  snapshot(lane: QoeSnapshot["lane"]): QoeSnapshot;
};

export function createQoeAccumulator(): QoeAccumulator {
  let intentAtMs: number | null = null;
  let startedAtMs: number | null = null;
  let lastPosition = 0;
  let playing = false;
  let playedSeconds = 0;
  let deliveredBytes = 0;
  let rebufferCount = 0;
  let rebufferStartedAtMs: number | null = null;
  let rebufferSeconds = 0;
  let renditionHeight = 0;
  let renditionSwitches = 0;
  let failures = 0;
  let completed = false;

  return {
    intent(nowMs) {
      if (intentAtMs === null) {
        intentAtMs = nowMs;
      }
    },
    playing(nowMs) {
      if (startedAtMs === null) {
        startedAtMs = nowMs;
      }

      playing = true;

      if (rebufferStartedAtMs !== null) {
        rebufferSeconds += Math.max(0, (nowMs - rebufferStartedAtMs) / 1000);
        rebufferStartedAtMs = null;
      }
    },
    paused() {
      playing = false;
    },
    waiting(nowMs) {
      if (rebufferStartedAtMs === null) {
        rebufferStartedAtMs = nowMs;
        rebufferCount += 1;
      }
    },
    timeUpdate(position) {
      const delta = position - lastPosition;
      lastPosition = position;

      if (playing && delta > 0 && delta <= MAX_TICK_SECONDS) {
        playedSeconds += delta;
      }
    },
    bytes(delivered) {
      if (delivered > 0) {
        deliveredBytes += delivered;
      }
    },
    rendition(height) {
      if (height <= 0) {
        return;
      }

      if (renditionHeight > 0 && height !== renditionHeight) {
        renditionSwitches += 1;
      }

      renditionHeight = height;
    },
    failure() {
      failures += 1;
    },
    ended() {
      completed = true;
    },
    snapshot(lane) {
      return {
        lane,
        startupMs:
          intentAtMs !== null && startedAtMs !== null ? Math.max(0, startedAtMs - intentAtMs) : 0,
        playedSeconds,
        deliveredBytes,
        rebufferCount,
        rebufferSeconds,
        renditionHeight,
        renditionSwitches,
        failures,
        completed,
      };
    },
  };
}
```

**File:** `src/modules/experience/ui/consumer/playback-events.ts`

Add `"qoe_summary"` as the last entry of `PLAYBACK_EVENT_NAMES` (L8–18), so the beacon accepts it:

```ts
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "playback_recovery",
  "brand_intro_shown",
  "brand_endcard_shown",
  "brand_endcard_auto_advance",
  "qoe_summary",
] as const;
```

**File:** `src/modules/experience/ui/consumer/watch-player.tsx`

Import the accumulator next to the existing playback-events import (L20):

```tsx
import { createPlaybackSessionId, emitPlaybackEvent } from "./playback-events";
import { createQoeAccumulator } from "./qoe-accumulator";
```

Create it once per mount, mirroring the session id (after L280):

```tsx
  const [sessionId] = useState(() => createPlaybackSessionId());
  const [qoe] = useState(() => createQoeAccumulator());
```

Subscribe to the fragment and rendition events right after `hls.attachMedia(video);` (L456):

```tsx
      hls.attachMedia(video);

      hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
        qoe.bytes(data.frag.stats.loaded);
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        qoe.rendition(hls.levels?.[data.level]?.height ?? 0);
      });
```

Count a terminal HLS failure just before `setFailed(true);` (L484), so the retried-then-exhausted path is
measured once:

```tsx
        emitPlaybackEvent({
          name: "playback_start_failure",
          sessionId,
          episodeId,
          properties: { engine: "hls.js", type: data.type },
        });
        qoe.failure();
        setFailed(true);
```

Add `qoe` to that effect's dependency array (L504):

```tsx
  }, [source, failed, episodeId, sessionId, maxVideoHeight, streamEpisodeId, streamReady, qoe]);
```

Record watched time in `handleTimeUpdate`, after `latestRef.current = …` (L636):

```tsx
    latestRef.current = { position: video.currentTime, duration: total };
    qoe.timeUpdate(video.currentTime);
    setBufferedRatio(readBufferedRatio(video, total));
```

and add `qoe` to its dependency array (L653):

```tsx
  }, [nextUp, persist, episodeId, writeServerProgress, qoe]);
```

Feed the transport handlers. `onPlay` and `onPlaying` gain the intent/playing marks, and `onPause`
becomes multi-line:

```tsx
        onPlay={() => {
          qoe.intent(Date.now());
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
        onPlaying={() => {
          qoe.playing(Date.now());
          setPlaying(true);
          hideBuffer();
        }}
        onPause={() => {
          qoe.paused();
          setPlaying(false);
        }}
```

`onWaiting` opens the rebuffer window:

```tsx
        onWaiting={() => {
          qoe.waiting(Date.now());

          const now = Date.now();
          if (now - lastRebufferRef.current >= REBUFFER_REPORT_INTERVAL_MS) {
            lastRebufferRef.current = now;
            emitPlaybackEvent({ name: "rebuffer", sessionId, episodeId });
          }

          scheduleBuffer(seekingRef.current ? BUFFER_SEEK_DELAY_MS : BUFFER_SHOW_DELAY_MS);
        }}
```

`onError` and `onEnded` gain the failure and completion marks:

```tsx
        onError={() => {
          hideBuffer();
          qoe.failure();
          emitPlaybackEvent({
            name: "playback_start_failure",
            sessionId,
            episodeId,
            properties: { engine: "file" },
          });
          setFailed(true);
        }}
        onEnded={() => {
          qoe.ended();
          hideBuffer();
          persist(duration, duration);
          writeServerProgress(duration, true);
          setShowNextUp(false);

          // Only the countdown auto-advances; a cancelled takeover and reduced motion wait for the
          // explicit "Play next" affordance on the end-card.
          if (nextUp && !nextUpCancelled && !reducedMotion) {
            emitPlaybackEvent({
              name: "brand_endcard_auto_advance",
              sessionId,
              episodeId,
              properties: { nextId: nextUp.id },
            });
            router.push(`/archive/${nextUp.id}`);
          }
        }}
```

Finally emit exactly one summary. Add this effect immediately after the unmount progress-flush effect
(L667–678); `pagehide` and the unmount share one guard, so a lane-tagged session is reported once, and a
`file` source (no lane) is never measured:

```tsx
  // Flush one lane-tagged QoE summary when the player goes away (§6.2). `pagehide` covers a tab close
  // or a navigation that never unmounts the island; the cleanup covers an in-app route change. The
  // guard makes the two mutually exclusive, so the session is reported exactly once.
  useEffect(() => {
    const lane = source.kind === "hls" ? "hls" : source.kind === "stream" ? "stream" : null;

    if (!lane) {
      return;
    }

    let flushed = false;
    const flush = () => {
      if (flushed) {
        return;
      }

      flushed = true;
      emitPlaybackEvent({
        name: "qoe_summary",
        sessionId,
        episodeId,
        properties: { ...qoe.snapshot(lane) },
      });
    };

    window.addEventListener("pagehide", flush);

    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [source.kind, qoe, sessionId, episodeId]);
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/qoe-accumulator.test.ts tests/unit/watch-player-cap.test.ts tests/integration/watch-player.test.tsx tests/integration/watch-player-recovery.test.tsx ; npm run typecheck ; npm run lint
```

Expected: the accumulator suite passes; the existing player suites stay green with the added counters;
`tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(experience): emit one lane-tagged QoE summary per playback session

Add a pure client QoE accumulator fed by the player's hls.js/`<video>` events, and flush a single
`qoe_summary` on `pagehide` or unmount with the lane read from the resolved playback source, so the
measurement layer has a client source (TQ design D7, §6.2).
```

**Files staged:**
`src/modules/experience/ui/consumer/qoe-accumulator.ts`,
`src/modules/experience/ui/consumer/playback-events.ts`,
`src/modules/experience/ui/consumer/watch-player.tsx`,
`tests/unit/qoe-accumulator.test.ts`

---

## Deferred

Out of scope for this plan, each gated on the threshold given in the design (§11):

- **Real billing ingestion** — replace the `resolveQoeRates` seam (§6.7) when delivered spend is material.
- **K2 retention tuning** — extend the 7-day K2 retention only if replay needs grow.
- **Edge ingest** — terminate the beacon at `media-edge` instead of the origin when origin load justifies it.
- **Multi-CDN, DRM/CENC, DASH** — unchanged from the fork table; still threshold-gated.

## Task dependency graph

`1 → 2 → 5 → 6`; `1, 3 → 4 → 5`; `1, 7 → 8 → 10`; `3 → 9 → 10`; `3, 8 → 12`; `1 → 13`; `11`
is independent. Tasks whose files are disjoint run in parallel within a dependency level.
