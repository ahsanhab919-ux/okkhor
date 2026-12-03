# Plan: Media Delivery Hardening — A Fail-Soft Boundary for Protected HLS Delivery

Source: `docs/superpowers/specs/2026-12-03-media-delivery-hardening-design.md` (commit `8ddb136`)
Created: 2026-12-03
Status: draft for review
Branch: `fix/cdn-r2-delivery`

## Summary

Seven independently-shippable increments that harden the protected HLS delivery chain the phase-one
spec (§4.2/§4.3) introduced, without changing the happy path. The chain already works: a
membership-checked broker personalizes the master playlist, variant playlists sign their own
segment URLs, and the player consumes them. This plan closes the fault-tolerance, client-resilience
and operability gaps **around** that happy path (spec §2, `G1`–`G7`):

1. **Media logger** — a `[media]` seam (`D3`) everything else logs through (`G7` logs).
2. **Bounded R2 client** — an `AbortController` timeout + read-safe retry, so a slow R2 never pins
   a request (`G3`).
3. **Fail-soft boundary** — `withDeliveryFaultBoundary` wraps both broker routes; every external
   failure becomes a controlled response, never an unlogged 500 (`G1`).
4. **Resilient rewriter** — per-URI signature tolerance; the playlist survives a single bad presign
   (`G2`).
5. **Player recovery** — an hls.js error taxonomy + a 403 reload before the failure UI (`G4`, `G5`).
6. **Key contract** — content-addressed transcode keys, so `immutable` is never a lie (`G6`).
7. **Delivery health** — a delivery sub-signal on `GET /api/health/ready` (`G7` health).

Delivery order and dependencies are the spec's §6. Acceptance criteria are the spec's §7; the
mapping to executable proofs is in **Acceptance-criteria → proof** below.

## Assessment — what exists today (evidence-backed)

