# Plan: Watch-History Removal & Recommendations Endpoint

**Source:** docs/superpowers/specs/2026-12-16-watch-history-removal-and-recommendations-design.md
**Created:** 2026-12-16
**Status:** draft

## Summary

The design that this plan executes was produced by studying `Xaverick/NetflixAPI` as a **negative
reference**: on every axis it was consulted for, okkhor is already a superset, so nothing is ported.
The study did expose two genuine gaps, and this plan closes exactly those two — nothing else.

**Gap 1 — a member cannot remove a title from their watch history.** The watch-progress module has no
delete path of any kind. Watch history is recorded per episode (`watch_progress` is keyed
`(user_id, episode_id)`; there is no item-level row), so "remove this title" means "delete this
member's rows for every episode whose `research_item_id` is that item". That mapping is why the
work touches the episodes module: the only existing item→episodes read
(`listEpisodesByResearchItemIds`) is staff-gated and unusable on a member route, so a small
member-safe sibling that returns **ids only** is added. Removal is a **hard delete** — no migration,
no tombstone. `DELETE /api/watch/progress?itemId=<id>` removes one title; `DELETE /api/watch/progress`
with no parameter clears everything. Both are session-gated and **not** subscription-gated.

**Gap 2 — the recommendations ranker has no HTTP endpoint.** `getRecommendationsForItem` is a working
tag-affinity ranker reached only by server components. A thin, public, cacheable
`GET /api/recommendations?itemId=<id>&limit=<n>` exposes it unchanged, projecting
`{ id, title, abstract, tags, authorId, publishedAt }` so internal fields cannot ride along.

**Guardrail.** Two additions to existing contracts, both additive: the error code
`WATCH_PROGRESS_ITEM_NOT_FOUND`, and `recommendationQuerySchema`. No existing signature changes, no
migration, and no new runtime dependency. Identity is server-derived throughout — no endpoint in
this plan reads a user id from a path, query, or body parameter.

**Ordering.** Task 1 → Task 2 (the route composes the module). Task 3 → Task 4 (the route composes
the parser). Tasks 1 and 3 are independent. All four are file-disjoint, so they can be dispatched in
one wave as two parallel chains.

**Test placement — one deliberate decision.** The spec's §7 test table names four test files and
states it governs the diff. §8 also calls for an "Episodes read" assertion. This plan keeps the
test-file set exactly the four files by placing that assertion inside
`tests/integration/watch-progress-routes.test.ts` (Task 2) — the episode read's only consumer — so no
fifth test file is introduced.

**Blank `limit=` — one deliberate decision.** The spec bounds `limit=0`, `limit=-1`, and `limit=21`
(§8). A present-but-blank `limit=` is treated as malformed (**400**). The spec does not name that
case; 400 is the conservative reading, and a blank limit is not a meaningful request.

## Files (whole-plan)

- Create:
  - `app/api/recommendations/route.ts`
  - `tests/integration/recommendations-routes.test.ts`
- Modify:
  - `src/modules/watch-progress/domain/watch-progress-errors.ts`
  - `src/modules/watch-progress/domain/watch-progress-schemas.ts`
  - `src/modules/watch-progress/domain/watch-progress-types.ts`
  - `src/modules/watch-progress/infrastructure/postgres-watch-progress-repository.ts`
  - `src/modules/watch-progress/infrastructure/watch-progress-store.ts`
  - `src/modules/watch-progress/application/watch-progress-service.ts`
  - `src/modules/episodes/domain/episode-types.ts`
  - `src/modules/episodes/infrastructure/postgres-episode-repository.ts`
  - `src/modules/episodes/infrastructure/episode-store.ts`
  - `src/modules/episodes/application/episode-service.ts`
  - `app/api/watch/progress/route.ts`
  - `src/modules/content/domain/content-schemas.ts`
  - `src/modules/content/application/content-service.ts`
- Test:
  - `tests/unit/watch-progress.test.ts`
  - `tests/integration/watch-progress-routes.test.ts`
  - `tests/unit/recommendation-rail.test.ts`
  - `tests/integration/recommendations-routes.test.ts`

---

## Task 1: Watch-progress module — history removal delete paths

Owner: backend-implementer
Estimated: ~5 min
Depends on: none

### Files

- Create: none
- Modify:
  - `src/modules/watch-progress/domain/watch-progress-errors.ts`
  - `src/modules/watch-progress/domain/watch-progress-schemas.ts`
  - `src/modules/watch-progress/domain/watch-progress-types.ts`
  - `src/modules/watch-progress/infrastructure/postgres-watch-progress-repository.ts`
  - `src/modules/watch-progress/infrastructure/watch-progress-store.ts`
  - `src/modules/watch-progress/application/watch-progress-service.ts`
