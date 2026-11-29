# Thread Saves Slice

- Status: `Implemented` (thirtieth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-004` (Persistence Driver Selection), `ADR-009` (NB-UX)
- Related slice notes: `community-ranking-slice.md`, `community-slice.md`, `library-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [community-ranking-slice.md](community-ranking-slice.md)

## 1. Purpose

The Stitch design system's **"Community Hub - Okkhor Desktop"** screen
(`design-screens/community.html`) carries a **"Save"** action on each discussion card — a member
bookmarks a thread to read or return to it later. The community ranking slice built the card's
arrows, score, sorts, and rail, but left that action unresolved:

> "- **saves / bookmarks** — the Stitch card's "Save" action needs a saved-thread record the
> `library` module does not hold (it stores research items, not threads); deferred as its own work."
> ([community-ranking-slice.md](community-ranking-slice.md) §4)

and, in its resolution:

> "5. **"Save" and "Share Artifact" stay out.** A saved **thread** needs a record the `library`
> module does not hold, and there is no shareable artifact yet; both are deferred rather than
> faked (§4)." (community-ranking-slice.md §13.5)

The library slice made the same boundary explicit from the other side — its saved-items collection
holds **research items only**:

> "1. **Scope — research items only.** A save points at a published research item; community threads
> are not savable in this slice. The library is a comprehension reading list."
> ([library-slice.md](library-slice.md) §13.1)

So `/community` still ships a card surface whose Save control has no home. This document is the
design/architecture note and Definition of Ready for the **thirtieth product slice — thread
saves / bookmarks** — which gives that action a real backing:

- a **save** on a thread (saved / not saved), one row per member per thread;
- a **derived, viewer-scoped** saved flag on every thread card, seeded in one query — never a
  stored counter;
- a **`?saved=1` filter** on the hub that lists the caller's saved threads, mirroring the existing
  `?sort=` server-rendered filter.

It is a **single-module, one-migration slice.** It extends the existing `community` module, adds
one table, one endpoint, and one client island — and nothing else. `library` is **not** widened.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A signed-in member saves a thread from the hub, sees each card's saved state, and can filter the hub to just their saved threads — with the save persisted across sessions (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `community` module (already built — `CommunityThread`/`CommunityThreadSummary`, the keyset list, the sort control, the vote island, the driver selector); the existing hub page chrome (`hub`, `hub-grid`, `hub-feed`, `discussion-list`, `discussion-card`, `hub-sorts` — all already built); the identity session join already resolved in `app/community-session.ts` (§5) |
| Risk level understood | **Low** — one new table and one self-scoped write path, no new role and no new privilege boundary; the one subtlety is that a saved list is **private to the caller** (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** Make "Save" real. A signed-in member opens `/community`, taps **Save** on a thread
card, and the card flips to **Saved** — the state comes back from the server, so a reload keeps it.
They can open **`/community?saved=1`** to read only their saved threads, newest-saved first, and
unsave one to drop it from that list. A signed-out visitor reads the same hub with the Save control
offering a sign-in instead. Saving is durable and private: only the member who saved a thread ever
sees it in their saved list.

Acceptance criteria:

- [ ] `community_thread_saves` stores one row per `(thread_id, user_id)` via a migration with a
      working `down`; saving an already-saved thread adds no second row.
- [ ] `POST /api/community/threads/[id]/save` saves or unsaves a thread and returns the caller's
      resulting saved state; the write is **idempotent** — the caller sends the intended final
      state, so a retried request is a no-op.
- [ ] Every thread card carries a **derived, viewer-scoped** saved flag (`savedByViewer`), seeded
      in **one** query for the whole list — never a stored counter, and `false` for a signed-out
      reader.
- [ ] `/community?saved=1` renders only the caller's saved threads (visible-only), newest-saved
      first; without the parameter the hub is unchanged.
- [ ] Unauthenticated requests to the save endpoint return `401`; an unknown or **hidden** thread
      returns `404`; a missing or non-boolean `saved` value returns `400`.
- [ ] The save is **self-scoped**: the member id is taken from the session, never from the body, so
      one member can never read or change another member's saves.
- [ ] Unit tests cover the save schema, the save/unsave use case, the viewer-save seed, the saved
      filter read, and the memory repository; integration tests cover the save route.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- one new table (`community_thread_saves`) and its migration
- new domain vocabulary: `ThreadSave`, `ThreadSaveInput`, `ThreadSaveResult`; the
  `savedByViewer` viewer flag on the rendered card and the `listThreadSavesByUser` /
  `listThreadsSavedByUser` repository reads
- one write use case (`setThreadSave`) and two reads (`listViewerThreadSaves`,
  `listSavedThreads`)
- one endpoint (`POST /api/community/threads/[id]/save`)
- one client island (`thread-save-controls.tsx`) mounted by the server-safe `thread-list.tsx`
- a `?saved=1` server-rendered filter on `/community`

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **saved-thread notifications** — no "a thread you saved was updated" alert ships; the inbox is
  left to the notification slices and the save is a silent bookmark.
- **"Save" on a reply** — the Stitch card saves a **thread**; a saved-reply record is a different
  relation and is deferred rather than half-built.
- **cross-device sync** — nothing to add: a save is a durable server row, so it is already the same
  on every device the member signs in from.
- **a "saves count" / popular-threads signal** — how many members saved a thread is **not** shown
  and **not** aggregated; a save is private and reveals no score.
- **folders, notes, tags, or manual ordering** of a member's saved threads — the filter is a single,
  newest-saved-first list (`library-slice.md` §4 defers the same for items).
- **widening `library`** — the library stays scoped to saved research items; a saved **thread** is
  `community`'s record (§13 decision 1).
- **pagination of the saved filter** — the filter is a single capped list, not cursor-paginated,
  matching how the hub's default page is bounded.

Keeping the slice to a thread-level bookmark, a viewer-scoped flag, and one filter keeps it on
`ADR-004` and triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

The slice **extends** the existing `community` domain (`src/modules/community/domain/`) with one
new type and one schema; it reuses `CommunityThread`/`CommunityThreadSummary` unchanged.

New vocabulary in `community-types.ts`:

| Type | Fields |
| --- | --- |
| `ThreadSave` | `threadId`, `userId`, `savedAt` — the bookmark relation; the pair `(threadId, userId)` is its identity |
| `ThreadSaveInput` | `{ saved: boolean }` — the member's intended final state |
| `ThreadSaveResult` | `{ threadId, saved: boolean }` (the save write's reply) |

`CommunityRepository` gains `setThreadSave`, `clearThreadSave`, `listThreadSavesByUser`, and
`listThreadsSavedByUser`; `CommunityStore` gains `threadSaves: Map<string, ThreadSave>`, keyed
`${threadId}:${userId}` so one save per member per thread is structural, mirroring the composite
primary key. `ListThreadsOptions` is reused unchanged.

New in `community-schemas.ts`:

```ts
export const threadSaveSchema = z.object({
  saved: z.boolean({ message: "A save must be true (save) or false (remove)." }),
});
```

Repository additions:

| Method | Contract |
| --- | --- |
| `setThreadSave(save: ThreadSave)` | Idempotent insert on `(threadId, userId)`; never duplicates |
| `clearThreadSave(threadId, userId)` | Removes the save; a no-op when there is none |
| `listThreadSavesByUser(userId, threadIds)` | The caller's saves across `threadIds` — the one-query viewer seed |
| `listThreadsSavedByUser(userId, options)` | The caller's saved threads as summaries, visible-only, `savedAt` descending then `threadId` descending, truncated to `limit` — the `?saved=1` read |

Notes:

- The **saved flag is derived and viewer-scoped, never stored** — the same discipline as `score`
  and `replyCount`. The hub seeds it in **one** query through `listViewerThreadSaves` (mirroring
  `listViewerThreadVotes`), and each card renders
  `savedByViewer = viewerSaves[thread.id] ?? false`. `listThreads` is **not** widened with a viewer,
  so a summary stays viewer-agnostic exactly as it is for the vote
  (`community-ranking-slice.md` §9).
- A save is **idempotent**: the caller sends the intended final state, not a toggle. `{ saved: true }`
  is an insert that does nothing when the row exists; `{ saved: false }` is a delete that is a no-op
  when the row is absent — so a retried request leaves the stored state unchanged
  (`community-ranking-slice.md` §5, `library-slice.md` §9).
- The save carries **no surrogate id**: the relation is identified by the
  `(threadId, userId)` pair, so the in-memory map is keyed by the pair and the table's primary key
  is the composite (`library-slice.md` §5).
- `savedAt` is stamped server-side at save time and preserved on a re-save (an existing row is left
  untouched), so the "newest-saved first" order stays meaningful.

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). The write requires an authenticated session and no role.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/community/threads/[id]/save` | Save or unsave the caller's thread bookmark | authenticated |

### 6.1 `POST /api/community/threads/[id]/save`

- **Request:** `{ "saved": true | false }`. `true` saves the thread for the caller; `false` removes
  it. The member is the session user — the body never supplies an identity. Any other value fails
  validation. The caller sends the intended **final** state, so the write is idempotent.
- **Success** `200`: `{ "save": { "threadId": "…", "saved": true } }`. `saved` is the caller's
  resulting state (`true` saved, `false` removed).
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400 — a missing or
  non-boolean `saved`), `COMMUNITY_THREAD_NOT_FOUND` (404 — unknown or hidden thread),
  `COMMUNITY_UNKNOWN` (500).

### 6.2 `GET /api/community/threads` (unchanged)

The member list endpoint keeps its path, query (`?limit=&cursor=&sort=`), and success shape. It does
**not** gain a `saved` parameter: the saved filter is a **page-level** server-rendered view (§8),
reading the caller's saves through the in-process `listSavedThreads` use case, exactly as `/learning`
reads `listPublishedCurriculumUnits` at the composition root rather than through a new query
parameter.

### 6.3 Error codes

**No new codes.** The save write reuses the existing `COMMUNITY_VALIDATION_FAILED` (400) and
`COMMUNITY_THREAD_NOT_FOUND` (404) from `community-errors.ts`; `COMMUNITY_UNKNOWN` (500) is the
fallback.

## 7. Authorization Model

- **Members only.** The save endpoint requires an authenticated session and has no role
  requirement (learners, scholars, and admins all save), enforced in the application layer, not only
  in the UI (`ADR-001`). The hub is already behind the `/community/:path*` middleware matcher, so a
  signed-out visitor cannot reach the write.
- **Self-scoped write.** The member id is the session user; a member can only save or unsave **their
  own** bookmark — there is no id in the body to spoof. A member holds at most one row per thread
  (the composite primary key), so a save can never be double-stored.
- **A saved list is private.** Only the caller ever sees their saved threads; the `?saved=1` read is
  scoped to the session member and there is no endpoint that returns another member's saves.
- **Hidden means hidden.** The saved filter and the one-query seed are **visible-only**: a thread
  that a moderator hid is omitted, and saving a hidden or unknown thread is a `404` — the same
  answer a member read gives (`community-moderation-slice.md` §7).
- **Composition root.** The acting member is resolved in `app/**`
  (`app/community-session.ts` / the save route's `resolveCommunityActor`) and passed in as
  `{ id, roles }`; the community module imports identity **types only**.

## 8. Module Placement and Dependencies

```
src/modules/community/
  domain/         community-types.ts       (change: + ThreadSave/ThreadSaveInput/ThreadSaveResult,
                                            the viewer flag, and the four repository methods)
                  community-schemas.ts     (change: + threadSaveSchema)
  application/    community-service.ts     (change: + setThreadSave, listViewerThreadSaves,
                                            listSavedThreads)
  infrastructure/ community-store.ts       (change: + threadSaves map + save reads)
                  postgres-community-repository.ts (change: + saves table reads/writes)
  ui/             thread-save-controls.tsx (new: "use client" save island)
                  thread-list.tsx          (change: renders the save island + `viewerSaves`)
app/
  api/community/threads/[id]/save/route.ts (new: the save endpoint)
  community/page.tsx                       (change: + `?saved=1` filter + save island wiring)
migrations/20261129210000_create_community_thread_saves.cjs (new)
```

- **No new module and no new edge.** The save lives in the existing `community` module; the module
  still imports no other domain module (its only edge remains `platform`, the shared Postgres pool
  config) and identity **types only** (`UserRole`). The identity join (author display names) stays
  in `app/community/page.tsx`, the only composition root. Nothing here touches the `library` module
  or its `saved_items` table.
- **One new client island.** `thread-save-controls.tsx` is a `"use client"` island mounted by the
  server-safe `ThreadList` alongside `ThreadVoteControls`; the page stays a server component. It
  owns one boolean and one fetch, applying the server's returned `saved` in place (mirroring
  `thread-vote-controls.tsx`); on the `?saved=1` view it also refreshes the server-rendered list so
  an unsaved card drops out (mirroring `library`'s remove island). The client inventory grows by one
  ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **The saved filter is a server-rendered link.** `/community?saved=1` is read by the page and
  rendered as a link, exactly like `/community?sort=` and `/learning?level=`; no new client code.
- **No middleware change.** `/community` and its sub-routes are already gated by the existing
  `/community/:path*` matcher; the new endpoint lives under the same prefix.

## 9. Persistence and Migration

New migration `migrations/20261129210000_create_community_thread_saves.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the index then the table):

### 9.1 `community_thread_saves`

| Column | Type | Constraints |
| --- | --- | --- |
| `thread_id` | `text` | not null |
| `user_id` | `text` | not null |
| `saved_at` | `text` | not null |

Composite primary key `(thread_id, user_id)` — the pair is the identity of a save, so a member holds
at most one save per thread and a duplicate is impossible at the database. Index
`community_thread_saves_user_id_saved_at_thread_id_idx` on `(user_id, saved_at, thread_id)` to
support the newest-saved-first saved list (the same shape as the library's
`(user_id, saved_at, item_id)` index); the primary key already covers the `thread_id` lookup. There
is **no cross-table foreign key** — `thread_id` and `user_id` store bare ids as `text` (matching
`voter_id`/`author_id`/`moderated_by`), so modules stay decoupled. The table is brand-new, so the
migration rewrites no existing row and adds no lock beyond the `create table`.

**Writes.** Saving is an idempotent insert —
`INSERT … ON CONFLICT (thread_id, user_id) DO NOTHING` — and unsaving is a plain
`DELETE … WHERE thread_id = $1 AND user_id = $2`. The one-query viewer seed is
`SELECT * FROM community_thread_saves WHERE user_id = $1 AND thread_id = ANY($2::text[])`
(mirroring `listThreadVotesByVoter`). The `?saved=1` read is a
`community_thread_saves ⨝ community_threads` join, visible-only on the thread, ordered
`saved_at DESC, thread_id DESC` and limited; each row carries the same derived `reply_count` /
`score` subqueries the other list reads use.

Driver selection is unchanged: `COMMUNITY_STORAGE_DRIVER=auto|memory|postgres`.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a save is a pair of ids and a timestamp.
- **`ADR-005` (Redis)** — no new ephemeral state; saving is not rate-limited in this slice.
- **`ADR-006` (Qdrant)** — the saved filter is a self-scoped metadata read, not semantic search.
- **`ADR-007` (offline)** — the hub is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (a new table), `ADR-001` (module boundaries — one module widened, the join at
the composition root), and `ADR-009` (the card's Save control the screen aligns).

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/thread-saves.test.ts`): the save schema accepts `true`/`false` and rejects
  anything else; `setThreadSave` saves, re-saves idempotently (one row), unsaves, and returns the
  caller's resulting `saved`; an unknown or hidden thread is `404`; `listViewerThreadSaves` returns a
  keyed map (and `{}` for no ids); `listSavedThreads` is newest-saved-first, truncated, visible-only,
  and omits a thread a moderator hid; the memory repository round-trips a save and derives the saved
  set.
- **Integration** (`tests/integration/thread-saves-routes.test.ts`): the save route returns `401`
  unauthenticated, saves then unsaves idempotently (a repeat adds no row), returns `400` for a
  missing/non-boolean `saved` and `404` for an unknown thread; the saved list is scoped to the
  caller (member B never sees member A's saves).
- **Manual:** register a member, save two threads on `/community`, confirm each card flips to
  Saved and survives a reload, open `/community?saved=1` and confirm only the saved threads appear
  newest-saved first, unsave one and confirm it drops out, and confirm a signed-out visitor sees the
  cards with the Save control disabled/sign-in.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A save **double-counts** (a member's re-save adds a row) | Low | The composite primary key `(thread_id, user_id)` makes one row per member structural, and the caller sends the intended final state so a retry is a no-op (§5, §9) |
| One member can see another member's saved threads | Medium | The write stamps the member id from the session and the `?saved=1` read is scoped to the caller; there is no endpoint that returns another member's saves (§7) |
| Saving a **hidden** thread discloses moderated content | Low | Saving and listing both filter to visible threads; an unknown or hidden thread is a `404`, identical to a member read (§7) |
| The **saved flag** drifts from the stored row | Low | It is derived in one query at the composition root, never stored, and the island applies the server's returned `saved` rather than trusting local state (§5, §8) |
| Saving a thread that is later hidden leaves a dangling save | Low | The filter and the seed are visible-only, so a hidden thread silently drops out of the saved list; the save row itself is left in place (mirroring `library-slice.md` §13) |
| Save/unsave races double-submit | Low | `(thread_id, user_id)` makes the save idempotent, the unsave is naturally idempotent, and the island disables while a request is in flight (§8) |
| A decorative Stitch element ("Save" on a reply, a save count) is faked with no backing | Low | Each is omitted rather than faked per `ADR-001`; only the thread-level Save the screen carries is built (§4) |

## 13. Resolved Decisions

> The product decisions below were confirmed before this note was implemented; this is the resolved
> form of the Definition of Ready.

1. **`community` owns the saved-thread record; `library` is not widened.** A new table
   `community_thread_saves` (composite primary key `(thread_id, user_id)`) mirrors
   `community_thread_votes` exactly. The `library` module stays scoped to saved **research items** —
   it never learns about threads, and no cross-module edge is added (§4, §8).
2. **One migration.** `migrations/20261129210000_create_community_thread_saves.cjs` — kebab-case
   config, `single-transaction: true`, with a working `down` that drops the index then the table.
   Columns `thread_id text not null`, `user_id text not null`, `saved_at text not null`; primary key
   `(thread_id, user_id)`; index `community_thread_saves_user_id_saved_at_thread_id_idx` on
   `(user_id, saved_at, thread_id)`. There is **no cross-table foreign key** — bare text ids,
   matching `community_thread_votes` (§9).
3. **A single idempotent `POST /api/community/threads/[id]/save`**, carrying the intended final
   state in the body: `{ "saved": true | false }`. This is chosen over a `POST`/`DELETE` pair
   because the new route lives on the **same family and the same module** as the immediately
   preceding vote route (`/api/community/threads/[id]/vote`), whose discipline is a single idempotent
   `POST` that sends the member's intended final state — and the RSVP route
   (`POST /api/sessions/[id]/rsvp`) follows the same pattern for "a member's own relation to an
   entity". A matched `POST`/`DELETE` pair (the `library` module's shape) would borrow a
   *different* module's convention across the very module boundary decision 1 keeps closed.
   Idempotency is preserved: `{ "saved": true }` is an upsert and `{ "saved": false }` is a delete
   that is a no-op when absent, so a retried request never changes the stored state (§5, §6.1, §9).
4. **One new client island.** `src/modules/community/ui/thread-save-controls.tsx` (`"use client"`)
   mirrors `thread-vote-controls.tsx`, is mounted per card by the server-safe `thread-list.tsx`, and
   the hub page stays a server component (§8).
5. **The viewer's saved state is derived, viewer-scoped, and never stored.** A new
   `listThreadSavesByUser` read seeds it in **one** query (`listViewerThreadSaves`, mirroring
   `listViewerThreadVotes`), and each card renders the derived `savedByViewer` boolean through a
   `viewerSaves` prop on `ThreadList` — exactly how the vote arrow state is seeded. There is no
   stored counter and no `listThreads` widening (§5, §9).
6. **No new module and no new cross-module edge.** The save extends the existing `community` module,
   and `/community/:path*` is already in the middleware matcher, so the write is already gated; the
   identity join stays in `app/community/page.tsx` (§7, §8).
7. **A `?saved=1` filter view is in scope, as a server-rendered filter.** `/community?saved=1` lists
   the caller's saved threads (visible-only, newest-saved first) through a page-level read, mirroring
   how `/learning?level=` and `/community?sort=` work; the `GET /api/community/threads` endpoint is
   unchanged and gains no new parameter (§6.2, §8).

**Open questions.**

- The slice number: this note is titled the **thirtieth** product slice, while the doc
  [index](README.md) currently ends at the twenty-eighth (`community-ranking-slice.md`); the
  twenty-ninth slice has no note in `docs/architecture/`. If the index entry should read otherwise,
  correct it when the entry is added (§14).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR; unit
and integration tests are added; [api-contracts.md](api-contracts.md) (the new save endpoint §4.73
and the `?saved=1` hub-filter note), [data-models.md](data-models.md) (the `community_thread_saves`
table §3.22 and the migration-operations entry, the widened `CommunityThread` domain section §2.8,
the store §4.4, and the repository §5.6), [module-boundaries.md](module-boundaries.md) (the
`community` module's widened surface with no new edge, §5.6 and §6),
[system-overview.md](system-overview.md) (the saved-threads bullet and the slice paragraph in §5),
and [server-vs-client-components.md](server-vs-client-components.md) (the one-island note in §5),
and the [index](README.md) entry are updated; and the slice status plus the index entry are flipped
to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (`community_thread_saves`) → domain (the `ThreadSave` types and the save
schema) → application (`setThreadSave`, `listViewerThreadSaves`, `listSavedThreads`) →
infrastructure (memory, then the PostgreSQL save/unsave, the per-user seed, and the saved-list join)
→ route (`POST /api/community/threads/[id]/save`) → the save island and the `thread-list` wiring →
the `/community?saved=1` filter on the hub page → tests → docs update. Follow the order used by the
community and ranking slices ([community-ranking-slice.md](community-ranking-slice.md) §15).
