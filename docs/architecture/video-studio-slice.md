# Video Studio Slice

- Status: `Implemented` (twenty-fourth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [payments-slice.md](payments-slice.md) (the twenty-third slice; the structural template —
  the last single-table, fully-layered admin module before this one),
  [curriculum-slice.md](curriculum-slice.md) (the twenty-second slice; the same record-then-advance shape)

## 1. Purpose

The Stitch admin design system carries an **"AI Video Studio"** screen
(`projects/12602671275614808942`, screen `cff3ad2b02d44b459d1d6e9fd1ec1c2d`): a studio that composes a
video episode and tracks it through production, with a compose panel beside a roster of productions.
The shared admin surface has no route for it — there is no production record, no
`VIDEO_STORAGE_DRIVER`, no route, and no `video` module. An administrator wanting to plan and track a
video episode has only a dead end.

This document is the design/architecture note and Definition of Ready for the **twenty-fourth product
slice — video studio** — which gives that screen a real home:

- a new protected **`/admin/video`** page, reached from the existing `/admin` index;
- a **new `video` module** owning a persisted `VideoProduction` record (one row per production);
- two endpoints (`POST` and `PATCH /api/video`) — the only new HTTP surface.

It is a **new-module slice**. It adds one module, one table, one page, two endpoints, one client
island, and one `/admin` link — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | An administrator can compose a video production and advance it through production (`queued → in production → published`) — replacing the Stitch screen's dead end (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity session (already built, consumed as an actor); the protected-workspace shell (already built, reused unchanged); the existing `/admin/:path*` middleware matcher (no change needed) |
| Risk level understood | **Low** — the slice is additive and stores no secrets and no personal data, but production administration must be admin-only at every server boundary and an invalid production must fail loudly rather than silently persist (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** An administrator opens `/admin/video`, fills in a production's episode title, narration
language, and distribution format, and creates it — it lands as a **queued** production. They then
advance a production as each stage completes (`queued → in production → published`) from the roster,
or reopen a published one. The roster and its stage counts read straight from the production record.
No non-administrator ever reads or writes a production.

Acceptance criteria:

- [ ] `/admin/video` is a protected route (covered by the existing `/admin/:path*` middleware
      matcher) reached from a new `Video Studio` link on the `/admin` index.
- [ ] `POST /api/video` records a production attributed to the caller and returns it with `201`; an
      unauthenticated request is rejected with `AUTH_UNAUTHORIZED` (`401`); a non-administrator is
      rejected with `VIDEO_FORBIDDEN` (`403`).
- [ ] The stored production carries a fresh surrogate `id`, the `title`, the `language`, the
      `format`, the `status` (always `queued` on create), the `createdBy`, and the create/update times.
- [ ] An unsupported language or format, an empty title, or an oversized field is rejected with
      `VIDEO_VALIDATION_FAILED` (`400`) and stores nothing.
- [ ] `PATCH /api/video` moves a production's `status` between `queued`, `in_production`, and
      `published` and returns the updated production; an unknown id is rejected with
      `VIDEO_NOT_FOUND` (`404`).
- [ ] The `/admin/video` page renders inside the workspace chrome with the `admin`-gated console — a
      compose form over a roster of productions, each with an advance control — and the hero counts
      (In production / Published), counted from the record.
- [ ] The migration creates `video_productions` with a working `down`; the in-memory store mirrors the
      table (create + list + status update).
- [ ] Unit tests cover the schema bounds, the `admin`-only gate, the `404` update path, and the
      queued → in production → published progression; integration tests cover the
      `401`/`403`/`201`/`400`/`200`/`404` paths and that prohibited writes store nothing; component
      tests cover the anonymous and non-admin fallbacks, the rendered form, the POST payload, the
      PATCH payload, and server-error surfacing.
- [ ] The `video-studio-console.tsx` island is the **only** new client code — the page stays a server
      component.

## 4. Scope

**In scope:**

- a `VideoProduction` domain entity and a new `video` module (domain → application →
  infrastructure → api → ui)
- three use cases: `listVideoProductions`, `createVideoProduction` (validate → stamp creator/id/queued/
  time → append), and `setVideoProductionStatus` (validate → transition → return)
- a protected `/admin/video` page reached from a new `/admin` index link, with one `"use client"`
  console island (compose form + roster + advance control)
- two endpoints (`POST` / `PATCH /api/video`), one additive migration creating `video_productions`,
  and the `VIDEO_STORAGE_DRIVER` variable

**Explicitly out of scope (deferred):**

- **the Stitch studio's generation and playback** — the platform has no encoder, no generation
  provider, and no video output, so there is nothing to generate, render, or play back; those
  elements are **omitted** rather than faked (`ADR-001`). This console is a **production tracker**:
  it records a planned production and lets an administrator advance it through the stages the team
  carries out, exactly as the payments ledger records income the platform does not process. The page
  states this plainly in its header comment and lead (§13).
- **attaching a video file / asset** — the production record holds a title, a language, and a format,
  not a media reference; wiring an uploaded asset would pull in `ADR-003` (R2) and is deferred.
- **linking a production to a specific research item** — a production's title is free text this
  slice; a hard reference to `content_items` is deferred until it is asked for.
- **a transcript / caption / script surface** — no script, caption track, or transcript is stored or
  authored; the console is a production tracker only.
- **an automatic or scheduled stage change** — every transition is an explicit administrator action;
  nothing renders or advances on its own (`ADR-008` is untouched).
- **a public or member-facing playback surface** — the video console is the administrator's tracker
  only; no episode page, playlist, or player route is added.
- **localization of the studio copy** — a single English template this slice.

Keeping the slice to one module, one table, one page, and two endpoints keeps it on `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/video/domain/video-types.ts`:

| Type | Fields |
| --- | --- |
| `VideoLanguage` | `"bn" \| "en"` |
| `VideoFormat` | `"landscape" \| "portrait" \| "square"` |
| `VideoStatus` | `"queued" \| "in_production" \| "published"` |
| `VideoProduction` | `{ id; title; language; format; status; createdBy; createdAt; updatedAt }` |
| `VideoActor` | `{ id; roles }` (resolved from identity at the composition root) |
| `CreateProductionInput` | `{ title; language; format }` (the compose payload as received) |
| `AdvanceProductionInput` | `{ id; status }` (the transition payload as received) |

Repository contract (`VideoRepository`):

| Method | Contract |
| --- | --- |
| `createProduction(production)` | Append the production and return the stored record |
| `listProductions()` | Return every production, newest-created first |
| `updateProductionStatus(id, status, updatedAt)` | Set the production's status and update time, returning the updated record or `undefined` when the id is unknown |

The in-memory `VideoStore` holds `productions: VideoProduction[]`.

Notes:

- **A production has a surrogate `id` and records its `createdBy`.** The studio holds many
  productions, so the identity is a fresh `id` and the creating administrator is stamped on the row —
  every production is attributable ([module-boundaries.md](module-boundaries.md) §6).
- **The language and the format are closed sets.** The studio's narration languages (`bn`, `en`) and
  distribution formats (`landscape`, `portrait`, `square`) are the module's closed sets; the compose
  schema accepts only those, so the stored production is always a supported shape.
- **The lifecycle is a three-stage production progression.** A production is created `queued`, then an
  administrator moves it to `in_production` and on to `published` (or reopens it back to `queued`);
  each stage is an explicit human action — the studio does not render or advance anything by itself
  (§7).
- **Defaults live in one place.** `video-config.ts` exports `DEFAULT_VIDEO_STATUS` and the driver
  resolver; the service, the selector, and the memory/postgres paths all read that single source of
  truth, mirroring the other modules' `*-config.ts` pattern.
- **Labels live in the ui layer.** `video-format.ts` exports `videoStatusLabel`, `videoLanguageLabel`,
  and `videoFormatLabel` so the console island renders the closed sets identically and never drifts
  (§8).

## 6. API Contracts

The two endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). Both require an **administrator** session; the creator is taken from the
session, never from the body.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/video` | Compose a video production (as queued) | admin |
| `PATCH` | `/api/video` | Set a production's status (`queued` \| `in_production` \| `published`) | admin |

### 6.1 `POST /api/video`

- **Request:** `{ "title": "Quantum states, explained", "language": "bn", "format": "landscape" }`.
  `title` is required and non-empty (at most 160 characters); `language` is one of `bn`, `en`;
  `format` is one of `landscape`, `portrait`, `square`. Unknown keys are stripped.
- **Success** `201`: `{ "production": { "…VideoProduction…" } }` — the stored record, always
  `status: "queued"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `VIDEO_FORBIDDEN` (403 — not an
  administrator), `VIDEO_VALIDATION_FAILED` (400 — an empty title, an unsupported language or format,
  or an oversized field), `VIDEO_UNKNOWN` (500).

### 6.2 `PATCH /api/video`

- **Request:** `{ "id": "…", "status": "in_production" }`. `id` is required and non-empty; `status`
  is one of `queued`, `in_production`, `published`. Unknown keys are stripped.
- **Success** `200`: `{ "production": { "…VideoProduction…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VIDEO_FORBIDDEN` (403), `VIDEO_VALIDATION_FAILED`
  (400 — a missing id or an unknown status), `VIDEO_NOT_FOUND` (404 — an unknown id),
  `VIDEO_UNKNOWN` (500).

The page additionally reads the productions through the module's `listVideoProductions` use case at
the composition root (no HTTP round-trip), so `GET` is intentionally not an endpoint.

### 6.3 Error codes

New codes, whose executable source of truth is `src/modules/video/domain/video-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `VIDEO_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty title, unsupported language or format, or unknown status) |
| `VIDEO_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `VIDEO_NOT_FOUND` | 404 | The referenced production id is unknown |
| `VIDEO_UNKNOWN` | 500 | Unhandled failure (fallback) |

`AUTH_UNAUTHORIZED` is the module's reused envelope code.

## 7. Authorization Model

- **Production administration is administrator-only.** The endpoint resolves the acting member
  (`resolveVideoActor`) and the service asserts `canManageVideo(actor.roles)` — the `admin` gate —
  before every read and write, so a non-administrator is rejected with `VIDEO_FORBIDDEN` (`403`) at
  the server boundary.
- **The creator is taken only from the session.** There is no `createdBy` in any request body, so a
  caller cannot attribute a production to another member.
- **The page re-checks the gate defensively.** The edge middleware gates `/admin/:path*`, and the page
  resolves the viewer again server-side and renders the restricted notice unless `canManageVideo`
  passes, so the console never renders for an anonymous visitor or a non-administrator; the endpoints
  independently return `401`/`403` (`ADR-001`: authorization is enforced at server boundaries, never
  by the client).
- **A production is neither a secret nor personal data.** The row stores a title, a language, a
  format, and a status — no credential, no personal data, and no media — but the whole surface is
  admin-scoped and no member-facing read exposes it.
- **Composition root.** The endpoint resolves the actor with a new `app/api/video/video-actor.ts`
  (mirroring `app/api/payments/payment-actor.ts`); the page resolves the viewer with the existing
  `app/community-session.ts` (`getCommunityViewer`). The `video` module imports identity **types
  only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/video/
  domain/         video-types.ts        (new: VideoLanguage/VideoFormat/VideoStatus/VideoProduction/
                                         VideoActor/VideoRepository/VideoStore)
                  video-errors.ts       (new: VIDEO_* codes + VideoError)
                  video-config.ts       (new: DEFAULT_VIDEO_STATUS + resolveVideoRepositoryDriver)
                  video-authorization.ts (new: canManageVideo — the admin gate)
                  video-schemas.ts      (new: compose/advance schemas)
  application/    video-service.ts      (new: parse helpers, list/create/setStatus use cases)
  infrastructure/ video-repository.ts   (new: driver selector)
                  video-store.ts        (new: in-memory repository)
                  postgres-video-repository.ts (new: SQL repository)
  api/            video-http.ts         (new: response + error shaping)
  ui/             video-format.ts       (new: status/language/format labels)
                  video-studio-console.tsx (new: "use client" console island)
app/
  api/video/video-actor.ts              (new: composition-root actor helper)
  api/video/route.ts                    (new: POST + PATCH)
  admin/video/page.tsx                  (new: the admin leaf page; reuses community-session)
  admin/page.tsx                        (change: + a Video Studio link)
app/globals.css                         (change: + the .video-* block)
migrations/20261129180000_create_video_productions.cjs  (new: the video_productions table)
```

