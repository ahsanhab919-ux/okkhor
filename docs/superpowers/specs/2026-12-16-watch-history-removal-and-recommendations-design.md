# Watch-History Removal & Recommendations Endpoint — Design

- **Date:** 2026-12-16
- **Status:** Approved (design), pending implementation plan
- **Scope:** Two member/public HTTP capabilities, plus the member-safe reads they depend on. No schema change, no migration, no UI.
- **Environment:** Local dev (`http://localhost:3000`) against the local Supabase stack (`WATCH_PROGRESS_STORAGE_DRIVER` unset → Postgres when `DATABASE_URL` is set; the test suite runs the in-memory driver).
- **Source of the gaps:** `Xaverick/NetflixAPI` (Express + Mongoose), studied as a **negative reference**. This design closes the two gaps that study exposed. Nothing is ported from it.

## 1. Problem

Okkhor was compared, surface by surface, against `Xaverick/NetflixAPI` to answer "what can we adapt from this into okkhor". The comparison produced a negative result: on every axis that reference was consulted for — a relational domain model with strict foreign keys, server-derived identity, Zod validation, caching, subscription gating at the boundary — okkhor is already a superset, and copying any part of the reference would be a regression.

The study did expose two genuine gaps in okkhor, both confirmed in source rather than assumed:

1. **A member cannot remove a title from their watch history.** `src/modules/watch-progress/application/watch-progress-service.ts` exposes five functions (`recordWatchProgress`, `getWatchProgress`, `listResumableWatchProgress`, `summarizeWatchRange`, `listWatchRetentionCohorts`) and **no delete path of any kind**. Once a title is in Continue Watching, it stays there forever.
2. **The recommendations ranker has no HTTP endpoint.** `getRecommendationsForItem` (`src/modules/content/application/content-service.ts`) is a working tag-affinity ranker reached only by server components. No route, no client access.

This spec closes both, and nothing else.

## 2. Why nothing is ported from the reference

Recorded so the decision is not re-litigated. Each item is a defect in the reference, verified in its source:

| Reference behaviour | Consequence |
|---|---|
| `controllers/mediaController.js` — watchlist guard tests `.includes(mediaid)` against a `.populate()`d array of documents | Add-to-watchlist can **never** succeed; the 400 branch always fires |
| `middleware.js` `isLoggedIn` verifies the JWT but never compares `decoded.id` to `req.params.id` | IDOR on every media route |
| `controllers/paymentGateway.js` — `POST /payment` has no auth middleware and no signature check | Anyone can set `subscription_status = true` from a request body |
| `models/mediaModel.js` — `getMediaById` returns `movie_stream` to any logged-in user | Paywall leaks at the title detail route |
| `routes/mediaRoutes.js` — watchlist removal is a `GET` | State change on a safe method (prefetcher/crawler reachable) |
| `app.js` — `cors({ origin: true, credentials: true })` | Reflects any origin with credentials |
| `models/seasonSchema.js`, `models/episodeSchema.js` — `tvshow_season` is a bare `String` (`"strangerthingsSeason2"`) | No referential integrity |
| `controllers/mediaController.js` `recommend` — O(n²) N+1 loop over a single `genre[0]`, with the same ObjectId-vs-string dedupe bug | Slow and partly dead code |
| `getMedia` unpaginated; search via raw `$regex` | Unbounded response, no index use |

Its seed data is generic Hollywood metadata (Stranger Things, Inception, The Dark Knight, …) and nothing educational or Bangla, so **no fixtures are borrowed either**. The only thing worth taking from the reference is the gap list itself.

## 3. Locked decisions

| Decision | Choice | Rationale |
|---|---|---|
| **Scope** | Close the two real gaps only | The rest of the reference is "already covered, do not port" (§2) |
| **Gap 1 — removal scope** | Per-title **and** clear-all | Both are the gestures a member actually expects: "remove this from Continue Watching" and "clear my viewing history" |
| **Gap 1 — implementation shape** | Batch delete by episode ids, composed in the route | Keeps each module ignorant of the other's topology and keeps both storage drivers working |
| **Gap 1 — delete mode** | **Hard delete** | Pure application change: no migration. A tombstone would also fight the sticky-completion upsert (`COALESCE(EXCLUDED.completed_at, watch_progress.completed_at)`) and force every existing read to learn to exclude it |
| **Gap 1 — gating** | Session required, **subscription not** | A member managing their own record. The rail it feeds is auth-scoped, watchlist writes (`saved_items`) are auth-only, and a lapsed member must still be able to clear their own data. Subscription gating stays where it already is: on playback |
| **Gap 2 — shape** | Thin public cacheable `GET /api/recommendations` | Exposes the existing ranker as-is. No new ranking logic, no new module |
| **Schema** | **No migration** | `watch_progress` already carries the right keys (§4) |

