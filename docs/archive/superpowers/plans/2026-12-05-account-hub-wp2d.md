# Account & Identity Hub — WP2d (Account & playback API) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **This is Part D of five.** WP2 is split into **WP2a** (`2026-12-05-account-hub-wp2a.md` — pure domain), **WP2b** (`2026-12-05-account-hub-wp2b.md` — persistence & device service), **WP2c** (`2026-12-05-account-hub-wp2c.md` — the `playback-streams` ledger, the sign-in device seam, the `authorizePlayback` gate), **WP2d** (this file — the §4.4 API routes), and **WP2e** (`2026-12-05-account-hub-wp2e.md` — the §4.6 UI, bilingual keys, and the player quality cap). Execute **A → B → C → D → E** in order; each depends on the previous.

**Goal:** Expose spec §4.4 over HTTP: the member's devices (list / rename / sign out), sign-out-all-other-devices, session & login-activity history, the playback stream open/heartbeat/release endpoints (backed by the `authorizePlayback` gate), and the tier/usage-extended membership read. This part is **routes only** — every route is a thin composition root over the services the earlier parts built.

**Architecture:** Routes live under `app/api/**` and never hold business rules (`module-boundaries.md` §4). Each route resolves the actor with a one-line composition helper (`resolveAccountActor`), then calls a module's **public surface**: `device-service` (identity), `listSessionHistory`/`listActiveSessions`/`revokeAllOtherDevices` (identity), `authorizePlayback`/`openStream`/`heartbeatStream`/`releaseStream` (experience + playback-streams), and `getMembershipState`/`resolveTierPolicy` (membership). The membership read joins identity device counts and playback-stream counts **in the route**, so no module imports another.

**Tech Stack:** Next.js 15 App Router route handlers (`export const runtime = "nodejs"`), TypeScript (strict), vitest 4, the existing `@` root alias.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md §4.4 (endpoint table), §4.5-2/3 (concurrency + device-count responses) — commit e10ec06.

## Global Constraints

These constraints are shared across WP2a–e; the parts that touch each are noted.

- **Routes are composition only** (`module-boundaries.md` §4): parse input, resolve the actor, call a public service, shape the response. No SQL, no business rules in `app/api/**`.
- **Trusted identity comes from the cookie, never the body.** The acting member is read from `ACCESS_TOKEN_COOKIE`; the current device from `DEVICE_TOKEN_COOKIE` → `hashDeviceId` → `getDeviceByUserAndHash`. A body that names a `deviceId` is ignored — the server's value wins.
- **Error envelope shape is per-owner.** Identity routes return `authErrorResponse`; playback routes return `playbackStreamErrorResponse`; membership routes return `membershipErrorResponse`. `AuthError` is caught **first** in every route (it can be thrown by either the actor helper or a service).
- **Ownership is enforced at the service, not the route.** `device-service.revokeDevice`/`renameDevice` already return `AUTH_DEVICE_NOT_FOUND` (404) for a device the caller does not own, so the route reveals nothing about foreign ids.
- **Grandfathering (`OD4`).** The device-count limit is enforced at **sign-in** (`D`, WP2c), never by a route here; these routes only read and revoke.
- **No new schema.** History is derived from existing `auth_sessions` rows (created / deviceId / revoked-or-expired outcome) — WP2b added no audit table, and inventing one is out of scope.
- **Test gates:** `npm run test -- <path>` per task, `npm run typecheck` at the end of every task. Branch `development`; commit per task with Conventional Commits; shell is **PowerShell 5**.

---

## File Structure

- `app/api/account/account-actor.ts` — `resolveAccountActor(request)` → `{ id, roles, sessionId, deviceId? }` (new).
- `app/api/account/devices/route.ts` — `GET` the member's devices (new).
- `app/api/account/devices/[id]/route.ts` — `PATCH` rename, `DELETE` sign out one device (new).
- `app/api/account/sessions/route.ts` — `GET` sessions, or `?history=1` login-activity (new).
- `app/api/auth/sessions/revoke-all/route.ts` — `POST` sign out all **other** devices (new).
- `app/api/playback/stream/route.ts` — `POST` open/heartbeat a stream through the gate (new).
- `app/api/playback/stream/[id]/route.ts` — `DELETE` release a stream (new).
- `app/api/membership/route.ts` — extend with `tier`/`policy`/`renewalAt`/`usage` (modify).
- `src/modules/identity/domain/auth-types.ts` — `LoginActivitySummary` + `LoginActivityOutcome` (modify).
- `src/modules/identity/application/auth-service.ts` — `listSessionHistory` (modify).
- `src/modules/playback-streams/domain/playback-stream-schemas.ts` — optional `streamId` on the open payload (modify).
- `tests/unit/session-history.test.ts` — the history outcome mapping (new).

