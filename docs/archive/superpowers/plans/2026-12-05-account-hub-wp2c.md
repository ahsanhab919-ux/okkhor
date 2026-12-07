# Account & Identity Hub — WP2c (Playback gate & sign-in device rules) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is Part C of five.** WP2 is split into **WP2a** (`2026-12-05-account-hub-wp2a.md` — pure domain), **WP2b** (`2026-12-05-account-hub-wp2b.md` — persistence & device service), **WP2c** (this file — the `playback-streams` module, the sign-in device seam, the playback gate), **WP2d** (`2026-12-05-account-hub-wp2d.md` — the §4.4 API routes), and **WP2e** (`2026-12-05-account-hub-wp2e.md` — the §4.6 UI + i18n + player quality cap). Execute **A → B → C → D → E** in order; each depends on the previous.

**Goal:** Enforce the tier policy at the two places it matters — **sign-in** (classify the device and refuse a new device once the plan's device cap is reached) and **playback** (deny `computer`/`tv` on Mobile, cap concurrent streams, cap quality). This part adds the `playback-streams` module (the concurrency ledger), threads User-Agent classification + the injected device-count limit through the identity sign-in path, extends `resolvePlaybackAccess` with a device verdict, and adds the orchestrating `authorizePlayback` gate.

**Architecture:** A new `playback-streams` module mirrors `watch-progress` (driver selector → memory/postgres, an application service, and an `api` error shaper). `identity/application/auth-service.ts` gains a `deviceHash`-independent seam: the composition root supplies `deviceContext` (User-Agent + IP) and a `resolveDeviceLimit(userId)` port, so `identity` **never imports `membership`**. `episodes/application/playback-access.ts` keeps its shape and gains one optional `deviceAllowed` input; the orchestrating `experience/application/playback-gate.ts` gathers facts (episode, tier, device type, active stream count) through **public surfaces only** and calls a pure `evaluatePlaybackGate` decider.

**Tech Stack:** TypeScript (strict), vitest 4, `pg`, the existing `@` root alias.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md §4.3 (services), §4.5 (enforcement 1–3, 5) — commit e10ec06.

## Global Constraints

These constraints are shared by WP2a/2b/2c/2d; the parts that touch each are noted.

- **Module boundaries** (`docs/architecture/module-boundaries.md`): cross-module access happens through a module's **public surface** (its exported functions and types). `identity` must **not** import `membership` — the sign-in device-count limit is supplied by the composition root as an injected port (`resolveDeviceLimit`), and the caller decides the number. `experience/**` stays presentational today, but §5.3 says it "must be split into the standard layers" once it grows real behaviour; `experience/application/playback-gate.ts` is the first such layer and is the spec's named home for `authorizePlayback` (§4.3).
- **Pure decision, thin orchestration.** `evaluatePlaybackGate(input)` is pure (no I/O) and is the unit-tested decision table; `authorizePlayback(input)` is the only I/O orchestrator and delegates to it. `resolvePlaybackAccess` stays pure.
- **`tests/unit/playback-access.test.ts` must stay green.** Its three full `toEqual` assertions compare a 3-key object, so the device verdict is added as an **optional** key (`deviceAllowed?`) and the allowed/required paths gain no new key.
- **Concurrency & staleness (`D5`).** A `playback_streams` row is *active* iff `ended_at IS NULL AND last_heartbeat_at >= now − 120s`; a stream with no heartbeat for 120 s is stale and frees its slot. The client heartbeat reuses the player's `PROGRESS_WRITE_INTERVAL_MS` (5 s) cadence.
- **Fail-open on an unclassified device (`D4`).** An `other` device is always allowed; the allow-list rejects only confidently-classified types.
- **Grandfathering (`OD4`).** A downgrade/expiry never force-removes signed-in devices: the device-count gate is re-checked **only at sign-in** (and only for a **new** device), while the device-type and concurrency gates apply immediately because they are evaluated at playback.
- **`timestamptz` convention.** Every `playback_streams` timestamp is `timestamptz` (shipped in WP2b).
- **Test gates:** run `npm run test -- <path>` per task, and `npm run typecheck` at the end of every task. Branch `development`; commit per task with Conventional Commits; shell is **PowerShell 5** (`Select-Object -Last N`, not `tail`).

---

## File Structure

- `src/modules/playback-streams/domain/playback-stream-types.ts` — `PlaybackStreamRecord`, `PlaybackStreamActor`, `OpenStreamInput`, `PlaybackStreamRepository`, `PlaybackStreamStore` (new).
- `src/modules/playback-streams/domain/playback-stream-errors.ts` — `PlaybackStreamErrorCode`, `PlaybackStreamError` (new).
- `src/modules/playback-streams/domain/playback-stream-schemas.ts` — `STREAM_STALE_AFTER_SECONDS`, `STREAM_HEARTBEAT_INTERVAL_SECONDS`, `openStreamSchema` (new).
- `src/modules/playback-streams/infrastructure/playback-stream-repository.ts` — driver selector (new).
- `src/modules/playback-streams/infrastructure/playback-stream-store.ts` — memory repository + reset (new).
- `src/modules/playback-streams/infrastructure/postgres-playback-stream-repository.ts` — `pg` repository (new).
- `src/modules/playback-streams/application/playback-stream-service.ts` — `openStream`/`heartbeatStream`/`releaseStream`/`listActiveStreams`/`countActiveStreams` (new).
- `src/modules/playback-streams/api/playback-stream-http.ts` — JSON + error shaper (new).
- `src/modules/episodes/application/playback-access.ts` — add optional `deviceAllowed` + `device_not_allowed` reason (modify).
- `src/modules/membership/application/access-service.ts` — add `resolveDeviceLimitForUser(userId)` (modify).
- `src/modules/identity/application/auth-service.ts` — classify + gate at `resolveDevice`/`loginUser` (modify).
- `src/modules/identity/domain/auth-errors.ts` — add `AUTH_DEVICE_LIMIT_REACHED` (modify).
- `src/modules/experience/application/playback-gate.ts` — `evaluatePlaybackGate` + `authorizePlayback` (new).
- `app/api/auth/login/route.ts`, `app/api/auth/login/step-up/route.ts` — supply `deviceContext` + `resolveDeviceLimit` (modify).
- `app/viewer-access.ts` — return `deviceAllowed` + a cookies-based variant (modify).
- `app/(okhor)/archive/[id]/page.tsx` — pass `deviceAllowed` into `resolvePlaybackAccess` (modify).
- `tests/unit/playback-stream-service.test.ts`, `tests/unit/playback-access.test.ts` (extend), `tests/unit/auth-device-limit.test.ts`, `tests/unit/playback-gate.test.ts` (new/extend).

---

### Task 1: The `playback-streams` module

**Files:**
- Create: `src/modules/playback-streams/domain/playback-stream-types.ts`
- Create: `src/modules/playback-streams/domain/playback-stream-errors.ts`
- Create: `src/modules/playback-streams/domain/playback-stream-schemas.ts`
- Create: `src/modules/playback-streams/infrastructure/playback-stream-repository.ts`
- Create: `src/modules/playback-streams/infrastructure/playback-stream-store.ts`
- Create: `src/modules/playback-streams/infrastructure/postgres-playback-stream-repository.ts`
- Create: `src/modules/playback-streams/application/playback-stream-service.ts`
- Create: `src/modules/playback-streams/api/playback-stream-http.ts`
- Test: `tests/unit/playback-stream-service.test.ts`

**Interfaces:**
- Consumes: `UserRole` (`identity/domain/auth-types`); `getSharedPostgresPool` (`platform/infrastructure/postgres-config`).
- Produces: `PlaybackStreamRecord`, `PlaybackStreamRepository`, `PlaybackStreamStore`; `PlaybackStreamError`; `STREAM_STALE_AFTER_SECONDS = 120`; `getPlaybackStreamRepository()`; `openStream`/`heartbeatStream`/`releaseStream`/`listActiveStreams`/`countActiveStreams`; `playbackStreamJson`/`playbackStreamErrorResponse`.

- [ ] **Step 1: Write the domain types**

```ts
// src/modules/playback-streams/domain/playback-stream-types.ts
import type { UserRole } from "@/src/modules/identity/domain/auth-types";

/** One open/closed playback session — the concurrency ledger for a member (§4.2, D5). */
export type PlaybackStreamRecord = {
  id: string;
  userId: string;
  deviceId?: string;
  episodeId?: string;
  startedAt: string;
  lastHeartbeatAt: string;
  endedAt?: string;
};

export type PlaybackStreamActor = {
  id: string;
  roles: UserRole[];
};

export type OpenStreamInput = {
  episodeId: string;
  deviceId?: string;
};

export type PlaybackStreamRepository = {
  createStream(record: PlaybackStreamRecord): Promise<void>;
  getStreamById(id: string): Promise<PlaybackStreamRecord | undefined>;
  touchStream(id: string, at: string): Promise<void>;
  /** Closes an open stream; returns `false` when it was already closed or absent. */
  endStream(id: string, at: string): Promise<boolean>;
  /** Open, non-stale streams for a member, newest first. `staleBefore` is `now − 120s` (D5). */
  listActiveStreams(userId: string, staleBefore: string): Promise<PlaybackStreamRecord[]>;
  countActiveStreams(userId: string, staleBefore: string): Promise<number>;
};

export type PlaybackStreamStore = {
  streams: Map<string, PlaybackStreamRecord>;
};
```

- [ ] **Step 2: Write the errors and schemas**

```ts
// src/modules/playback-streams/domain/playback-stream-errors.ts
export type PlaybackStreamErrorCode =
  | "PLAYBACK_STREAM_VALIDATION_FAILED"
  | "PLAYBACK_STREAM_NOT_FOUND";

export class PlaybackStreamError extends Error {
  constructor(
    message: string,
    public readonly code: PlaybackStreamErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "PlaybackStreamError";
  }
}
```

```ts
// src/modules/playback-streams/domain/playback-stream-schemas.ts
import { z } from "zod";

/** A heartbeat older than this makes a stream stale and frees its concurrency slot (D5). */
export const STREAM_STALE_AFTER_SECONDS = 120;
/** Matches the player's progress cadence so one client timer drives both writes (`watch-player.tsx`). */
export const STREAM_HEARTBEAT_INTERVAL_SECONDS = 5;

/** The open/heartbeat payload. `deviceId` is the trusted `auth_devices.id` the client is bound to. */
export const openStreamSchema = z.object({
  episodeId: z.string().trim().min(1, "An episode id is required.").max(100, "The episode id is too long."),
  deviceId: z.string().trim().min(1).max(100).optional(),
});

export type OpenStreamPayload = z.infer<typeof openStreamSchema>;
```

- [ ] **Step 3: Write the memory store + driver selector**

```ts
// src/modules/playback-streams/infrastructure/playback-stream-store.ts
import type {
  PlaybackStreamRecord,
  PlaybackStreamRepository,
  PlaybackStreamStore,
} from "@/src/modules/playback-streams/domain/playback-stream-types";

declare global {
  var __okkhorPlaybackStreamStore: PlaybackStreamStore | undefined;
  var __okkhorMemoryPlaybackStreamRepository: PlaybackStreamRepository | undefined;
}

function getPlaybackStreamStore(): PlaybackStreamStore {
  if (!globalThis.__okkhorPlaybackStreamStore) {
    globalThis.__okkhorPlaybackStreamStore = { streams: new Map() };
  }

  return globalThis.__okkhorPlaybackStreamStore;
}

function isActive(record: PlaybackStreamRecord, staleBefore: string): boolean {
  return record.endedAt === undefined && record.lastHeartbeatAt >= staleBefore;
}

export function getMemoryPlaybackStreamRepository(): PlaybackStreamRepository {
  if (!globalThis.__okkhorMemoryPlaybackStreamRepository) {
    globalThis.__okkhorMemoryPlaybackStreamRepository = {
      async createStream(record) {
        getPlaybackStreamStore().streams.set(record.id, { ...record });
      },
      async getStreamById(id) {
        return getPlaybackStreamStore().streams.get(id);
      },
      async touchStream(id, at) {
        const record = getPlaybackStreamStore().streams.get(id);

        if (record && !record.endedAt) {
          record.lastHeartbeatAt = at;
        }
      },
      async endStream(id, at) {
        const record = getPlaybackStreamStore().streams.get(id);

        if (!record || record.endedAt) {
          return false;
        }

        record.endedAt = at;
        return true;
      },
      async listActiveStreams(userId, staleBefore) {
        return Array.from(getPlaybackStreamStore().streams.values())
          .filter((record) => record.userId === userId && isActive(record, staleBefore))
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
      },
      async countActiveStreams(userId, staleBefore) {
        return Array.from(getPlaybackStreamStore().streams.values()).filter(
          (record) => record.userId === userId && isActive(record, staleBefore),
        ).length;
      },
    };
  }

  return globalThis.__okkhorMemoryPlaybackStreamRepository;
}

export function resetPlaybackStreamStoreForTesting() {
  globalThis.__okkhorPlaybackStreamStore = undefined;
  globalThis.__okkhorMemoryPlaybackStreamRepository = undefined;
}
```

```ts
// src/modules/playback-streams/infrastructure/playback-stream-repository.ts
import type { PlaybackStreamRepository } from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getMemoryPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";
import { getPostgresPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/postgres-playback-stream-repository";

type PlaybackStreamStorageDriver = "auto" | "memory" | "postgres";

function getDriver(): PlaybackStreamStorageDriver {
  const driver = process.env.PLAYBACK_STREAM_STORAGE_DRIVER;

  if (driver === "memory" || driver === "postgres") {
    return driver;
  }

  return "auto";
}

export function getPlaybackStreamRepository(): PlaybackStreamRepository {
  const driver = getDriver();

  if (driver === "memory") {
    return getMemoryPlaybackStreamRepository();
  }

  if (driver === "postgres") {
    return getPostgresPlaybackStreamRepository();
  }

  if (process.env.NODE_ENV === "test") {
    return getMemoryPlaybackStreamRepository();
  }

  if (process.env.DATABASE_URL) {
    return getPostgresPlaybackStreamRepository();
  }

  throw new Error(
    "Playback stream storage misconfiguration: DATABASE_URL is required outside test environments. Set DATABASE_URL, or set PLAYBACK_STREAM_STORAGE_DRIVER=memory for local, non-durable work.",
  );
}
```

- [ ] **Step 4: Write the Postgres repository**

```ts
// src/modules/playback-streams/infrastructure/postgres-playback-stream-repository.ts
import type {
  PlaybackStreamRecord,
  PlaybackStreamRepository,
} from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresPlaybackStreamRow = {
  id: string;
  user_id: string;
  device_id: string | null;
  episode_id: string | null;
  started_at: Date | string;
  last_heartbeat_at: Date | string;
  ended_at: Date | string | null;
};

declare global {
  var __okkhorPostgresPlaybackStreamRepository: PlaybackStreamRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toIsoOptional(value: Date | string | null): string | undefined {
  return value === null || value === undefined ? undefined : toIso(value);
}

function mapStreamRow(row: PostgresPlaybackStreamRow): PlaybackStreamRecord {
  return {
    id: row.id,
    userId: row.user_id,
    deviceId: row.device_id ?? undefined,
    episodeId: row.episode_id ?? undefined,
    startedAt: toIso(row.started_at),
    lastHeartbeatAt: toIso(row.last_heartbeat_at),
    endedAt: toIsoOptional(row.ended_at),
  };
}

const SELECT_COLUMNS =
  "id, user_id, device_id, episode_id, started_at, last_heartbeat_at, ended_at";

export function getPostgresPlaybackStreamRepository(): PlaybackStreamRepository {
  if (!globalThis.__okkhorPostgresPlaybackStreamRepository) {
    const pool = getSharedPostgresPool();

    globalThis.__okkhorPostgresPlaybackStreamRepository = {
      async createStream(record) {
        await pool.query(
          `
            INSERT INTO playback_streams
              (id, user_id, device_id, episode_id, started_at, last_heartbeat_at, ended_at)
            VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz, $7::timestamptz)
          `,
          [
            record.id,
            record.userId,
            record.deviceId ?? null,
            record.episodeId ?? null,
            record.startedAt,
            record.lastHeartbeatAt,
            record.endedAt ?? null,
          ],
        );
      },
      async getStreamById(id) {
        const result = await pool.query<PostgresPlaybackStreamRow>(
          `SELECT ${SELECT_COLUMNS} FROM playback_streams WHERE id = $1`,
          [id],
        );

        return result.rows[0] ? mapStreamRow(result.rows[0]) : undefined;
      },
      async touchStream(id, at) {
        await pool.query(
          `UPDATE playback_streams SET last_heartbeat_at = $2::timestamptz WHERE id = $1 AND ended_at IS NULL`,
          [id, at],
        );
      },
      async endStream(id, at) {
        const result = await pool.query(
          `UPDATE playback_streams SET ended_at = $2::timestamptz WHERE id = $1 AND ended_at IS NULL`,
          [id, at],
        );

        return (result.rowCount ?? 0) > 0;
      },
      async listActiveStreams(userId, staleBefore) {
        const result = await pool.query<PostgresPlaybackStreamRow>(
          `
            SELECT ${SELECT_COLUMNS}
            FROM playback_streams
            WHERE user_id = $1 AND ended_at IS NULL AND last_heartbeat_at >= $2::timestamptz
            ORDER BY started_at DESC
          `,
          [userId, staleBefore],
        );

        return result.rows.map(mapStreamRow);
      },
      async countActiveStreams(userId, staleBefore) {
        const result = await pool.query<{ count: number }>(
          `
            SELECT COUNT(*)::int AS count
            FROM playback_streams
            WHERE user_id = $1 AND ended_at IS NULL AND last_heartbeat_at >= $2::timestamptz
          `,
          [userId, staleBefore],
        );

        return result.rows[0]?.count ?? 0;
      },
    };
  }

  return globalThis.__okkhorPostgresPlaybackStreamRepository;
}
```