- **One new module, one new edge.** `video` owns an administrative product concern (the production
  tracker), so it is a module of its own. Its only dependency is `platform` (the shared Postgres pool
  config — the same single edge every storage module has), so it adds no module-to-module behaviour
  edge.
- **The page is composed in `app/**`.** `app/admin/video/page.tsx` resolves the viewer (through the
  existing `community-session` helper), asserts the `admin` gate, and passes the productions to the
  island as a plain prop — the composition-root pattern the rest of the app uses.
- **One client island.** `video-studio-console.tsx` is the only `"use client"` file the slice adds
  (`useState` + `POST`/`PATCH` fetches); the page, the session helper, and `video-format.ts` stay
  server-safe ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **No middleware change.** `/admin/video` is already covered by the existing `/admin/:path*`
  matcher, so `middleware.ts` is untouched.
- **The `/admin` link is presentation only.** `app/admin/page.tsx` gains a plain `Link`; it imports
  nothing new and stays presentational.

## 9. Persistence and Migration

New migration `migrations/20261129180000_create_video_productions.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table).

### 9.1 `video_productions` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `language` | `text` | not null (`bn` \| `en`) |
| `format` | `text` | not null (`landscape` \| `portrait` \| `square`) |
| `status` | `text` | not null (`queued` \| `in_production` \| `published`) |
| `created_by` | `text` | not null |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

- `id` **is** the primary key (a surrogate id — one production per row), so **no** secondary index is
  needed for the read path, and there is **no cross-table foreign key**: it stores a bare `created_by`
  as `text`, matching `created_by`/`recorded_by` on the other tables.
- Every column is `text`, matching the ISO-`text` convention the other tables use for their scalar
  fields — this table has **no numeric column** (unlike `revenue_entries`' `amount`).
- Every column is **new** (a brand-new table), so the migration rewrites no existing row and adds no
  locks beyond the `create table`.

**Queries:**

- **Insert:** `insert into video_productions (id, title, language, format, status, created_by,
  created_at, updated_at) values ($1, …, $8) returning …`.
- **List:** `select … from video_productions order by created_at desc, id desc`.
- **Update status:** `update video_productions set status = $2, updated_at = $3 where id = $1
  returning …`.

The in-memory path mirrors it: `productions: VideoProduction[]`, with a `createProduction` that pushes
the record, a `listProductions` that returns a copy, and an `updateProductionStatus` that mutates the
matching record's status and update time (returning `undefined` when no id matches).

### 9.2 Configuration

| Variable | Meaning | Default |
| --- | --- | --- |
| `VIDEO_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `video` module's repository, exactly like the other modules' storage drivers | `auto` |