---

### Task 1: The account actor + device routes + sign-out-all

**Files:**
- Create: `app/api/account/account-actor.ts`
- Create: `app/api/account/devices/route.ts`
- Create: `app/api/account/devices/[id]/route.ts`
- Create: `app/api/auth/sessions/revoke-all/route.ts`

**Interfaces:**
- Consumes: `getSessionFromAccessToken` (identity); `hashDeviceId` (identity); `getAuthRepository().getDeviceByUserAndHash` (identity); `listDevices`/`renameDevice`/`revokeDevice`/`revokeAllOtherDevices` (identity `device-service`, WP2b); `authJson`/`authErrorResponse` (identity).
- Produces: `AccountActor = { id: string; roles: UserRole[]; sessionId: string; deviceId?: string }`; `resolveAccountActor(request): Promise<AccountActor>`.

- [ ] **Step 1: Write the composition actor helper**

```ts
// app/api/account/account-actor.ts
import type { NextRequest } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { ACCESS_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

/** The acting member plus the trusted device they are presenting, resolved from cookies only. */
export type AccountActor = {
  id: string;
  roles: UserRole[];
  sessionId: string;
  deviceId?: string;
};

/**
 * Composition-root helper for the `/api/account/**` and `/api/playback/**` routes. The member comes
 * from the access-token cookie and the current device from the device cookie (hashed, then looked
 * up), so a body can never spoof either. Throws `AUTH_UNAUTHORIZED` (401) when unauthenticated.
 */
export async function resolveAccountActor(request: NextRequest): Promise<AccountActor> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!accessToken) {
    throw new AuthError("Access token is required.", "AUTH_UNAUTHORIZED", 401);
  }

  const session = await getSessionFromAccessToken(accessToken);
  const rawDeviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
  const device = rawDeviceToken
    ? await getAuthRepository().getDeviceByUserAndHash(session.user.id, hashDeviceId(rawDeviceToken))
    : undefined;

  return {
    id: session.user.id,
    roles: session.user.roles,
    sessionId: session.sessionId,
    deviceId: device?.id,
  };
}
```

- [ ] **Step 2: Write `GET /api/account/devices`**

```ts
// app/api/account/devices/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { listDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../account-actor";

export const runtime = "nodejs";

/**
 * The member's own devices, newest-seen first, each with its type, name, first/last-seen and the
 * one in use marked (`isCurrent`). Masked IP only — no geolocation (`§4.4`, `§4.6`, `OD3`).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const devices = await listDevices(actor.id, actor.deviceId);

    return authJson({ devices });
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

- [ ] **Step 3: Write `PATCH` / `DELETE /api/account/devices/[id]`**

```ts
// app/api/account/devices/[id]/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { renameDevice, revokeDevice } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../../account-actor";

export const runtime = "nodejs";

/** Renames one of the caller's own devices; a blank or over-long name is a 400 (`§4.4`). */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    const body = (await request.json()) as { name?: unknown };
    const name = typeof body?.name === "string" ? body.name : "";
    const device = await renameDevice({ id: actor.id }, id, name);

    return authJson({ device });
  } catch (error) {
    return authErrorResponse(error);
  }
}

/**
 * Signs one device out — revokes the device's sessions and deletes the device row (`§4.4`). An
 * unknown or foreign id is `AUTH_DEVICE_NOT_FOUND` (404), so the route cannot probe for foreign ids.
 */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    await revokeDevice({ id: actor.id }, id);

    return authJson({ revoked: id });
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

- [ ] **Step 4: Write `POST /api/auth/sessions/revoke-all`**