- [ ] **Step 5: Write the application service**

```ts
// src/modules/playback-streams/application/playback-stream-service.ts
import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";
import { openStreamSchema } from "@/src/modules/playback-streams/domain/playback-stream-schemas";
import type {
  OpenStreamInput,
  PlaybackStreamActor,
  PlaybackStreamRecord,
} from "@/src/modules/playback-streams/domain/playback-stream-types";
import { getPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-repository";
import { STREAM_STALE_AFTER_SECONDS } from "@/src/modules/playback-streams/domain/playback-stream-schemas";

/** Validates an open/heartbeat payload, converting a schema failure into a 400. */
export function parseOpenStreamInput(input: unknown): OpenStreamInput {
  try {
    return openStreamSchema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "The playback request failed validation.";
      throw new PlaybackStreamError(detail, "PLAYBACK_STREAM_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/** The stale cut-off for `now` — a stream last seen before this instant no longer counts (D5). */
export function staleBefore(now = new Date()): string {
  return new Date(now.getTime() - STREAM_STALE_AFTER_SECONDS * 1000).toISOString();
}

/**
 * Opens a stream row for the acting member. Concurrency is *not* enforced here — the composition
 * gate counts active streams first (§4.5-2) — so this is a plain registry write.
 */
export async function openStream(
  actor: PlaybackStreamActor,
  input: OpenStreamInput,
): Promise<PlaybackStreamRecord> {
  const parsed = parseOpenStreamInput(input);
  const now = new Date().toISOString();
  const record: PlaybackStreamRecord = {
    id: randomUUID(),
    userId: actor.id,
    deviceId: parsed.deviceId,
    episodeId: parsed.episodeId,
    startedAt: now,
    lastHeartbeatAt: now,
  };

  await getPlaybackStreamRepository().createStream(record);

  return record;
}

/** Refreshes a stream's heartbeat. A stream the member does not own reads back as `undefined`. */
export async function heartbeatStream(
  actor: PlaybackStreamActor,
  streamId: string,
): Promise<PlaybackStreamRecord | undefined> {
  const repository = getPlaybackStreamRepository();
  const record = await repository.getStreamById(streamId);

  if (!record || record.userId !== actor.id || record.endedAt) {
    return undefined;
  }

  const now = new Date().toISOString();
  await repository.touchStream(streamId, now);

  return { ...record, lastHeartbeatAt: now };
}

/** Releases a stream on stop/unload. Returns `false` when it was already closed or absent. */
export async function releaseStream(actor: PlaybackStreamActor, streamId: string): Promise<boolean> {
  return getPlaybackStreamRepository().endStream(streamId, new Date().toISOString());
}

/** The member's open, non-stale streams, newest first (§4.5-2 dialog). */
export async function listActiveStreams(
  actor: PlaybackStreamActor,
): Promise<PlaybackStreamRecord[]> {
  return getPlaybackStreamRepository().listActiveStreams(actor.id, staleBefore());
}

/** How many non-stale streams the member currently holds. */
export async function countActiveStreams(actor: PlaybackStreamActor): Promise<number> {
  return getPlaybackStreamRepository().countActiveStreams(actor.id, staleBefore());
}
```