- `docs/configuration.md` gains the storage variable, and `.env.example` gains the same, matching the
  other modules. **No other configuration is added.**

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media is stored or served; a production is a title, two closed-set labels,
  and a status, and carries no video file or attachment.
- **`ADR-005` (Redis)** — no caching or rate limiting; productions are durable PostgreSQL (and an
  in-memory list in tests).
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the console is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour; every stage change is an explicit administrator
  action.

Uses only `ADR-004` (PostgreSQL — one new table) and `ADR-009` (NB-UX — the mobile-first admin console
the screen aligns), plus the already-built `identity` session surface.

## 11. Testing Plan (`§7.3`)

- **Unit (domain rules):** `createVideoProductionSchema` rejects an empty title, an unsupported
  language, and an unsupported format, and accepts a valid production;
  `advanceVideoProductionSchema` accepts only `queued`/`in_production`/`published`; `canManageVideo`
  passes only for `admin`.
- **Unit (service):** `createVideoProduction` stamps a production with the acting administrator's id,
  a fresh id, `status: "queued"`, and the create/update times; a non-administrator raises
  `VIDEO_FORBIDDEN` (`403`) before any write; an empty title raises `VIDEO_VALIDATION_FAILED` (`400`)
  and stores nothing; an unknown id on the transition raises `VIDEO_NOT_FOUND` (`404`); a
  `queued → in_production → published` progression returns the updated record each time.