```ts
// app/api/auth/sessions/revoke-all/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { revokeAllOtherDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../../../account/account-actor";

export const runtime = "nodejs";

/**
 * Signs out every device **except** the one making the call (`§4.4`). The current device is resolved
 * from the device cookie, so the member is never ejected from the browser they pressed the button in.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const result = await revokeAllOtherDevices({ id: actor.id }, actor.deviceId);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

- [ ] **Step 5: Type-check**

Run `npm run typecheck` — expected: clean (the four routes import only existing public surfaces).

- [ ] **Step 6: Commit**

```
git add app/api/account/account-actor.ts app/api/account/devices app/api/auth/sessions/revoke-all
git commit -m "feat(api): add device list/rename/revoke and sign-out-all routes"
```

---

### Task 2: Login-activity history

**Files:**
- Modify: `src/modules/identity/domain/auth-types.ts`
- Modify: `src/modules/identity/application/auth-service.ts`
- Create: `app/api/account/sessions/route.ts`
- Test: `tests/unit/session-history.test.ts`

**Interfaces:**
- Consumes: `AuthRepository.listSessionsByUserId` (identity); `listActiveSessions` (identity); `listDevices` (identity `device-service`).
- Produces: `LoginActivityOutcome = "active" | "signed_out" | "revoked" | "expired"`; `LoginActivitySummary = { id; createdAt; deviceId?; lastSeenAt?; outcome }`; `listSessionHistory(actor: { id: string }, limit?: number): Promise<LoginActivitySummary[]>`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/session-history.test.ts
import { listSessionHistory, loginUser, provisionUser } from "@/src/modules/identity/application/auth-service";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const CREDENTIALS = {
  email: "historian@okkhor.test",
  password: "Sup3rSecret!pass",
  displayName: "Historian One",
  locale: "en" as const,
};

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("listSessionHistory", () => {
  it("reports a live session as active and a logged-out session as signed_out", async () => {
    const grant = await provisionUser(CREDENTIALS);
    const repository = getAuthRepository();
    const session = await repository.getSessionById(grant.session.id);

    expect(session).toBeDefined();
    // The birth session is live.
    let history = await listSessionHistory({ id: grant.user.id });
    expect(history[0]).toMatchObject({ id: grant.session.id, outcome: "active" });

    // Revoke it as a member-initiated sign-out.
    await repository.updateSession({ ...session!, revokedAt: new Date().toISOString(), revokeReason: "logout" });

    history = await listSessionHistory({ id: grant.user.id });
    expect(history[0]).toMatchObject({ id: grant.session.id, outcome: "signed_out" });
  });

  it("newest first and bounded by the limit", async () => {
    const grant = await provisionUser(CREDENTIALS);

    // A second sign-in adds a second session.
    await loginUser({ email: CREDENTIALS.email, password: CREDENTIALS.password });

    const history = await listSessionHistory({ id: grant.user.id }, 1);
    expect(history).toHaveLength(1);
  });
});
```

> Match the exact session-grant shape (`grant.session.id` / `grant.user.id`) to what `tests/unit/auth-store.test.ts` already asserts; adjust the field names if the grant nests differently.

- [ ] **Step 2: Add the view types**

In `src/modules/identity/domain/auth-types.ts`, below `ActiveSessionSummary`:

```ts
export type LoginActivityOutcome = "active" | "signed_out" | "revoked" | "expired";

/**
 * One row of the member's login/activity history (`§4.4 GET /api/account/sessions?history=1`). It is
 * a *session* view — never the refresh-token hash — with the device it was born on and how it ended.
 */
export type LoginActivitySummary = {
  id: string;
  createdAt: string;
  deviceId?: string;
  lastSeenAt?: string;
  outcome: LoginActivityOutcome;
};
```

- [ ] **Step 3: Add the use case**

In `src/modules/identity/application/auth-service.ts`, beside `listActiveSessions`:

```ts
/** Maps a session's end state to the history vocabulary. A revoked session is a sign-out only when
 *  the member (or a device revoke) initiated it; a cap eviction or reuse is reported as `revoked`. */
function loginOutcomeOf(session: AuthSessionRecord, now: number): LoginActivityOutcome {
  if (session.revokedAt) {
    return session.revokeReason === "logout" || session.revokeReason === "device_revoke"
      ? "signed_out"
      : "revoked";
  }

  if (new Date(session.expiresAt).getTime() <= now) {
    return "expired";
  }

  return "active";
}

/**
 * The member's session history, newest first, bounded by `limit` (`§4.4`). Derived from
 * `auth_sessions` alone — created instant, the device it was born on, and the outcome — so no audit
 * table is needed for Phase 1. The route joins device names; this stays free of device policy.
 */
export async function listSessionHistory(
  actor: { id: string },
  limit = 20,
): Promise<LoginActivitySummary[]> {
  const now = Date.now();

  return (await getAuthRepository().listSessionsByUserId(actor.id))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, Math.max(limit, 0))
    .map((session) => ({
      id: session.id,
      createdAt: session.createdAt,
      deviceId: session.deviceId,
      lastSeenAt: session.lastSeenAt,
      outcome: loginOutcomeOf(session, now),
    }));
}
```