- Test: `tests/unit/watch-progress.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/watch-progress.test.ts`

Extend the existing import block from the watch-progress service so it also imports
`clearWatchProgress`, `parseRemoveWatchProgressQuery`, and `removeWatchProgress`:

```ts
import {
  clearWatchProgress,
  DEFAULT_RESUMABLE_LIMIT,
  getWatchProgress,
  listResumableWatchProgress,
  listWatchRetentionCohorts,
  MAX_RESUMABLE_LIMIT,
  parseRecordWatchProgressInput,
  parseRemoveWatchProgressQuery,
  recordWatchProgress,
  removeWatchProgress,
  summarizeWatchRange,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";
import {
  recordWatchProgressSchema,
  removeWatchProgressQuerySchema,
} from "@/src/modules/watch-progress/domain/watch-progress-schemas";
```

Then append this describe block to the end of the file:

```ts
describe("watch-progress history removal", () => {
  beforeEach(() => {
    resetWatchProgressStoreForTesting();
  });

  it("removes only the acting member's rows for the named episodes", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 10 });
    await recordWatchProgress(member, { episodeId: "ep-2", positionSeconds: 20 });
    await recordWatchProgress(other, { episodeId: "ep-1", positionSeconds: 30 });

    const removed = await removeWatchProgress(member, { episodeIds: ["ep-1"] });

    expect(removed).toBe(1);
    expect(await getWatchProgress(member, "ep-1")).toBeUndefined();
    expect(await getWatchProgress(member, "ep-2")).toBeTruthy();
    expect(await getWatchProgress(other, "ep-1")).toBeTruthy();
  });

  it("treats an empty episode list as a zero no-op", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 10 });

    expect(await removeWatchProgress(member, { episodeIds: [] })).toBe(0);
    expect(await getWatchProgress(member, "ep-1")).toBeTruthy();
  });

  it("clears every row for one member and no one else's", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 10 });
    await recordWatchProgress(member, { episodeId: "ep-2", positionSeconds: 20 });
    await recordWatchProgress(other, { episodeId: "ep-3", positionSeconds: 30 });

    const removed = await clearWatchProgress(member);

    expect(removed).toBe(2);
    expect(await listResumableWatchProgress(member)).toEqual([]);
    expect(await getWatchProgress(other, "ep-3")).toBeTruthy();
  });

  it("is idempotent — a repeat removal removes nothing", async () => {
    await recordWatchProgress(member, { episodeId: "ep-1", positionSeconds: 10 });

    expect(await removeWatchProgress(member, { episodeIds: ["ep-1"] })).toBe(1);
    expect(await removeWatchProgress(member, { episodeIds: ["ep-1"] })).toBe(0);
  });

  it("requires a non-blank item id and trims it", () => {
    expect(removeWatchProgressQuerySchema.parse({ itemId: "  paper-1  " }).itemId).toBe("paper-1");
    expect(() => removeWatchProgressQuerySchema.parse({ itemId: "" })).toThrow();
    expect(() => parseRemoveWatchProgressQuery({ itemId: "" })).toThrow(WatchProgressError);
    expect(() => parseRemoveWatchProgressQuery({ itemId: "" })).toThrow(
      expect.objectContaining({ code: "WATCH_PROGRESS_VALIDATION_FAILED", status: 400 }),
    );
  });
});
```

Why: this pins the two delete paths and the query schema — that removal is scoped to the acting
member and the named episodes, that clear-all touches one member only, that both are idempotent, and
that a blank item id is a 400 rather than a no-op.

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/watch-progress.test.ts`

Expected output:

```
FAIL  tests/unit/watch-progress.test.ts
SyntaxError: The requested module '/src/modules/watch-progress/application/watch-progress-service.ts'
does not provide an export named 'removeWatchProgress'
```

(The named exports do not exist yet, so the whole file fails to load — proving the test exercises
code that is not there.)

### Step 3 — Implement

Modify: `src/modules/watch-progress/domain/watch-progress-errors.ts` — add the third code to the union:

```ts
export type WatchProgressErrorCode =
  | "WATCH_PROGRESS_VALIDATION_FAILED"
  | "WATCH_PROGRESS_EPISODE_NOT_FOUND"
  | "WATCH_PROGRESS_ITEM_NOT_FOUND";

export class WatchProgressError extends Error {
  constructor(
    message: string,
    public readonly code: WatchProgressErrorCode,
    public readonly status: number,
  ) {
    super(message);
    this.name = "WatchProgressError";
  }
}
```

Modify: `src/modules/watch-progress/domain/watch-progress-schemas.ts` — append:

```ts
/** The member's request to remove one research item's history from the latest resume rail. */
export const removeWatchProgressQuerySchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1, "A research item id is required.")
    .max(100, "The research item id is too long."),
});