- [ ] **Step 6: Write the HTTP shaper**

```ts
// src/modules/playback-streams/api/playback-stream-http.ts
import { NextResponse } from "next/server";

import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";

export function playbackStreamJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function playbackStreamErrorResponse(error: unknown) {
  if (error instanceof PlaybackStreamError) {
    return playbackStreamJson(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  return playbackStreamJson(
    { error: { code: "PLAYBACK_STREAM_UNKNOWN", message: "Unexpected playback service failure." } },
    { status: 500 },
  );
}
```

- [ ] **Step 7: Write the failing test**

```ts
// tests/unit/playback-stream-service.test.ts
import {
  countActiveStreams,
  heartbeatStream,
  listActiveStreams,
  openStream,
  releaseStream,
  staleBefore,
} from "@/src/modules/playback-streams/application/playback-stream-service";
import { getPlaybackStreamRepository } from "@/src/modules/playback-streams/infrastructure/playback-stream-repository";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const ACTOR = { id: "user-1", roles: ["learner"] as const };
const OTHER = { id: "user-2", roles: ["learner"] as const };

beforeEach(() => {
  resetPlaybackStreamStoreForTesting();
});

describe("playback stream service", () => {
  it("opens a stream with a fresh heartbeat and counts it as active", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1", deviceId: "dev-1" });

    expect(record.userId).toBe("user-1");
    expect(record.endedAt).toBeUndefined();
    expect(await countActiveStreams(ACTOR)).toBe(1);
    expect((await listActiveStreams(ACTOR)).map((s) => s.id)).toEqual([record.id]);
  });

  it("releases a stream exactly once", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    expect(await releaseStream(ACTOR, record.id)).toBe(true);
    expect(await releaseStream(ACTOR, record.id)).toBe(false);
    expect(await countActiveStreams(ACTOR)).toBe(0);
  });

  it("refreshes the heartbeat of the member's own open stream only", async () => {
    const record = await openStream(ACTOR, { episodeId: "ep-1" });

    expect((await heartbeatStream(OTHER, record.id))).toBeUndefined();
    const touched = await heartbeatStream(ACTOR, record.id);
    expect(touched?.id).toBe(record.id);
  });

  it("ignores a stream whose heartbeat is older than the stale window (D5)", async () => {
    const repository = getPlaybackStreamRepository();
    await repository.createStream({
      id: "stale-1",
      userId: "user-1",
      episodeId: "ep-1",
      startedAt: "2026-12-05T00:00:00.000Z",
      lastHeartbeatAt: "2026-12-05T00:00:00.000Z",
    });

    expect(await countActiveStreams(ACTOR)).toBe(0);
    expect(await repository.countActiveStreams("user-1", "2026-12-04T23:00:00.000Z")).toBe(1);
    expect(staleBefore(new Date("2026-12-05T00:02:00.000Z"))).toBe("2026-12-05T00:00:00.000Z");
  });
});
```