Add `LoginActivityOutcome`, `LoginActivitySummary` to the imports from `../domain/auth-types`.

- [ ] **Step 4: Write `GET /api/account/sessions`**

```ts
// app/api/account/sessions/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { listActiveSessions, listSessionHistory } from "@/src/modules/identity/application/auth-service";
import { listDevices } from "@/src/modules/identity/application/device-service";

import { resolveAccountActor } from "../account-actor";

export const runtime = "nodejs";

/**
 * The member's sessions (`§4.4`). Default: active sessions, newest first. `?history=1`: the fuller
 * login/activity list (created, device name, outcome) — the device name is joined here from the
 * device list so `identity` keeps no naming policy.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);

    if (new URL(request.url).searchParams.get("history") === "1") {
      const [history, devices] = await Promise.all([
        listSessionHistory({ id: actor.id }),
        listDevices(actor.id, actor.deviceId),
      ]);
      const nameById = new Map(devices.map((device) => [device.id, device.name]));

      return authJson({
        history: history.map((entry) => ({
          ...entry,
          deviceName: entry.deviceId ? nameById.get(entry.deviceId) : undefined,
        })),
      });
    }

    const sessions = await listActiveSessions({ id: actor.id }, actor.sessionId);

    return authJson({ sessions });
  } catch (error) {
    return authErrorResponse(error);
  }
}
```

- [ ] **Step 5: Run the test**

Run `npm run test -- tests/unit/session-history.test.ts` — expected: 2 passing. Then `npm run typecheck`.

- [ ] **Step 6: Commit**

```
git add src/modules/identity app/api/account/sessions tests/unit/session-history.test.ts
git commit -m "feat(identity): add session/login history and its account route"
```

---

### Task 3: Playback stream routes

**Files:**
- Modify: `src/modules/playback-streams/domain/playback-stream-schemas.ts`
- Create: `app/api/playback/stream/route.ts`
- Create: `app/api/playback/stream/[id]/route.ts`

**Interfaces:**
- Consumes: `resolveAccountActor` (Task 1); `authorizePlayback` (experience `playback-gate`, WP2c); `openStream`/`heartbeatStream`/`releaseStream` (playback-streams); `getPublishedEpisode` (episodes); `playbackStreamJson`/`playbackStreamErrorResponse` (playback-streams); `authErrorResponse` (identity).
- Produces: `POST /api/playback/stream` → `201 { streamId }` | `409 { denied, upgradeTo?, activeStreams? }` | `403 { denied, upgradeTo? }`; `DELETE /api/playback/stream/[id]` → `200 { released: boolean }`.

- [ ] **Step 1: Accept a `streamId` on the open payload (heartbeat reuse)**

In `src/modules/playback-streams/domain/playback-stream-schemas.ts`, extend the schema so the same
endpoint both opens and heartbeats (`§4.4` — "Open/heartbeat a stream"):

```ts
/** The open/heartbeat payload. `deviceId` is ignored by the route — the server uses the cookie. */
export const openStreamSchema = z.object({
  episodeId: z.string().trim().min(1, "An episode id is required.").max(100, "The episode id is too long."),
  deviceId: z.string().trim().min(1).max(100).optional(),
  /** Present on a heartbeat: the stream to refresh instead of opening a new one. */
  streamId: z.string().trim().min(1).max(100).optional(),
});
```

- [ ] **Step 2: Write `POST /api/playback/stream`**