export type RemoveWatchProgressQuery = z.infer<typeof removeWatchProgressQuerySchema>;
```

Modify: `src/modules/watch-progress/domain/watch-progress-types.ts` — add these two methods to the
`WatchProgressRepository` type, after `listResumable`:

```ts
  /**
   * Hard-deletes the member's rows for the given episodes, returning how many were removed. An empty
   * `episodeIds` is a zero no-op, and another member's rows are never touched.
   */
  removeProgressByEpisodeIds(userId: string, episodeIds: string[]): Promise<number>;
  /** Hard-deletes every row for one member, returning how many were removed. */
  clearProgress(userId: string): Promise<number>;
```

Modify: `src/modules/watch-progress/infrastructure/postgres-watch-progress-repository.ts` — add these
two methods to the object returned by `createPostgresWatchProgressRepository`, after `listResumable`:

```ts
    async removeProgressByEpisodeIds(userId, episodeIds) {
      if (episodeIds.length === 0) {
        return 0;
      }

      const result = await pool.query(
        "DELETE FROM watch_progress WHERE user_id = $1 AND episode_id = ANY($2::uuid[])",
        [userId, episodeIds],
      );

      return result.rowCount ?? 0;
    },
    async clearProgress(userId) {
      const result = await pool.query("DELETE FROM watch_progress WHERE user_id = $1", [userId]);

      return result.rowCount ?? 0;
    },
```

Modify: `src/modules/watch-progress/infrastructure/watch-progress-store.ts` — add these two methods to
the object returned by `createMemoryWatchProgressRepository`, after `listResumable`:

```ts
    async removeProgressByEpisodeIds(userId, episodeIds) {
      const scope = new Set(episodeIds);
      let removed = 0;

      for (const [key, record] of getWatchProgressStore().progress) {
        if (record.userId === userId && scope.has(record.episodeId)) {
          getWatchProgressStore().progress.delete(key);
          removed += 1;
        }
      }

      return removed;
    },
    async clearProgress(userId) {
      let removed = 0;

      for (const [key, record] of getWatchProgressStore().progress) {
        if (record.userId === userId) {
          getWatchProgressStore().progress.delete(key);
          removed += 1;
        }
      }

      return removed;
    },
```

Modify: `src/modules/watch-progress/application/watch-progress-service.ts` — extend the schema import
and append the three exports:

```ts
import {
  recordWatchProgressSchema,
  removeWatchProgressQuerySchema,
  type RemoveWatchProgressQuery,
} from "@/src/modules/watch-progress/domain/watch-progress-schemas";
```

```ts
/** Validates a history-removal query, converting a schema failure into a 400. */
export function parseRemoveWatchProgressQuery(input: unknown): RemoveWatchProgressQuery {
  return parseWatchProgressSchema(removeWatchProgressQuerySchema, input);
}

/**
 * Removes the acting member's history for the given episodes. The service takes **episode ids, not an
 * item id** — the item-to-episodes resolution stays at the composition root, exactly as the existing
 * `POST` composes `getPublishedEpisode`. Returns how many rows were removed.
 */
export async function removeWatchProgress(
  actor: WatchProgressActor,
  input: { episodeIds: string[] },
): Promise<number> {
  return getWatchProgressRepository().removeProgressByEpisodeIds(actor.id, input.episodeIds);
}