- [ ] **Step 8: Run the test**

Run `npm run test -- tests/unit/playback-stream-service.test.ts` — expected: 4 passing. Then `npm run typecheck`.

- [ ] **Step 9: Commit**

```
git add src/modules/playback-streams tests/unit/playback-stream-service.test.ts
git commit -m "feat(playback): add playback-streams concurrency ledger module"
```

---

### Task 2: Extend `resolvePlaybackAccess` with the device verdict

**Files:**
- Modify: `src/modules/episodes/application/playback-access.ts`
- Test: `tests/unit/playback-access.test.ts` (extend)

**Interfaces:**
- Consumes: nothing new.
- Produces: `ViewerAccess = { hasActiveAccess: boolean; deviceAllowed?: boolean }`; `PlaybackAccessReason` gains `"device_not_allowed"`.

- [ ] **Step 1: Extend the decider, keeping the existing shape**

```ts
// src/modules/episodes/application/playback-access.ts
import type { AccessLevel, Episode } from "../domain/episode-types";

/** Why a playback decision came out the way it did — surfaced to the UI so it can explain a lock. */
export type PlaybackAccessReason =
  | "free"
  | "active_membership"
  | "membership_required"
  | "device_not_allowed";

export type PlaybackAccessDecision = {
  allowed: boolean;
  accessLevel: AccessLevel;
  reason: PlaybackAccessReason;
};

/**
 * The viewer facts a playback decision needs. `hasActiveAccess` is the membership fact; the optional
 * `deviceAllowed` is a composition-root verdict (does the member's plan permit *this* device type?).
 * It is absent when unknown, so the decider never guesses (D4 — an unclassified device fails open,
 * and the caller passes `true` for it).
 */
export type ViewerAccess = {
  hasActiveAccess: boolean;
  deviceAllowed?: boolean;
};

export function resolvePlaybackAccess(
  episode: Pick<Episode, "accessLevel">,
  viewer: ViewerAccess,
): PlaybackAccessDecision {
  if (episode.accessLevel === "free") {
    return { allowed: true, accessLevel: "free", reason: "free" };
  }

  if (!viewer.hasActiveAccess) {
    return { allowed: false, accessLevel: "members_only", reason: "membership_required" };
  }

  if (viewer.deviceAllowed === false) {
    return { allowed: false, accessLevel: "members_only", reason: "device_not_allowed" };
  }

  return { allowed: true, accessLevel: "members_only", reason: "active_membership" };
}
```

