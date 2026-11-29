# Community Ranking Slice

- Status: `Implemented` (twenty-eighth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-004` (Persistence Driver Selection), `ADR-009` (NB-UX)
- Related slice notes: `community-slice.md`, `community-moderation-slice.md`, `topic-browse-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [learning-path-slice.md](learning-path-slice.md) (the twenty-seventh slice)

## 1. Purpose

The Stitch design system carries a **"Community Hub - Okkhor Desktop"** screen
(`design-screens/community.html`) whose discussion feed is ordered by a
**score** — each card carries an up/down arrow pair and a number (`1.2k`, `843`, `2.1k`) — behind
a **"Trending | Newest | Top"** tab group, and whose right rail carries a **"Recent Comments"**
card plus an **"Archive Pulse"** statistics block.

The community slice deliberately omitted every one of those:

> "- voting / upvotes, saves/bookmarks, and therefore the Trending/Top **ranking** sorts"
> "- the Recent Comments / Archive Pulse rails (aggregates) — deferred to the ranking slice"
> ([community-slice.md](community-slice.md) §4)

and, in its resolution of the signals decision:

> "**Signals — replies only.** No upvotes or saves, so lists are ordered by recency and the
> Trending/Top ranking sorts are deferred to the discovery slice." (community-slice.md §13.3)

So `/community` shipped as a recency-ordered list with a category index and no score. This
document is the design/architecture note and Definition of Ready for the **twenty-eighth product
slice — community ranking** — which gives those deferred surfaces a real home:

- a **vote** on a thread (up `+1` / down `-1` / clear `0`), one row per member per thread;
- a **score** on every thread summary (the sum of its votes) shown on each card;
- the **Trending / Newest / Top** sorts — `newest` keeps the keyset cursor, `top` and `trending`
  are bounded score leaderboards;
- a live **"Recent Comments"** rail read from the newest persisted replies.

It is a **single-module, one-migration slice.** It extends the existing `community` module, adds
one table, one endpoint, and one client island — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A signed-in member up- or down-votes a thread, sees the score, and can order the hub Trending / Newest / Top while reading the newest replies in the rail (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `community` module (already built — `CommunityThread`/`CommunityReply`, the keyset list, the driver selector); the existing hub page chrome (`hub`, `hub-grid`, `hub-feed`, `hub-rail`, `hub-card`, `discussion-list`, `activity-list` — all already built); the identity session join already resolved in `app/community-session.ts` (§5) |
| Risk level understood | **Low–Medium** — one new table and one write path, but a vote is public per-thread state and a leaderboard sort is a new, non-paginated read (§12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** Make ranking real. A signed-in member opens `/community`, sees each thread's score,
and up- or down-votes a thread — the number updates from the server's recomputed score. They can
switch the feed between **Trending**, **Newest**, and **Top**: `newest` is the complete
chronological archive, `top` ranks every thread by score, and `trending` ranks the last seven
days by score. The right rail renders the newest persisted replies as "Recent Comments". A
signed-out visitor reads the same feed and scores with the arrows disabled.

Acceptance criteria:

- [ ] `community_thread_votes` stores one row per `(thread_id, voter_id)` via a migration with a
      working `down`; a member's changed mind **updates** the row rather than adding a second.
- [ ] `POST /api/community/threads/[id]/vote` records, changes, or clears a vote and returns the
      thread's recomputed `score` and the member's resulting `myVote`.
- [ ] A member's vote never accumulates: up then up again clears to `0`; up then down flips to
      `-1`; the thread's `score` is always the sum of its current rows.
- [ ] Every thread summary carries a derived `score`, shown on its card.
- [ ] The hub orders by the three sorts: `newest` (keyset-paginated, `createdAt` descending),
      `top` (score descending, all-time), and `trending` (score descending, restricted to threads
      created within the last 7 days).
- [ ] `?sort=<value>` narrows the hub; an unsupported value is ignored and the whole newest feed
      is shown.
- [ ] The "Recent Comments" rail renders the newest visible replies, each linking to its thread,
      omitting hidden replies and replies on hidden threads.
- [ ] Unauthenticated requests to the vote endpoint return `401`; an invalid vote value returns
      `400`; an unknown or hidden thread returns `404`.
- [ ] Unit tests cover the vote schema, the service use cases, the sorts, the recent-comments read,
      and the memory repository; integration tests cover the vote route and the `?sort=` read.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- one new table (`community_thread_votes`) and its migration
- a `score` on the thread summary (a derived sum over the votes, never a stored counter)
- new domain vocabulary: `ThreadVoteValue`, `ThreadVote`, `ThreadSort`, `ThreadVoteResult`,
  `ThreadVoteInput`, `RecentReply`; the `TRENDING_WINDOW_DAYS`/`trendingCutoffIso` window helper
  and the `compareThreadsByScoreDesc` comparator
- one write use case (`setThreadVote`) and two reads (`listRecentReplies`,
  `listViewerThreadVotes`), plus `sort` on the existing list read
- one endpoint (`POST /api/community/threads/[id]/vote`) and `?sort=` on the list endpoint
- one client island (`thread-vote-controls.tsx`) and the sort tabs + "Recent Comments" rail on
  `/community`

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **saves / bookmarks** — the Stitch card's "Save" action needs a saved-thread record the
  `library` module does not hold (it stores research items, not threads); deferred as its own work.
- **"Share Artifact"** — there is no shareable artifact (no permalink object, no export), so the
  action is omitted rather than faked.
- **"Archive Pulse" statistics** — the Stitch rail's headline figures have no backing aggregate;
  the rail renders the real "Recent Comments" list and the live category index instead.
- **who voted** — a vote is **anonymous**: the score is shown, never the voter, so votes are not
  rendered per member and no vote list is exposed.
- **reply voting / comment scores** — only threads carry a score in this slice, matching the
  Stitch card's thread-level arrows.
- **pagination for the leaderboard sorts** — `top` and `trending` are bounded leaderboards (the
  first page), not cursor-paginated; only `newest` keeps the keyset cursor.

Keeping the slice to a thread-level vote, three sorts, and the recent-replies rail keeps it on
`ADR-004` and triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

The slice **extends** the existing `community` domain (`src/modules/community/domain/`) with new
types, one window helper, and one comparator; it reuses `CommunityThread`/`CommunityReply`
unchanged.

New and widened vocabulary in `community-types.ts`:

| Type | Fields |
| --- | --- |
| `ThreadVoteValue` | `1 \| -1` — the direction of a single member's vote |
| `ThreadVote` | `threadId`, `voterId`, `value: ThreadVoteValue`, `createdAt`, `updatedAt` |
| `ThreadSort` | `"newest" \| "top" \| "trending"` |
| `ThreadVoteResult` | `{ threadId, score, myVote: ThreadVoteValue \| 0 }` (the vote write's reply) |
| `ThreadVoteInput` | `{ value: ThreadVoteValue \| 0 }` — the member's intended final state; `0` clears |
| `RecentReply` | `{ reply: CommunityReply; thread: CommunityThread }` (the activity-rail read) |

`CommunityThreadSummary` widens from `CommunityThread & { replyCount }` to
`CommunityThread & { replyCount: number; score: number }`; `ListThreadsOptions` gains
`sort?: ThreadSort`; and `CommunityRepository` gains `setThreadVote`, `clearThreadVote`,
`getThreadScore`, `listThreadVotesByVoter`, and `listRecentReplies`. `CommunityStore` gains
`threadVotes: Map<string, ThreadVote>`, keyed `${threadId}:${voterId}` so one vote per member per
thread is structural, mirroring the composite primary key.

New in `community-pagination.ts`:

```ts
export const TRENDING_WINDOW_DAYS = 7;
export function trendingCutoffIso(now: number = Date.now()): string { /* now − 7d, ISO */ }
export function compareThreadsByScoreDesc(
  left: CommunityThread, right: CommunityThread, scoreOf: (threadId: string) => number,
): number { /* score desc, ties via compareThreadsByCreatedDesc */ }
```

Notes:

- `score` is **derived, never stored** — the same discipline as `replyCount`: the memory store sums
  the votes map, the PostgreSQL read a correlated `SUM(value)` subquery, so there is no counter to
  drift out of sync.
- A vote is **idempotent**: the client sends the intended final state, not a delta. An up-vote on a
  thread already up-voted is a **clear** (the client sends `0`); the service deletes the row on
  `0` and upserts it otherwise, so a retried request is a no-op.
- The vote's `createdAt` is preserved across a change of mind (the service reads the member's
  existing row first), while `updatedAt` moves — the row records when the vote was first cast and
  when it last changed.
- `trending` narrows the score ranking to a **7-day window** (`TRENDING_WINDOW_DAYS`), so a
  long-dormant high-score thread cannot sit at the top forever; `top` is the all-time ranking.

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). All require an authenticated session; none require a role.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/community/threads/[id]/vote` | Record, change, or clear the caller's vote on a thread | authenticated |

The thread list endpoint `GET /api/community/threads` gains a `?sort=` query parameter
(`trending` \| `newest` \| `top`; an unrecognised value falls back to the service default,
`newest`); each thread summary now also carries `score`.

### 6.1 `POST /api/community/threads/[id]/vote`

- **Request:** `{ "value": 1 | -1 | 0 }`. `1` is an up-vote, `-1` a down-vote, and `0` clears the
  caller's vote. Any other value fails validation. The voter is the session user — the body never
  supplies an identity.
- **Success** `200`: `{ "vote": { "threadId": "…", "score": 12, "myVote": 1 } }`. `score` is the
  thread's recomputed score after the write; `myVote` is the caller's resulting vote (`1`, `-1`,
  or `0`).
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400 — an unknown `value`),
  `COMMUNITY_THREAD_NOT_FOUND` (404 — unknown or hidden thread),
  `COMMUNITY_UNKNOWN` (500).

### 6.2 `GET /api/community/threads` (changed)

- **Query:** `?limit=&cursor=&sort=` — `sort` is `newest` (default) \| `top` \| `trending`. Only
  `newest` honors `cursor`; `top` and `trending` ignore it and return the bounded leaderboard.
- **Success** `200`: unchanged envelope — `{ "threads": [ { "…CommunityThreadSummary…" } ],
  "nextCursor": "…" }` — but each summary now carries a `score` (§5). `nextCursor` is present only
  for the paginated `newest` read.

### 6.3 Error codes

**No new codes.** The vote write reuses the existing `COMMUNITY_VALIDATION_FAILED` (400) and
`COMMUNITY_THREAD_NOT_FOUND` (404) from `community-errors.ts`; the list read's
`COMMUNITY_INVALID_CURSOR` (400) is unchanged and applies only to the `newest` cursor.

## 7. Authorization Model

- **Members only.** The vote endpoint requires an authenticated session and has no role
  requirement (learners, scholars, and admins all vote), enforced in the application layer, not
  only in the UI (`ADR-001`). The hub is already behind the `/community/:path*` middleware
  matcher, so a signed-out visitor cannot reach the write.
- **Self-scoped write.** The voter id is the session user; a member can only record, change, or
  clear **their own** vote — there is no id in the body to spoof. A member holds at most one row
  per thread (the composite primary key), so a vote can never be double-counted.
- **Anonymous score.** The score is public to any reader of the hub; **who** voted is never
  rendered and no vote list is exposed, so a vote cannot be used to profile a member.
- **Composition root.** The acting member is resolved in `app/**` (`app/community-session.ts` /
  the vote route's `resolveCommunityActor`) and passed in as `{ id, roles }`; the community module
  imports identity **types only**.

## 8. Module Placement and Dependencies

```
src/modules/community/
  domain/         community-types.ts       (change: + vote/sort/summary types)
                  community-pagination.ts  (change: + trending window + score comparator)
                  community-schemas.ts     (change: + threadVoteSchema)
  application/    community-service.ts     (change: + setThreadVote, listRecentReplies,
                                            listViewerThreadVotes, sort passthrough)
  infrastructure/ community-store.ts       (change: + threadVotes map + vote/recent reads)
                  postgres-community-repository.ts (change: + votes table reads/writes)
  ui/             thread-vote-controls.tsx (new: "use client" vote island)
                  thread-list.tsx          (change: renders the score column + island)
app/
  api/community/threads/[id]/vote/route.ts (new: the vote endpoint)
  api/community/threads/route.ts           (change: + ?sort= on the list read)
  community/page.tsx                       (change: + sort tabs + "Recent Comments" rail)
migrations/20261129200000_create_community_thread_votes.cjs (new)
```

- **No new module and no new edge.** The vote lives in the existing `community` module; the module
  still imports no other domain module (its only edge remains `platform`, the shared Postgres pool
  config) and identity **types only** (`UserRole`). The identity join (author display names) stays
  in `app/community/page.tsx`, the only composition root.
- **One new client island.** `thread-vote-controls.tsx` is a `"use client"` island mounted by the
  server-safe `ThreadList`; the page stays a server component, and the sort control is
  server-rendered links against `?sort=` (exactly like `/learning?level=`). The client inventory
  grows by one ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **No middleware change.** `/community` and its sub-routes are already gated by the existing
  `/community/:path*` matcher; the new endpoint lives under the same prefix.

## 9. Persistence and Migration

New migration `migrations/20261129200000_create_community_thread_votes.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table):

### 9.1 `community_thread_votes`

| Column | Type | Constraints |
| --- | --- | --- |
| `thread_id` | `text` | not null |
| `voter_id` | `text` | not null |
| `value` | `integer` | not null (`1` or `-1`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

Composite primary key `(thread_id, voter_id)` — the pair is the identity of a vote, so a member
holds at most one vote per thread and a duplicate is impossible at the database. Index
`community_thread_votes_voter_id_idx` on `(voter_id, thread_id)` to support the per-voter read
(the hub seeds each card's arrow state in one query rather than one per card); the primary key
already covers the `thread_id` lookup the score aggregation uses. There is **no cross-table
foreign key** — `thread_id` and `voter_id` store bare ids as `text` (matching `author_id`/
`moderated_by`), so modules stay decoupled. The table is brand-new, so the migration rewrites no
existing row and adds no lock beyond the `create table`.

**Writes.** The vote is an idempotent upsert —
`INSERT … ON CONFLICT (thread_id, voter_id) DO UPDATE SET value = EXCLUDED.value,
updated_at = EXCLUDED.updated_at` — and clearing is a plain
`DELETE … WHERE thread_id = $1 AND voter_id = $2`. The score is a correlated
`COALESCE((SELECT SUM(value) …), 0)::int` subquery added to the list, author, and category reads,
alongside the existing `reply_count` subquery. The recent-comments read is a
`community_replies ⨝ community_threads` join filtered to visible rows on both sides, ordered
`created_at DESC, id DESC` and limited.

Driver selection is unchanged: `COMMUNITY_STORAGE_DRIVER=auto|memory|postgres`.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a vote is an integer and the reads serve no asset.
- **`ADR-005` (Redis)** — no new ephemeral state; voting is not rate-limited in this slice.
- **`ADR-006` (Qdrant)** — the sorts are score/metadata rankings, not semantic search.
- **`ADR-007` (offline)** — the hub is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour; the trending window is a read-time cutoff,
  not a scheduled job.

Uses only `ADR-004` (a new table), `ADR-001` (module boundaries — one module widened, the join at
the composition root), and `ADR-009` (the score column and sort tabs the screen aligns).

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/community-ranking.test.ts`): the vote schema accepts `1`/`-1`/`0` and
  rejects anything else; `setThreadVote` records, flips (keeping one row), cancels (two members
  summing to zero), and clears, and returns the recomputed score; an unknown or hidden thread is
  `404` and an invalid value `400`; `listViewerThreadVotes` returns a keyed map (and `{}` for no
  ids); the sorts — `top` orders by score with a newest tie-break, `trending` restricts to the
  7-day window, `newest` stays keyset-paginated; `listRecentReplies` is newest-first, truncated,
  and omits hidden replies and replies on hidden threads; the memory repository round-trips a vote
  and derives the score.
- **Integration** (`tests/integration/community-ranking-routes.test.ts`): the vote route returns
  `401` unauthenticated, records/changes/clears idempotently, sums two members' votes into the list
  read, returns `400` for an invalid value and `404` for an unknown thread; the list route honors
  `?sort=top`.
- **Manual:** register two members, each vote on a thread, confirm the score is their sum on
  `/community`, clear a vote and confirm it drops, toggle a sorted tab, and confirm a new reply
  appears in the "Recent Comments" rail.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A vote **double-counts** (a member's change of mind adds a row) | Medium | The composite primary key `(thread_id, voter_id)` makes one row per member structural, and the service sends the intended final state so a retry is a no-op (§5, §9) |
| A **leaderboard sort** silently pages and misleads | Low | Only `newest` honors the keyset cursor; `top`/`trending` are bounded leaderboards that ignore `cursor`, and the API says which sorts paginate (§4, §6.2) |
| The **trending window** makes a fresh score look permanently absent | Low | `trending` restricts to `TRENDING_WINDOW_DAYS` (7) while `top` is all-time; the empty-state text is sort-specific so an empty leaderboard is not mistaken for an empty archive (§5, §13) |
| A **decorative Stitch element** ("Archive Pulse", "Save", "Share Artifact") is faked with no backing | Medium | Each is omitted rather than faked per `ADR-001`; the rail renders the real recent-replies read and the live category index (§4) |
| Voting leaks **who voted** | Low | Votes are anonymous — only the aggregate score is rendered and no vote list is exposed (§7) |
| A score sort **scans the whole table** as threads grow | Low | The score is a correlated `SUM` subquery and the leaderboard is bounded by `limit`; the votes index serves the per-voter read, and the aggregation is scoped by the primary key (§9) |

## 13. Resolved Decisions

> The product decisions below were confirmed before this note was implemented; this is the resolved
> form of the Definition of Ready.

1. **Signal — a thread-level up/down vote, `+1`/`-1`, always anonymous.** The score is the sum of a
   thread's vote rows; who voted is never rendered. A vote targets a **thread** only (matching the
   Stitch card's thread-level arrows), not a reply (§4, §5, §7).
2. **Idempotency — the client sends the intended final state, never a delta.** `1` up, `-1` down,
   `0` clear; clicking the arrow a member already holds clears their vote. One row per
   `(thread_id, voter_id)`, so a change of mind updates rather than accumulates (§5, §9).
3. **Sorts — `newest` paginates; `top` and `trending` are bounded leaderboards.** `top` ranks by
   score all-time; `trending` narrows the same ranking to a **7-day window**. Only `newest` keeps
   the keyset cursor, so the sort control is a server-rendered link (`?sort=`) exactly like
   `/learning?level=` (§4, §5, §8).
4. **The recent-comments rail is real; "Archive Pulse" stays out.** "Recent Comments" reads the
   newest visible replies (through `listRecentReplies`), filtering hidden replies and replies on
   hidden threads; the statistics block has no backing aggregate and is omitted (`ADR-001`, §4).
5. **"Save" and "Share Artifact" stay out.** A saved **thread** needs a record the `library`
   module does not hold, and there is no shareable artifact yet; both are deferred rather than
   faked (§4).
6. **No new module.** The vote, the sorts, and the rail extend the existing `community` module;
   the identity join stays in `app/community/page.tsx`, the only composition root (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit and integration tests are added; [api-contracts.md](api-contracts.md) (the new vote endpoint §4.72
and the `?sort=` change to §4.19), [data-models.md](data-models.md) (the `community_thread_votes`
table §3.21, the widened `CommunityThreadSummary` and the new types in §2.8, the store §4.4, and
the repository §5.6), [module-boundaries.md](module-boundaries.md) (the `community` module's widened
surface with no new edge), [system-overview.md](system-overview.md) (the ranked-hub
surface bullet and the slice paragraph in §5), and [server-vs-client-components.md](server-vs-client-components.md) (the
one-island note), and the [index](README.md) entry are updated; and the slice status plus the index
entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration → domain (types, the trending window + score comparator, the vote
schema) → application (vote/recent/voter use cases + `sort` passthrough) → infrastructure (memory,
then the PostgreSQL vote reads/writes and the `score` subquery) → route (the vote endpoint +
`?sort=`) → the vote island and the `thread-list` score column → the `/community` sort tabs and the
"Recent Comments" rail → tests → docs update. Follow the order used by the community and
moderation slices ([community-slice.md](community-slice.md) §15).