/** Clears every row of the acting member's watch history, returning how many were removed. */
export async function clearWatchProgress(actor: WatchProgressActor): Promise<number> {
  return getWatchProgressRepository().clearProgress(actor.id);
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/watch-progress.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/watch-progress.test.ts (15 tests)
Test Files  1 passed (1)
     Tests  15 passed (15)
```

(The file held **10** tests before this task, not 8 as first estimated, so the post-task count is 15.)

### Step 5 — Commit

Message:

```
feat(watch-progress): add history removal delete paths
```

Files staged: `src/modules/watch-progress/domain/watch-progress-errors.ts`,
`src/modules/watch-progress/domain/watch-progress-schemas.ts`,
`src/modules/watch-progress/domain/watch-progress-types.ts`,
`src/modules/watch-progress/infrastructure/postgres-watch-progress-repository.ts`,
`src/modules/watch-progress/infrastructure/watch-progress-store.ts`,
`src/modules/watch-progress/application/watch-progress-service.ts`,
`tests/unit/watch-progress.test.ts`

---

## Task 2: DELETE /api/watch/progress — per-title and clear-all, with the member-safe episode read

Owner: backend-implementer
Estimated: ~6 min
Depends on: Task 1

### Files

- Create: none
- Modify:
  - `src/modules/episodes/domain/episode-types.ts`
  - `src/modules/episodes/infrastructure/postgres-episode-repository.ts`
  - `src/modules/episodes/infrastructure/episode-store.ts`
  - `src/modules/episodes/application/episode-service.ts`
  - `app/api/watch/progress/route.ts`
- Test: `tests/integration/watch-progress-routes.test.ts`

### Step 1 — Write the failing test

File: `tests/integration/watch-progress-routes.test.ts`

Extend the imports:

```ts
import { NextRequest } from "next/server";

import { DELETE as removeProgressRoute, POST as recordProgressRoute } from "@/app/api/watch/progress/route";
import { listEpisodeIdsByResearchItemId } from "@/src/modules/episodes/application/episode-service";
import type { Episode } from "@/src/modules/episodes/domain/episode-types";
import {
  getMemoryEpisodeRepository,
  resetEpisodeStoreForTesting,
} from "@/src/modules/episodes/infrastructure/episode-store";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";
import {
  getMemoryWatchProgressRepository,
  resetWatchProgressStoreForTesting,
} from "@/src/modules/watch-progress/infrastructure/watch-progress-store";
```

Add these helpers beside the existing `jsonRequest` and `episode` helpers:

```ts
function deleteRequest(query = "", token?: string) {
  const request = new NextRequest(`${PROGRESS_URL}${query}`, { method: "DELETE" });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function publishedPaper(id: string) {
  await getMemoryContentRepository().createItem({
    id,
    title: `Paper ${id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: ["oceanography"],
    status: "published",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
}

async function seedProgress(userId: string, episodeId: string) {
  await getMemoryWatchProgressRepository().saveProgress({
    userId,
    episodeId,
    positionSeconds: 10,
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
}
```

Then append this describe block to the end of the file:

```ts
describe("watch progress removal route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEpisodeStoreForTesting();
    resetWatchProgressStoreForTesting();
    resetContentStoreForTesting();
  });

  it("rejects an unauthenticated delete with 401", async () => {
    const response = await removeProgressRoute(deleteRequest());

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("removes one title's history and reports the count, uncached", async () => {
    const actor = await member("01712345678");
    await publishedPaper("paper-1");
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-2", researchItemId: "paper-2" }));
    await seedProgress(actor.userId, "ep-1");
    await seedProgress(actor.userId, "ep-2");

    const response = await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token));

    expect(response.status).toBe(200);
    expect(((await response.json()) as { removed: number }).removed).toBe(1);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeUndefined();
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-2")).toBeTruthy();
  });

  it("clears the whole history when itemId is absent, uncached", async () => {
    const actor = await member("01712345678");
    await seedProgress(actor.userId, "ep-1");
    await seedProgress(actor.userId, "ep-2");

    const response = await removeProgressRoute(deleteRequest("", actor.token));

    expect(response.status).toBe(200);
    expect(((await response.json()) as { removed: number }).removed).toBe(2);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeUndefined();
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-2")).toBeUndefined();
  });

  it("rejects a present-but-blank itemId with 400 and leaves the history intact", async () => {
    const actor = await member("01712345678");
    await seedProgress(actor.userId, "ep-1");

    const response = await removeProgressRoute(deleteRequest("?itemId=", actor.token));

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "WATCH_PROGRESS_VALIDATION_FAILED",
    );
    expect(await getMemoryWatchProgressRepository().getProgress(actor.userId, "ep-1")).toBeTruthy();
  });

  it("rejects an unknown or unpublished item with 404", async () => {
    const actor = await member("01712345678");

    const unknown = await removeProgressRoute(deleteRequest("?itemId=paper-missing", actor.token));
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as ErrorPayload).error.code).toBe("WATCH_PROGRESS_ITEM_NOT_FOUND");

    await getMemoryContentRepository().createItem({
      id: "paper-draft",
      title: "Draft paper",
      abstract: "Abstract",
      summaryBn: "সারসংক্ষেপ",
      sourceLanguage: "en",
      tags: [],
      status: "draft",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const draft = await removeProgressRoute(deleteRequest("?itemId=paper-draft", actor.token));
    expect(draft.status).toBe(404);
    expect(((await draft.json()) as ErrorPayload).error.code).toBe("WATCH_PROGRESS_ITEM_NOT_FOUND");
  });

  it("is idempotent — a repeat delete removes nothing", async () => {
    const actor = await member("01712345678");
    await publishedPaper("paper-1");
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await seedProgress(actor.userId, "ep-1");

    expect(
      ((await (await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token))).json()) as {
        removed: number;
      }).removed,
    ).toBe(1);

    const repeat = await removeProgressRoute(deleteRequest("?itemId=paper-1", actor.token));

    expect(repeat.status).toBe(200);
    expect(((await repeat.json()) as { removed: number }).removed).toBe(0);
  });

  it("lists the episode ids linked to one research item, empty for an unknown item", async () => {
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-1" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-2" }));
    await getMemoryEpisodeRepository().saveEpisode(episode({ id: "ep-9", researchItemId: "paper-9" }));

    expect(await listEpisodeIdsByResearchItemId("paper-1")).toEqual(["ep-1", "ep-2"]);
    expect(await listEpisodeIdsByResearchItemId("paper-none")).toEqual([]);
  });
});
```

Why: this pins the DELETE contract — 401 unauthenticated; per-title and clear-all both return
`{ removed }` with `cache-control: no-store`; the blank-`itemId=` case is a 400 that leaves the
history intact (the destructive-mistake guard); unknown and unpublished targets are 404s; a repeat is
a zero no-op; and the member-safe episode-id read returns every linked id and `[]` for an unknown item.

### Step 2 — Run to confirm failure

Command: `npm test -- tests/integration/watch-progress-routes.test.ts`

Expected output:

```
FAIL  tests/integration/watch-progress-routes.test.ts
SyntaxError: The requested module '/app/api/watch/progress/route.ts'
does not provide an export named 'DELETE'
```

(The `DELETE` handler and the episode read do not exist yet.)

### Step 3 — Implement

Modify: `src/modules/episodes/domain/episode-types.ts` — add this method to `EpisodeRepository`, after
`listEpisodesByResearchItemIds`:

```ts
  /**
   * The ids of the episodes linked to one research item — the member-safe sibling of
   * `listEpisodesByResearchItemIds`, which is staff-gated and therefore unusable on a member route.
   * Returns **ids only** (no title, status, provider, reference, or author), so it discloses nothing
   * a published-surface reader could not already infer. `[]` for an item with no episodes.
   */
  listEpisodeIdsByResearchItemId(researchItemId: string): Promise<string[]>;
```

Modify: `src/modules/episodes/infrastructure/postgres-episode-repository.ts` — add this method to the
object returned by `createPostgresEpisodeRepository`, after `listEpisodesByResearchItemIds`:

```ts
    async listEpisodeIdsByResearchItemId(researchItemId) {
      const result = await pool.query<{ id: string }>(
        "SELECT id FROM episodes WHERE research_item_id = $1 ORDER BY id",
        [researchItemId],
      );

      return result.rows.map((row) => row.id);
    },
```

Modify: `src/modules/episodes/infrastructure/episode-store.ts` — add this method to the object returned
by `createMemoryEpisodeRepository`, after `listEpisodesByResearchItemIds`:

```ts
    async listEpisodeIdsByResearchItemId(researchItemId) {
      return Array.from(getEpisodeStore().episodes.values())
        .filter((episode) => episode.researchItemId === researchItemId)
        .map((episode) => episode.id)
        .sort();
    },
```

Modify: `src/modules/episodes/application/episode-service.ts` — add this export, after
`listEpisodesByResearchItemIds`:

```ts
/**
 * The ids of the episodes linked to one research item — the member-safe read the watch-history
 * removal composes. It deliberately takes **no actor** and returns ids only: it is the ungated
 * sibling of `listEpisodesByResearchItemIds`, which is staff-only, and it discloses nothing beyond
 * what the published surface already implies. An item with no episodes yields `[]`.
 */
export async function listEpisodeIdsByResearchItemId(researchItemId: string): Promise<string[]> {
  return getEpisodeRepository().listEpisodeIdsByResearchItemId(researchItemId);
}
```

Modify: `app/api/watch/progress/route.ts` — the complete file becomes:

```ts
import type { NextRequest } from "next/server";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import {
  getPublishedEpisode,
  listEpisodeIdsByResearchItemId,
} from "@/src/modules/episodes/application/episode-service";
import { EpisodeError } from "@/src/modules/episodes/domain/episode-errors";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import {
  watchProgressErrorResponse,
  watchProgressJson,
} from "@/src/modules/watch-progress/api/watch-progress-http";
import {
  clearWatchProgress,
  parseRecordWatchProgressInput,
  parseRemoveWatchProgressQuery,
  recordWatchProgress,
  removeWatchProgress,
} from "@/src/modules/watch-progress/application/watch-progress-service";
import { WatchProgressError } from "@/src/modules/watch-progress/domain/watch-progress-errors";

import { resolveWatchProgressActor } from "../watch-progress-actor";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveWatchProgressActor(request);
    const body = await request.json();
    const input = parseRecordWatchProgressInput(body);

    // The published check is a composition-root concern: only a published episode may receive
    // telemetry, so a draft or unknown id is never reachable through this write.
    try {
      await getPublishedEpisode(input.episodeId);
    } catch (error) {
      if (error instanceof EpisodeError) {
        throw new WatchProgressError(
          "The episode was not found.",
          "WATCH_PROGRESS_EPISODE_NOT_FOUND",
          404,
        );
      }

      throw error;
    }

    const progress = await recordWatchProgress(actor, input);

    return watchProgressJson({ progress }, { status: 200 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return watchProgressErrorResponse(error, request);
  }
}

/**
 * Removes the acting member's watch history. Two forms, selected by one rule: `?itemId=<id>` removes
 * that one title's history — validated, target-checked, then resolved to the item's episode ids —
 * while the complete absence of `itemId` clears everything. A present-but-blank `itemId=` is a
 * **400**, never a silent clear-all; that is the destructive-mistake guard, and it deliberately
 * departs from the public search routes' "blank means absent" convention, where absent harmlessly
 * means "no filter".
 *
 * Session-gated, not subscription-gated: this is a member managing their own record, the rail it
 * feeds is auth-scoped, and a lapsed member must still be able to clear their own data. Removal is a
 * hard delete — no tombstone, no audit trail of the removal itself.
 */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveWatchProgressActor(request);
    const params = request.nextUrl.searchParams;

    if (!params.has("itemId")) {
      const removed = await clearWatchProgress(actor);

      return watchProgressJson(
        { removed },
        { status: 200, headers: { "cache-control": "no-store" } },
      );
    }

    const { itemId } = parseRemoveWatchProgressQuery({ itemId: params.get("itemId") ?? "" });

    // The published check is a composition-root concern: only a published item can have history to
    // remove, so a draft or unknown id is never reachable through this delete. Mirrors the library
    // POST's `LIBRARY_ITEM_NOT_FOUND`.
    const published = await getPublishedItemsByIds([itemId]);

    if (published.length === 0) {
      throw new WatchProgressError(
        "The research item was not found.",
        "WATCH_PROGRESS_ITEM_NOT_FOUND",
        404,
      );
    }

    const episodeIds = await listEpisodeIdsByResearchItemId(itemId);
    const removed = await removeWatchProgress(actor, { episodeIds });

    return watchProgressJson(
      { removed },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return watchProgressErrorResponse(error, request);
  }
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/integration/watch-progress-routes.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/integration/watch-progress-routes.test.ts (12 tests)
Test Files  1 passed (1)
     Tests  12 passed (12)
```

(The file held 5 tests before this task and this task's describe block adds **7** — 401, per-title,
clear-all, blank-`itemId=` 400, 404, idempotency, and the member-safe episode-id read — so the
post-task count is 12. The "11" originally written here was an off-by-one in the estimate; the test
code was always the 7 cases below.)

### Step 5 — Commit

Message:

```
feat(watch-progress): add DELETE history removal route
```

Files staged: `src/modules/episodes/domain/episode-types.ts`,
`src/modules/episodes/infrastructure/postgres-episode-repository.ts`,
`src/modules/episodes/infrastructure/episode-store.ts`,
`src/modules/episodes/application/episode-service.ts`, `app/api/watch/progress/route.ts`,
`tests/integration/watch-progress-routes.test.ts`

---

## Task 3: Recommendations — query schema and parser

Owner: backend-implementer
Estimated: ~3 min
Depends on: none

### Files

- Create: none
- Modify:
  - `src/modules/content/domain/content-schemas.ts`
  - `src/modules/content/application/content-service.ts`
- Test: `tests/unit/recommendation-rail.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/recommendation-rail.test.ts`

Extend the service import:

```ts
import {
  getRecommendationsForItem,
  parseRecommendationQuery,
} from "@/src/modules/content/application/content-service";
```

Then append this describe block to the end of the file:

```ts
describe("recommendation query parsing", () => {
  it("requires a non-blank item id", () => {
    expect(() => parseRecommendationQuery({ itemId: "" })).toThrow(
      expect.objectContaining({ code: "CONTENT_VALIDATION_FAILED", status: 400 }),
    );
    expect(() => parseRecommendationQuery({})).toThrow();
  });

  it("coerces a string limit and leaves an absent limit undefined", () => {
    expect(parseRecommendationQuery({ itemId: "paper-1", limit: "12" }).limit).toBe(12);
    expect(parseRecommendationQuery({ itemId: "paper-1" }).limit).toBeUndefined();
  });

  it("rejects a non-positive or oversized limit", () => {
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "0" })).toThrow();
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "-1" })).toThrow();
    expect(() => parseRecommendationQuery({ itemId: "paper-1", limit: "21" })).toThrow();
  });
});
```

Why: this pins the query grammar — a required item id, a coerced and tightly bounded limit, and an
absent limit left for the service default.

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/recommendation-rail.test.ts`

Expected output:

```
FAIL  tests/unit/recommendation-rail.test.ts
SyntaxError: The requested module '/src/modules/content/application/content-service.ts'
does not provide an export named 'parseRecommendationQuery'
```

### Step 3 — Implement

Modify: `src/modules/content/domain/content-schemas.ts` — append:

```ts
/** The public similar-items query: a required source id and a tightly capped, optional limit. */
export const recommendationQuerySchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(1, "A research item id is required.")
    .max(100, "The research item id is too long."),
  limit: z.coerce
    .number()
    .int()
    .positive("The limit must be a positive integer.")
    .max(20, "Too many recommendations were requested.")
    .optional(),
});

export type RecommendationQueryPayload = z.infer<typeof recommendationQuerySchema>;
```

Modify: `src/modules/content/application/content-service.ts` — extend the schema import and add the
parser immediately after `getRecommendationsForItem`:

```ts
import {
  correctNotesSchema,
  createItemSchema,
  recommendationQuerySchema,
  removeItemSchema,
  reviewItemSchema,
  updateItemSchema,
} from "@/src/modules/content/domain/content-schemas";
import type { RecommendationQueryPayload } from "@/src/modules/content/domain/content-schemas";
```

```ts
/** Validates a similar-items query, converting a schema failure into a 400. */
export function parseRecommendationQuery(input: unknown): RecommendationQueryPayload {
  return parseContentSchema(recommendationQuerySchema, input);
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/recommendation-rail.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/unit/recommendation-rail.test.ts (7 tests)
Test Files  1 passed (1)
     Tests  7 passed (7)
```

### Step 5 — Commit

Message:

```
feat(content): add recommendation query schema and parser
```

Files staged: `src/modules/content/domain/content-schemas.ts`,
`src/modules/content/application/content-service.ts`, `tests/unit/recommendation-rail.test.ts`

---

## Task 4: GET /api/recommendations route

Owner: backend-implementer
Estimated: ~4 min
Depends on: Task 3

### Files

- Create:
  - `app/api/recommendations/route.ts`
  - `tests/integration/recommendations-routes.test.ts`
- Modify: none
- Test: `tests/integration/recommendations-routes.test.ts`

### Step 1 — Write the failing test

File: `tests/integration/recommendations-routes.test.ts`

```ts
import { NextRequest } from "next/server";

import { GET as recommendationsRoute } from "@/app/api/recommendations/route";
import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  getMemoryContentRepository,
  resetContentStoreForTesting,
} from "@/src/modules/content/infrastructure/content-store";

const RECOMMENDATIONS_URL = "http://localhost/api/recommendations";

type ErrorPayload = {
  error: { code: string };
};

function get(query: string) {
  return new NextRequest(`${RECOMMENDATIONS_URL}${query}`, { method: "GET" });
}

function item(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: `Title ${overrides.id}`,
    abstract: "Abstract",
    summaryBn: "সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    authorId: "author-1",
    publishedAt: "2026-01-01T00:00:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("recommendations route", () => {
  beforeEach(() => {
    resetContentStoreForTesting();
  });

  it("returns a projection of the ranked rail for a published id, cached publicly", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(item({ id: "similar", tags: ["genomics"] }));

    const response = await recommendationsRoute(get("?itemId=source"));
    const payload = (await response.json()) as { items: { id: string; title: string }[] };

    expect(response.status).toBe(200);
    expect(payload.items.map((entry) => entry.id)).toEqual(["similar"]);
    expect(Object.keys(payload.items[0]).sort()).toEqual([
      "abstract",
      "authorId",
      "id",
      "publishedAt",
      "tags",
      "title",
    ]);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=300, stale-while-revalidate=600",
    );
  });

  it("returns an empty, cached rail for an unknown or unpublished id", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "draft", status: "draft", tags: ["genomics"] }));

    const missing = await recommendationsRoute(get("?itemId=missing"));
    expect(missing.status).toBe(200);
    expect(((await missing.json()) as { items: unknown[] }).items).toEqual([]);

    const draft = await recommendationsRoute(get("?itemId=draft"));
    expect(draft.status).toBe(200);
    expect(((await draft.json()) as { items: unknown[] }).items).toEqual([]);
  });

  it("rejects a missing or malformed query with 400", async () => {
    const missing = await recommendationsRoute(get(""));
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("CONTENT_VALIDATION_FAILED");

    const overLimit = await recommendationsRoute(get("?itemId=source&limit=21"));
    expect(overLimit.status).toBe(400);
    expect(((await overLimit.json()) as ErrorPayload).error.code).toBe("CONTENT_VALIDATION_FAILED");
  });

  it("honours an explicit limit", async () => {
    const repository = getMemoryContentRepository();
    await repository.createItem(item({ id: "source", tags: ["genomics"] }));
    await repository.createItem(
      item({ id: "a", tags: ["genomics"], publishedAt: "2026-02-01T00:00:00.000Z" }),
    );
    await repository.createItem(
      item({ id: "b", tags: ["genomics"], publishedAt: "2026-03-01T00:00:00.000Z" }),
    );

    const response = await recommendationsRoute(get("?itemId=source&limit=1"));
    const payload = (await response.json()) as { items: { id: string }[] };

    expect(payload.items.map((entry) => entry.id)).toEqual(["b"]);
  });
});
```

Why: this pins the public route's shape — a projection of the existing ranker with only the six
named fields, `[]` (still 200, still cached) for an unpublished or unknown id, 400 on a malformed
query, and the `Cache-Control` directive that is the first `s-maxage` in `app/api`.

### Step 2 — Run to confirm failure

Command: `npm test -- tests/integration/recommendations-routes.test.ts`

Expected output:

```
FAIL  tests/integration/recommendations-routes.test.ts
Error: Failed to resolve import "@/app/api/recommendations/route" from
"tests/integration/recommendations-routes.test.ts"
```

(The route file does not exist yet.)

### Step 3 — Implement

Create: `app/api/recommendations/route.ts`

```ts
import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import {
  getRecommendationsForItem,
  parseRecommendationQuery,
} from "@/src/modules/content/application/content-service";