## 4. Domain model — no schema change

Verified against `supabase/migrations/20261207100122_okkhor_baseline.sql`:

- `watch_progress` has **PRIMARY KEY (user_id, episode_id)**, `watch_progress_user_id_fkey → auth_users(id) ON DELETE CASCADE` and `watch_progress_episode_id_fkey → episodes(id) ON DELETE CASCADE`, plus `watch_progress_resume_idx (user_id, updated_at DESC)` — the index the clear-all and per-title deletes both ride.
- There is **no item-level row**: watch history is recorded per episode. `episodes.research_item_id` (text, NOT NULL) is the link to `content_items.id`.

So "remove this title from my history" is not a row delete — it is "delete this member's rows for every episode belonging to that item". That mapping is the only reason this change touches the episodes module at all, and it needs no schema work.

Identity is server-derived throughout. `resolveWatchProgressActor` reads only `ACCESS_TOKEN_COOKIE` and verifies the JWT (`getSessionFromAccessToken`). **No endpoint in this design reads a user id from a path, query, or body parameter** — the IDOR class the reference suffers at every media route is structurally impossible here.

## 5. Gap 1 — history removal

### 5.1 Module additions

Two additions, each implemented on **both** storage drivers, because the suite runs the in-memory driver whenever `NODE_ENV=test` or `WATCH_PROGRESS_STORAGE_DRIVER=memory`.

**Episodes module — a member-safe id read.**

- `EpisodeRepository.listEpisodeIdsByResearchItemId(researchItemId: string): Promise<string[]>` added to the repository type, implemented in the Postgres repository (`SELECT id FROM episodes WHERE research_item_id = $1 ORDER BY id`) and in the memory store (filter the store by `researchItemId`, project `id`).
- A service export that takes **no actor**. It is deliberately the ungated sibling of `listEpisodesByResearchItemIds`, which is staff-only (`canPrepareEpisodes` / `canReviewEpisodes`) and therefore unusable on a member route. It returns **ids only** — no title, status, provider, reference, or author — so it discloses nothing a published-surface reader could not already infer. Documented as such on the function.

**Watch-progress module — the deletes.**

- `WatchProgressRepository.removeProgressByEpisodeIds(userId: string, episodeIds: string[]): Promise<number>` and `clearProgress(userId: string): Promise<number>`, both returning the number of rows removed. Postgres: `DELETE FROM watch_progress WHERE user_id = $1 AND episode_id = ANY($2::uuid[])` and `DELETE FROM watch_progress WHERE user_id = $1`. Memory: delete the `userId:episodeId` keys and count them.
- Service: `parseRemoveWatchProgressQuery(input)`, `removeWatchProgress(actor, { episodeIds })`, `clearWatchProgress(actor)`. The service takes **episode ids, not an item id** — the item→episodes resolution stays at the composition root, exactly as the existing `POST` composes `getPublishedEpisode`. That is what keeps the module boundary intact.
- `removeWatchProgressQuerySchema` alongside `recordWatchProgressSchema`.
- New code `WATCH_PROGRESS_ITEM_NOT_FOUND` added to the `WatchProgressErrorCode` union.

### 5.2 `DELETE /api/watch/progress?itemId=<id>` — remove one title

Added to the existing `app/api/watch/progress/route.ts`, beside the current `POST`. `runtime = "nodejs"`.

| Step | Behaviour |
|---|---|
| Identity | `resolveWatchProgressActor(request)`. Missing or invalid token → **401** `AUTH_UNAUTHORIZED` |
| Validation | `itemId` required, `z.string().trim().min(1).max(100)`. Missing or blank → **400** `WATCH_PROGRESS_VALIDATION_FAILED` |
| Target check | `getPublishedItemsByIds([itemId])` returns nothing → **404** `WATCH_PROGRESS_ITEM_NOT_FOUND`. Mirrors the library `POST`'s `LIBRARY_ITEM_NOT_FOUND`. A composition-root concern: drafts and unknown ids are unreachable |
| Resolve | `listEpisodeIdsByResearchItemId(itemId)` |
| Delete | `removeWatchProgress(actor, { episodeIds })` |
| Success | **200** `{ removed: <number> }`, `cache-control: no-store` |
| Idempotent | A title with no history → **200** `{ removed: 0 }`, never 404. An empty `episodeIds` is a 0 no-op |

### 5.3 `DELETE /api/watch/progress` — clear all