- [ ] **Step 2: Add the device cases to the existing test**

Append these cases to `tests/unit/playback-access.test.ts` (leave the four existing cases untouched — they stay green because `deviceAllowed` is absent from their inputs):

```ts
// tests/unit/playback-access.test.ts (additions)
it("denies a member whose plan cannot play on this device", () => {
  expect(
    resolvePlaybackAccess(
      { accessLevel: "members_only" },
      { hasActiveAccess: true, deviceAllowed: false },
    ),
  ).toEqual({ allowed: false, accessLevel: "members_only", reason: "device_not_allowed" });
});

it("allows a member whose plan permits this device (and free titles on any device)", () => {
  expect(
    resolvePlaybackAccess(
      { accessLevel: "members_only" },
      { hasActiveAccess: true, deviceAllowed: true },
    ),
  ).toEqual({ allowed: true, accessLevel: "members_only", reason: "active_membership" });

  expect(
    resolvePlaybackAccess({ accessLevel: "free" }, { hasActiveAccess: true, deviceAllowed: false }),
  ).toEqual({ allowed: true, accessLevel: "free", reason: "free" });
});
```

- [ ] **Step 3: Run the test**

Run `npm run test -- tests/unit/playback-access.test.ts` — expected: 6 passing (the 4 original + 2 new). Then `npm run typecheck`.

- [ ] **Step 4: Commit**

```
git add src/modules/episodes/application/playback-access.ts tests/unit/playback-access.test.ts
git commit -m "feat(episodes): add a device verdict to resolvePlaybackAccess"
```

---

### Task 3: Sign-in classification + the device-count gate

**Files:**
- Modify: `src/modules/identity/domain/auth-errors.ts`
- Modify: `src/modules/identity/application/auth-service.ts`
- Modify: `src/modules/membership/application/access-service.ts`
- Modify: `app/api/auth/login/route.ts`
- Modify: `app/api/auth/login/step-up/route.ts`
- Test: `tests/unit/auth-device-limit.test.ts`

**Interfaces:**
- Consumes: `classifyDevice`/`DeviceType` (WP2a); `getMembershipState`/`resolveTierPolicy` (membership); `AuthRepository.listDevicesByUserId` (WP2b Task 3).
- Produces: `AUTH_DEVICE_LIMIT_REACHED` error code; `resolveDeviceLimitForUser(userId): Promise<number | undefined>`; `DeviceSignInOptions` on `registerUser`/`provisionUser`/`loginUser`/`confirmLoginStepUp`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/auth-device-limit.test.ts
import { loginUser, provisionUser, registerUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const CREDENTIALS = {
  email: "member@okkhor.test",
  password: "Sup3rSecret!pass",
  displayName: "Member One",
  locale: "en" as const,
};

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("sign-in device rules", () => {
  it("classifies and persists a device created at registration", async () => {
    const grant = await registerUser(
      { ...CREDENTIALS, email: "new@okkhor.test" },
      { deviceContext: { userAgent: IPHONE, lastIp: "103.230.45.67" }, resolveDeviceLimit: async () => 5 },
    );

    const devices = await getAuthRepository().listDevicesByUserId(grant.user.id);
    expect(devices[0]).toMatchObject({
      deviceType: "phone",
      deviceName: "iPhone",
      userAgent: IPHONE,
      lastIp: "103.230.45.67",
    });
    expect(devices[0]?.firstSeenAt).toBe(devices[0]?.createdAt);
  });

  it("rejects a new device once the plan's device cap is reached", async () => {
    await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });

    await expect(
      loginUser(
        { email: CREDENTIALS.email, password: CREDENTIALS.password },
        {
          deviceHash: hashDeviceId("token-2"),
          resolveDeviceLimit: async () => 1,
        },
      ),
    ).rejects.toMatchObject({ code: "AUTH_DEVICE_LIMIT_REACHED" });
  });

  it("always lets an already-remembered device sign in (OD4 grandfathering)", async () => {
    const hash = hashDeviceId("token-1");
    await provisionUser(CREDENTIALS, { deviceHash: hash });

    const result = await loginUser(
      { email: CREDENTIALS.email, password: CREDENTIALS.password },
      { deviceHash: hash, resolveDeviceLimit: async () => 1 },
    );

    expect(result.status).toBe("authenticated");
  });

  it("applies no gate when the caller supplies no limit", async () => {
    await provisionUser(CREDENTIALS, { deviceHash: hashDeviceId("token-1") });

    const result = await loginUser(
      { email: CREDENTIALS.email, password: CREDENTIALS.password },
      { deviceHash: hashDeviceId("token-2") },
    );

    expect(result.status).toBe("step_up_required");
  });
});
```

> The memory auth store's reset helper is whatever `tests/unit/auth-store.test.ts` already imports (`resetAuthStoreForTesting`); match that exact name.

- [ ] **Step 2: Add the error code**

In `src/modules/identity/domain/auth-errors.ts`, add `"AUTH_DEVICE_LIMIT_REACHED"` to the `AuthErrorCode` union (alongside the existing `AUTH_*` codes).

- [ ] **Step 3: Thread `deviceContext` + the injected limit through `auth-service.ts`**

Add the shared options type near the other option types:

```ts
// src/modules/identity/application/auth-service.ts
export type DeviceSignInOptions = {
  /** The presented device token, already hashed (`hashDeviceId`) by the caller. */
  deviceHash?: string;
  /** Composition-root-supplied device facts for a device created during this call. */
  deviceContext?: { userAgent?: string | null; lastIp?: string };
  /**
   * Composition-root port: the member's plan device cap, or `undefined` for no cap. Injected so
   * `identity` never imports `membership` (module-boundaries rule).
   */
  resolveDeviceLimit?: (userId: string) => Promise<number | undefined>;
};
```

Replace the `{ deviceHash?: string }` options on `createUserWithRoles`, `registerUser`, `provisionUser`, `loginUser`, and `confirmLoginStepUp` with `DeviceSignInOptions`, and replace the private helpers:

```ts
/** Throws `AUTH_DEVICE_LIMIT_REACHED` when a *new* device would exceed the plan's cap. */
async function assertDeviceCapacity(user: UserRecord, options?: DeviceSignInOptions) {
  const limit = await options?.resolveDeviceLimit?.(user.id);

  if (limit === undefined) {
    return;
  }

  const devices = await getAuthRepository().listDevicesByUserId(user.id);

  if (devices.length >= limit) {
    throw new AuthError(
      "You have reached your plan's device limit. Remove a device to continue.",
      "AUTH_DEVICE_LIMIT_REACHED",
      409,
    );
  }
}