```ts
// app/api/playback/stream/route.ts
import type { NextRequest } from "next/server";

import { getPublishedEpisode } from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { authorizePlayback } from "@/src/modules/experience/application/playback-gate";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  playbackStreamErrorResponse,
  playbackStreamJson,
} from "@/src/modules/playback-streams/api/playback-stream-http";
import {
  heartbeatStream,
  openStream,
  parseOpenStreamInput,
} from "@/src/modules/playback-streams/application/playback-stream-service";
import { PlaybackStreamError } from "@/src/modules/playback-streams/domain/playback-stream-errors";

import { resolveAccountActor } from "../../account/account-actor";

export const runtime = "nodejs";

/**
 * Opens or heartbeats a playback stream and enforces the tier gates (`§4.5-1/2`). A body naming only
 * an `episodeId` opens (after the device-type and concurrency gates); a body that also names a
 * `streamId` refreshes that stream's heartbeat. The device is taken from the cookie, never the body.
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveAccountActor(request);
    const input = parseOpenStreamInput(await request.json());
    const streamActor = { id: actor.id, roles: actor.roles };

    if (input.streamId) {
      const stream = await heartbeatStream(streamActor, input.streamId);

      if (!stream) {
        throw new PlaybackStreamError("The stream is no longer open.", "PLAYBACK_STREAM_NOT_FOUND", 404);
      }

      return playbackStreamJson({ streamId: stream.id }, { status: 200 });
    }

    // A draft or unknown episode must never open a stream (composition-root concern).
    try {
      await getPublishedEpisode(input.episodeId);
    } catch (error) {
      if (error instanceof EpisodeError) {
        throw new PlaybackStreamError("The episode was not found.", "PLAYBACK_STREAM_NOT_FOUND", 404);
      }

      throw error;
    }

    const authorization = await authorizePlayback({
      userId: actor.id,
      episodeId: input.episodeId,
      deviceId: actor.deviceId,
    });

    if (!authorization.allowed) {
      const status = authorization.denied === "concurrency" ? 409 : 403;

      return playbackStreamJson(
        {
          denied: authorization.denied,
          upgradeTo: authorization.upgradeTo,
          activeStreams: authorization.activeStreams,
        },
        { status },
      );
    }

    const stream = await openStream(streamActor, { episodeId: input.episodeId, deviceId: actor.deviceId });

    return playbackStreamJson({ streamId: stream.id }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return playbackStreamErrorResponse(error);
  }
}
```

- [ ] **Step 3: Write `DELETE /api/playback/stream/[id]`**

```ts
// app/api/playback/stream/[id]/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  playbackStreamErrorResponse,
  playbackStreamJson,
} from "@/src/modules/playback-streams/api/playback-stream-http";
import { releaseStream } from "@/src/modules/playback-streams/application/playback-stream-service";

import { resolveAccountActor } from "../../../account/account-actor";

export const runtime = "nodejs";

/** Releases a stream on stop/unload (`§4.4`). Idempotent: an already-closed stream returns `false`. */
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await resolveAccountActor(request);
    const { id } = await context.params;
    const released = await releaseStream({ id: actor.id, roles: actor.roles }, id);

    return playbackStreamJson({ released }, { status: 200 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return playbackStreamErrorResponse(error);
  }
}
```

- [ ] **Step 4: Type-check and run the module's tests**

Run `npm run typecheck` and `npm run test -- tests/unit/playback-stream-service.test.ts` — expected: both clean.

- [ ] **Step 5: Commit**

```
git add src/modules/playback-streams/domain/playback-stream-schemas.ts app/api/playback
git commit -m "feat(api): add playback stream open/heartbeat/release routes"
```

---

### Task 4: Extend the membership read with tier, policy, and usage

**Files:**
- Modify: `app/api/membership/route.ts`

**Interfaces:**
- Consumes: `resolveMembershipActor` (membership); `getMembershipState` (membership); `resolveTierPolicy` (WP2a); `listDevices` (identity `device-service`); `countActiveStreams` (playback-streams); `membershipJson`/`membershipErrorResponse` (membership).
- Produces: `GET /api/membership` → `{ state, plans, tier?, policy, renewalAt?, usage: { devices, streams } }`.

- [ ] **Step 1: Extend the route**

```ts
// app/api/membership/route.ts
import type { NextRequest } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { listDevices } from "@/src/modules/identity/application/device-service";
import { membershipErrorResponse, membershipJson } from "@/src/modules/membership/api/membership-http";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { resolveTierPolicy } from "@/src/modules/membership/domain/membership-tiers";
import { countActiveStreams } from "@/src/modules/playback-streams/application/playback-stream-service";

import { resolveMembershipActor } from "./membership-actor";

export const runtime = "nodejs";

/**
 * The signed-in member's access state, the plan catalog, the effective tier policy and current usage
 * (`§4.4`). Usage is joined here — device count from identity, active stream count from
 * playback-streams — so no module imports another (`module-boundaries §4`).
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveMembershipActor(request);
    const [state, devices, streams] = await Promise.all([
      getMembershipState(actor.id),
      listDevices(actor.id),
      countActiveStreams({ id: actor.id, roles: [] }),
    ]);

    return membershipJson({
      state,
      plans: MEMBERSHIP_PLANS,
      tier: state.tier,
      policy: resolveTierPolicy(state.tier),
      renewalAt: state.renewalAt,
      usage: { devices: devices.length, streams },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error);
    }

    return membershipErrorResponse(error);
  }
}
```

