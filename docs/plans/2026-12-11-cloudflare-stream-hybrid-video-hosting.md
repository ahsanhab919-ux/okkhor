# Plan: Cloudflare Stream — hybrid video hosting (free on R2, paid on Stream)

Source: [2026-12-11-cloudflare-stream-hybrid-video-hosting-design.md](../superpowers/specs/2026-12-11-cloudflare-stream-hybrid-video-hosting-design.md) (the approved design; §4 the decisions log D1–D12 and §4.1 the resolution-cap crux, §6.1 lane routing, §6.3 the quality matrix, §6.5 delivery & gating, §7 config & secrets, §8 the failure posture, §12 the acceptance criteria, §13 out of scope). Adjacent, not superseded: [2026-12-11-cacheable-public-surface-phase-4-worker-edge-delivery.md](2026-12-11-cacheable-public-surface-phase-4-worker-edge-delivery.md).
Created: 2026-12-11
Status: draft

## Summary

This plan delivers the **delivery half** of the hybrid: a second, coexisting video lane selected by the
existing `Episode.videoProvider` discriminator, with **no schema migration** (§6.2). It adds the
`"stream"` provider value, the client source for it, the shared playback gate both lanes call, the
**≤ 720p free-sample cap** on the R2 lane, the RS256 Stream playback-token endpoint, and the CSP /
image-host allow-list the Stream player needs.

What it deliberately does **not** build is Stream **ingestion** (Direct Creator Upload + the
`video.ready` webhook, D9) and creator-scoped analytics (D11). The delivery lane is reachable without
them: `createEpisodeSchema`/`updateEpisodeSchema` already accept an arbitrary `videoProvider` string
and a `videoReference`, so staff can register a Stream uid today with the existing episode endpoints —
only the *upload* is missing. Ingestion is deferred because the spec itself leaves its readiness model
open (§11 Q1 and Q3: token/teaser production, and whether `video.ready` is the sole readiness signal),
and a placeholder-free plan must not guess a column it would have to add. See **Deferred** below.

Seven deployment-side work items, each independently reviewable and revertible:

1. **Admit `"stream"` as a gated provider (D3).** `GATED_VIDEO_PROVIDER` becomes the set
   `{"hls","stream"}`, so a `members_only` title may be gated by either lane and still never by a raw
   `url`.
2. **The client source for Stream (D10).** `resolvePlaybackSource` gains `{ kind: "stream", episodeId }`,
   in the one module documented as the single provider→source map.
3. **The shared playback gate (D7).** The three-part gate (`published` + lane provider + reference,
   `resolvePlaybackAccess`, admitted stream for `members_only`) is extracted once, so the two lanes
   cannot drift.
4. **The free-sample cap (D4, §6.5).** A free title's `master.m3u8` withholds the 1080p variant; a
   members-only title keeps the full ladder.
5. **The Stream token minter and its config (D8, §7).** An RS256 token scoped to a video uid, plus the
   `resolveStreamConfig` resolver, mirroring `resolveMediaDeliveryConfig`.
6. **The token endpoint (D8, §6.5).** `POST /api/media/stream/[episodeId]/token` runs the shared gate,
   then mints and returns a token — never the API token or signing key.
7. **The Stream CSP and image-host allow-list (§7).** The player/delivery origins reach
   `media-src`/`img-src`/`connect-src`/`frame-src`, and `next/image` may optimize Stream thumbnails.

### Scope reconciliation (read this before the tasks)

- **The lane split is fixed by one constraint (§4.1).** Stream signed tokens carry **no resolution
  claim**, so any Stream-hosted title is 1080p-available to whoever holds a token. A ≤ 720p free cap is
  therefore only enforceable on the **R2** lane, where the broker decides which variants exist. Free
  samples → R2 (`hls`); paid/members-only → Stream (`stream`, up to 1080p). **1080p is the ceiling**;
  no 4K on either lane (D6).
- **No migration, no new column (§9, §6.2).** A third `videoProvider` value and new routes; the existing
  `"hls"`/`"url"` episodes are untouched. `Episode.videoProvider` is already an unconstrained
  `string` in `episode-types.ts` and the zod schemas, so nothing widens there.
- **Ingestion is out (D9 deferred).** The Direct Creator Upload route, the `video.ready` webhook, and
  the readiness model are not in this plan (see **Deferred**). The lane is still exercisable because
  a Stream uid can be registered through the existing episode endpoints.
- **The gate is extracted, not re-implemented (D7).** `authorizePlayback` is a new module; both
  `hls-broker.ts` (HLS lane) and the Stream token route import it. The existing
  `authorizeHlsEpisode` keeps its exact signature and behavior, so the master/variant routes are
  unchanged byte-for-byte.
- **The cap is a pure playlist function, not a signer change (settles §11 Q2).** §6.5 leaves the
  filtering location open. This plan adds `filterHlsVariants(playlist, maxHeight)` in
  `hls-playlist.ts` and calls it in the master route **before** `rewriteHlsPlaylist`, so
  `rewriteHlsPlaylist`'s "URIs only, structure never altered" contract stays true and the cap is
  testable without a signer.
- **`resolveCspOrigins()` is not changed.** Its unit test pins it to exactly the R2/QA hosts
  (`content-security-policy.test.ts` L84), so Stream origins are added by a **new**
  `resolveStreamCspOrigins()` that `buildContentSecurityPolicy` folds into the media `-src` directives
  and `frame-src`.
- **One signing-key env var beyond the spec's table.** Self-signing needs the key **id** (`kid`) as well
  as the PEM; the spec's §7 list omits it, so this plan adds `CLOUDFLARE_STREAM_SIGNING_KEY_ID`.

## Files (whole-plan)

- Create:
  - `app/api/media/playback-authorization.ts` — the shared three-part gate (Task 3)
  - `app/api/media/stream/[episodeId]/token/route.ts` — the Stream playback-token endpoint (Task 6)
  - `src/modules/media/application/stream-token.ts` — `STREAM_VIDEO_PROVIDER`, `mintStreamToken` (Task 5)
  - `tests/integration/playback-authorization.test.ts` (Task 3)
  - `tests/unit/stream-token.test.ts` (Task 5)
  - `tests/integration/stream-token-route.test.ts` (Task 6)
- Modify:
  - `src/modules/episodes/application/episode-service.ts` — the gated-provider set (Task 1)
  - `src/modules/experience/ui/consumer/playback-source.ts` — the `"stream"` branch (Task 2)
  - `src/modules/media/infrastructure/media-log.ts` — the Stream log events (Task 3)
  - `app/api/media/hls/[episodeId]/hls-broker.ts` — delegate to the shared gate (Task 3)
  - `src/modules/media/application/hls-playlist.ts` — `filterHlsVariants`, `FREE_SAMPLE_MAX_HEIGHT` (Task 4)
  - `app/api/media/hls/[episodeId]/master.m3u8/route.ts` — apply the free cap (Task 4)
  - `src/modules/media/domain/media-config.ts` — `resolveStreamConfig` (Task 5)
  - `docs/configuration.md` — document the Stream env vars (Task 5)
  - `src/modules/platform/domain/content-security-policy.ts` — the Stream origins (Task 7)
  - `next.config.ts` — the Stream image hosts (Task 7)