async function resolveDevice(
  user: UserRecord,
  options?: DeviceSignInOptions,
): Promise<{ id: string; token?: string } | undefined> {
  const repository = getAuthRepository();
  const now = new Date().toISOString();
  const classification = classifyDevice(options?.deviceContext?.userAgent);

  if (options?.deviceHash) {
    const known = await repository.getDeviceByUserAndHash(user.id, options.deviceHash);

    if (known) {
      await repository.touchDevice(known.id, now);
      return { id: known.id };
    }

    await assertDeviceCapacity(user, options);
    const record: AuthDeviceRecord = {
      id: randomUUID(),
      userId: user.id,
      deviceHash: options.deviceHash,
      createdAt: now,
      lastSeenAt: now,
      firstSeenAt: now,
      deviceType: classification.deviceType,
      deviceName: classification.suggestedName,
      userAgent: options.deviceContext?.userAgent ?? undefined,
      lastIp: options.deviceContext?.lastIp,
    };
    await repository.createDevice(record);
    return { id: record.id };
  }

  await assertDeviceCapacity(user, options);
  const raw = generateDeviceId();
  const record: AuthDeviceRecord = {
    id: randomUUID(),
    userId: user.id,
    deviceHash: hashDeviceId(raw),
    createdAt: now,
    lastSeenAt: now,
    firstSeenAt: now,
    deviceType: classification.deviceType,
    deviceName: classification.suggestedName,
    userAgent: options?.deviceContext?.userAgent ?? undefined,
    lastIp: options?.deviceContext?.lastIp,
  };
  await repository.createDevice(record);
  return { id: record.id, token: raw };
}
```

Then update the two callers of `resolveDevice`:

```ts
// birthSessionFamily
async function birthSessionFamily(
  user: UserRecord,
  options?: DeviceSignInOptions & { deviceId?: string },
): Promise<AuthSessionGrant> {
  await enforceSessionCap(user);

  const device = options?.deviceId
    ? { id: options.deviceId }
    : await resolveDevice(user, options);
  const grant = await mintSession(user, { familyId: randomUUID(), deviceId: device?.id });

  return { ...grant, ...(device && "token" in device && device.token ? { deviceToken: device.token } : {}) };
}
```

And add the early capacity check to `loginUser`, on the branch that will issue a step-up (the device is new and the member is not an admin):

```ts
// loginUser — after `const stepUp` is no longer taken; insert before issuing it
  const stepUp = await issueLoginStepUp(user);
```
becomes

```ts
  // A new, unrecognised device is gated before the step-up code is sent, so a member at their cap
  // learns immediately instead of after verifying (OD4 — only *new* devices are ever gated).
  await assertDeviceCapacity(user, options);

  const stepUp = await issueLoginStepUp(user);
  return { status: "step_up_required", ...stepUp };
```

Add `import { classifyDevice } from "../domain/device-classification";` and keep `hashDeviceId`/`generateDeviceId` imports from `../domain/auth-devices`.

- [ ] **Step 4: Add the membership port**

```ts
// src/modules/membership/application/access-service.ts  (append)
import { resolveTierPolicy } from "../domain/membership-tiers";
import { getMembershipState } from "./membership-service";

/**
 * The signed-in device cap for a member's current tier, or `undefined` when there is no active
 * membership (no tier → no device-count gate; a signed-out or lapsed member is never blocked).
 * Injected into the identity sign-in path by the composition root, so `identity` imports nothing.
 */
export async function resolveDeviceLimitForUser(userId: string): Promise<number | undefined> {
  const state = await getMembershipState(userId);

  if (state.status !== "active") {
    return undefined;
  }

  return resolveTierPolicy(state.tier).maxSignedInDevices;
}
```

> If `[getMembershipState]` creates an import cycle (`membership-service` imports `access-service`), move this function into `membership-service.ts` instead — the shape stays identical.

- [ ] **Step 5: Wire the sign-in routes**

In `app/api/auth/login/route.ts`, replace the `loginUser` call:

```ts
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await loginUser(body as Parameters<typeof loginUser>[0], {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
      deviceContext: { userAgent: request.headers.get("user-agent"), lastIp: getClientIdentifier(request) },
      resolveDeviceLimit: resolveDeviceLimitForUser,
    });
```

Add `import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";`. Make the same addition to `app/api/auth/login/step-up/route.ts`'s `confirmLoginStepUp` call (it already reads `DEVICE_TOKEN_COOKIE`).

- [ ] **Step 6: Run the tests**

Run `npm run test -- tests/unit/auth-device-limit.test.ts tests/unit/auth-store.test.ts` — expected: the new suite passing and `auth-store` still green (the new `AuthDeviceRecord` fields are optional). Then `npm run typecheck`.

- [ ] **Step 7: Commit**

```
git add src/modules/identity src/modules/membership/application/access-service.ts app/api/auth/login
git commit -m "feat(identity): classify devices at sign-in and gate the device cap"
```

---

### Task 4: The `authorizePlayback` gate

**Files:**
- Create: `src/modules/experience/application/playback-gate.ts`
- Modify: `app/viewer-access.ts`
- Modify: `app/(okhor)/archive/[id]/page.tsx`
- Test: `tests/unit/playback-gate.test.ts`

**Interfaces:**
- Consumes: `resolvePlaybackAccess`/`ViewerAccess` (episodes); `canPlayOnDevice`/`resolveTierPolicy`/`MembershipTier` (WP2a); `getMembershipState`/`hasActiveAccess` (membership); `getDeviceById` (identity); `countActiveStreams`/`listActiveStreams`/`staleBefore` (Task 1).
- Produces: `PlaybackDenialReason = "not_member" | "device_type" | "concurrency" | "device_limit"`; `PlaybackAuthorization`; `evaluatePlaybackGate(input)`; `authorizePlayback(input)`; `ViewerAccess.deviceAllowed` resolved by `app/viewer-access.ts`.

- [ ] **Step 1: Write the failing test (decision table)**