| Area | State | Evidence |
|---|---|---|
| Broker fault boundary | **None** | Both routes call `store.getObject(...)` with no `try`/`catch` ([master.m3u8/route.ts](file:///c:/Users/USER/New%20folder/app/api/media/hls/%5BepisodeId%5D/master.m3u8/route.ts#L32-L37), [index.m3u8/route.ts](file:///c:/Users/USER/New%20folder/app/api/media/hls/%5BepisodeId%5D/%5Brendition%5D/index.m3u8/route.ts#L37-L43)) |
| Playlist rewriting | **All-or-nothing** | `rewriteHlsPlaylist` awaits `sign` per URI serially and rejects the whole rewrite on one throw ([hls-playlist.ts](file:///c:/Users/USER/New%20folder/src/modules/media/application/hls-playlist.ts#L63-L87)) |
| R2 client timeout / retry | **None** | `getObject`/`putObject`/`head`/`remove` call `fetch` with no `AbortController`, no retry ([r2-object-store.ts](file:///c:/Users/USER/New%20folder/src/modules/media/infrastructure/r2-object-store.ts#L49-L104)) |
| Player fatal handling | **Terminal** | The hls.js fatal handler emits `playback_start_failure` and `setFailed(true)` — no branch on `data.type` ([watch-player.tsx](file:///c:/Users/USER/New%20folder/src/modules/experience/ui/consumer/watch-player.tsx#L275-L285)) |
| Segment TTL | 4 h, **no reload** | `SIGNED_SEGMENT_TTL_SECONDS = 4 * 60 * 60`; a post-TTL resume hits 403 with no re-broker ([hls-broker.ts](file:///c:/Users/USER/New%20folder/app/api/media/hls/%5BepisodeId%5D/hls-broker.ts#L10)) |
| Transcode key immutability | **Unversioned** | `buildTranscodeOutputKey(prefix, relativeFile)` has no version token; `.ts`/`.m4s` are served `immutable` for a year ([transcode-runner.ts](file:///c:/Users/USER/New%20folder/app/scheduler/transcode-runner.ts#L93-L110)) |
| Delivery logging | **None** | No `[media]` logger exists; no `media-log.ts` |
| Readiness signal | **DB only** | `/api/health/ready` probes PostgreSQL only, never object storage ([ready/route.ts](file:///c:/Users/USER/New%20folder/app/api/health/ready/route.ts)) |

**The fact that shapes the design:** `G1`–`G3` are all app-tier fault-tolerance gaps — closable
without touching R2, Caddy, or the transcode scheduler. The broker becomes the single place where
external failures are caught, classified, logged, and answered with a controlled response the player
can react to (spec §2, approach A).

## Files (whole-plan)

- **Create**
  - `src/modules/media/infrastructure/media-log.ts`
  - `src/modules/media/infrastructure/delivery-health.ts`
  - `tests/unit/media-log.test.ts`
  - `tests/unit/r2-object-store.test.ts`
  - `tests/integration/hls-broker-fault.test.ts`
  - `tests/integration/watch-player-recovery.test.tsx`
  - `tests/integration/health-ready-route.test.ts`
- **Modify**
  - `src/modules/media/domain/media-errors.ts` *(inc 2: `MEDIA_DELIVERY_UNAVAILABLE`)*
  - `src/modules/media/infrastructure/r2-object-store.ts` *(inc 2)*
  - `src/modules/media/application/hls-playlist.ts` *(inc 4)*
  - `app/api/media/hls/[episodeId]/hls-broker.ts` *(inc 3)*
  - `app/api/media/hls/[episodeId]/master.m3u8/route.ts` *(inc 3, 4)*
  - `app/api/media/hls/[episodeId]/[rendition]/index.m3u8/route.ts` *(inc 3, 4)*
  - `src/modules/experience/ui/consumer/playback-events.ts` *(inc 5: `playback_recovery`)*
  - `src/modules/analytics/domain/analytics-types.ts` *(inc 5: taxonomy)*
  - `src/modules/experience/ui/consumer/watch-player.tsx` *(inc 5)*
  - `app/scheduler/transcode-runner.ts` *(inc 6)*
  - `app/api/health/ready/route.ts` *(inc 7)*
  - `tests/unit/hls-playlist.test.ts`, `tests/unit/transcode-runner.test.ts`,
    `tests/unit/analytics-service.test.ts`, `tests/integration/hls-playlist-route.test.ts`

## Decomposition

Each row is one increment (one mergeable PR). Files recur across increments only where the spec's
own delivery order demands it (noted with **↻**); the later increment edits the file the earlier
one produced.

| # | Increment | Files | Ships in |
|---|---|---|---|
| 1 | Media logger | `media-log.ts`, `media-log.test.ts` | inc 1 |
| 2 | Bounded R2 client | `media-errors.ts` (add `MEDIA_DELIVERY_UNAVAILABLE`), `r2-object-store.ts`, `r2-object-store.test.ts` | inc 2 |
| 3 | Fail-soft boundary | `hls-broker.ts`, both `route.ts` **↻**, `hls-broker-fault.test.ts`, `hls-playlist-route.test.ts` (stays green) | inc 3 |
| 4 | Resilient rewriter | `hls-playlist.ts`, both `route.ts` (supersedes inc-3 edit), `hls-playlist.test.ts` | inc 4 |
| 5 | Player recovery | `playback-events.ts`, `analytics-types.ts`, `watch-player.tsx`, `analytics-service.test.ts`, `watch-player-recovery.test.tsx` | inc 5 |
| 6 | Key contract | `transcode-runner.ts`, `transcode-runner.test.ts` | inc 6 |
| 7 | Delivery health | `delivery-health.ts`, `ready/route.ts`, `health-ready-route.test.ts` | inc 7 |

Increments 1, 6 and 7 have no cross-increment dependency on the delivery chain; 2 depends on 1; 3
depends on 1+2; 4 depends on 1 (and is consumed by 3's routes); 5 depends on 3+4.

## One spec refinement this plan makes concrete

The spec (§4.3) has `rewriteHlsPlaylist` return `{ playlist, dropped }`, but the route must answer
503 when **zero** URIs survive, which `{ playlist, dropped }` cannot express without re-parsing the
output. This plan widens the return to `{ playlist, dropped, kept }` — `kept` is the count of URIs
that signed successfully. The route's failure condition is then exactly
`dropped.length > 0 && kept === 0` (every signable URI failed). The rewriter stays pure; only the
return shape and the per-URI tolerance change. Increment 4 owns this shape, and the route code in
increments 3/4 uses it.

---

## Increment 1 — Media logger

**Goal.** A `[media]`-prefixed log seam mirroring `payment-log.ts` exactly, so every later increment
logs through one surface (`D3`, `G7`).

### 1.1 The logger

File: `src/modules/media/infrastructure/media-log.ts` (new)

```ts
export type MediaLogEvent =
  | "hls_denied"
  | "hls_missing"
  | "hls_upstream_error"
  | "hls_playlist_partial"
  | "hls_served"
  | "r2_retry"
  | "r2_timeout";

/**
 * One `[media]`-prefixed line per delivery decision (`D3`), mirroring `payment-log.ts`. Callers
 * MUST NOT pass app secrets or a signed URL — pass identifiers and counts only. `level: "error"`
 * routes to `console.error`; everything else to `console.info`.
 */
export function logMediaEvent(event: MediaLogEvent, fields: Record<string, unknown>): void {
  const line = `[media] ${JSON.stringify({ event, ...fields })}`;
  if (fields.level === "error") {
    console.error(line);
  } else {
    console.info(line);
  }
}
```

### 1.2 Verify

```bash
npx vitest run tests/unit/media-log.test.ts
npm run typecheck
```

Add `tests/unit/media-log.test.ts` (mirrors the existing `payment-log` test):

```ts
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

describe("media logger", () => {
  it("prefixes [media] and logs at info by default", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    logMediaEvent("hls_served", { episodeId: "ep-1", rendition: "0" });

    expect(info).toHaveBeenCalledWith(
      '[media] {"event":"hls_served","episodeId":"ep-1","rendition":"0"}',
    );
    info.mockRestore();
  });

  it("routes level:error to console.error", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

    logMediaEvent("hls_upstream_error", { episodeId: "ep-1", level: "error" });

    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).toContain('"event":"hls_upstream_error"');
    error.mockRestore();
  });
});
```

---

## Increment 2 — Bounded R2 client (timeout + read-safe retry)

**Goal.** Every whole-object S3 call is bounded by a timeout and the idempotent reads retry once
more; PUT/DELETE never retry. A timeout or an exhausted retry surfaces as
`MediaError(MEDIA_DELIVERY_UNAVAILABLE)` for increment 3's boundary to catch (`D5`, `G3`).

### 2.1 The new error code

File: `src/modules/media/domain/media-errors.ts`

Add `MEDIA_DELIVERY_UNAVAILABLE` to the union (this is the first increment that throws it; the spec
attaches the code to increment 3, but the bounded client needs it first):

```ts
export type MediaErrorCode =
  | "MEDIA_BATCH_NOT_FOUND"
  | "MEDIA_ASSET_NOT_FOUND"
  | "MEDIA_FORBIDDEN"
  | "MEDIA_VALIDATION_FAILED"
  | "MEDIA_CONFLICT"
  | "MEDIA_UPLOAD_INCOMPLETE"
  | "MEDIA_OBJECT_MISSING"
  | "MEDIA_DELIVERY_UNAVAILABLE";
```

### 2.2 Bounded fetch helper

File: `src/modules/media/infrastructure/r2-object-store.ts`

Add the import and constants, and a `fetchWithBoundary` helper above `createR2ObjectStore`:

```ts
import { MediaError } from "@/src/modules/media/domain/media-errors";

/** Bounded so a hung R2 connection can never pin a request until the platform kills it (`G3`). */
const R2_OPERATION_TIMEOUT_MS = 5000;
/** Idempotent reads retry once more; a second failure surfaces (`D5`). Writes never retry. */
const R2_MAX_RETRIES = 2;
/** Exponential backoff between retries: 200 ms, then 400 ms. */
const R2_RETRY_BASE_MS = 200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs one S3 call under an `AbortController` timeout. When `retry` is set (idempotent reads), a
 * network failure or a 5xx is retried up to `R2_MAX_RETRIES` with backoff, logging each attempt as
 * `r2_retry` (or `r2_timeout` when the abort fired). A timeout or an exhausted retry throws
 * `MediaError(MEDIA_DELIVERY_UNAVAILABLE)`, which the broker's fault boundary turns into a
 * controlled 503 (`§4.2`). Presigning stays local and synchronous — it needs no timeout.
 */
async function fetchWithBoundary(
  url: string,
  init: RequestInit,
  options: { operation: string; retry: boolean },
): Promise<Response> {
  const maxAttempts = options.retry ? R2_MAX_RETRIES : 1;

  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), R2_OPERATION_TIMEOUT_MS);
    const lastAttempt = attempt >= maxAttempts;

    try {
      const response = await fetch(url, { ...init, signal: controller.signal });

      if (!lastAttempt && response.status >= 500) {
        logMediaEvent("r2_retry", { operation: options.operation, attempt, status: response.status });
        await sleep(R2_RETRY_BASE_MS * 2 ** (attempt - 1));
        continue;
      }

      return response;
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";

      logMediaEvent(timedOut ? "r2_timeout" : "r2_retry", {
        operation: options.operation,
        attempt,
        level: lastAttempt ? "error" : "warn",
      });

      if (lastAttempt) {
        throw new MediaError(
          `R2 ${options.operation} failed: ${error instanceof Error ? error.message : String(error)}`,
          "MEDIA_DELIVERY_UNAVAILABLE",
          503,
        );
      }

      await sleep(R2_RETRY_BASE_MS * 2 ** (attempt - 1));
    } finally {
      clearTimeout(timer);
    }
  }
}
```

Add `import { logMediaEvent } from "./media-log";` alongside the existing `presignS3Url` import.

### 2.3 Route the four operations through the helper

Replace each `fetch(presign(...), init)` with `fetchWithBoundary(presign(...), init, ...)`; the
status handling around it is unchanged:

- **`getObject`** — `retry: true`, `operation: "getObject"`.
- **`head`** — `retry: true`, `operation: "head"`.
- **`putObject`** — `retry: false`, `operation: "putObject"`.
- **`remove`** — `retry: false`, `operation: "remove"`.

```ts
async getObject(key) {
  const response = await fetchWithBoundary(
    presign("GET", key, OPERATION_URL_TTL_SECONDS),
    { method: "GET" },
    { operation: "getObject", retry: true },
  );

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
```

### 2.4 Verify

```bash
npx vitest run tests/unit/r2-object-store.test.ts
npm run typecheck
```

Add `tests/unit/r2-object-store.test.ts` (stub `fetch` globally; build the store with a fixed
`R2Config`):

```ts
import { createR2ObjectStore } from "@/src/modules/media/infrastructure/r2-object-store";
import type { R2Config } from "@/src/modules/media/domain/media-config";

const CONFIG: R2Config = {
  accountId: "acct",
  accessKeyId: "key",
  secretAccessKey: "secret",
  bucket: "media",
};

describe("bounded R2 client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries an idempotent getObject that fails once, then succeeds", async () => {
    const fetchStub = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "video/mp2t" },
        }),
      );
    vi.stubGlobal("fetch", fetchStub);

    const body = await createR2ObjectStore(CONFIG).getObject("media/a/0/x.ts");

    expect(fetchStub).toHaveBeenCalledTimes(2);
    expect(body?.bytes.byteLength).toBe(3);
  });

  it("does not retry putObject", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchStub);

    await expect(
      createR2ObjectStore(CONFIG).putObject("media/a/x.mp4", new Uint8Array([1]), "video/mp4"),
    ).rejects.toMatchObject({ code: "MEDIA_DELIVERY_UNAVAILABLE" });
    expect(fetchStub).toHaveBeenCalledTimes(1);
  });

  it("throws MEDIA_DELIVERY_UNAVAILABLE when every retry fails", async () => {
    const fetchStub = vi.fn().mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchStub);

    await expect(createR2ObjectStore(CONFIG).getObject("media/a/0/x.ts")).rejects.toMatchObject({
      code: "MEDIA_DELIVERY_UNAVAILABLE",
      status: 503,
    });
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });
});
```

---

## Increment 3 — Fail-soft boundary

**Goal.** Wrap both broker routes so no external failure leaks a raw 500: a missing object stays a
404, anything else becomes a 503 the player can retry against, logged once (`D1`, `G1`).

### 3.1 The boundary and the 503 response

File: `app/api/media/hls/[episodeId]/hls-broker.ts`

Add the imports and the two helpers:

```ts
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

/** The controlled response for a delivery fault — a response the player can act on (`§4.2`). */
export function hlsDeliveryUnavailable(): NextResponse {
  return new NextResponse("Video delivery is temporarily unavailable.", {
    status: 503,
    headers: { "retry-after": "5", "cache-control": "private, no-store" },
  });
}

/**
 * Wraps a broker route body so no external failure leaks a raw 500 (`D1`, `§4.2`). A missing
 * object stays a 404; any other throw (an R2 5xx, a timeout, an unknown error) becomes a 503 the
 * player can retry against, logged once as `hls_upstream_error`.
 */
export async function withDeliveryFaultBoundary(
  context: { episodeId: string; rendition?: string },
  handler: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const startedAt = Date.now();

  try {
    return await handler();
  } catch (error) {
    const missing = error instanceof MediaError && error.code === "MEDIA_OBJECT_MISSING";

    logMediaEvent(missing ? "hls_missing" : "hls_upstream_error", {
      ...context,
      durationMs: Date.now() - startedAt,
      level: missing ? "warn" : "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return missing ? hlsNotFound() : hlsDeliveryUnavailable();
  }
}
```

Log the two authorization decisions where they are made (they return a response rather than throw,
so the boundary never sees them):

```ts
export async function authorizeHlsEpisode(
  request: NextRequest,
  episodeId: string,
): Promise<AuthorizedHlsContext> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (!episode || episode.videoProvider !== HLS_VIDEO_PROVIDER || !episode.videoReference) {
    logMediaEvent("hls_missing", { episodeId, level: "warn" });
    return { ok: false, response: hlsNotFound() };
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    logMediaEvent("hls_denied", { episodeId, level: "warn" });
    return {
      ok: false,
      response: new NextResponse("An active membership is required to watch this episode.", {
        status: 403,
      }),
    };
  }

  const basePrefix = episode.videoReference.slice(0, episode.videoReference.lastIndexOf("/"));

  return { ok: true, episode, basePrefix };
}
```

### 3.2 Wrap the two routes

File: `app/api/media/hls/[episodeId]/master.m3u8/route.ts`

```ts
import type { NextRequest } from "next/server";

import { rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

import {
  authorizeHlsEpisode,
  hlsNotFound,
  hlsPlaylistResponse,
  SIGNED_SEGMENT_TTL_SECONDS,
  withDeliveryFaultBoundary,
} from "../hls-broker";

export const runtime = "nodejs";

const VARIANT_PLAYLIST_KEY = /^([a-zA-Z0-9_-]+)\/index\.m3u8$/;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;

  return withDeliveryFaultBoundary({ episodeId }, async () => {
    const auth = await authorizeHlsEpisode(request, episodeId);

    if (!auth.ok) {
      return auth.response;
    }

    const store = getObjectStore();
    const master = await store.getObject(auth.episode.videoReference as string);

    if (!master) {
      return hlsNotFound();
    }

    const playlist = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(master.bytes),
      basePrefix: auth.basePrefix,
      sign: async (key) => {
        const relative = key.startsWith(`${auth.basePrefix}/`)
          ? key.slice(auth.basePrefix.length + 1)
          : key;
        const variantMatch = VARIANT_PLAYLIST_KEY.exec(relative);

        if (variantMatch) {
          return `/api/media/hls/${encodeURIComponent(episodeId)}/${encodeURIComponent(variantMatch[1])}/index.m3u8`;
        }

        return (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url;
      },
    });

    return hlsPlaylistResponse(playlist);
  });
}
```

File: `app/api/media/hls/[episodeId]/[rendition]/index.m3u8/route.ts`

```ts
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string; rendition: string }> },
) {
  const { episodeId, rendition } = await context.params;

  if (!SAFE_RENDITION.test(rendition)) {
    return hlsNotFound();
  }

  return withDeliveryFaultBoundary({ episodeId, rendition }, async () => {
    const auth = await authorizeHlsEpisode(request, episodeId);

    if (!auth.ok) {
      return auth.response;
    }

    const renditionPrefix = `${auth.basePrefix}/${rendition}`;
    const store = getObjectStore();
    const variant = await store.getObject(`${renditionPrefix}/index.m3u8`);

    if (!variant) {
      return hlsNotFound();
    }

    const playlist = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(variant.bytes),
      basePrefix: renditionPrefix,
      sign: async (key) => (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url,
    });

    return hlsPlaylistResponse(playlist);
  });
}
```

> Note: this increment keeps `hlsPlaylistResponse(playlist)` on the rewriter's **current** string
> return. Increment 4 changes the return to `{ playlist, dropped, kept }` and updates these call
> sites; the two edits are in the same block, so land them in order.

### 3.3 Verify

```bash
npx vitest run tests/integration/hls-broker-fault.test.ts tests/integration/hls-playlist-route.test.ts
npm run typecheck
```

Add `tests/integration/hls-broker-fault.test.ts` — stub the object store to throw and assert a 503,
not a 500. Reuse the fixtures from `hls-playlist-route.test.ts`:

```ts
import { NextRequest } from "next/server";
import { GET as masterPlaylist } from "@/app/api/media/hls/[episodeId]/master.m3u8/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { getObjectStore } from "@/src/modules/media/infrastructure/object-store";

describe("HLS broker fault boundary", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("answers 503 (not 500) when the object store throws", async () => {
    const now = "2026-01-01T00:00:00.000Z";
    await getEpisodeRepository().saveEpisode({
      id: "ep-1",
      researchItemId: "paper-1",
      title: "Adaptive stream",
      narrationLanguage: "en",
      accessLevel: "free",
      videoProvider: "hls",
      videoReference: "media/batch-1/asset-ep-1/hls/master.m3u8",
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
    } satisfies Episode);

    const store = getObjectStore();
    const original = store.getObject;
    store.getObject = async () => {
      throw new Error("R2 could not read the object (status 503).");
    };

    try {
      const response = await masterPlaylist(request(), { params: Promise.resolve({ episodeId: "ep-1" }) });

      expect(response.status).toBe(503);
      expect(response.headers.get("retry-after")).toBe("5");
    } finally {
      store.getObject = original;
    }
  });
});

function request() {
  return new NextRequest("http://localhost/api/media/hls/ep-1/master.m3u8");
}
```

`tests/integration/hls-playlist-route.test.ts` stays green unchanged at this increment (the
membership/traversal/non-HLS cases never touch the fault path).

---

## Increment 4 — Resilient playlist rewriting

**Goal.** One failed signature must not take the whole playlist offline: sign each URI under its own
`try`/`catch`, drop the failures, and answer 503 only when **every** URI failed (`D4`, `G2`).

### 4.1 The tolerant rewriter

File: `src/modules/media/application/hls-playlist.ts`

Add the result/drop types and rewrite the two functions (see the **refinement** above for `kept`):

```ts
export type DroppedHlsUri = { key: string; error: string };

export type RewriteHlsPlaylistResult = {
  playlist: string;
  /** URIs that failed to sign and were removed from the output. */
  dropped: DroppedHlsUri[];
  /** URIs that signed successfully (the survivor count). */
  kept: number;
};

/** Signs each `URI="…"` attribute inside a tag line, tolerating a per-attribute failure. */
async function rewriteUriAttributes(
  line: string,
  basePrefix: string,
  sign: PlaylistSigner,
  dropped: DroppedHlsUri[],
): Promise<{ line: string; kept: number }> {
  let result = "";
  let lastIndex = 0;
  let kept = 0;
  let match: RegExpExecArray | null;

  URI_ATTRIBUTE.lastIndex = 0;

  while ((match = URI_ATTRIBUTE.exec(line)) !== null) {
    const key = resolveKey(basePrefix, match[1]);
    let replacement = match[0];

    if (key) {
      try {
        replacement = `URI="${await sign(key)}"`;
        kept += 1;
      } catch (error) {
        dropped.push({ key, error: error instanceof Error ? error.message : String(error) });
        replacement = "";
      }
    }

    result += line.slice(lastIndex, match.index) + replacement;
    lastIndex = match.index + match[0].length;
  }

  return { line: result + line.slice(lastIndex), kept };
}

/**
 * Rewrites an HLS master/variant playlist so every relative URI becomes a short-lived signed R2 GET
 * URL. Comments, tags, and already-absolute URIs pass through unchanged; the HLS structure is never
 * altered — only the URIs are brokered (`§4.2`). A URI that fails to sign is dropped (`D4`), so one
 * transient presign failure cannot take the whole playlist offline.
 */
export async function rewriteHlsPlaylist({
  playlist,
  basePrefix,
  sign,
}: RewriteHlsPlaylistInput): Promise<RewriteHlsPlaylistResult> {
  const lines = playlist.split("\n");
  const rewritten: string[] = [];
  const dropped: DroppedHlsUri[] = [];
  let kept = 0;

  for (const line of lines) {
    if (line.includes('URI="')) {
      const result = await rewriteUriAttributes(line, basePrefix, sign, dropped);
      rewritten.push(result.line);
      kept += result.kept;
      continue;
    }

    if (!isUriLine(line)) {
      rewritten.push(line);
      continue;
    }

    const key = resolveKey(basePrefix, line.trim());

    if (!key) {
      rewritten.push(line);
      continue;
    }

    try {
      rewritten.push(await sign(key));
      kept += 1;
    } catch (error) {
      dropped.push({ key, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return { playlist: rewritten.join("\n"), dropped, kept };
}
```

### 4.2 Consume the new shape in both routes

File: `app/api/media/hls/[episodeId]/master.m3u8/route.ts` — replace the rewriter call and the
return with:

```ts
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(master.bytes),
      basePrefix: auth.basePrefix,
      sign: async (key) => {
        const relative = key.startsWith(`${auth.basePrefix}/`)
          ? key.slice(auth.basePrefix.length + 1)
          : key;
        const variantMatch = VARIANT_PLAYLIST_KEY.exec(relative);

        if (variantMatch) {
          return `/api/media/hls/${encodeURIComponent(episodeId)}/${encodeURIComponent(variantMatch[1])}/index.m3u8`;
        }

        return (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url;
      },
    });

    if (dropped.length > 0) {
      logMediaEvent("hls_playlist_partial", {
        episodeId,
        dropped: dropped.length,
        level: "warn",
      });
    }

    if (dropped.length > 0 && kept === 0) {
      throw new MediaError(
        "The master playlist had no signable URIs.",
        "MEDIA_DELIVERY_UNAVAILABLE",
        503,
      );
    }

    logMediaEvent("hls_served", { episodeId, dropped: dropped.length });

    return hlsPlaylistResponse(playlist);
```

Add `import { MediaError } from "@/src/modules/media/domain/media-errors";` and
`import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";` to the route.

File: `app/api/media/hls/[episodeId]/[rendition]/index.m3u8/route.ts` — same treatment; the
signature is the plain presign, and `hls_served` carries the rendition:

```ts
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: new TextDecoder().decode(variant.bytes),
      basePrefix: renditionPrefix,
      sign: async (key) => (await store.presignGet(key, SIGNED_SEGMENT_TTL_SECONDS)).url,
    });

    if (dropped.length > 0) {
      logMediaEvent("hls_playlist_partial", {
        episodeId,
        rendition,
        dropped: dropped.length,
        level: "warn",
      });
    }

    if (dropped.length > 0 && kept === 0) {
      throw new MediaError(
        "The variant playlist had no signable URIs.",
        "MEDIA_DELIVERY_UNAVAILABLE",
        503,
      );
    }

    logMediaEvent("hls_served", { episodeId, rendition, dropped: dropped.length });

    return hlsPlaylistResponse(playlist);
```

### 4.3 Verify

```bash
npx vitest run tests/unit/hls-playlist.test.ts tests/integration/hls-playlist-route.test.ts
npm run typecheck
```

Rewrite `tests/unit/hls-playlist.test.ts` for the new return shape (the current three tests assert
`expect(result).toContain(...)` against a string and **will fail to compile** once the shape
changes) and add the tolerance cases:

```ts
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
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(playlist).toContain("#EXT-X-STREAM-INF:BANDWIDTH=300000,RESOLUTION=426x240");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/240p/index.m3u8?sig=abc");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
    expect(dropped).toEqual([]);
    expect(kept).toBe(2);
  });

  it("rewrites URI attributes on an EXT-X-MEDIA line", async () => {
    const playlist = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",URI="audio/index.m3u8"\n';

    const { playlist: rewritten } = await rewriteHlsPlaylist({
      playlist,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(rewritten).toContain('URI="https://cdn.test/media/ep-1/hls/audio/index.m3u8?sig=abc"');
  });

  it("leaves an already-absolute URI untouched", async () => {
    const playlist = "#EXTM3U\nhttps://elsewhere.test/stream.m3u8\n";

    const { playlist: rewritten, kept } = await rewriteHlsPlaylist({
      playlist,
      basePrefix: "media/ep-1/hls",
      sign,
    });

    expect(rewritten).toContain("https://elsewhere.test/stream.m3u8");
    expect(kept).toBe(0);
  });

  it("drops a URI whose signature fails and keeps the survivors", async () => {
    const flaky = async (key: string) => {
      if (key.endsWith("240p/index.m3u8")) {
        throw new Error("presign failed");
      }

      return `https://cdn.test/${key}?sig=abc`;
    };

    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign: flaky,
    });

    expect(playlist).not.toContain("240p/index.m3u8");
    expect(playlist).toContain("https://cdn.test/media/ep-1/hls/360p/index.m3u8?sig=abc");
    expect(dropped).toEqual([{ key: "media/ep-1/hls/240p/index.m3u8", error: "presign failed" }]);
    expect(kept).toBe(1);
  });

  it("reports zero survivors when every URI fails", async () => {
    const failing = async () => {
      throw new Error("presign failed");
    };

    const { dropped, kept } = await rewriteHlsPlaylist({
      playlist: MASTER,
      basePrefix: "media/ep-1/hls",
      sign: failing,
    });

    expect(dropped).toHaveLength(2);
    expect(kept).toBe(0);
  });
});
```

`tests/integration/hls-playlist-route.test.ts` stays green: the fixtures store well-formed ladders,
so `dropped` is empty and `kept > 0`; the master-rewrite and segment-signing assertions are
unaffected. Add one route-level case for the 503-on-all-dropped path:

```ts
  it("answers 503 when no segment URI can be signed", async () => {
    const episode = hlsEpisode("ep-1", "free");
    await getEpisodeRepository().saveEpisode(episode);
    await storeLadder(episode);

    const store = getObjectStore();
    const original = store.presignGet;
    store.presignGet = async () => {
      throw new Error("presign failed");
    };

    try {
      const response = await variantPlaylist(request(), variantContext("ep-1", "0"));

      expect(response.status).toBe(503);
    } finally {
      store.presignGet = original;
    }
  });
```

---

## Increment 5 — Player error taxonomy and recovery

**Goal.** The player classifies a fatal hls.js error and attempts a bounded self-heal before it
surfaces the failure UI; a 403 on a segment re-brokers the playlist once (`D6`, `D7`, `G4`, `G5`).

### 5.1 The `playback_recovery` event

File: `src/modules/experience/ui/consumer/playback-events.ts`

```ts
export const PLAYBACK_EVENT_NAMES = [
  "sample_start",
  "playback_start",
  "playback_start_failure",
  "rebuffer",
  "resume_success",
  "playback_recovery",
] as const;
```

File: `src/modules/analytics/domain/analytics-types.ts` — add `playback_recovery` to the taxonomy so
the event is recordable by `POST /api/analytics/events`:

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
] as const;
```

File: `tests/unit/analytics-service.test.ts` — the final test asserts a fixed taxonomy length and
**will fail**; update it (and its title):

```ts
  it("covers the full ten-event launch taxonomy", () => {
    expect(ANALYTICS_EVENT_NAMES).toHaveLength(10);
  });
```

> **Cross-plan note.** The player-brand plan adds three more venue events (`brand_intro_shown`,
> `brand_endcard_shown`, `brand_endcard_auto_advance`) to this same tuple and the same test. Land
> these two plans in a known order; the second plan sets the length to its own final value (13 once
> both plans have shipped).

### 5.2 The recovery handler

File: `src/modules/experience/ui/consumer/watch-player.tsx`

Add the budget constant near `NEXT_UP_WINDOW_SECONDS`:

```ts
/** Self-heals allowed before a fatal hls.js error becomes terminal; reset on `canplay` (`D6`). */
const PLAYBACK_RECOVERY_ATTEMPTS = 2;
```

Add a ref next to the other refs:

```ts
  const recoveryAttemptsRef = useRef(0);
```

Replace the hls.js attach effect's error handler and add a `canplay` budget reset:

```ts
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;

      let src = source.src;

      const resetRecovery = () => {
        recoveryAttemptsRef.current = 0;
      };
      video.addEventListener("canplay", resetRecovery);

      /**
       * A bounded self-heal (`D6`, `D7`). Returns `true` when the error was handled; only a
       * recovery past the budget falls through to the terminal failure UI.
       */
      const recover = (
        kind: "network" | "media" | "forbidden",
        data: { type: string; response?: { code?: number } },
      ): boolean => {
        if (recoveryAttemptsRef.current >= PLAYBACK_RECOVERY_ATTEMPTS) {
          return false;
        }

        recoveryAttemptsRef.current += 1;
        emitPlaybackEvent({
          name: "playback_recovery",
          sessionId,
          episodeId,
          properties: {
            engine: "hls.js",
            type: data.type,
            attempt: recoveryAttemptsRef.current,
            status: data.response?.code,
          },
        });

        if (kind === "forbidden") {
          // The 4h segment TTL expired: re-broker the playlist for freshly-signed segments (`D7`).
          hls.loadSource(src);
        } else if (kind === "media") {
          hls.recoverMediaError();
        } else {
          hls.startLoad();
        }

        return true;
      };

      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) {
          return;
        }

        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          data.response?.code === 403 &&
          recover("forbidden", data)
        ) {
          return;
        }

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && recover("network", data)) {
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recover("media", data)) {
          return;
        }

        emitPlaybackEvent({
          name: "playback_start_failure",
          sessionId,
          episodeId,
          properties: { engine: "hls.js", type: data.type },
        });
        setFailed(true);
      });
```

The effect's cleanup removes the listener alongside the existing teardown:

```ts
    return () => {
      cancelled = true;
      video.removeEventListener("canplay", resetRecovery);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
```

### 5.3 Verify

```bash
npx vitest run tests/integration/watch-player-recovery.test.tsx tests/unit/analytics-service.test.ts tests/integration/watch-player.test.tsx
npm run typecheck
```

Add `tests/integration/watch-player-recovery.test.tsx` — mock `hls.js` with a fake engine that
records `startLoad`/`loadSource`/`recoverMediaError` and lets the test fire a fatal error; stub
`navigator.sendBeacon` to observe the emitted events:

```tsx
import { fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WatchPlayer } from "@/src/modules/experience/ui/consumer/watch-player";

const startLoad = vi.fn();
const loadSource = vi.fn();
const recoverMediaError = vi.fn();
let errorHandler: ((event: unknown, data: unknown) => void) | undefined;

const hlsMock = {
  __esModule: true,
  default: Object.assign(
    class {
      static isSupported = () => true;
      static Events = { ERROR: "hlsError" };
      static ErrorTypes = { NETWORK_ERROR: "networkError", MEDIA_ERROR: "mediaError" };
      startLoad = startLoad;
      loadSource = loadSource;
      recoverMediaError = recoverMediaError;
      attachMedia = vi.fn();
      destroy = vi.fn();
      autoLevelCapping = -1;
      on = (_event: string, handler: (event: unknown, data: unknown) => void) => {
        errorHandler = handler;
      };
    },
    {},
  ),
};

vi.mock("hls.js", () => hlsMock);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("watch player recovery", () => {
  const beacon = vi.fn(() => true);

  beforeEach(() => {
    startLoad.mockClear();
    loadSource.mockClear();
    recoverMediaError.mockClear();
    errorHandler = undefined;
    vi.stubGlobal("navigator", { sendBeacon: beacon });
    HTMLMediaElement.prototype.canPlayType = () => "";
    HTMLMediaElement.prototype.load = vi.fn();
  });

  afterEach(() => vi.unstubAllGlobals());

  function renderHlsPlayer() {
    // jsdom's <video> reports no native HLS support, so the island takes the hls.js path.
    return render(
      <WatchPlayer
        id="ep-1"
        title="Adaptive"
        posterSrc="/images/archive-hero.webp"
        source={{ kind: "hls", src: "/api/media/hls/ep-1/master.m3u8" }}
        captions={[]}
      />,
    );
  }

  it("retries a fatal network error and emits playback_recovery", async () => {
    renderHlsPlayer();

    await vi.waitFor(() => expect(errorHandler).toBeDefined());
    errorHandler?.({}, { fatal: true, type: "networkError" });

    expect(startLoad).toHaveBeenCalledTimes(1);
    expect(beacon).toHaveBeenCalled();
  });

  it("re-brokers the playlist on a 403 and only fails past the budget", async () => {
    renderHlsPlayer();

    await vi.waitFor(() => expect(errorHandler).toBeDefined());

    // Three 403s: two recoveries, then terminal.
    errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });
    errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });
    errorHandler?.({}, { fatal: true, type: "networkError", response: { code: 403 } });

    expect(loadSource).toHaveBeenCalledTimes(2);
  });
});
```

`tests/integration/watch-player.test.tsx` (the `file`-source suites) is unaffected and stays green.

---

## Increment 6 — Key contract (content-addressed transcode keys)

**Goal.** A re-transcode writes a **new** output key, so the `immutable` Cache-Control on `.ts`/`.m4s`
is never a lie (`D8`, `G6`). This is a contract, proven by a unit test — it changes no cache header
and therefore no CDN behaviour.

### 6.1 Version the output key

File: `app/scheduler/transcode-runner.ts`

Add the `node:crypto` import and the ladder token, and thread it through the key builder and the
executor:

```ts
import { createHash } from "node:crypto";

/** Bump when the ffmpeg ladder changes, so a re-encode writes fresh, immutable keys (`D8`). */
export const LADDER_VERSION = "l1";

/**
 * A short content-addressed token for one ladder version: the ladder revision plus a digest of the
 * mezzanine bytes. Two different sources — or two ladder revisions — never share an output key, so
 * the `immutable` Cache-Control on segments is never a lie (`§4.6`).
 */
export function computeLadderVersionToken(sourceBytes: Uint8Array): string {
  const digest = createHash("sha256").update(sourceBytes).digest("hex").slice(0, 12);

  return `${LADDER_VERSION}-${digest}`;
}

/** Normalizes OS-specific separators so Windows local runs still write POSIX R2 keys. */
export function buildTranscodeOutputKey(
  outputPrefix: string,
  versionToken: string,
  relativeFile: string,
): string {
  return `${outputPrefix}/${versionToken}/${relativeFile.replaceAll("\\", "/")}`;
}
```

In `ffmpegTranscodeExecutor`, compute the token once from the source bytes it already reads and use
it for every output:

```ts
    const files = await walkFiles(outputDir);
    const versionToken = computeLadderVersionToken(source.bytes);

    return Promise.all(
      files.map(async (file) => {
        const ext = extname(file).toLowerCase();

        return {
          key: buildTranscodeOutputKey(job.outputPrefix, versionToken, file),
          bytes: await readFile(join(outputDir, file)),
          contentType: CONTENT_TYPES_BY_EXTENSION[ext] ?? "application/octet-stream",
          cacheControl: cacheControlForHlsObject(ext),
        };
      }),
    );
```

`cacheControlForHlsObject` is unchanged.

> **Operational consequence (see Open questions).** The published master now lands at
> `${outputPrefix}/${versionToken}/master.m3u8`, and the master route resolves it via the episode's
> `videoReference`. Whatever authors that reference (the admin episode flow — `episode-service.ts`)
> must include the version segment. Confirm the authoring site and whether it should compute the
> token or be operator-supplied before shipping this increment.

### 6.2 Verify

```bash
npx vitest run tests/unit/transcode-runner.test.ts
npm run typecheck
```

Update `tests/unit/transcode-runner.test.ts`: the `buildTranscodeOutputKey` call gains the token,
and two new cases prove the contract:

```ts
import {
  buildTranscodeOutputKey,
  cacheControlForHlsObject,
  computeLadderVersionToken,
  runTranscodeQueue,
} from "@/app/scheduler/transcode-runner";

  it("normalizes Windows backslashes in a versioned relative ffmpeg output path", () => {
    expect(
      buildTranscodeOutputKey("media/batch-1/asset-1/hls", "l1-abc123def456", "0\\segment_000.ts"),
    ).toBe("media/batch-1/asset-1/hls/l1-abc123def456/0/segment_000.ts");
  });

  it("content-addresses the ladder so two sources never collide on an output key", () => {
    const a = buildTranscodeOutputKey(
      "media/batch-1/asset-1/hls",
      computeLadderVersionToken(new TextEncoder().encode("source-a")),
      "0/segment_000.ts",
    );
    const b = buildTranscodeOutputKey(
      "media/batch-1/asset-1/hls",
      computeLadderVersionToken(new TextEncoder().encode("source-b")),
      "0/segment_000.ts",
    );

    expect(a).not.toBe(b);
  });

  it("gives the same source a stable token so an idempotent re-run shares keys", () => {
    const bytes = new TextEncoder().encode("source-a");

    expect(computeLadderVersionToken(bytes)).toBe(computeLadderVersionToken(bytes));
  });
```

The `runTranscodeQueue` test's inline executor writes `${job.outputPrefix}/master.m3u8`, which is
independent of the key builder and stays green.

---

## Increment 7 — Delivery health signal

**Goal.** `GET /api/health/ready` gains a `delivery: "ok" | "degraded"` sub-signal from a single
cheap, bounded object-storage probe — advisory, never a 503 on its own (`D9`, `G7`).

### 7.1 The probe

File: `src/modules/media/infrastructure/delivery-health.ts` (new)

```ts
import { resolveMediaObjectDriver, resolveR2Config } from "@/src/modules/media/domain/media-config";

import { getObjectStore } from "./object-store";

/** A well-known key the readiness probe reads to prove the broker can reach object storage. */
export const DELIVERY_SENTINEL_KEY = "media/health/sentinel";

export type DeliveryHealth = "ok" | "degraded";

/**
 * The delivery sub-signal (`D9`): a single cheap, bounded `head` against object storage. Only R2 —
 * the production delivery backend — is probed; a memory driver has no remote to check, so it
 * reports `ok`. A failed probe is `degraded`, which is **advisory** (never a 503 on its own): the
 * database is the hard dependency. The bounded R2 client (increment 2) keeps this probe short.
 */
export async function checkDeliveryHealth(): Promise<DeliveryHealth> {
  if (resolveMediaObjectDriver() === "memory" || !resolveR2Config()) {
    return "ok";
  }

  try {
    await getObjectStore().head(DELIVERY_SENTINEL_KEY);

    return "ok";
  } catch {
    return "degraded";
  }
}
```

### 7.2 Add the field to the readiness response

File: `app/api/health/ready/route.ts`

```ts
import { NextResponse } from "next/server";

import { checkDeliveryHealth } from "@/src/modules/media/infrastructure/delivery-health";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const checkedAt = new Date().toISOString();
  const delivery = await checkDeliveryHealth();

  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { status: "not_ready", database: "unconfigured", delivery, checkedAt },
        { status: 503 },
      );
    }

    return NextResponse.json({ status: "ready", database: "memory", delivery, checkedAt });
  }

  try {
    const pool = getSharedPostgresPool();
    await pool.query("SELECT 1");

    return NextResponse.json({ status: "ready", database: "connected", delivery, checkedAt });
  } catch (error) {
    console.error("[health/ready] PostgreSQL readiness check failed.", error);

    return NextResponse.json(
      { status: "not_ready", database: "unreachable", delivery, checkedAt },
      { status: 503 },
    );
  }
}
```

### 7.3 Verify

```bash
npx vitest run tests/integration/health-ready-route.test.ts
npm run typecheck
```

Add `tests/integration/health-ready-route.test.ts`:

```ts
import { GET } from "@/app/api/health/ready/route";
import { resetObjectStoreForTesting } from "@/src/modules/media/infrastructure/object-store";

describe("GET /api/health/ready delivery sub-signal", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    resetObjectStoreForTesting();
  });

  it("reports delivery: ok with a memory driver", async () => {
    delete process.env.DATABASE_URL;
    delete process.env.MEDIA_OBJECT_DRIVER;

    const body = await (await GET()).json();

    expect(body.status).toBe("ready");
    expect(body.delivery).toBe("ok");
  });

  it("reports delivery: degraded but stays 200 when the R2 probe fails", async () => {
    delete process.env.DATABASE_URL;
    process.env.MEDIA_OBJECT_DRIVER = "r2";
    process.env.R2_ACCOUNT_ID = "acct";
    process.env.R2_ACCESS_KEY_ID = "key";
    process.env.R2_SECRET_ACCESS_KEY = "secret";
    process.env.R2_BUCKET = "media";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network down")));

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.delivery).toBe("degraded");
  });
});
```

---

## Acceptance-criteria → proof (spec §7)

| # | Criterion (spec §7) | Proof |
|---|---|---|
| 1 | Logger prefixes `[media]`, routes `level:error` to `console.error` | inc 1 `tests/unit/media-log.test.ts` |
| 2 | One failed signature yields survivors + a `dropped` entry; an all-throw `sign` yields zero survivors | inc 4 `tests/unit/hls-playlist.test.ts` (5 cases) |
| 3 | GetObject retried once; putObject **not** retried; timeout aborts as `MEDIA_DELIVERY_UNAVAILABLE` | inc 2 `tests/unit/r2-object-store.test.ts` |
| 4 | Two transcode versions never collide on an output key | inc 6 `tests/unit/transcode-runner.test.ts` |
| 5 | Broker answers 503 (not 500) and emits `hls_upstream_error` on a store fault | inc 3 `tests/integration/hls-broker-fault.test.ts` |
| 6 | Existing HLS route suite (403 / traversal-404 / member-200 / non-HLS-404) stays green | inc 3/4 `tests/integration/hls-playlist-route.test.ts` |
| 7 | A mocked hls.js `NETWORK_ERROR` triggers `startLoad()` and emits `playback_recovery`; only the post-budget fatal is terminal | inc 5 `tests/integration/watch-player-recovery.test.tsx` |
| 8 | `/api/health/ready` reports `delivery: "degraded"` when the probe fails, still 200 when the DB is reachable | inc 7 `tests/integration/health-ready-route.test.ts` |

## Open questions

1. **Empirical timing values.** `R2_OPERATION_TIMEOUT_MS = 5000`, `R2_MAX_RETRIES = 2`, and
   `R2_RETRY_BASE_MS = 200` are starting values. Confirm against production R2 latency once the
   `hls_served`/`r2_retry` logs (increment 1) exist.
2. **Who authors the versioned `videoReference`.** Increment 6 changes where the published master
   lives (`…/hls/{versionToken}/master.m3u8`). Confirm whether the admin episode flow
   (`episode-service.ts`) should compute the token from the uploaded source, or whether the operator
   types it. This is the one ripple increment 6 leaves outside `transcode-runner.ts`.
3. **`delivery: "degraded"` and orchestrator routing.** Kept advisory per `D9`. Whether it should
   ever fail readiness is deferred (spec §8).
4. **Cross-plan taxonomy ordering.** Increment 5 adds one analytics event; the player-brand plan
   adds three. Confirm the merge order and set `tests/unit/analytics-service.test.ts` to the final
   count (13 after both).

## Out of scope

Unchanged from the spec §5: no infrastructure change (Caddy, docker-compose, R2 bucket policy, DNS);
no change to the 4 h segment TTL; no change to the transcode ladder or ffmpeg pipeline (only the
output key gains a version token); no new monitoring stack (delivery health reuses `/api/health/ready`
and `console` logs); no multi-CDN or origin failover.