- Test:
  - `tests/unit/episodes.test.ts` — extend (Task 1)
  - `tests/unit/playback-source.test.ts` — extend (Task 2)
  - `tests/unit/hls-playlist.test.ts` — extend (Task 4)
  - `tests/integration/hls-playlist-route.test.ts` — extend (Task 4)
  - `tests/unit/content-security-policy.test.ts` — extend (Task 7)
  - `tests/unit/hls-playlist.test.ts`, `tests/integration/hls-playlist-route.test.ts` — **must stay green**
    through Tasks 1–3 (no behavior change on either lane until Task 4).

## Execution notes

- **PowerShell 5.** No heredocs, no `&&`; chain with `;`. Quote any path containing `()` or `[]` —
  every `app/api/media/hls/[episodeId]/…` path needs quotes in a shell, though the `npm run test --`
  arguments below are test paths and are safe unquoted.
- **Order and parallelism.** Tasks 1, 2, 3, 4, 5, 7 touch disjoint files and can run in parallel.
  **Task 6 depends on Tasks 3 and 5** (it imports `authorizePlayback` and `mintStreamToken`); run it
  after both. No other task depends on another.
- **`ci` must not change colour.** Tasks 1–3 are additive or behavior-preserving; the existing HLS
  integration and unit suites must stay green throughout. Task 4 is the only task that changes an
  existing route's *output*, and only for `accessLevel === "free"` master playlists.
- **API work (AGENTS.md).** Tasks 6 is a new JSON endpoint; Task 3 touches a delivery route. Read
  `postman/skills/api-engineer/SKILL.md` first. The endpoint's contract is settled by the acceptance
  criteria (§12 items 1 and 4): `POST` → `200 { token, customerCode }` for an admitted member,
  `403` without access or an admitted stream, `404` for a non-Stream episode, `503` when Stream is
  unconfigured. No Postman collection is checked in today; if one is added, this route joins it.
- **Coverage.** New source under `src/**` and `app/**` counts toward the thresholds
  (`statements 66 / branches 53 / functions 61 / lines 66`). Each task adds the test that exercises its
  new code.
- **Secrets never reach a response or bundle.** `mintStreamToken` and `resolveStreamConfig` are
  server-only; the route returns only `{ token, customerCode }` (§12 item 4).
- **No commit beyond the task steps.** Each task ends in its own commit; the standing "never commit
  unless asked" still governs — treat the Step 5 messages as the intended history, not an instruction
  to push.

---

## Task 1: Admit `"stream"` as a gated video provider (D3)

**Owner: code-implementer**

`assertPublishableEpisode` rejects a `members_only` episode whose provider is not `"hls"`, so a Stream
title cannot be published. This task widens the invariant to the set `{"hls","stream"}` — a
`members_only` title is still never backed by a directly-fetchable `url` (the reason the invariant
exists), but it may now be gated by either brokered lane.

### Files

- Modify `src/modules/episodes/application/episode-service.ts`
- Modify `tests/unit/episodes.test.ts`

### Step 1: the failing test

**File:** `tests/unit/episodes.test.ts`

Add this case immediately after the existing *"publishes a members-only episode delivered through the
gated HLS pipeline"* test (L206), so the two gated lanes sit side by side.

```ts
  it("publishes a members-only episode delivered through the Stream lane", async () => {
    await getMemoryEpisodeRepository().saveEpisode(
      submitReadyEpisode({
        accessLevel: "members_only",
        videoProvider: "stream",
        videoReference: "stream-uid-1",
      }),
    );

    const published = await reviewEpisode(PUBLISHER, "ep-1", {
      status: "published",
      updatedAt: "2026-11-01T00:00:00.000Z",
    });

    expect(published.status).toBe("published");
    expect(published.accessLevel).toBe("members_only");
    expect(published.videoProvider).toBe("stream");
  });
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/episodes.test.ts
```

Expected: the new case fails with `EPISODE_VALIDATION_FAILED` / 400 — a `members_only` episode on
`"stream"` is rejected by the current single-provider invariant. The existing
*"refuses to publish a members-only episode delivered as a plain file URL"* case still passes.

### Step 3: widen the invariant

**File:** `src/modules/episodes/application/episode-service.ts`

Replace the `GATED_VIDEO_PROVIDER` constant and its comment (L34–41):

```ts
/**
 * The providers that deliver gated media: a `members_only` episode must be served through one of
 * these brokered lanes (hybrid spec D3), never a directly-fetchable file URL. A plain `url`
 * reference is embedded in the served page and can be fetched by anyone who knows it, so it must
 * never back a paid title. `"hls"` is the R2 self-hosted lane; `"stream"` is the Cloudflare Stream
 * lane. Mirrors `HLS_VIDEO_PROVIDER` (`src/modules/media/application/hls-playlist.ts`) and
 * `STREAM_VIDEO_PROVIDER` (`src/modules/media/application/stream-token.ts`) without importing media
 * code into this module.
 */
const GATED_VIDEO_PROVIDERS: readonly string[] = ["hls", "stream"];
```

Replace the gated-delivery check (L106–114):

```ts
  // Gated delivery: a paid title must go through a brokered lane, so its asset is never a
  // directly-fetchable URL. Without this, a `members_only` + `url` episode leaks its file to anyone.
  // The `missing` check above guarantees `videoProvider` is set, but it cannot narrow the field
  // for the compiler, so the cast mirrors the `videoReference as string` casts the gated lanes use.
  if (episode.accessLevel === "members_only" && !GATED_VIDEO_PROVIDERS.includes(episode.videoProvider as string)) {
    throw new EpisodeError(
      `A members-only episode must be delivered through a gated video pipeline (${GATED_VIDEO_PROVIDERS.join(", ")}), not a directly-fetchable file URL.`,
      "EPISODE_VALIDATION_FAILED",
      400,
    );
  }
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/episodes.test.ts tests/unit/episode-*.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the new Stream case passes, the plain-`url` rejection still passes, `tsc --noEmit`
and ESLint exit 0.

### Step 5: Commit

```
feat(episodes): gate members-only titles on either the R2 or the Stream lane