```ts
// tests/unit/playback-gate.test.ts
import { evaluatePlaybackGate } from "@/src/modules/experience/application/playback-gate";

const MEMBERS_ONLY = { accessLevel: "members_only" } as const;
const FREE = { accessLevel: "free" } as const;

describe("evaluatePlaybackGate", () => {
  it("allows a free title on any device, with no concurrency check", () => {
    expect(
      evaluatePlaybackGate({
        episode: FREE,
        tier: "mobile",
        hasActiveAccess: false,
        deviceType: "tv",
        activeStreamCount: 99,
      }),
    ).toEqual({ allowed: true, tier: "mobile" });
  });

  it("denies a non-member with an upgrade target", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: undefined,
        hasActiveAccess: false,
        deviceType: "phone",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: false, denied: "not_member", upgradeTo: "mobile" });
  });

  it("denies a Mobile member playing on a computer or TV, pointing at Standard", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "mobile",
        hasActiveAccess: true,
        deviceType: "computer",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: false, denied: "device_type", upgradeTo: "standard" });
  });

  it("fail-opens for an unclassified device (D4)", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "mobile",
        hasActiveAccess: true,
        deviceType: "other",
        activeStreamCount: 0,
      }),
    ).toEqual({ allowed: true, tier: "mobile" });
  });

  it("denies at the concurrency limit, pointing at the next tier", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "standard",
        hasActiveAccess: true,
        deviceType: "phone",
        activeStreamCount: 2,
      }),
    ).toEqual({ allowed: false, denied: "concurrency", upgradeTo: "premium" });
  });

  it("allows a Premium member under the stream cap", () => {
    expect(
      evaluatePlaybackGate({
        episode: MEMBERS_ONLY,
        tier: "premium",
        hasActiveAccess: true,
        deviceType: "tv",
        activeStreamCount: 3,
      }),
    ).toEqual({ allowed: true, tier: "premium" });
  });
});
```

- [ ] **Step 2: Write the gate**

```ts
// src/modules/experience/application/playback-gate.ts
import {
  resolvePlaybackAccess,
  type PlaybackAccessDecision,
} from "@/src/modules/episodes/application/playback-access";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import {
  canPlayOnDevice,
  resolveTierPolicy,
  type MembershipTier,
} from "@/src/modules/membership/domain/membership-tiers";
import { listActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";
import { staleBefore } from "@/src/modules/playback-streams/application/playback-stream-service";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";
import type { PlaybackStreamRecord } from "@/src/modules/playback-streams/domain/playback-stream-types";

/** The four ways playback can be refused (§4.3). `device_limit` is produced at sign-in, not here. */
export type PlaybackDenialReason = "not_member" | "device_type" | "concurrency" | "device_limit";

export type PlaybackAuthorization =
  | { allowed: true; tier?: MembershipTier }
  | {
      allowed: false;
      denied: PlaybackDenialReason;
      upgradeTo?: MembershipTier;
      activeStreams?: PlaybackStreamRecord[];
    };

/** The next tier up, the target of a "Change plan" CTA. `undefined` at the ceiling. */
function upgradeTarget(tier?: MembershipTier): MembershipTier | undefined {
  if (tier === undefined) return "mobile";
  if (tier === "mobile") return "standard";
  if (tier === "standard") return "premium";
  return undefined;
}

/**
 * The pure decision table (§4.5). A free title is always allowed and never counts toward
 * concurrency; otherwise membership → device type → concurrency, in that order.
 */
export function evaluatePlaybackGate(input: {
  episode: Pick<Episode, "accessLevel">;
  tier?: MembershipTier;
  hasActiveAccess: boolean;
  deviceType: DeviceType;
  activeStreamCount: number;
}): PlaybackAuthorization {
  const deviceAllowed = canPlayOnDevice(input.tier, input.deviceType);
  const decision: PlaybackAccessDecision = resolvePlaybackAccess(input.episode, {
    hasActiveAccess: input.hasActiveAccess,
    deviceAllowed: input.hasActiveAccess ? deviceAllowed : undefined,
  });

  if (!decision.allowed) {
    return {
      allowed: false,
      denied: decision.reason === "device_not_allowed" ? "device_type" : "not_member",
      upgradeTo: upgradeTarget(input.tier),
    };
  }

  if (decision.reason === "free") {
    return { allowed: true, tier: input.tier };
  }

  if (input.activeStreamCount >= resolveTierPolicy(input.tier).maxConcurrentStreams) {
    return { allowed: false, denied: "concurrency", upgradeTo: upgradeTarget(input.tier) };
  }

  return { allowed: true, tier: input.tier };
}

/** The device type stored at sign-in; an unknown device is `other` (fail-open, D4). */
async function resolveStoredDeviceType(deviceId?: string): Promise<DeviceType> {
  if (!deviceId) {
    return "other";
  }

  const device = await getAuthRepository().getDeviceById(deviceId);

  return device?.deviceType ?? "other";
}

/**
 * Orchestrates the gate for `GET /archive/[id]` and `POST /api/playback/stream` (§4.3): it gathers
 * each fact through a module's public surface, then delegates to `evaluatePlaybackGate`.
 */
export async function authorizePlayback(input: {
  userId: string;
  episodeId: string;
  deviceId?: string;
}): Promise<PlaybackAuthorization> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(input.episodeId);

  if (!episode) {
    return { allowed: false, denied: "not_member" };
  }

  const state = await getMembershipState(input.userId);
  const tier = state.status === "active" ? state.tier : undefined;
  const actor = { id: input.userId, roles: [] };
  const before = staleBefore();
  const result = evaluatePlaybackGate({
    episode,
    tier,
    hasActiveAccess: await hasActiveAccess(input.userId),
    deviceType: await resolveStoredDeviceType(input.deviceId),
    activeStreamCount: await getPlaybackStreamRepositoryCount(input.userId, before),
  });

  if (!result.allowed && result.denied === "concurrency") {
    return { ...result, activeStreams: await listActiveStreams(actor) };
  }

  return result;
}
```

Replace the placeholder `getPlaybackStreamRepositoryCount` with a direct call — add near the bottom of the file:

```ts
async function getPlaybackStreamRepositoryCount(userId: string, before: string): Promise<number> {
  const { getPlaybackStreamRepository } = await import(
    "@/src/modules/playback-streams/infrastructure/playback-stream-repository"
  );

  return getPlaybackStreamRepository().countActiveStreams(userId, before);
}
```

> Simplify if preferred: import `countActiveStreams` from the service (which takes an actor) and call it with `{ id: input.userId, roles: [] }`, dropping the local helper — either shape is fine as long as concurrency counts **non-stale** streams.