- **Unit (memory store):** `createProduction` persists and returns the record, `listProductions`
  returns the roster, and `updateProductionStatus` mutates the status (and returns `undefined` for an
  unknown id).
- **Integration (routes):** `401` unauthenticated; `403` for an authenticated non-administrator; a
  `201` for an administrator creation that echoes the production as queued; a `400` for an invalid
  body that stores nothing; a `200` for the status transition; a `404` for an unknown id; and that a
  prohibited write stores nothing.
- **Component:** `/admin/video` renders the "Session unavailable" fallback for an anonymous visitor;
  renders the "Administrator access required" notice for a non-administrator; renders the console for
  an administrator; lists a production with its language, format, and status; submits the compose
  payload (`{ title, language, format }`) to `/api/video`; and PATCHes
  `{ id, status: "in_production" }` for the advance control, surfacing a server error without losing
  the form.
- **Integration (migration):** the migration `up` creates `video_productions` (columns and PK) and
  `down` drops it.
- **Manual:** run with `VIDEO_STORAGE_DRIVER=memory`; register an administrator; open `/admin/video`
  from the `/admin` index; compose a production; advance it to `in production` and then `published`;
  confirm the roster and the stage counts update and that the request returned `201`/`200`.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **non-administrator** creates or reads a production | Medium | `canManageVideo` gates every use case and the page re-checks it; the endpoints return `VIDEO_FORBIDDEN` (`403`) and tests assert the gate (§7, §11) |