Widen the publish invariant from the single `"hls"` provider to the set `{"hls","stream"}` so a
Cloudflare Stream title can be published, while a members-only episode still may never be backed by a
directly-fetchable file URL (hybrid spec D3).
```

**Files staged:**
`src/modules/episodes/application/episode-service.ts`,
`tests/unit/episodes.test.ts`

---

## Task 2: The `"stream"` playback source (D10)

**Owner: code-implementer**

`resolvePlaybackSource` is documented as *"the single place that knows how a stored `videoProvider`
maps to a browser-playable source"*. Today a `"stream"` provider falls through to `unavailable`. This
task adds the `{ kind: "stream", episodeId }` source; the player fetches the token route with that id.

### Files

- Modify `src/modules/experience/ui/consumer/playback-source.ts`
- Modify `tests/unit/playback-source.test.ts`

### Step 1: the failing tests

**File:** `tests/unit/playback-source.test.ts`

Add these cases before the closing `});`:

```ts
  it("resolves a stream provider to the token-backed Stream source", () => {
    expect(
      resolvePlaybackSource({ episodeId: "ep-9", videoProvider: "stream", videoReference: "uid-9" }),
    ).toEqual({ kind: "stream", episodeId: "ep-9" });
  });

  it("returns unavailable for a stream provider with no episode id", () => {
    expect(resolvePlaybackSource({ videoProvider: "stream", videoReference: "uid-9" })).toEqual({
      kind: "unavailable",
    });
  });
```

### Step 2: run them and watch them fail

```powershell
npm run test -- tests/unit/playback-source.test.ts
```

Expected: both new cases fail — the first returns `{ kind: "unavailable" }` (no `"stream"` branch yet),
the second already returns `unavailable`.

### Step 3: add the branch

**File:** `src/modules/experience/ui/consumer/playback-source.ts`

Extend the union (L10–13):

```ts
export type PlaybackSource =
  | { kind: "file"; src: string }
  | { kind: "hls"; src: string }
  | { kind: "stream"; episodeId: string }
  | { kind: "unavailable" };
```

Widen the docstring to name the Stream lane:

```ts
/**
 * The single place that knows how a stored `videoProvider` maps to a browser-playable source.
 * Any future streaming adapter is added here and nowhere else.
 *
 * - `url` → a progressive file the `<video>` element plays directly.
 * - `hls` → the gated master-playlist route (`§4.3`). The episode's reference is a storage key
 *   ending in `/hls/master.m3u8` (e.g. `media/{batchId}/{assetId}/hls/master.m3u8`); it routes by
 *   `episodeId` to `/api/media/hls/{episodeId}/master.m3u8`.
 * - `stream` → the Cloudflare Stream lane (hybrid spec D10). The player fetches
 *   `/api/media/stream/{episodeId}/token` and loads the Stream player with the returned token, so the
 *   source carries only the episode id — never a uid or a secret.
 */
```

Add the provider constant next to `HLS_PROVIDER`:

```ts
/**
 * Mirrors `STREAM_VIDEO_PROVIDER` (`src/modules/media/application/stream-token.ts`) without importing
 * server code into the client bundle.
 */
const STREAM_PROVIDER = "stream";
```

Add the branch after the `url` branch, before the final `return { kind: "unavailable" }`:

```ts
  if (episode.videoProvider === STREAM_PROVIDER) {
    const episodeId = episode.episodeId?.trim();

    if (episodeId) {
      return { kind: "stream", episodeId };
    }
  }
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/playback-source.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(experience): resolve a stream-provider episode to the Stream token source

Add the `{ kind: "stream", episodeId }` playback source so the client can play a Cloudflare Stream
title by fetching its token, in the one module that maps a provider to a browser source (hybrid spec
D10).
```

**Files staged:**
`src/modules/experience/ui/consumer/playback-source.ts`,
`tests/unit/playback-source.test.ts`

---

## Task 3: The shared playback gate (D7)

**Owner: code-implementer**

The members-only + admitted-stream gate lives inside `authorizeHlsEpisode`. The Stream token route
needs the identical gate; duplicating it would let the two lanes drift. This task extracts the gate
into `authorizePlayback(request, episodeId, providers)` returning a **reason** on failure, and makes
`authorizeHlsEpisode` a thin, behavior-preserving wrapper that maps the reason to the same responses
and the same `hls_*` log events.

### Files

- Create `app/api/media/playback-authorization.ts`
- Modify `app/api/media/hls/[episodeId]/hls-broker.ts`
- Modify `src/modules/media/infrastructure/media-log.ts`
- Create `tests/integration/playback-authorization.test.ts`

### Step 1: the failing test

**File:** `tests/integration/playback-authorization.test.ts`

```ts
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { authorizePlayback } from "@/app/api/media/playback-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const STREAM_PROVIDERS = ["stream"];

function gatedEpisode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Gated delivery",
    narrationLanguage: "en",
    accessLevel: "members_only",
    videoProvider: "stream",
    videoReference: "stream-uid-1",
    durationSeconds: 420,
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

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/stream/ep-1/token");

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