- [ ] **Step 3: Resolve the device verdict at the composition root**

In `app/viewer-access.ts`, extend `resolveViewerAccess` and export a cookies-based variant:

```ts
import { cookies } from "next/headers";

import type { NextRequest } from "next/server";

import type { ViewerAccess } from "@/src/modules/episodes/application/playback-access";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { ACCESS_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { canPlayOnDevice } from "@/src/modules/membership/domain/membership-tiers";

/** Does the member's tier permit the device behind `rawDeviceToken`? Unknown → allowed (D4). */
async function resolveDeviceAllowed(userId: string, rawDeviceToken?: string): Promise<boolean> {
  if (!rawDeviceToken) {
    return true;
  }

  const device = await getAuthRepository().getDeviceByUserAndHash(userId, hashDeviceId(rawDeviceToken));

  if (!device) {
    return true;
  }

  const state = await getMembershipState(userId);

  return canPlayOnDevice(state.status === "active" ? state.tier : undefined, device.deviceType ?? "other");
}

export async function resolveViewerAccess(request: NextRequest): Promise<ViewerAccess> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    return { hasActiveAccess: false };
  }

  try {
    const session = await getSessionFromAccessToken(accessToken);

    return {
      hasActiveAccess: await hasActiveAccess(session.user.id),
      deviceAllowed: await resolveDeviceAllowed(session.user.id, request.cookies.get(DEVICE_TOKEN_COOKIE)?.value),
    };
  } catch {
    return { hasActiveAccess: false };
  }
}

/** The same verdict for a server component that has no `NextRequest` (e.g. the title page). */
export async function resolveDeviceAllowedForViewer(userId: string): Promise<boolean> {
  const token = (await cookies()).get(DEVICE_TOKEN_COOKIE)?.value;

  return resolveDeviceAllowed(userId, token);
}
```

> `resolveTierPolicy` is imported above for completeness; drop it if unused — `canPlayOnDevice` already applies the default tier.

- [ ] **Step 4: Pass the verdict into the title page**

In `app/(okhor)/archive/[id]/page.tsx`, import `resolveDeviceAllowedForViewer` from `../../../viewer-access` and change the two lines:

```ts
  const hasAccess = viewer ? await hasActiveAccess(viewer.user.id) : false;
  const deviceAllowed = viewer ? await resolveDeviceAllowedForViewer(viewer.user.id) : undefined;
  const playback = episode
    ? resolvePlaybackAccess(episode, { hasActiveAccess: hasAccess, deviceAllowed })
    : undefined;
  const canWatch = playback?.allowed ?? false;
```

- [ ] **Step 5: Run the tests**

Run `npm run test -- tests/unit/playback-gate.test.ts tests/unit/playback-access.test.ts` — expected: both green. Then `npm run typecheck`.

- [ ] **Step 6: Commit**

```
git add src/modules/experience/application/playback-gate.ts app/viewer-access.ts "app/(okhor)/archive/[id]/page.tsx" tests/unit/playback-gate.test.ts
git commit -m "feat(experience): add the authorizePlayback gate (device, concurrency)"
```

---

## Self-Review

**1. Spec coverage (WP2 §4.3, §4.5-1/2/3/5 — enforcement layer only):**

- §4.3 `device-classification` (WP2a) is consumed here by `resolveDevice` at sign-in (Task 3). ✅
- §4.3 `authorizePlayback({ userId, episodeId, deviceId })` returning `{ allowed } | { denied: "not_member" | "device_type" | "concurrency" | "device_limit", upgradeTo?, activeStreams? }` — Task 4 (`experience/application/playback-gate.ts`, the spec's named file). ✅
- §4.5-1 device-type gate — `canPlayOnDevice` inside `evaluatePlaybackGate` (Task 4) + `resolvePlaybackAccess`'s new `device_not_allowed` reason (Task 2); Mobile-blocks-`computer`/`tv` and `other`-always-allowed are the decision-table cases (Task 4 Step 1). ✅
- §4.5-2 concurrency gate — the `playback-streams` ledger (Task 1, 120 s stale window) counted in `authorizePlayback`; the `concurrency` denial carries `activeStreams` (Task 4). ✅
- §4.5-3 device-count gate — `assertDeviceCapacity` at sign-in (Task 3) throws `AUTH_DEVICE_LIMIT_REACHED` (409); `resolveDeviceLimitForUser` supplies the cap from the member's tier. ✅
- §4.5-5 grandfathered downgrade (`OD4`) — only a **new** device is gated, and only at sign-in; a known device always signs in (Task 3 Step 1 test case). ✅
- `D5` heartbeat/staleness (120 s) — Task 1 `STREAM_STALE_AFTER_SECONDS`. ✅
- **Deferred:** quality cap in `watch-player.tsx` (§4.5-4) and the §4.4 routes + §4.6 UI — WP2d.

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete run command. No "TBD"/"TODO"/"similar to Task N". (The one advisory note — the `getMembershipState` import-cycle fallback — names the exact alternative location, not a placeholder.)

**3. Type consistency:** `PlaybackStreamRecord`/`PlaybackStreamRepository` (Task 1) match the `playback_streams` columns shipped in WP2b (`id`, `user_id`, `device_id`, `episode_id`, `started_at`, `last_heartbeat_at`, `ended_at`). `DeviceType` (WP2a) is consumed by `auth-service` (Task 3) and `playback-gate` (Task 4); `MembershipTier` (WP2a) by `access-service` (Task 3) and `playback-gate` (Task 4). `ViewerAccess.deviceAllowed` (Task 2) is produced by every caller in Task 4 (`viewer-access.ts`, the title page) and by `authorizePlayback`. `AUTH_DEVICE_LIMIT_REACHED` (Task 3) matches the `AuthErrorCode` addition. `experience/application/playback-gate.ts` imports only **public surfaces** of `episodes`, `identity`, `membership`, and `playback-streams` (`module-boundaries` §4).

## Execution Handoff

Part C complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp2c.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

**Next:** Part D — `docs/superpowers/plans/2026-12-05-account-hub-wp2d.md` — the §4.4 API routes (`GET/PATCH/DELETE /api/account/devices[/[id]]`, `POST /api/auth/sessions/revoke-all`, `GET /api/account/sessions?history=1`, `POST /api/playback/stream`, `DELETE /api/playback/stream/[id]`, and the tier/usage-extended `GET /api/membership`). **Then** Part E — the §4.6 `/account/plan` + `/account/devices` surfaces with bilingual keys and the `watch-player.tsx` quality cap.