Same route file, no query parameter. Same identity gate; no target check (there is nothing to validate). Calls `clearWatchProgress(actor)`. **200** `{ removed: <number> }`, `cache-control: no-store`. Idempotent.

**Which form the request selects** is decided by one rule, stated here because getting it wrong would be destructive: the per-title delete runs when `itemId` is present **and non-blank**; a present-but-blank `itemId=` is a **400** `WATCH_PROGRESS_VALIDATION_FAILED`, *not* a silent clear-all. Only the complete absence of the parameter runs clear-all. This deliberately departs from the `readParam` convention used by the public search routes, where a blank value is treated as absent — there, "absent" means "no filter", which is harmless; here it would mean "delete everything".

Removal is a hard delete (§3), so a removed row is gone; there is no tombstone and no audit trail of the removal itself. This is the deliberate consequence of the no-migration rule, and it is recorded here rather than discovered later.

Both deletes are cookie-authenticated and use the `DELETE` method, which an HTML form cannot issue. That is the same CSRF posture the existing library `DELETE` routes already carry; this design neither improves nor weakens it, and does not introduce a new exposure.

## 6. Gap 2 — recommendations endpoint

`GET /api/recommendations?itemId=<id>&limit=<n>` — new file `app/api/recommendations/route.ts`, `runtime = "nodejs"`.

- **No auth.** The ranker reads only the published surface, so the response body is identical for every caller and safe to cache publicly.
- `recommendationQuerySchema` in `src/modules/content/domain/content-schemas.ts`: `itemId` required `z.string().trim().min(1).max(100)`; `limit` optional `z.coerce.number().int().positive().max(20)`. The runaway-guard is deliberate: the service would clamp to `MAX_CONTENT_PAGE_SIZE` (50), but no caller needs more than 20 similar items and a tighter cap keeps the body bounded.
- `parseRecommendationQuery(input)` in `content-service.ts`, converting a `ZodError` into `ContentError(detail, "CONTENT_VALIDATION_FAILED", 400)` — the same shape as `parseSaveItemInput`. The existing `getRecommendationsForItem(itemId, { limit })` is then called **unchanged**.
- **200** body: `{ items: [{ id, title, abstract, tags, authorId, publishedAt }] }` — a deliberate projection rather than the raw `ResearchItem`, so internal fields (`status`, `reviewNote`, `reviewedBy`, …) can never ride along by accident.
- Unknown or unpublished `itemId` → **200** `{ items: [] }`, matching what the service already returns, so the CDN caches the negative result too rather than a 404 that repeats the work.
- Errors use `contentErrorResponse` / `contentJson`.
- `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`. This is the **first `s-maxage` API route in `app/api`** — a one-file new convention. Public-surface caching elsewhere in okkhor is page-level (the incremental cache handler with tags); a route-level CDN directive is the right tool for a JSON read that has no page to hang a tag on.
- **No rate limit**, consistent with the existing public `app/api/archive/search/route.ts`. The ranker costs up to `MAX_RECOMMENDATION_TAGS` (5) repository reads per call; the `s-maxage` edge cache absorbs repeat traffic.

## 7. Files

**Gap 1**

| File | Change |
|---|---|
| `src/modules/watch-progress/domain/watch-progress-errors.ts` | Add `WATCH_PROGRESS_ITEM_NOT_FOUND` to the code union |
| `src/modules/watch-progress/domain/watch-progress-schemas.ts` | Add `removeWatchProgressQuerySchema` |
| `src/modules/watch-progress/domain/watch-progress-types.ts` | Add `removeProgressByEpisodeIds`, `clearProgress` to `WatchProgressRepository` |
| `src/modules/watch-progress/infrastructure/postgres-watch-progress-repository.ts` | Implement both deletes |
| `src/modules/watch-progress/infrastructure/watch-progress-store.ts` | Implement both deletes (memory driver) |
| `src/modules/watch-progress/application/watch-progress-service.ts` | Add `parseRemoveWatchProgressQuery`, `removeWatchProgress`, `clearWatchProgress` |
| `src/modules/episodes/domain/episode-types.ts` | Add `listEpisodeIdsByResearchItemId` to `EpisodeRepository` |
| `src/modules/episodes/infrastructure/postgres-episode-repository.ts` | Implement it |
| `src/modules/episodes/infrastructure/episode-store.ts` | Implement it (memory driver) |
| `src/modules/episodes/application/episode-service.ts` | Add the member-safe `listEpisodeIdsByResearchItemId` export |
| `app/api/watch/progress/route.ts` | Add `DELETE` (both the `?itemId=` and no-parameter forms) |

**Gap 2**