async function memberWithAccess() {
  const session = await provisionUser({
    email: "member-01710000051@example.com",
    phoneNumber: "01710000051",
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

describe("authorizePlayback", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetPlaybackStreamStoreForTesting();
  });

  it("reports a missing episode when the provider is not on this lane", async () => {
    await getEpisodeRepository().saveEpisode(
      gatedEpisode({ videoProvider: "url", videoReference: "https://cdn.test/x.mp4" }),
    );

    expect(await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "missing",
    });
  });

  it("reports a membership requirement for a signed-out viewer", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode());

    expect(await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "membership_required",
    });
  });

  it("requires an admitted stream for a member, then allows once one opens", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode());
    const session = await memberWithAccess();

    expect(await authorizePlayback(request(session.tokens.accessToken), "ep-1", STREAM_PROVIDERS)).toEqual({
      ok: false,
      reason: "stream_required",
    });

    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-1" });

    const allowed = await authorizePlayback(request(session.tokens.accessToken), "ep-1", STREAM_PROVIDERS);

    expect(allowed.ok).toBe(true);
  });

  it("allows a free title with neither a membership nor a stream", async () => {
    await getEpisodeRepository().saveEpisode(gatedEpisode({ accessLevel: "free" }));

    const allowed = await authorizePlayback(request(), "ep-1", STREAM_PROVIDERS);

    expect(allowed.ok).toBe(true);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/integration/playback-authorization.test.ts
```

Expected: the file fails to resolve `@/app/api/media/playback-authorization` — the module does not
exist yet.

### Step 3a: the gate module

**File:** `app/api/media/playback-authorization.ts`

```ts
import { NextResponse, type NextRequest } from "next/server";

import { resolveViewerAccess } from "@/app/viewer-access";
import { resolvePlaybackAccess } from "@/src/modules/episodes/application/playback-access";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { hasActiveStreamForEpisode } from "@/src/modules/playback-streams/application/playback-stream-service";

/** Why the shared gate refused, so each lane can map it to its own response and log event. */
export type PlaybackDenialReason = "missing" | "membership_required" | "stream_required";

export type PlaybackAuthorization =
  | { ok: true; episode: Episode }
  | { ok: false; reason: PlaybackDenialReason };

/**
 * The playback gate every delivery lane shares (hybrid spec D7, design §6.5):
 *
 * 1. the episode must be published, on one of `providers`, and carry a reference — otherwise it is
 *    "missing" for this lane (a non-Stream episode asked of the Stream route, or vice versa);
 * 2. `resolvePlaybackAccess` must allow the viewer (`ADR-002`);
 * 3. a `members_only` title additionally requires an admitted, non-stale stream
 *    (`hasActiveStreamForEpisode`), so the tier's concurrency cap cannot be bypassed by hitting the
 *    route directly. A free title is unaffected.
 *
 * It returns a reason rather than a response so the HLS broker keeps its `hls_*` events and the
 * Stream route keeps its `stream_*` events without the rule itself being written twice.
 */
export async function authorizePlayback(
  request: NextRequest,
  episodeId: string,
  providers: readonly string[],
): Promise<PlaybackAuthorization> {
  const episode = await getEpisodeRepository().getPublishedEpisodeById(episodeId);

  if (
    !episode ||
    !episode.videoProvider ||
    !providers.includes(episode.videoProvider) ||
    !episode.videoReference
  ) {
    return { ok: false, reason: "missing" };
  }

  const viewer = await resolveViewerAccess(request);

  if (!resolvePlaybackAccess(episode, viewer).allowed) {
    return { ok: false, reason: "membership_required" };
  }

  if (episode.accessLevel === "members_only") {
    const admitted =
      viewer.userId !== undefined &&
      (await hasActiveStreamForEpisode(viewer.userId, episode.id));

    if (!admitted) {
      return { ok: false, reason: "stream_required" };
    }
  }

  return { ok: true, episode };
}

/** The 403 message for a denial reason, so both lanes word a denial the same way. */
export function playbackDenialMessage(reason: Exclude<PlaybackDenialReason, "missing">): string {
  return reason === "membership_required"
    ? "An active membership is required to watch this episode."
    : "Open a playback stream before requesting this episode.";
}

/** The 403 response for a denial reason, shared so the two lanes cannot word a denial differently. */
export function playbackDenialResponse(reason: Exclude<PlaybackDenialReason, "missing">): NextResponse {
  return new NextResponse(playbackDenialMessage(reason), { status: 403 });
}
```

### Step 3b: the Stream log events

**File:** `src/modules/media/infrastructure/media-log.ts`

Extend the union (L1–8) with the Stream lane's events, so the vocabulary exists before the route that
emits them:

```ts
export type MediaLogEvent =
  | "hls_denied"
  | "hls_missing"
  | "hls_upstream_error"
  | "hls_playlist_partial"
  | "hls_served"
  | "r2_retry"
  | "r2_timeout"
  | "stream_denied"
  | "stream_missing"
  | "stream_upstream_error"
  | "stream_served";
```

### Step 3c: the HLS broker delegates

**File:** `app/api/media/hls/[episodeId]/hls-broker.ts`

Replace the imports of `resolveViewerAccess`, `resolvePlaybackAccess`, `getEpisodeRepository`, and
`hasActiveStreamForEpisode` (L3–10) with the shared gate, and rewrite `authorizeHlsEpisode` (L68–114).
The exported surface (`SIGNED_SEGMENT_TTL_SECONDS`, `AuthorizedHlsContext`, `hlsNotFound`,
`hlsPlaylistResponse`, `hlsDeliveryUnavailable`, `withDeliveryFaultBoundary`, `authorizeHlsEpisode`) is
unchanged, so the master and variant routes are untouched.

```ts
import { NextResponse, type NextRequest } from "next/server";

import {
  authorizePlayback,
  playbackDenialResponse,
} from "@/app/api/media/playback-authorization";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { HLS_VIDEO_PROVIDER } from "@/src/modules/media/application/hls-playlist";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

/** The one provider this lane serves. */
const HLS_PROVIDERS: readonly string[] = [HLS_VIDEO_PROVIDER];
```

```ts
/**
 * The HLS lane's gate: the shared `authorizePlayback` verdict, mapped to the lane's responses and
 * events. The member/concurrency rule lives once, in `authorizePlayback`; this only adds the HLS
 * presentation (a 404 for a non-HLS episode, `hls_*` logging) and the storage prefix the broker
 * needs.
 */
export async function authorizeHlsEpisode(
  request: NextRequest,
  episodeId: string,
): Promise<AuthorizedHlsContext> {
  const auth = await authorizePlayback(request, episodeId, HLS_PROVIDERS);

  if (!auth.ok) {
    if (auth.reason === "missing") {
      logMediaEvent("hls_missing", { episodeId, level: "warn" });
      return { ok: false, response: hlsNotFound() };
    }

    logMediaEvent("hls_denied", { episodeId, level: "warn" });
    return { ok: false, response: playbackDenialResponse(auth.reason) };
  }

  const reference = auth.episode.videoReference as string;
  const basePrefix = reference.slice(0, reference.lastIndexOf("/"));

  return { ok: true, episode: auth.episode, basePrefix };
}
```

### Step 4: run the suites and the gates

```powershell
npm run test -- tests/integration/playback-authorization.test.ts tests/integration/hls-playlist-route.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the new gate tests pass **and** the untouched HLS integration suite still passes,
which is the proof the extraction preserved behavior; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
refactor(media): extract the shared playback gate both delivery lanes call

Move the published-provider/reference check, the access decision, and the admitted-stream rule out of
the HLS broker into `authorizePlayback`, so the R2 and Stream lanes cannot drift. `authorizeHlsEpisode`
keeps its signature and behavior, and the Stream events join the media log vocabulary (hybrid spec D7).
```

**Files staged:**
`app/api/media/playback-authorization.ts`,
`app/api/media/hls/[episodeId]/hls-broker.ts`,
`src/modules/media/infrastructure/media-log.ts`,
`tests/integration/playback-authorization.test.ts`

---

## Task 4: The ≤ 720p free-sample cap (D4, §6.5)

**Owner: code-implementer**

A free sample on the R2 lane must not advertise the paid 1080p rung. The cap is applied to the master
playlist as a **pure text transform** before the signer runs, so `rewriteHlsPlaylist`'s
"URIs only, structure never altered" contract stays intact. A members-only title is unaffected and
keeps the full ladder.

### Files

- Modify `src/modules/media/application/hls-playlist.ts`
- Modify `app/api/media/hls/[episodeId]/master.m3u8/route.ts`
- Modify `tests/unit/hls-playlist.test.ts`
- Modify `tests/integration/hls-playlist-route.test.ts`

### Step 1: the failing tests

**File:** `tests/unit/hls-playlist.test.ts`

Add the import and a `describe` block. Extend the existing import line (L1) to:

```ts
import { filterHlsVariants, rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
```

Then append:

```ts
const MASTER_FULL = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720",
  "720p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
  "1080p/index.m3u8",
  "",
].join("\n");

describe("filterHlsVariants", () => {
  it("withholds the variants taller than the cap and keeps the rest", () => {
    const { playlist, removed } = filterHlsVariants(MASTER_FULL, 720);

    expect(playlist).toContain("RESOLUTION=640x360");
    expect(playlist).toContain("RESOLUTION=1280x720");
    expect(playlist).not.toContain("RESOLUTION=1920x1080");
    expect(playlist).not.toContain("1080p/index.m3u8");
    expect(removed).toEqual(["1080p/index.m3u8"]);
  });

  it("keeps a variant whose resolution cannot be read", () => {
    const playlist = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=5000000\n1080p/index.m3u8\n";

    expect(filterHlsVariants(playlist, 720).removed).toEqual([]);
  });
});
```

**File:** `tests/integration/hls-playlist-route.test.ts`

Add a master fixture with a 1080p rung next to the existing `MASTER` (L19–26):

```ts
const MASTER_WITH_1080 = [
  "#EXTM3U",
  "#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360",
  "360p/index.m3u8",
  "#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080",
  "1080p/index.m3u8",
  "",
].join("\n");
```

Add two cases before the closing `});`:

```ts
  it("withholds the 1080p variant from a free sample's master playlist", async () => {
    const episode = hlsEpisode("ep-free-hd", "free");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );

    const response = await masterPlaylist(request(), context("ep-free-hd"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("/api/media/hls/ep-free-hd/360p/index.m3u8");
    expect(body).not.toContain("1080p");
  });

  it("keeps the 1080p variant for a members-only title with an admitted stream", async () => {
    const episode = hlsEpisode("ep-member-hd", "members_only");
    await getEpisodeRepository().saveEpisode(episode);

    const prefix = (episode.videoReference as string).replace(/\/master\.m3u8$/, "");
    await getMemoryObjectStore().putObject(
      `${prefix}/master.m3u8`,
      new TextEncoder().encode(MASTER_WITH_1080),
      "application/vnd.apple.mpegurl",
    );

    const session = await provisionUser({
      email: "member-01710000061@example.com",
      phoneNumber: "01710000061",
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
    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-member-hd" });

    const response = await masterPlaylist(request(session.tokens.accessToken), context("ep-member-hd"));
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain("/api/media/hls/ep-member-hd/1080p/index.m3u8");
  });
```

### Step 2: run them and watch them fail

```powershell
npm run test -- tests/unit/hls-playlist.test.ts tests/integration/hls-playlist-route.test.ts
```

Expected: the unit file fails to resolve `filterHlsVariants` (not exported yet); the new free-sample
integration case fails because the 1080p variant is still advertised.

### Step 3a: the filter

**File:** `src/modules/media/application/hls-playlist.ts`

Add after `rewriteHlsPlaylist` (or beside it):

```ts
/** The highest variant a free sample exposes (hybrid spec D4): the paid 1080p rung is withheld. */
export const FREE_SAMPLE_MAX_HEIGHT = 720;

const STREAM_INF = /^#EXT-X-STREAM-INF:/i;
const RESOLUTION = /RESOLUTION=(\d+)x(\d+)/i;

export type FilterHlsVariantsResult = {
  playlist: string;
  /** The variant URIs withheld because their resolution exceeded the cap. */
  removed: string[];
};

/**
 * Withholds every `#EXT-X-STREAM-INF` variant taller than `maxHeight` from a master playlist (hybrid
 * spec D4, `§6.5`): a free sample on the R2 lane never advertises the paid 1080p rung. The variant's
 * URI line — the line after the tag — is removed with the tag. A tag whose `RESOLUTION` is absent is
 * kept, so the filter only ever removes a variant it can measure; it is a text transform, so the
 * caller runs it **before** `rewriteHlsPlaylist` and the signer's "URIs only" contract is untouched.
 */
export function filterHlsVariants(playlist: string, maxHeight: number): FilterHlsVariantsResult {
  const lines = playlist.split("\n");
  const kept: string[] = [];
  const removed: string[] = [];
  let skipNextUri = false;

  for (const line of lines) {
    if (skipNextUri) {
      skipNextUri = false;

      if (isUriLine(line)) {
        removed.push(line.trim());
        continue;
      }
    }

    if (STREAM_INF.test(line)) {
      const match = RESOLUTION.exec(line);

      if (match && Number.parseInt(match[2], 10) > maxHeight) {
        skipNextUri = true;
        continue;
      }
    }

    kept.push(line);
  }

  return { playlist: kept.join("\n"), removed };
}
```

### Step 3b: apply the cap in the master route

**File:** `app/api/media/hls/[episodeId]/master.m3u8/route.ts`

Extend the playlist import (L4) to:

```ts
import { filterHlsVariants, FREE_SAMPLE_MAX_HEIGHT, rewriteHlsPlaylist } from "@/src/modules/media/application/hls-playlist";
```

Replace the read-and-rewrite block (L38–61) so the cap runs first:

```ts
    const store = getObjectStore();
    const master = await store.getObject(auth.episode.videoReference as string);

    if (!master) {
      return hlsNotFound();
    }

    // A free sample never advertises the paid 1080p rung (hybrid spec D4, `§6.5`); a members-only
    // title keeps the full ladder. The cap is a text transform ahead of the signer.
    const decoded = new TextDecoder().decode(master.bytes);
    const capped =
      auth.episode.accessLevel === "free"
        ? filterHlsVariants(decoded, FREE_SAMPLE_MAX_HEIGHT)
        : { playlist: decoded, removed: [] as string[] };

    const signDelivery = createHlsDeliverySigner(store, SIGNED_SEGMENT_TTL_SECONDS);
    const { playlist, dropped, kept } = await rewriteHlsPlaylist({
      playlist: capped.playlist,
      basePrefix: auth.basePrefix,
      sign: async (key) => {
        const relative = key.startsWith(`${auth.basePrefix}/`)
          ? key.slice(auth.basePrefix.length + 1)
          : key;
        const variantMatch = VARIANT_PLAYLIST_KEY.exec(relative);

        if (variantMatch) {
          return `/api/media/hls/${encodeURIComponent(episodeId)}/${encodeURIComponent(variantMatch[1])}/index.m3u8`;
        }

        return signDelivery(key);
      },
    });
```

And extend the served log (L79) to record the cap:

```ts
    logMediaEvent("hls_served", { episodeId, dropped: dropped.length, capped: capped.removed.length });
```

### Step 4: run the suites and the gates

```powershell
npm run test -- tests/unit/hls-playlist.test.ts tests/integration/hls-playlist-route.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the filter unit tests pass, the free sample exposes no 1080p, the members-only
title keeps it, and every pre-existing HLS case still passes; `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(media): cap a free sample's HLS master playlist at 720p

Withhold every `#EXT-X-STREAM-INF` variant taller than 720 from a free title's master playlist, as a
pure text transform ahead of the signer, so the paid 1080p rung is never advertised on the R2 lane
while a members-only title keeps the full ladder (hybrid spec D4).
```

**Files staged:**
`src/modules/media/application/hls-playlist.ts`,
`app/api/media/hls/[episodeId]/master.m3u8/route.ts`,
`tests/unit/hls-playlist.test.ts`,
`tests/integration/hls-playlist-route.test.ts`

---

## Task 5: The Stream token minter and its config (D8, §7)

**Owner: code-implementer**

A Stream playback token is an RS256 JWT scoped to a video uid, self-signed with the account's Stream
signing key. This task adds the config resolver (mirroring `resolveMediaDeliveryConfig`) and the pure
minter; the route that calls it is Task 6.

### Files

- Modify `src/modules/media/domain/media-config.ts`
- Create `src/modules/media/application/stream-token.ts`
- Create `tests/unit/stream-token.test.ts`
- Modify `docs/configuration.md`

### Step 1: the failing test

**File:** `tests/unit/stream-token.test.ts`

```ts
import { generateKeyPairSync } from "node:crypto";

import { importSPKI, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";

import {
  mintStreamToken,
  STREAM_TOKEN_TTL_SECONDS,
  STREAM_VIDEO_PROVIDER,
} from "@/src/modules/media/application/stream-token";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const config = {
  accountId: "acct",
  apiToken: "api-token",
  signingKeyId: "kid-1",
  signingKey: privateKey,
  customerCode: "code",
  webhookSecret: "whsec",
};

describe("mintStreamToken", () => {
  it("mints an RS256 token scoped to the video uid, with no resolution claim", async () => {
    const token = await mintStreamToken("uid-42", { config, now: 1_700_000_000_000 });
    // Verify against the same instant the token was minted: `jwtVerify` otherwise checks `exp`/`nbf`
    // against the real clock and rejects the deliberately-past fixture as expired.
    const { payload, protectedHeader } = await jwtVerify(token, await importSPKI(publicKey, "RS256"), {
      currentDate: new Date(1_700_000_000_000),
    });

    expect(protectedHeader.alg).toBe("RS256");
    expect(protectedHeader.kid).toBe("kid-1");
    expect(payload.sub).toBe("uid-42");
    expect(payload.kid).toBe("kid-1");
    expect(payload.exp).toBe(1_700_000_000 + STREAM_TOKEN_TTL_SECONDS);
    expect(payload.nbf).toBe(1_700_000_000);
  });

  it("keeps the token well under Stream's 24-hour ceiling", () => {
    expect(STREAM_TOKEN_TTL_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
  });

  it("names the Stream provider key", () => {
    expect(STREAM_VIDEO_PROVIDER).toBe("stream");
  });

  it("throws when Stream is not configured", async () => {
    await expect(mintStreamToken("uid-42", { config: undefined })).rejects.toThrow(/not configured/);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/stream-token.test.ts
```

Expected: the file fails to resolve `@/src/modules/media/application/stream-token` — the module does
not exist yet.

### Step 3a: the config resolver

**File:** `src/modules/media/domain/media-config.ts`

Append:

```ts
/**
 * The Cloudflare Stream credentials, or `undefined` when the environment does not configure a complete
 * set (hybrid spec §7). The Stream lane is only available when this resolves, so an unconfigured
 * environment leaves the lane dark rather than failing at request time. `signingKey` is the PKCS#8 RSA
 * private key (PEM) minted from `POST /accounts/{account_id}/stream/keys` and `signingKeyId` is the
 * `kid` returned alongside it.
 */
export type StreamConfig = {
  accountId: string;
  apiToken: string;
  signingKeyId: string;
  signingKey: string;
  /** The Stream customer code, i.e. the `customer-<code>.cloudflarestream.com` player host. */
  customerCode: string;
  webhookSecret: string;
};

export function resolveStreamConfig(): StreamConfig | undefined {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_STREAM_API_TOKEN?.trim();
  const signingKeyId = process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID?.trim();
  const signingKey = process.env.CLOUDFLARE_STREAM_SIGNING_KEY?.trim();
  const customerCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim();
  const webhookSecret = process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim();

  if (!accountId || !apiToken || !signingKeyId || !signingKey || !customerCode || !webhookSecret) {
    return undefined;
  }

  return { accountId, apiToken, signingKeyId, signingKey, customerCode, webhookSecret };
}
```

### Step 3b: the minter

**File:** `src/modules/media/application/stream-token.ts`

```ts
import { SignJWT, importPKCS8 } from "jose";

import { resolveStreamConfig, type StreamConfig } from "@/src/modules/media/domain/media-config";

/**
 * The `videoProvider` key an episode carries when its video is hosted on Cloudflare Stream (hybrid
 * spec D2). Mirrors `HLS_VIDEO_PROVIDER` for the R2 lane.
 */
export const STREAM_VIDEO_PROVIDER = "stream";

/**
 * How long a minted playback token lives. Stream refuses a token whose `exp` is more than 24 h out
 * ("Cannot be greater than 24 hours in the future from when the token is signed"); an hour keeps a
 * copied token short-lived while comfortably outlasting a viewing session.
 */
export const STREAM_TOKEN_TTL_SECONDS = 60 * 60;

type MintStreamTokenOptions = {
  /** Defaults to `resolveStreamConfig()`; pass explicitly in tests. */
  config?: StreamConfig;
  ttlSeconds?: number;
  /** Injectable clock (ms), so the token is deterministic under test. */
  now?: number;
};

/**
 * Mints a Cloudflare Stream playback token (hybrid spec D8). The token is an RS256 JWT whose `sub` is
 * the video uid, self-signed with the account's Stream signing key — no round trip to Cloudflare. It
 * carries **no** resolution claim, which is exactly why a free sample cannot live on this lane
 * (`§4.1`). The API token and signing key stay in `config` and are never returned.
 */
export async function mintStreamToken(
  videoUid: string,
  options: MintStreamTokenOptions = {},
): Promise<string> {
  const config = options.config ?? resolveStreamConfig();

  if (!config) {
    throw new Error("Cloudflare Stream is not configured.");
  }

  const ttlSeconds = options.ttlSeconds ?? STREAM_TOKEN_TTL_SECONDS;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const key = await importPKCS8(config.signingKey, "RS256");

  return new SignJWT({ kid: config.signingKeyId })
    .setProtectedHeader({ alg: "RS256", kid: config.signingKeyId })
    .setSubject(videoUid)
    .setIssuedAt(now)
    .setNotBefore(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(key);
}
```

### Step 3c: document the variables

**File:** `docs/configuration.md`

Add a `###` entry for each new variable, after the `MEDIA_CDN_TOKEN_SECRET` section (L338–341), in the
same shape as the neighbours:

- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account id that scopes the Stream API.
- `CLOUDFLARE_STREAM_API_TOKEN` — the server-side Stream API token (upload + read); never shipped.
- `CLOUDFLARE_STREAM_SIGNING_KEY_ID` — the `kid` of the Stream signing key.
- `CLOUDFLARE_STREAM_SIGNING_KEY` — the PKCS#8 RSA private key (PEM) the playback tokens are signed with.
- `CLOUDFLARE_STREAM_CUSTOMER_CODE` — the Stream customer code (`customer-<code>.cloudflarestream.com`).
- `CLOUDFLARE_STREAM_WEBHOOK_SECRET` — the shared secret the `video.ready` webhook signature is verified with.
- State that the Stream lane is dark unless the whole set resolves (`resolveStreamConfig`), and that the
  signing key and key id come from `POST /accounts/{account_id}/stream/keys`.

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/stream-token.test.ts ; npm run typecheck ; npm run lint ; npm run docs:check
```

Expected: all green; `tsc --noEmit`, ESLint, and the docs link-check exit 0.

### Step 5: Commit

```
feat(media): mint RS256 Cloudflare Stream playback tokens

Add `resolveStreamConfig` and `mintStreamToken`, self-signing a token scoped to one video uid with the
account's Stream signing key — no round trip, no resolution claim, secrets server-side (hybrid spec D8).
```

**Files staged:**
`src/modules/media/domain/media-config.ts`,
`src/modules/media/application/stream-token.ts`,
`tests/unit/stream-token.test.ts`,
`docs/configuration.md`

---

## Task 6: The Stream token endpoint (D8, §6.5)

**Owner: code-implementer**

*Depends on Tasks 3 and 5.*

`POST /api/media/stream/[episodeId]/token` runs the shared gate, then mints and returns a token. It
returns only `{ token, customerCode }` — the API token and signing key never leave the server
(§12 item 4). A mint failure is the controlled `503` of the §8 failure posture.

### Files

- Create `app/api/media/stream/[episodeId]/token/route.ts`
- Create `tests/integration/stream-token-route.test.ts`

### Step 1: the failing test

**File:** `tests/integration/stream-token-route.test.ts`

```ts
import { generateKeyPairSync } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as streamToken } from "@/app/api/media/stream/[episodeId]/token/route";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import { getEpisodeRepository } from "@/src/modules/episodes/infrastructure/episode-repository";
import { resetEpisodeStoreForTesting } from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { openStream } from "@/src/modules/playback-streams/application/playback-stream-service";
import { resetPlaybackStreamStoreForTesting } from "@/src/modules/playback-streams/infrastructure/playback-stream-store";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

function configureStream() {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acct");
  vi.stubEnv("CLOUDFLARE_STREAM_API_TOKEN", "api-token");
  vi.stubEnv("CLOUDFLARE_STREAM_SIGNING_KEY_ID", "kid-1");
  vi.stubEnv("CLOUDFLARE_STREAM_SIGNING_KEY", privateKey);
  vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "code");
  vi.stubEnv("CLOUDFLARE_STREAM_WEBHOOK_SECRET", "whsec");
}

function streamEpisode(overrides: Partial<Episode> = {}): Episode {
  const now = "2026-01-01T00:00:00.000Z";

  return {
    id: "ep-1",
    researchItemId: "paper-1",
    title: "Paid stream",
    narrationLanguage: "en",
    accessLevel: "members_only",
    videoProvider: "stream",
    videoReference: "stream-uid-1",
    durationSeconds: 600,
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

function context(episodeId: string) {
  return { params: Promise.resolve({ episodeId }) };
}

function request(token?: string) {
  const req = new NextRequest("http://localhost/api/media/stream/ep-1/token", { method: "POST" });

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

async function memberWithAccess(phone: string) {
  const session = await provisionUser({
    email: `member-${phone}@example.com`,
    phoneNumber: phone,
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

describe("POST /api/media/stream/[episodeId]/token", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetMembershipStoreForTesting();
    resetPlaybackStreamStoreForTesting();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 403 for a signed-out visitor", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode());
    configureStream();

    expect((await streamToken(request(), context("ep-1"))).status).toBe(403);
  });

  it("returns 403 for a member with no admitted stream, then 200 with a token once one opens", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode());
    configureStream();
    const session = await memberWithAccess("01710000071");

    expect((await streamToken(request(session.tokens.accessToken), context("ep-1"))).status).toBe(403);

    await openStream({ id: session.user.id, roles: ["learner"] }, { episodeId: "ep-1" });

    const response = await streamToken(request(session.tokens.accessToken), context("ep-1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(typeof body.token).toBe("string");
    expect(body.customerCode).toBe("code");
    expect(body.token).not.toContain("api-token");
  });

  it("returns 404 for an episode that is not a Stream title", async () => {
    await getEpisodeRepository().saveEpisode(
      streamEpisode({ videoProvider: "hls", videoReference: "media/ep-1/hls/master.m3u8" }),
    );
    configureStream();

    expect((await streamToken(request(), context("ep-1"))).status).toBe(404);
  });

  it("returns 503 when Stream is unconfigured", async () => {
    await getEpisodeRepository().saveEpisode(streamEpisode({ accessLevel: "free" }));
    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "");

    expect((await streamToken(request(), context("ep-1"))).status).toBe(503);
  });
});
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/integration/stream-token-route.test.ts
```

Expected: the file fails to resolve `@/app/api/media/stream/[episodeId]/token/route` — the route does
not exist yet.

### Step 3: the route

**File:** `app/api/media/stream/[episodeId]/token/route.ts`

```ts
import { NextResponse, type NextRequest } from "next/server";

import { authorizePlayback, playbackDenialResponse } from "@/app/api/media/playback-authorization";
import { mediaErrorResponse, mediaJson } from "@/src/modules/media/api/media-http";
import { mintStreamToken, STREAM_VIDEO_PROVIDER } from "@/src/modules/media/application/stream-token";
import { resolveStreamConfig } from "@/src/modules/media/domain/media-config";
import { MediaError } from "@/src/modules/media/domain/media-errors";
import { logMediaEvent } from "@/src/modules/media/infrastructure/media-log";

export const runtime = "nodejs";

const STREAM_PROVIDERS: readonly string[] = [STREAM_VIDEO_PROVIDER];

/**
 * Mints a short-lived Cloudflare Stream playback token for a gated episode (hybrid spec D8, `§6.5`).
 * The token is scoped to the episode's Stream uid and returned on its own — the Stream API token and
 * signing key never leave the server (`§2.7`, §12 item 4).
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ episodeId: string }> },
) {
  const { episodeId } = await context.params;

  const auth = await authorizePlayback(request, episodeId, STREAM_PROVIDERS);

  if (!auth.ok) {
    if (auth.reason === "missing") {
      logMediaEvent("stream_missing", { episodeId, level: "warn" });

      return mediaErrorResponse(
        new MediaError("Episode was not found.", "MEDIA_OBJECT_MISSING", 404),
        request,
      );
    }

    logMediaEvent("stream_denied", { episodeId, level: "warn" });

    return playbackDenialResponse(auth.reason);
  }

  const config = resolveStreamConfig();

  if (!config) {
    return mediaErrorResponse(
      new MediaError("Video delivery is temporarily unavailable.", "MEDIA_DELIVERY_UNAVAILABLE", 503),
      request,
    );
  }

  let token: string;

  try {
    token = await mintStreamToken(auth.episode.videoReference as string, { config });
  } catch (error) {
    // Token-mint failure is the controlled 503 of the §8 failure posture, with a retry hint.
    logMediaEvent("stream_upstream_error", {
      episodeId,
      level: "error",
      message: error instanceof Error ? error.message : String(error),
    });

    return new NextResponse("Video delivery is temporarily unavailable.", {
      status: 503,
      headers: { "retry-after": "5", "cache-control": "private, no-store" },
    });
  }

  logMediaEvent("stream_served", { episodeId });

  return mediaJson({ token, customerCode: config.customerCode });
}
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/integration/stream-token-route.test.ts tests/integration/playback-authorization.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the four route cases pass and the gate tests still pass; `tsc --noEmit` and ESLint
exit 0.

### Step 5: Commit

```
feat(media): add the Cloudflare Stream playback-token endpoint

Add `POST /api/media/stream/[episodeId]/token`, which runs the shared gate and returns a Stream token
scoped to the episode's uid — never the API token or signing key — with the controlled 503 of the
delivery failure posture (hybrid spec D8, §6.5).
```

**Files staged:**
`app/api/media/stream/[episodeId]/token/route.ts`,
`tests/integration/stream-token-route.test.ts`

---

## Task 7: The Stream CSP and image-host allow-list (§7)

**Owner: code-implementer**

The Stream player (and an HLS player reading a Stream manifest) fetches from
`customer-<code>.cloudflarestream.com` and Stream's delivery hosts, which the current CSP does not
allow, and `next/image` refuses Stream thumbnails. This task adds a Stream-origin resolver to the
policy and the two Stream hosts to `images.remotePatterns`. `resolveCspOrigins()` itself is untouched,
so its pinned test stays green.

### Files

- Modify `src/modules/platform/domain/content-security-policy.ts`
- Modify `next.config.ts`
- Modify `tests/unit/content-security-policy.test.ts`

### Step 1: the failing test

**File:** `tests/unit/content-security-policy.test.ts`

Widen the import (L3–8) to include `resolveStreamCspOrigins`:

```ts
import {
  buildContentSecurityPolicy,
  contentSecurityPolicyHeaderName,
  resolveCspMode,
  resolveCspOrigins,
  resolveStreamCspOrigins,
} from "@/src/modules/platform/domain/content-security-policy";
```

Add two cases before the closing `});`:

```ts
  it("adds the Stream origins only when the Stream lane is configured", () => {
    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "");

    expect(resolveStreamCspOrigins()).toEqual([]);
    expect(buildContentSecurityPolicy("n")).not.toContain("cloudflarestream.com");

    vi.stubEnv("CLOUDFLARE_STREAM_CUSTOMER_CODE", "code99");

    const origins = resolveStreamCspOrigins();
    const policy = buildContentSecurityPolicy("n");

    expect(origins).toContain("https://*.cloudflarestream.com");
    expect(origins).toContain("https://*.videodelivery.net");
    expect(origins).toContain("https://customer-code99.cloudflarestream.com");
    expect(policy).toContain("https://*.cloudflarestream.com");
    expect(policy).toContain("frame-src 'self' https://*.cloudflarestream.com");
  });
```

### Step 2: run it and watch it fail

```powershell
npm run test -- tests/unit/content-security-policy.test.ts
```

Expected: the file fails to resolve `resolveStreamCspOrigins` — it is not exported yet.

### Step 3a: the Stream origins

**File:** `src/modules/platform/domain/content-security-policy.ts`

Add the resolver after `resolveCspOrigins`:

```ts
/**
 * The Cloudflare Stream origins the policy must allow when the Stream lane is configured (hybrid spec
 * §7). The customer code names the account's player host; the wildcards cover the delivery and player
 * subdomains Stream serves from. Empty when the lane is not configured, so a dark lane widens nothing.
 */
export function resolveStreamCspOrigins(): string[] {
  const customerCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim();

  if (!customerCode) {
    return [];
  }

  return [
    "https://*.cloudflarestream.com",
    "https://*.videodelivery.net",
    `https://customer-${customerCode}.cloudflarestream.com`,
  ];
}
```

Fold them into the policy, and give `frame-src` the Stream origins (the iframe player):

```ts
/** The full policy literal for one request, single-spaced and nonce-bound (SP4 §6.2). */
export function buildContentSecurityPolicy(nonce: string): string {
  const origins = resolveCspOrigins();
  const streamOrigins = resolveStreamCspOrigins();
  const originSuffix = origins.length > 0 ? ` ${origins.join(" ")}` : "";
  const streamSuffix = streamOrigins.length > 0 ? ` ${streamOrigins.join(" ")}` : "";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' '${THEME_SCRIPT_HASH}'`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${originSuffix}${streamSuffix}`,
    `media-src 'self' blob:${originSuffix}${streamSuffix}`,
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self'${originSuffix}${streamSuffix}`,
    `frame-src 'self'${streamSuffix}`,
    "report-uri /api/csp-report",
  ].join("; ");
}
```

### Step 3b: the image hosts

**File:** `next.config.ts`

Add the two Stream hosts to `images.remotePatterns` (L76–79), after the media hosts:

```ts
    remotePatterns: [
      { protocol: "https", hostname: "media.okkhor.io", pathname: "/**" },
      { protocol: "https", hostname: "media-qa.okkhor.io", pathname: "/**" },
      // Stream thumbnails (a paid title's poster frame) optimize through next/image (hybrid spec §7).
      { protocol: "https", hostname: "*.cloudflarestream.com", pathname: "/**" },
      { protocol: "https", hostname: "*.videodelivery.net", pathname: "/**" },
    ],
```

### Step 4: run the suite and the gates

```powershell
npm run test -- tests/unit/content-security-policy.test.ts ; npm run typecheck ; npm run lint
```

Expected: all green — the new Stream case passes, the pre-existing origins cases (including the
"only the QA media host when unset" pin) still pass, and `tsc --noEmit` and ESLint exit 0.

### Step 5: Commit

```
feat(platform): allow the Cloudflare Stream origins in CSP and next/image

Add a Stream-origin resolver folded into the policy's img/media/connect/frame directives, and the two
Stream hosts to `images.remotePatterns`, so the Stream player and its thumbnails work without widening
the R2 origins already pinned by test (hybrid spec §7).
```

**Files staged:**
`src/modules/platform/domain/content-security-policy.ts`,
`next.config.ts`,
`tests/unit/content-security-policy.test.ts`

---

## Deferred (not in this plan)

- **Stream ingestion — Direct Creator Upload + the `video.ready` webhook (D9, §6.4).** A follow-on plan,
  because the spec leaves the readiness model open (§11 Q1 the teaser production, §11 Q3 whether
  `video.ready` is the sole signal) and building it now would require guessing a readiness column the
  spec deliberately avoided adding (§6.2). Until then, a Stream uid is registered through the existing
  episode create/update endpoints, which already accept an arbitrary `videoProvider`/`videoReference`,
  so the delivery lane this plan builds is reachable for any pre-encoded Stream video.
- **Creator-scoped analytics (D11, §6.6).** Stream's GraphQL API, filtered by `creator` id and video
  uid — a separate, creator-scoped analytics plan per the standing creator-scope rule.
- **The superseding ADR (§9).** A new ADR recording "R2 = free samples + editorial, Stream = paid +
  creator uploads, 1080p ceiling" supersedes `docs/ROADMAP.md` §6's "Playback hosting — decided
  2026-12-08" once this plan is adopted.
- **Sub-projects A (cover images) and C (K2).** Separate specs (design §3, §13).