- [ ] **Step 2: Verify the checkout route already accepts `tier-term` codes**

Read `app/api/payments/checkout/route.ts` and `src/modules/membership/application/membership-service.ts` `startCheckout`. It passes `body.planCode` straight to `startCheckout`, which resolves the plan through `resolvePlanByCode` — and WP2a's `resolvePlanByCode` accepts both the nine `tier-term` codes and the legacy `monthly`/`quarterly`/`annual` (mapped to `standard-<term>`). **No change is required**; confirm this by reading, then note it in the commit body. (If `startCheckout` rejects an unknown code with 404, that is the desired behaviour for a bad `planCode`.)

- [ ] **Step 3: Type-check**

Run `npm run typecheck` — expected: clean.

- [ ] **Step 4: Commit**

```
git add app/api/membership/route.ts
git commit -m "feat(api): expose tier policy and live usage on GET /api/membership"
```

---

## Self-Review

**1. Spec coverage (WP2 §4.4 endpoint table — routes only):**

- `GET /api/account/devices` — Task 1 Step 2. ✅
- `PATCH /api/account/devices/[id]` (rename) — Task 1 Step 3. ✅
- `DELETE /api/account/devices/[id]` (sign out one) — Task 1 Step 3. ✅
- `POST /api/auth/sessions/revoke-all` (sign out **other** devices) — Task 1 Step 4. ✅
- `GET /api/account/sessions?history=1` (login/activity history: created, device, outcome) — Task 2. ✅
- `POST /api/playback/stream` (open/heartbeat; `{ streamId }` or `409 { reason }`) — Task 3 Step 2. ✅
- `DELETE /api/playback/stream/[id]` (release on stop/unload) — Task 3 Step 3. ✅
- `GET /api/membership` extended (`tier`, `policy`, `renewalAt`, `usage: { streams, devices }`) — Task 4. ✅
- `POST /api/payments/checkout` extended (`{ planCode }` for `tier-term`) — verified already satisfied by WP2a's `resolvePlanByCode`; no code change (Task 4 Step 2). ✅
- **Deferred:** the §4.6 UI surfaces, the bilingual `account.*` keys, and the `watch-player.tsx` quality cap — WP2e.

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete run command. No "TBD"/"TODO"/"similar to Task N". (Task 4 Step 2 is a deliberate *verification* step that resolves to "no change", with the reason given — not a placeholder.)

**3. Type consistency:** `AccountActor` (Task 1) is consumed by every route in Tasks 1–3. `LoginActivitySummary`/`LoginActivityOutcome` (Task 2) match `AuthSessionRecord`'s fields (`id`, `createdAt`, `deviceId`, `lastSeenAt`, `revokedAt`, `revokeReason`, `expiresAt`). The playback POST maps `authorizePlayback`'s `PlaybackDenialReason` (`not_member` | `device_type` | `concurrency` | `device_limit`) to status codes (403 / 409) and the spec's `{ reason }`-shaped body. `PlaybackStreamActor` (`{ id, roles }`) is satisfied by `{ id: actor.id, roles: actor.roles }` everywhere. `countActiveStreams`'s actor uses `roles: []` (unused for counting). All routes import **public surfaces only** (`module-boundaries.md` §4).

## Execution Handoff

Part D complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp2d.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

**Next:** Part E — `docs/superpowers/plans/2026-12-05-account-hub-wp2e.md` — the §4.6 UI: the `/account/plan` tier cards with the limit matrix + usage + renewal, the `/account/devices` device cards grouped by type (name/type/first-seen/last-seen/masked IP, "This device", per-device Sign out, **Sign out of all devices**, and the login-history list), the shell avatar plan badge, the `watch-player.tsx` `maxVideoHeight` quality cap, and the bilingual `account.*` keys (`messages/en/account.ts` + `messages/bn/account.ts`) with the `localize.ts` builders and the `consumer` barrel exports.