| File | Change |
|---|---|
| `src/modules/content/domain/content-schemas.ts` | Add `recommendationQuerySchema` |
| `src/modules/content/application/content-service.ts` | Add `parseRecommendationQuery` |
| `app/api/recommendations/route.ts` | New route |

**Tests** (extending existing suites; one new file)

| File | Change |
|---|---|
| `tests/unit/watch-progress.test.ts` | Removal and clear-all cases |
| `tests/integration/watch-progress-routes.test.ts` | `DELETE` contracts |
| `tests/unit/recommendation-rail.test.ts` | Query-parsing cases |
| `tests/integration/recommendations-routes.test.ts` | New |

The fourteen source files are the dual-driver plus composition-root pattern, not scope creep. Reducing the count would mean collapsing the storage drivers (rejected: it would break the DB-free test path) or moving the item→episodes join into the watch-progress module (rejected: §3, shape B).

## 8. Testing

- **Repository / service, memory driver** (`tests/unit/watch-progress.test.ts`): `removeProgressByEpisodeIds` deletes only the matching `(user, episode)` rows and leaves other members' rows untouched; `clearProgress` removes all of one member's rows only; both return the true count; an empty `episodeIds` array is a 0 no-op.
- **Episodes read**: `listEpisodeIdsByResearchItemId` returns every linked episode's id, and `[]` for an unknown item.
- **Route contracts** (`tests/integration/watch-progress-routes.test.ts`): 401 unauthenticated; 400 missing `itemId`; **400 for a present-but-blank `itemId=` with the member's history still intact afterwards** (§5.3 — the destructive-mistake guard); 404 unknown or unpublished item; 200 `{ removed: n }` per-title; 200 `{ removed: n }` clear-all; `{ removed: 0 }` on a repeat call; `cache-control: no-store` present on both.
- **Query parsing** (`tests/unit/recommendation-rail.test.ts`): missing `itemId` → 400; `limit=0`, `limit=-1`, `limit=21` rejected; `limit` absent → the service default (6).
- **Recommendations route** (`tests/integration/recommendations-routes.test.ts`, new): 200 projection shape; `[]` for an unpublished id; 400 on a malformed query; the `Cache-Control` header asserted.

## 9. Rollout & acceptance

**One wave.** These two endpoints are independent and small; splitting them would create a sequencing problem (two changes to the same watch-progress route file) for no benefit.

- **Green gate** — `npm run typecheck` · `npm run lint` · `npm test` · `npm run docs:check`. A change that leaves the tree red is not finished.
- **No migration is authored** — the work is application-only, and the green gate is expected to require no schema step.
- **No new runtime dependency.**
- **Additive contracts only** — the new error code, the two schemas, and the repository methods are additions; no existing signature changes.
- **Bounded diffs** — the table in §7 governs the diff; it does not wander past it.
- **Acceptance** — both `DELETE` forms behave as in §5.2/§5.3 against a seeded member with history; `GET /api/recommendations` returns the projection for a published id, `[]` for an unpublished one, and carries the cache header; the green gate passes.

## 10. Non-goals

- No UI. The "Remove from Continue Watching" control and any history screen that calls these endpoints are separate work.
- No change to playback gating. `authorizePlayback` already enforces membership **and** tier **and** the atomic concurrency cap; the reference's boolean `subscription_status` adds nothing there and is not adopted.
- No personalised recommendations. The existing ranker is **item→similar**. The reference's `/media/recommend/:userid` was personalised — different work with different auth and caching rules, and explicitly out of scope.
- No soft delete / tombstone, no removal audit trail (§5.3).
- No port of anything in §2, and no fixtures from the reference.
- No change to `saved_items` (the watchlist). Add/remove/toggle there already exists behind auth-only library routes.

## 11. References

- Reference studied (negative reference): `Xaverick/NetflixAPI` — Express + Mongoose, 22 files, no tests, no validation, no migrations.
- Existing route and precedent: [`app/api/watch/progress/route.ts`](../../../app/api/watch/progress/route.ts), [`app/api/library/items/[id]/route.ts`](../../../app/api/library/items/%5Bid%5D/route.ts), [`app/api/library/items/route.ts`](../../../app/api/library/items/route.ts).
- Ranker and its projection source: [`src/modules/content/application/content-service.ts`](../../../src/modules/content/application/content-service.ts).
- Watch-progress module: [`src/modules/watch-progress/application/watch-progress-service.ts`](../../../src/modules/watch-progress/application/watch-progress-service.ts).
- Gating chain for playback (unchanged, cited for contrast): [`app/api/media/playback-authorization.ts`](../../../app/api/media/playback-authorization.ts).
- Schema: `supabase/migrations/20261207100122_okkhor_baseline.sql` (`watch_progress`, `episodes`).