export const runtime = "nodejs";

/**
 * Public similar-items read: the existing tag-affinity rail for one published item. **No auth** —
 * the ranker reads only the published surface, so every caller gets the same body, which makes it
 * safe to cache publicly. The body is a deliberate projection of `ResearchItem` so internal fields
 * (`status`, `reviewNote`, `reviewedBy`, …) can never ride along by accident.
 *
 * An unknown or unpublished id returns `{ items: [] }` with a 200, matching what the service already
 * returns, so the CDN caches the negative result too rather than repeating the work behind a 404.
 *
 * `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` is the first `s-maxage` API
 * route in `app/api`: a JSON read with no page to hang a cache tag on is best served by a CDN
 * directive. No rate limit, consistent with the existing public `app/api/archive/search/route.ts`.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const query = parseRecommendationQuery({
      itemId: params.get("itemId") ?? "",
      limit: params.get("limit") ?? undefined,
    });

    const items = await getRecommendationsForItem(query.itemId, { limit: query.limit });

    return contentJson(
      {
        items: items.map((item) => ({
          id: item.id,
          title: item.title,
          abstract: item.abstract,
          tags: item.tags,
          authorId: item.authorId,
          publishedAt: item.publishedAt,
        })),
      },
      { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (error) {
    return contentErrorResponse(error, request);
  }
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/integration/recommendations-routes.test.ts` (same as Step 2)

Expected output:

```
 ✓ tests/integration/recommendations-routes.test.ts (4 tests)
Test Files  1 passed (1)
     Tests  4 passed (4)
```

### Step 5 — Commit

Message:

```
feat(content): expose recommendations rail over HTTP
```

Files staged: `app/api/recommendations/route.ts`,
`tests/integration/recommendations-routes.test.ts`

---

## Green gate

After all four tasks, the whole-tree gate must pass — a change that leaves the tree red is not
finished:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

No migration is authored (the work is application-only), and no new runtime dependency is added. Both
new contracts are additive: the `WATCH_PROGRESS_ITEM_NOT_FOUND` error code, the two schemas
(`removeWatchProgressQuerySchema`, `recommendationQuerySchema`), and the three new repository methods.
No existing signature changes.

## Acceptance

- `DELETE /api/watch/progress?itemId=<published id>` returns `200 { removed: n }` and removes only
  that title's episodes from the caller's history; an unknown or unpublished id is a 404; a blank
  `itemId=` is a 400 that leaves the history intact; a repeat is `{ removed: 0 }`.
- `DELETE /api/watch/progress` (no parameter) returns `200 { removed: n }` and clears the caller's
  history only.
- Both DELETE forms carry `cache-control: no-store`.
- `GET /api/recommendations?itemId=<published id>` returns the six-field projection for a published
  id, `{ items: [] }` for an unpublished or unknown id, `400` on a malformed query, and carries
  `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`.
- The four gate commands pass.

## Non-goals (from the spec, restated so scope does not drift)

- No UI. No "Remove from Continue Watching" control, no history screen.
- No change to playback gating; the reference's boolean `subscription_status` is not adopted.
- No personalised recommendations — the ranker stays item→similar.
- No soft delete or tombstone, and no removal audit trail.
- No port of anything in the reference's defect list, and no fixtures from it.
- No change to `saved_items` (the watchlist).