| A production is attributed to **another member** | Low | The creator is taken only from the session and no `createdBy` is accepted from the body (§7) |
| A **malformed production** silently persists (empty title, unsupported language or format) | Medium | The compose schema requires a non-empty title and closed language/format sets, and an invalid body is a `400` that stores nothing, never a silent write (§6, §11) |
| A **status write** targets an unknown id and appears to succeed | Low | `setVideoProductionStatus` raises `VIDEO_NOT_FOUND` (`404`) when the repository returns no record (§6, §11) |
| A **decorative Stitch element** (generation, playback, storyboard) is faked with no backing | Low | There is no encoder, provider, or video output, so those elements are omitted per `ADR-001`; the console is a production tracker and says so (§1, §4, §13) |
| The console **implies the platform renders video** | Low | The header comment, the lead, and the console note state plainly that the studio records and tracks productions and does not generate or render video itself (§4, §13) |
| A **new module** adds cross-module coupling or a cycle | Low | `video` depends only on `platform` (the leaf) and imports identity **types only** (§8) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is
> the resolved form of the Definition of Ready.

1. **Surface — a new protected `/admin/video` page.** The Stitch "AI Video Studio" screen becomes a
   real `/admin/video` route reached from a new `Video Studio` link on the `/admin` index; it is
   already covered by the existing `/admin/:path*` middleware matcher, and the page re-checks the
   session and the `admin` gate server-side (§3, §7).
2. **Backend — a new `video` module with a single table.** The production tracker is a product domain
   of its own, so it lives in a dedicated module (domain → application → infrastructure → api → ui)
   with a `video_productions` table keyed by a surrogate `id` and recording `created_by` — not folded
   into `content` (which owns research items) and not into `platform` (the domain-free leaf)
   (§5, §8, §9).
3. **Scope — compose and advance.** The first cut creates a production as queued and moves it between
   `queued`, `in_production`, and `published`; asset attachment, content linking, scripts/captions,
   automatic stage changes, and a playback surface are deferred (§4).
4. **Language and format — closed sets.** The studio's narration languages (`bn`, `en`) and
   distribution formats (`landscape`, `portrait`, `square`) are the module's closed sets, so the
   stored production is always a supported shape (§5, §6).
5. **Lifecycle — a three-stage production progression.** A production is created `queued`, then moves
   to `in_production` and on to `published` (or reopens to `queued`); every stage is an explicit
   administrator action, because nothing renders or advances on its own (§5, §7).
6. **Honesty — omit the unbacked Stitch studio, and state the tracker plainly.** The platform has no
   encoder, no generation provider, and no video output, so the studio's generation and playback
   elements are omitted rather than faked (`ADR-001`); the page and the console note say plainly that
   the studio records and tracks productions and does not generate or render video itself (§1, §4).
7. **Island — one `"use client"` console.** The compose form, the roster, and the advance control are a
   single leaf island, with the shared status/language/format labels in `video-format.ts`; the page
   stays a server component (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the
`POST`/`PATCH /api/video` endpoints and the new `VIDEO_VALIDATION_FAILED`/`VIDEO_FORBIDDEN`/
`VIDEO_NOT_FOUND` codes), [data-models.md](data-models.md) (the `VideoProduction` type, the
`video_productions` table, the repository and store, and the `VIDEO_STORAGE_DRIVER`),
[module-boundaries.md](module-boundaries.md) (the new module and its single `platform` edge),
[system-overview.md](system-overview.md) (the module map and the `/admin/video` surface),
[server-vs-client-components.md](server-vs-client-components.md) (the `video-studio-console.tsx`
island), [configuration.md](../configuration.md) and [.env.example](../../.env.example) (the one new
storage variable), and the [index](README.md) entry are updated; the migration is added with a working
`down`; and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `video_productions`) → video domain (`VideoLanguage`/`VideoFormat`/
`VideoStatus`/`VideoProduction`/`VideoActor`/repository/store types → `VideoError` and the `VIDEO_*`
codes → `video-config.ts` default + driver resolver → `canManageVideo` → the compose/advance schemas)
→ infrastructure (memory store: `createProduction`/`listProductions`/`updateProductionStatus`, then
the driver selector and the PostgreSQL repository in the same order) → application
(`parseCreateVideoProductionInput`, `parseAdvanceVideoProductionInput`, `listVideoProductions`,
`createVideoProduction`, `setVideoProductionStatus`) → the video endpoints
(`app/api/video/video-actor.ts` and `route.ts`) → the `/admin/video` page (`video-format.ts`, the
`video-studio-console.tsx` island, `page.tsx`) → the `/admin` link and the `.video-*` CSS → tests →
docs update. Follow the order used by the payments and curriculum slices
([payments-slice.md](payments-slice.md) §15, [curriculum-slice.md](curriculum-slice.md) §15).
