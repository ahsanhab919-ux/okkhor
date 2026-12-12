# Paper-Backed Episodes Slice

- Status: `Implemented` (thirty-fourth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-002` (Server-First Rendering), `ADR-004` (Persistence Driver Selection), `ADR-003` (R2/asset references), `ADR-010` (Tailwind 4 scoped shells)
- Related slice notes: `content-review-slice.md`, `media-ingestion-slice.md`, `video-studio-slice.md`, `scholar-os-shell-slice.md`, `consumer-inbox-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Spec: [phase-one-prd.md](../phase-one-prd.md)
- Predecessor: [content-review-slice.md](content-review-slice.md)

## 1. Purpose

The phase-one database was bootstrapped directly on the hosted Supabase project: 33 tables and the
migration history that recreates them, including `episodes`, `episode_caption_tracks`,
`episode_publishing_preferences`, the `content_items` paper-citation columns, `memberships`,
`membership_payments`, `watch_progress`, and `scholar_waitlist`. That schema exists, but the
running app did not yet **use** it — the hosted catalog was empty and no route read an episode.

This slice is the first vertical path through that schema: **one free, paper-backed episode,
published by its author or an administrator, served in the public catalog, and played by a visitor.** It
makes the phase-one tables do real work end to end while leaving the payment and resume tables
(memberships, membership_payments, watch_progress) for the slices that follow.

The spec's build sequence names this exactly:

> "**Publish one playable free episode.** Reuse research content, editorial review, and media
> ingestion. Connect the episode route and player to the Experience shell and bilingual reader. Add
> explicit publishing permission and make approved episodes discoverable."
> ([phase-one-prd.md](../phase-one-prd.md))

The PRD's "Admin episode editor" table defines the editor's sections (source paper / editorial brief
/ episode video / review and release); the release gate is "verified source details, playable video,
and final approval" — the lifecycle this slice implements.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | Staff link a paper and add a video, captions, and bilingual notes, save a draft, and submit it; the episode's author publishes it directly, or an administrator publishes it when the author's account holds for review; a signed-out visitor then finds, plays, and reads the episode with a link to the source paper (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `episodes` module (domain → service → memory/Postgres repositories → HTTP helpers → `/api/episodes/**` routes, all already built), the `content` module (published research items as the paper source), the `media` module (caption/cover `assetId` references), the identity session join (`app/settings-session.ts`), and the ported Experience shells (`ConsumerShellServer`, `AdminConsoleShell`, `ADR-010`) |
| Risk level understood | **Medium** — a public read path over content that must stay hidden until published, and a publishing path where an episode owner self-publishes by default while an administrator retains review, unpublish, and takedown; the publish invariant is enforced in three places (§5, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** An editor opens the Admin Console episode studio, starts a draft from a published
research paper, fills in the video, the English and Bangla captions, and the bilingual notes,
and submits it. The episode's author publishes it directly — self-publishing is the default — unless
the author's account holds for review, in which case an `admin` reviews and publishes it. A visitor
with no account then opens the Watch catalog at `/archive`,
finds the title, opens its video-first page, plays the video in the browser, reads the Bangla and
English notes, and follows a link to the original paper — on Android Chrome and iPhone Safari alike.

Acceptance criteria:

- [ ] The phase-one tables are reproducible from the repo's migration history: `npm run db:migrate`
      applies `20261130153259_phase_one_database_baseline.cjs` and
      `20261130153300_complete_phase_one_database.cjs`, and each has a working `down`.
- [ ] `draft → submitted → under_review → published | changes_requested`: only `published` is public;
      an unpublished episode is a `404` on the public detail path.
- [ ] Staff create a draft linking a paper, a video, and captions, and submit it; a `submitted` or
      `published` episode cannot be edited (`409`), and a stale edit (`updatedAt` mismatch) is a `409`.
- [ ] Publishing is owner-or-admin: an episode's `authorId` (or an `admin`) may publish it directly;
      an owner whose account sets `hold_for_review` gets `403` and must clear the administrator
      review queue instead (§7).
- [ ] Publishing is refused while the episode lacks a playable video (provider, reference, duration)
      or the editorial framing (discipline, both note languages) — enforced by the service and by two
      database `CHECK` constraints.
- [ ] The `/archive` Watch catalog lists published titles only, newest-published first, with keyset
      pagination.
- [ ] `/archive/[id]` plays a `free` title for a signed-out visitor, renders the two caption
      tracks (the Bangla track defaults on), both note languages behind the Overview / Notes / Paper
      tabs, and a link to the source paper; a missing or unloadable video degrades to a panel that
      keeps the paper link usable.
- [ ] `npm run db:seed:episode` idempotently seeds one published, free, paper-backed episode and its
      source paper, so a fresh environment can demonstrate the path.
- [ ] Unit tests cover the lifecycle, authorization, the publish invariant, optimistic concurrency,
      and the cursor; integration tests cover the routes, the consumer pages, and the admin studio.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- the two phase-one migrations and the schema they recreate (already applied on the hosted project)
- the `episodes` module: domain (`Episode`, `EpisodeCaptionTrack`, the six-state lifecycle, and the
  authorization functions `canPrepareEpisodes`, `canReviewEpisodes`, `canPublishEpisode`,
  `canUnpublishEpisode`, `canRemoveEpisode`), application (`createEpisode`, `updateEpisode`,
  `publishEpisode`, `unpublishEpisode`, `removeEpisode`, `reviewEpisode`, `listPublishedEpisodes`,
  `getPublishedEpisode`, `listEpisodes`, `listEpisodesForReview`, `getEpisodeForReview`,
  `getPublishingPreference`, `setPublishingPreference`), infrastructure (memory + PostgreSQL
  repositories with a driver selector), and the HTTP helpers
- the `/api/episodes/**` endpoints (§6), the per-author publishing-preference endpoint, and the
  admin content-audit and content-takedown endpoints
- the consumer Experience path: the `/archive` Watch catalog and the `/archive/[id]` video-first
  title page (`WatchScreen` and `WatchTitleScreen` islands over server pages); the old `/episodes`
  and `/episodes/[id]` routes are retired to server redirects
- the Admin Console episode studio (`AdminEpisodesConsoleScreen`) at `/admin-console/episodes`
- the seed script and the two launch caption tracks

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **account-backed resume** — `watch_progress` exists in the schema, but no resume read or write
  ships here; the player starts at zero. (Built by the follow-up
  [watch-resume-slice.md](watch-resume-slice.md); §13 decision 5.)
- **paid membership** — `memberships`, `membership_payments`, and the `members_only` access level
  exist, and the player renders a lock panel for `members_only`, but no entitlement or checkout is
  wired. Access is effectively `free` in this slice.
- **a streaming provider integration** — there is no Mux/Cloudflare-Stream adapter; "playable" is a
  direct MP4 (`videoProvider: "url"` + a `videoReference`), which the schema and player already
  support (§13 decision 2).
- **PDF redistribution** — the `paper_pdf_*` columns and `paper_pdf_redistribution_allowed` rights
  flag exist, but this slice links out to the paper's DOI/source URL rather than serving its PDF.
- **a publish scheduler** — publishing is a manual owner/admin decision; timed publication is deferred
  (`content-review-slice.md` §4).
- **wiring the scholar waitlist form** — `scholar_waitlist` exists; the prototype form is not
  connected in this slice.
- **covering the ADR-010 port of the remaining okhor-new screens** — unaffected and still deferred.

## 5. Core Entities and Domain Changes

The module is `src/modules/episodes/`, mirroring the `content` module's layering and lifecycle.

| Type | Fields |
| --- | --- |
| `EpisodeStatus` | `"draft" \| "submitted" \| "under_review" \| "changes_requested" \| "published" \| "removed"` |
| `AuthoringStatus` | `"draft" \| "submitted"` — what staff may set |
| `ReviewStatus` | `"under_review" \| "published" \| "changes_requested"` — what an `admin` may set |
| `NarrationLanguage` / `CaptionLanguage` | `"bn" \| "en"` |
| `AccessLevel` | `"free" \| "members_only"` |
| `EpisodeCaptionTrack` | `language`; exactly one of `assetId` or `providerReference` |
| `Episode` | `id`, `researchItemId`, `authorId?`, `title`, `description?`, `narrationLanguage`, `videoAssetId?`, `videoProvider?`, `videoReference?`, `durationSeconds?`, `accessLevel`, `status`, `discipline?`, `notesEn?`, `notesBn?`, `editorialBrief?`, `coverAssetId?`, `tags`, `captionTracks`, `approvedBy?`, `publishedAt?`, `reviewedAt?`, `reviewNote?`, `removedAt?`, `createdAt`, `updatedAt` |
| `EpisodeActor` | `{ id, roles }` — the acting identity, resolved by the composition root; every permission is decided by the domain (`episode-authorization.ts`) |

The paper's citation details (DOI, authors, venue, year) live on the linked **research item**, not
on the episode; the episode carries only the video and the editorial copy.

**Lifecycle transitions.** Staff may edit a `draft` or a `changes_requested` episode and may set
`draft`/`submitted`; only a `submitted` or `under_review` episode can be reviewed
(`episode-state.ts`). Submitting clears the previous review, so a resubmission reads as fresh.
An owner (or an `admin`) may **unpublish** a `published` episode, returning it to `draft` so it can
be corrected and published again; an `admin` may **take down** any episode, moving it to the
terminal `removed` state (a `removedAt` stamp and a reason are recorded in the immutable audit
ledger) — a `removed` episode is invisible everywhere and can never be republished.

**The publish invariant, mirrored three times.** A `published` episode must carry a playable video
(provider, reference, duration), the editorial framing (discipline and both note languages), and
the approval stamps (`approvedBy`, `publishedAt`, `reviewedAt`). It is enforced by:

1. the baseline `CHECK` (`episodes`) — video + approval + publish time;
2. `episodes_published_editorial_check` (the complete migration) — discipline + both notes + review time;
3. `assertPublishableEpisode` in the service — so a bad direct caller fails with a readable message.

**Optimistic concurrency.** Edits and reviews compare the caller's `updatedAt` against the stored
row and write through `updateEpisodeIfUnchanged`; a mismatch is `EPISODE_CONFLICT` (`409`).

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md): Node runtime, JSON, the standard error
envelope `{ "error": { "code", "message" } }`. Public reads require no session.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/episodes` | The public catalog — published only, `?limit=&cursor=` | none |
| `POST` | `/api/episodes` | Staff create a draft (or submit for review) | staff |
| `GET` | `/api/episodes/[id]` | The public detail — a published episode only | none |
| `PATCH` | `/api/episodes/[id]` | A staff edit of a draft | staff |
| `POST` | `/api/episodes/[id]/publish` | The owner's direct publish (refused when the owner holds for review) | owner or `admin` |
| `POST` | `/api/episodes/[id]/unpublish` | Retract a published episode back to `draft` | owner or `admin` |
| `POST` | `/api/episodes/[id]/takedown` | The administrator takedown — a required reason; the episode goes to the terminal `removed` state | `admin` |
| `GET` | `/api/episodes/workspace` | Every episode regardless of status | staff |
| `GET` | `/api/episodes/reviews` | The review queue, `?status=` | `admin` |
| `GET` | `/api/episodes/reviews/[id]` | One episode for review, any status | `admin` |
| `PATCH` | `/api/episodes/reviews/[id]` | The administrator decision — claim / publish / send back | `admin` |
| `GET` | `/api/episodes/preferences/[authorId]` | Read an author's `hold_for_review` preference (default self-publish) | self or `admin` |
| `PUT` | `/api/episodes/preferences/[authorId]` | Set an author's `hold_for_review` preference | `admin` |
| `GET` | `/api/admin/content-audit` | The immutable content-audit ledger (`entityType`/`entityId`/`limit`) | `admin` |
| `POST` | `/api/content/items/[id]/takedown` | The administrator takedown of a research item | `admin` |

### 6.1 Public reads

`GET /api/episodes` returns `{ "episodes": [...], "nextCursor"?: "…" }`, newest-`publishedAt` first,
keyset-paginated by an opaque base64url cursor (`publishedAt|id`). `GET /api/episodes/[id]` returns
`{ "episode": {...} }` for a published episode and `404` otherwise.

### 6.2 The authoring write

`POST /api/episodes` requires `researchItemId`, `title`, and `narrationLanguage`; the rest may be
omitted and filled while the video is in production. `status` defaults to `draft`. `PATCH` sends a
partial change plus the `updatedAt` the client last read.

### 6.3 The administrator review decision

`PATCH /api/episodes/reviews/[id]` carries `status` (`under_review` / `published` /
`changes_requested`) and an optional `reviewNote` and `updatedAt`. An owner's direct publish is
`POST /api/episodes/[id]/publish`; retraction is `POST /api/episodes/[id]/unpublish`, and the
permanent takedown is `POST /api/episodes/[id]/takedown` (reason in the body).

### 6.4 Error codes

`EPISODE_NOT_FOUND` (404), `EPISODE_INVALID_CURSOR` (400), `EPISODE_FORBIDDEN` (403),
`EPISODE_VALIDATION_FAILED` (400), `EPISODE_CONFLICT` (409), and the `EPISODE_UNKNOWN` (500)
fallback. Unauthenticated staff routes return the identity module's `AUTH_UNAUTHORIZED` (401).

## 7. Authorization Model

- **An owner self-publishes by default; an `admin` may publish any episode.** `canPublishEpisode`
  passes for an `admin`, or for the episode's own `authorId`. The one gate on self-publishing is
  the author's `episode_publishing_preferences.hold_for_review`: when it is `true`, the owner's
  direct publish is refused (`EPISODE_FORBIDDEN`, `403`) and the episode must go through the
  administrator review queue instead. The default (no row) is `false` — self-publish.
- **An `admin` retains the safety controls.** `canReviewEpisodes` and `canRemoveEpisode` pass for an
  `admin` only, so claim / publish / send-back and the permanent takedown are administrator actions;
  `canUnpublishEpisode` mirrors `canPublishEpisode` (owner or `admin`). `canPrepareEpisodes` passes
  for `scholar` and `admin`. A `learner` may only watch. `PUT /api/episodes/preferences/[authorId]`
  — the control that turns an author's review gate on — is `admin`-only, never self-served.
- **Enforced in the application layer, not only the UI.** Every write goes through the domain
  authorization functions (`assertCanPrepare` / `canPublishEpisode` / `canReviewEpisodes` /
  `canRemoveEpisode`) before the service acts; the Admin Console page gates on `admin`, and the
  composition root passes a plain `EpisodeActor` into the service.
- **The public read path is status-gated, not identity-gated.** The catalog and the detail read
  query `status = 'published'`; an unpublished, `removed`, or unknown id is a `404`, so a draft can
  never leak.
- **Composition root.** The acting user is resolved in `app/api/episodes/episode-actor.ts` from the
  access-token cookie through the identity module's public surface, and passed to the service as a
  plain `EpisodeActor`. The `episodes` module imports identity **types only**.

## 8. Module Placement and Dependencies

```
src/modules/episodes/
  domain/         episode-types.ts          (Episode, EpisodeCaptionTrack, lifecycle, preferences)
                  episode-schemas.ts        (zod: create / update / review / preference)
                  episode-errors.ts         (EpisodeError + the closed code set)
                  episode-authorization.ts  (canPrepareEpisodes, canReviewEpisodes, canPublishEpisode,
                                             canUnpublishEpisode, canRemoveEpisode)
                  episode-state.ts          (canEditEpisode, canReviewEpisode, publish requirements)
  application/    episode-service.ts        (the use cases + the publish invariant)
  infrastructure/ episode-store.ts          (in-memory repository on globalThis; preferences map)
                  episode-repository.ts     (driver selector: auto | memory | postgres)
                  postgres-episode-repository.ts
  api/            episode-http.ts           (the JSON + error envelope helpers)
app/
  api/episodes/…                            (the episode endpoints + preferences + episode-actor.ts)
  api/admin/content-audit/route.ts          (the immutable ledger read — admin-only)
  api/content/items/[id]/takedown/route.ts  (the research-item takedown — admin-only)
  (site)/[locale]/archive/page.tsx                  (the Watch catalog — server component)
  (site)/[locale]/archive/[id]/page.tsx             (the video-first title page — server component)
  (site)/[locale]/episodes/page.tsx                 (retired — server redirect to /archive)
  (site)/[locale]/episodes/[id]/page.tsx            (retired — server redirect to /archive/[id])
  (staff)/admin-console/episodes/page.tsx   (the episode studio — admin-only)
src/modules/experience/ui/consumer/
  watch-screen.tsx                          ("use client" Watch catalog island)
  watch-title-screen.tsx                    ("use client" video-first title island)
  watch-player.tsx                          ("use client" player chrome island)
src/modules/experience/ui/admin-console/
  admin-episodes-screen.tsx                 ("use client" studio island)
scripts/seed-episode.ts                     (db:seed:episode)
public/captions/first-episode.{en,bn}.vtt   (the launch caption tracks)
public/media/first-episode.mp4              (the bundled launch video)
public/images/archive-ocean.jpg             (the oceanography cover; mapped in cover-art.ts)
app/icon.png                                (the site favicon)
```

- **One module, no new edge.** `episodes` depends only on `platform` (the shared Postgres pool
  config) and on identity **types only**; the identity/session join and the paper lookup stay at the
  composition root (the page and the route actor).
- **Server-first (`ADR-002`).** Every page resolves its strings and its data server-side and passes
  plain-string props to the client islands; `"use client"` is on the leaf screens only.
- **No middleware change.** The public episode pages are ungated; the admin studio lives under the
  existing `/admin-console` layout, which redirects anonymous visitors and blocks non-admins.

## 9. Persistence and Migration

Two migrations reproduce the phase-one schema (kebab-case config; each has a `down`):

### 9.1 `20261130153259_phase_one_database_baseline.cjs`

| Table | Notes |
| --- | --- |
| `episodes` | `id uuid pk`; `research_item_id → content_items(id)`; `narration_language`; optional `video_provider`/`video_reference`/`duration_seconds`; `access_level` (`free`/`members_only`); `status` (the five states); `approved_by → auth_users(id)`; the published `CHECK` |
| `memberships` | per-user access window (`access_starts_at < access_ends_at`), `revoked_at` |
| `membership_payments` | provider + `amount_minor` + ISO-4217 `currency`; status `pending → confirmed | failed | cancelled | refunded` |
| `watch_progress` | `(user_id, episode_id)` pk; `position_seconds`; `completed_at` |

All four tables enable RLS and revoke `PUBLIC`/`anon`/`authenticated`.

### 9.2 `20261130153300_complete_phase_one_database.cjs`

- adds the paper-citation columns to `content_items` (`paper_doi`, `paper_authors`, `paper_venue`,
  `paper_year`, `paper_publication_status`, `paper_pdf_asset_id`,
  `paper_pdf_redistribution_allowed`) and the `content_items_paper_pdf_rights_check`;
- adds `discipline`, `notes_en`, `notes_bn`, `editorial_brief`, `cover_asset_id`, `reviewed_at`,
  `review_note` to `episodes` and the `episodes_published_editorial_check`;
- creates `episode_caption_tracks` (`(episode_id, language)` pk; exactly one of `asset_id` /
  `provider_reference`) and `episode_publishers` (`user_id` pk, `granted_by`, `granted_at`) — the
  latter is later **dropped** by the `20261211140000` self-publishing migration (§9.4);
- adds `access_days` / `access_applied_at` and their checks to `membership_payments`;
- creates `scholar_waitlist`;
- adds the catalog and lookup indexes, including the partial
  `episodes_published_catalog_idx (published_at DESC, id DESC) WHERE status = 'published'` the
  catalog read uses; and enables RLS on the new tables.

### 9.3 `20261207010000_add_episode_description_tags.cjs`

An additive follow-up that adds the episode's public browse metadata: `description` (nullable `text`)
and `tags` (`text[]`, not null, defaulting to `'{}'::text[]`). Both are additive — no backfill and no
existing row is rewritten — and `down` drops both columns.

### 9.4 `20261211140000_episode_self_publishing.sql`

Replaces the explicit-grant model with owner self-publishing: it **drops** `episode_publishers`
(`DROP TABLE IF EXISTS episode_publishers CASCADE`), adds the client-settable `video_asset_id`
column to `episodes` (FK to `media_assets(id)`, indexed — the only video link a client may set), and
creates `episode_publishing_preferences` (`author_id` pk → `auth_users(id)`; `hold_for_review`
boolean, not null, **default `false`**; `updated_at`, `updated_by`), with RLS and the `okkhor_app`
grants.

### 9.5 `20261211141000_content_takedown_and_audit.sql`

Widens the `episodes.status` `CHECK` to admit the terminal `removed` state and creates the
append-only `content_audit_events` ledger that records publishing, unpublishing, and takedown
actions. The application role is granted `INSERT`/`SELECT` only on the ledger (`UPDATE`/`DELETE`/
`TRUNCATE` are revoked), so an audit entry can never be rewritten.

Driver selection: `EPISODE_STORAGE_DRIVER=auto|memory|postgres`. In `auto`, tests read the in-memory
store and a configured `DATABASE_URL` reads PostgreSQL.

## 10. What This Does Not Trigger

- **`ADR-005` (Redis)** — no new ephemeral state; the catalog read is served from PostgreSQL.
- **`ADR-006` (Qdrant)** — episode discovery is a keyset list, not semantic search.
- **`ADR-007` (offline)** — the catalog and player are online-only.
- **`ADR-008` (calendar)** — no schedule; publishing is a manual decision.

It uses `ADR-001` (a new module with its own storage selector and no cross-module edge), `ADR-002`
(server-first pages with string props to islands), `ADR-004` (the new tables), `ADR-003` (caption
and cover `assetId` references point at `media_assets`), and `ADR-010` (the ported consumer and
admin shells the pages mount into). The `phase-one-prd.md` is the carrying spec.

## 11. Testing Plan (`§7.3`)

- **Unit** (`tests/unit/episodes.test.ts`): the create/update/review schemas; the lifecycle
  transitions and the frozen-status rules; `canPrepareEpisodes` / `canReviewEpisodes` /
  `canPublishEpisode` / `canUnpublishEpisode` / `canRemoveEpisode`, the owner-vs-admin publish rule,
  and the `hold_for_review` gate; the publish
  invariant (each missing field refused); optimistic concurrency (`409` on a stale edit and on a
  stale review); the cursor encode/decode; the catalogue ordering and pagination; and
  `tests/unit/episode-phase-one-migration.test.ts` for the migration SQL.
- **Integration** (`tests/integration/episode-routes.test.ts`): the public catalog and detail,
  authorization on every write, the owner publish / unpublish / takedown paths, the administrator
  review path, and the error
  codes. `tests/integration/episode-pages.test.tsx`: the retired `/episodes` catalog and
  `/episodes/[id]` deep link both redirect to their `/archive` equivalents.
  `tests/integration/admin-episodes-page.test.tsx`: the studio renders for an admin and nothing for
  a non-admin. `tests/postgres/postgres-repositories.test.ts` round-trips a published episode with
  its paper link, bilingual captions, and the `hold_for_review` preference against real PostgreSQL.
- **Manual:** run `npm run db:migrate` and `npm run db:seed:episode`; open `/archive` and
  `/archive/[id]` signed out on Android Chrome and iPhone Safari, play the video, switch captions,
  and follow the paper link; then open `/admin-console/episodes`, create a draft, add the video and
  captions, submit it, and publish it as its author.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| An unpublished episode leaks on the public path | Medium | The catalog and the detail read query `status = 'published'`; an unpublished or unknown id is a `404` (§6, §7) |
| Someone publishes without authority | Medium | Publishing is owner-or-admin: `canPublishEpisode` passes only for the episode's own `authorId` or an `admin`; an author whose account sets `hold_for_review` is refused and must clear the administrator review queue; the takedown stays admin-only (§7) |
| A half-built episode is published | Low | The publish invariant is enforced by the service and by two database `CHECK` constraints, so no path can publish an incomplete episode (§5) |
| Two editors clobber each other's draft | Low | The `updatedAt` concurrency check plus `updateEpisodeIfUnchanged` make a lost update a `409` (§5) |
| The migration history diverges from the hosted project | Medium | Both phase-one migrations are in the repo, apply on a fresh database, and each has a verified `down` (§3, §9) |
| "Playable" is mistaken for a streaming integration | Low | Scope is explicit: a direct MP4 through `videoProvider: "url"`; there is no provider adapter (§4, §13 decision 2) |
| Caption, cover, or video references dangle | Low | The launch assets ship with the app — captions and the MP4 under `public/captions/` and `public/media/`, the cover under `public/images/`; `assetId` references point at `media_assets`; the player degrades gracefully if the video fails to load |

## 13. Resolved Decisions

> The product decisions below were confirmed before this note was implemented; this is the resolved
> form of the Definition of Ready.

1. **The episode is a new `episodes` module, not a widening of `content`.** It mirrors the `content`
   module's layering and lifecycle and owns its storage selector; `content` supplies the paper the
   episode explains, and the link is `episode.researchItemId`. No cross-module edge is added (§5, §8).
2. **"Playable" is a direct video URL.** There is no streaming-provider adapter in the repo (only a
   production tracker in `src/modules/video`), so the launch episode ships `videoProvider: "url"`
   with an app-bundled MP4 (`public/media/first-episode.mp4`), captions as `providerReference` VTT
   files under `public/captions/`, and a `<video>` element the player renders only when
   `videoProvider === "url"`; a load failure falls back to the same panel as a missing video so the
   source-paper link stays usable (§4, §6).
3. **Publishing is owner self-service, gated per author.** An episode's `authorId` (or an `admin`)
   may publish it directly; `episode_publishing_preferences.hold_for_review` (default `false`) lets
   an `admin` route a specific author through manual review instead, and an `admin` keeps unpublish
   and takedown. This **replaced** the original explicit-grant design (`episode_publishers` +
   `canApproveEpisodes`), which the `20261211140000` migration dropped (§7, §9.4).
4. **The publish invariant is mirrored in three places** — two database `CHECK` constraints and the
   service's `assertPublishableEpisode` — so a bad direct caller fails with a readable message rather
   than at the database (§5).
5. **Account-backed resume and paid membership were named the next slices; resume has since
   shipped.** The `watch_progress`, `memberships`, and `membership_payments` tables already exist, and
   the player already renders a lock panel for `members_only`. This slice ended at a working free
   episode (§4); **account-backed resume and live watch telemetry are now built** in the follow-up
   [watch-resume-slice.md](watch-resume-slice.md) (the player writes progress to the account and resume
   follows the member, feeding the Analytics rollups). **Paid membership remains deferred.**
6. **The public catalog and the player are server-rendered pages.** They resolve their data and
   strings at the composition root and pass plain-string props to two client islands, per `ADR-002`;
   the admin studio is a third island under the admin-only layout (§8).
7. **The seed is idempotent and env-overridable.** `npm run db:seed:episode` creates the source
   paper and the published free episode with fixed ids, so re-running it is a no-op; the paper URL
   and video URL can be overridden (`SEED_EPISODE_PAPER_URL`, `SEED_EPISODE_VIDEO_URL`), the video
   defaulting to the bundled clip (`/media/first-episode.mp4`), and it requires an `admin`
   (`npm run db:bootstrap-admin`) to act as the approver (§3).
8. **The Bangla caption track defaults on.** The audience is Bangla-first, so the Bangla `<track>`
   carries `default` and the player starts with it showing; the English track is one click away (§3).

**Open questions.**

- The exact body of the `changes_requested` review note. The studio sends a fixed reasonable note
  today; a free-text composer is deferred.

## 14. Definition of Done (`§7.3`)

This slice is done when the acceptance criteria in §3 all pass; code is merged via PR; the unit,
integration, and Postgres round-trip tests are added; the [index](README.md) entry is added and the
slice status reads `Implemented`; and the seed and caption files ship. The cross-cutting index
documents ([api-contracts.md](api-contracts.md), [data-models.md](data-models.md),
[module-boundaries.md](module-boundaries.md), [system-overview.md](system-overview.md), and
[server-vs-client-components.md](server-vs-client-components.md)) are updated as their own
follow-up so the phase-one surface is documented there too — this note is the authoritative record
until then.

## 15. Recommended Implementation Order

The order this slice was built in, and the order to follow for a re-run: migrations (`episodes`,
its siblings, and the phase-one completions) → domain (types, schemas, errors, authorization,
state) → application (`episode-service`) → infrastructure (memory store, driver selector, PostgreSQL
repository) → HTTP helpers and the `/api/episodes/**` routes → the consumer catalog and player pages
with their islands → the admin studio page and its island → the seed script and caption tracks →
tests → docs. Follow the order used by the content and content-review slices
([content-review-slice.md](content-review-slice.md) §15).

## 16. Follow-up Backlog

The Phase-1 acceptance walkthrough names surface area this slice never modelled. Each item below is
an explicit, honest omission (in the spirit of §4) rather than a defect against §3, which this slice
passes as written. The first two are now closed by the `description`/`tags` follow-up (migration
§9.3), and **Unpublish** is now implemented; the rest are recorded here to be picked up by a
follow-up slice:

- **Episode `description`** — *implemented.* The episode carries an optional public `description`
  (nullable `text`) alongside the internal `editorialBrief` and the bilingual `notesEn`/`notesBn`;
  it renders as the lede above the abstract on the Watch title page (§5, §6, §9.3).
- **Episode `tags`** — *implemented.* The episode carries its own `tags: string[]` (browse keywords,
  not null, defaulting to `[]`), authored as a comma-separated field in the studio and merged with the
  linked item's tags on the Watch page (§5, §6, §9.3).
- **Episode-level research PDF** — the paper PDF is `content_items.paperPdfAssetId`; episodes link a
  paper via `researchItemId` and never attach a PDF themselves. Extends the deferred
  **PDF redistribution** item in §4.
- **Admin preview of a draft/transcoded video** — the studio is a form only; `authorizeHlsEpisode`
  serves a playlist only for a `published` episode, so there is no admin path to preview a draft's
  video before release (§6, §13 decision 2).
- **Explicit HLS-exists validation before publish** — `assertPublishableEpisode` checks provider,
  reference, and duration, but nothing verifies that the HLS master/variants actually exist. The
  HLS ladder is produced by the media transcode queue (`video-studio-slice.md`), which is not
  consulted at publish time.
- **Post-publish metadata correction** — a `published` episode is still frozen for direct edit
  (`canEditEpisode` → `409`), but it can now be corrected by **unpublishing** first (which returns
  it to `draft`), editing, and republishing; there is no single in-place correction while live (§5).
- **Replace video / replace PDF** — no dedicated replace operation exists for either artefact; the
  video is swapped by replacing `videoAssetId` on an editable draft.
- **Unpublish** — *implemented.* An owner (or an `admin`) may unpublish a `published` episode,
  returning it to `draft` so it can be corrected and republished
  (`POST /api/episodes/[id]/unpublish`). The delivery guarantee still holds: the HLS broker reads via
  `getPublishedEpisodeById`, so a non-published episode stops issuing playback access.
