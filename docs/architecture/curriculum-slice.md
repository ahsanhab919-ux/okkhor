# Curriculum Slice

- Status: `Implemented` (twenty-second product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [feedback-slice.md](feedback-slice.md) (the twenty-first slice; the structural template —
  the last single-table, fully-layered module before this one), [settings-slice.md](settings-slice.md)
  (the twentieth slice; this is the next product surface)

## 1. Purpose

The Stitch admin design system carries a **"Curriculum Control"** screen
(`projects/12602671275614808942`, screen `12ac8f31a119473cb1b2fdc9e101c2a0`): a curation surface with an
enrolment-chart summary, a create form, and a roster of class-level units. The shared admin sidebar's
`menu_book` "Curriculum" entry (`design-screens/admin-dashboard.html`) points at a route the app has
never had — there is no curriculum store, no `CURRICULUM_STORAGE_DRIVER`, no route, and no `curriculum`
module. An administrator wanting to compose the class-level syllabus has only a dead end.

This document is the design/architecture note and Definition of Ready for the **twenty-second product
slice — curriculum control** — which gives that screen a real home:

- a new protected **`/admin/curriculum`** page, reached from the existing `/admin` index;
- a **new `curriculum` module** owning a persisted, curatable `CurriculumUnit` record (one row per
  unit);
- two endpoints (`POST` and `PATCH /api/curriculum`) — the only new HTTP surface.

It is a **new-module slice**. It adds one module, one table, one page, two endpoints, one client
island, and one `/admin` link — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | An administrator can curate class-level curriculum units — create one as a draft, then publish it — replacing the Stitch screen's dead end (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity session (already built, consumed as an actor); the protected-workspace shell (already built, reused unchanged); the existing `Icon` set; the existing `/admin/:path*` middleware matcher (no change needed) |
| Risk level understood | **Low** — the slice is additive and stores no secrets, but curation must be admin-only at every server boundary and an invalid unit must fail loudly rather than silently persist (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** An administrator opens `/admin/curriculum`, fills in a unit's title, class level, subject,
and optional summary, and adds it — it lands as a **draft**. They then publish a unit (or move it back to
draft) from the roster. The roster and its counts read straight from the curriculum record. No
non-administrator ever reads or writes a unit.

Acceptance criteria:

- [ ] `/admin/curriculum` is a protected route (covered by the existing `/admin/:path*` middleware
      matcher) reached from a new `Curriculum` link on the `/admin` index.
- [ ] `POST /api/curriculum` records a unit owned by the caller and returns it with `201`; an
      unauthenticated request is rejected with `AUTH_UNAUTHORIZED` (`401`); a non-administrator is
      rejected with `CURRICULUM_FORBIDDEN` (`403`).
- [ ] The stored unit carries a fresh surrogate `id`, the `title`, the `level`, the `subject`, the
      optional `summary`, the `status` (always `draft` on create), the `createdBy`, and the create/update
      times.
- [ ] A blank summary stores no `summary` (the field is absent, not `""`).
- [ ] An unknown level, an empty title/subject, or an oversized field is rejected with
      `CURRICULUM_VALIDATION_FAILED` (`400`) and stores nothing.
- [ ] `PATCH /api/curriculum` sets a unit's `status` to `draft` or `published` and returns the updated
      unit; an unknown id is rejected with `CURRICULUM_NOT_FOUND` (`404`).
- [ ] The `/admin/curriculum` page renders inside the workspace chrome with the `admin`-gated console —
      a create form over a roster of unit cards, each with a Publish / Move-to-draft control — and the
      hero counts (Published / Drafts) counted from the record.
- [ ] The migration creates `curriculum_units` with a working `down`; the in-memory store mirrors the
      table (create + list + status update).
- [ ] Unit tests cover the schema bounds, the blank-summary rule, the `admin`-only gate, the `404`
      update path, and the publish transition; integration tests cover the `401`/`403`/`201`/`400`/`200`/
      `404` paths and that prohibited writes store nothing; component tests cover the anonymous and
      non-admin fallbacks, the rendered form, the POST payload, the PATCH payload, and server-error
      surfacing.
- [ ] The `curriculum-console.tsx` island is the **only** new client code — the page stays a server
      component.

## 4. Scope

**In scope:**

- a `CurriculumUnit` domain entity and a new `curriculum` module (domain → application →
  infrastructure → api → ui)
- three use cases: `listCurriculumUnits`, `createCurriculumUnit` (validate → stamp id/owner/draft/time
  → append), and `setCurriculumUnitStatus` (validate → transition → return)
- a protected `/admin/curriculum` page reached from a new `/admin` index link, with one `"use client"`
  console island (create form + roster + publish control)
- two endpoints (`POST` / `PATCH /api/curriculum`), one additive migration creating `curriculum_units`,
  and the `CURRICULUM_STORAGE_DRIVER` variable

**Explicitly out of scope (deferred):**

- **the Stitch enrolment charts and per-subject heatmaps** — those figures have no backing in the
  curriculum record (no enrolment, no per-subject aggregation), so they are **omitted** rather than
  faked; the hero shows the two figures the record can honestly produce (Published / Drafts). This is
  the `ADR-001` loud-throw behaviour, recorded in the page's header comment (§13).
- **unit editing beyond the status transition** — a unit's title/level/subject/summary are set at
  create; an edit surface is deferred until it is asked for. The one mutation this slice adds is the
  draft ↔ published transition.
- **attaching learning resources / media to a unit** — the Stitch screen shows no attachment control
  and there is no `media` join, so no resource wiring is added.
- **a learner-facing curriculum read surface** — this slice is the administrator's curation console
  only; no public `/curriculum` route is added, and the published status is a curation state with no
  downstream consumer yet.
- **localization of the curriculum copy** — a single English template this slice.

Keeping the slice to one module, one table, one page, and two endpoints keeps it on `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/curriculum/domain/curriculum-types.ts`:

| Type | Fields |
| --- | --- |
| `CurriculumLevel` | `"class-6" \| "class-7" \| "class-8" \| "class-9" \| "class-10" \| "ssc" \| "hsc"` |
| `CurriculumStatus` | `"draft" \| "published"` |
| `CurriculumUnit` | `{ id; title; level; subject; summary?; status; createdBy; createdAt; updatedAt }` |
| `CurriculumActor` | `{ id; roles }` (resolved from identity at the composition root) |
| `CreateCurriculumUnitInput` | `{ title; level; subject; summary? }` (the create payload as received) |
| `UpdateCurriculumUnitInput` | `{ id; status }` (the transition payload as received) |

Repository contract (`CurriculumRepository`):

| Method | Contract |
| --- | --- |
| `createUnit(unit)` | Append the unit and return the stored record |
| `listUnits()` | Return every unit, newest-created first |
| `updateUnitStatus(id, status, updatedAt)` | Set the unit's status and update time, returning the updated record or `undefined` when the id is unknown |

The in-memory `CurriculumStore` holds `units: CurriculumUnit[]`.

Notes:

- **A unit has a surrogate `id` and records its `createdBy`.** A single curriculum may hold many units,
  so the identity is a fresh `id` and the curator is recorded on the row — every unit is attributable
  ([module-boundaries.md](module-boundaries.md) §6).
- **The level is a closed set.** The Stitch select's seven class levels are the module's closed set
  (`class-6`…`class-10`, `ssc`, `hsc`); the create schema accepts only those, so the stored record is
  always a supported level.
- **The lifecycle is a two-state curation transition.** A unit is created `draft` and an administrator
  moves it to `published` (or back); there is no review queue and no third state — the publisher **is**
  the curator (§7).
- **Defaults live in one place.** `curriculum-config.ts` exports `DEFAULT_CURRICULUM_STATUS` and the
  driver resolver; the service, the selector, and the memory/postgres paths all read that single source
  of truth, mirroring the other modules' `*-config.ts` pattern.

## 6. API Contracts

The two endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). Both require an **administrator** session; the curator is taken from the
session, never from the body.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/curriculum` | Create a curriculum unit (as a draft) | admin |
| `PATCH` | `/api/curriculum` | Set a unit's status (`draft` \| `published`) | admin |

### 6.1 `POST /api/curriculum`

- **Request:** `{ "title": "Physics — Force and Motion", "level": "class-9", "subject": "Science",
  "summary": "…" }`. `title` is required and non-empty (at most 160 characters); `level` is one of the
  seven class levels; `subject` is required and non-empty (at most 80 characters); `summary` is optional
  (at most 1000 characters) and, when present but blank, is treated as absent. Unknown keys are
  stripped.
- **Success** `201`: `{ "unit": { "…CurriculumUnit…" } }` — the stored record, always `status: "draft"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CURRICULUM_FORBIDDEN` (403 — not an
  administrator), `CURRICULUM_VALIDATION_FAILED` (400 — an empty title/subject, an unknown level, or an
  oversized field), `CURRICULUM_UNKNOWN` (500).

### 6.2 `PATCH /api/curriculum`

- **Request:** `{ "id": "…", "status": "published" }`. `id` is required and non-empty; `status` is one
  of `draft`, `published`. Unknown keys are stripped.
- **Success** `200`: `{ "unit": { "…CurriculumUnit…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CURRICULUM_FORBIDDEN` (403), `CURRICULUM_VALIDATION_FAILED`
  (400 — a missing id or an unknown status), `CURRICULUM_NOT_FOUND` (404 — an unknown id),
  `CURRICULUM_UNKNOWN` (500).

The page additionally reads the roster through the module's `listCurriculumUnits` use case at the
composition root (no HTTP round-trip), so `GET` is intentionally not an endpoint.

### 6.3 Error codes

New codes, whose executable source of truth is
`src/modules/curriculum/domain/curriculum-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `CURRICULUM_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty title/subject, unknown level, or unknown status) |
| `CURRICULUM_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `CURRICULUM_NOT_FOUND` | 404 | The referenced unit id is unknown |
| `CURRICULUM_UNKNOWN` | 500 | Unhandled failure (fallback) |

`AUTH_UNAUTHORIZED` is the module's reused envelope code.

## 7. Authorization Model

- **Curation is administrator-only.** The endpoint resolves the acting member (`resolveCurriculumActor`)
  and the service asserts `canCurate(actor.roles)` — the `admin` gate — before every read and write, so
  a non-administrator is rejected with `CURRICULUM_FORBIDDEN` (`403`) at the server boundary.
- **The curator is taken only from the session.** There is no `createdBy` in any request body, so a
  caller cannot attribute a unit to another member.
- **The page re-checks the gate defensively.** The edge middleware gates `/admin/:path*`, and the page
  resolves the viewer again server-side and renders the restricted notice unless `canCurate` passes, so
  the console never renders for an anonymous visitor or a non-administrator; the endpoints independently
  return `401`/`403` (`ADR-001`: authorization is enforced at server boundaries, never by the client).
- **A unit is not a secret, but it is administrative.** The row stores a title, a level, a subject, and
  a summary — no credential and no personal data — but the whole surface is admin-scoped and no
  member-facing read exposes it yet.
- **Composition root.** The endpoint resolves the actor with a new
  `app/api/curriculum/curriculum-actor.ts` (mirroring `app/api/feedback/feedback-actor.ts`); the page
  resolves the viewer with `app/curriculum-session.ts`. The `curriculum` module imports identity **types
  only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/curriculum/
  domain/         curriculum-types.ts        (new: CurriculumLevel/CurriculumStatus/CurriculumUnit/
                                              CurriculumActor/CurriculumRepository/CurriculumStore)
                  curriculum-errors.ts        (new: CURRICULUM_* codes + CurriculumError)
                  curriculum-config.ts        (new: DEFAULT_CURRICULUM_STATUS +
                                              resolveCurriculumRepositoryDriver)
                  curriculum-authorization.ts (new: canCurate — the admin gate)
                  curriculum-schemas.ts       (new: create/update schemas)
  application/    curriculum-service.ts      (new: parse helpers, list/create/setStatus use cases)
  infrastructure/ curriculum-repository.ts   (new: driver selector)
                  curriculum-store.ts          (new: in-memory repository)
                  postgres-curriculum-repository.ts (new: SQL repository)
  api/            curriculum-http.ts         (new: response + error shaping)
  ui/             curriculum-console.tsx     (new: "use client" console island)
app/
  api/curriculum/curriculum-actor.ts         (new: composition-root actor helper)
  api/curriculum/route.ts                    (new: POST + PATCH)
  curriculum-session.ts                      (new: composition-root viewer, mirrors feedback-session.ts)
  admin/curriculum/page.tsx                  (new: the admin leaf page)
  admin/page.tsx                             (change: + a Curriculum link)
app/globals.css                              (change: + the .curriculum-* block)
migrations/20261129160000_create_curriculum_units.cjs  (new: the curriculum_units table)
```

- **One new module, one new edge.** `curriculum` owns an administrative product concern (the class-level
  syllabus), so it is a module of its own. Its only dependency is `platform` (the shared Postgres pool
  config — the same single edge every storage module has), so it adds no module-to-module behaviour
  edge.
- **The page is composed in `app/**`.** `app/admin/curriculum/page.tsx` resolves the viewer (through
  identity), asserts the `admin` gate, and passes the units to the island as a plain prop — the
  composition-root pattern the rest of the app uses.
- **One client island.** `curriculum-console.tsx` is the only `"use client"` file the slice adds
  (`useState` + `POST`/`PATCH` fetches); the page and session helper stay server components
  ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **No middleware change.** `/admin/curriculum` is already covered by the existing `/admin/:path*`
  matcher, so `middleware.ts` is untouched.
- **The `/admin` link is presentation only.** `app/admin/page.tsx` gains a plain `Link`; it imports
  nothing new and stays presentational.

## 9. Persistence and Migration

New migration `migrations/20261129160000_create_curriculum_units.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table).

### 9.1 `curriculum_units` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `class_level` | `text` | not null (`class-6` … `class-10` \| `ssc` \| `hsc`) |
| `subject` | `text` | not null |
| `summary` | `text` | nullable |
| `status` | `text` | not null (`draft` \| `published`) |
| `created_by` | `text` | not null |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

- `id` **is** the primary key (a surrogate id — one unit per row), so **no** secondary index is needed
  for the read path, and there is **no cross-table foreign key**: it stores a bare `created_by` as
  `text`, matching `author_id`/`created_by` on the other tables.
- The column is named `class_level` (not `level`) to keep the SQL vocabulary explicit; the domain maps
  it back to `level`.
- Every column is **new** (a brand-new table), so the migration rewrites no existing row and adds no
  locks beyond the `create table`.

**Queries:**

- **Insert:** `insert into curriculum_units (id, title, class_level, subject, summary, status,
  created_by, created_at, updated_at) values ($1, …, $9) returning …`.
- **List:** `select … from curriculum_units order by created_at desc, id desc`.
- **Update status:** `update curriculum_units set status = $2, updated_at = $3 where id = $1
  returning …`.

The in-memory path mirrors it: `units: CurriculumUnit[]`, with a `createUnit` that pushes the record, a
`listUnits` that returns a copy, and an `updateUnitStatus` that mutates the matching record's status and
update time (returning `undefined` when no id matches).

### 9.2 Configuration

| Variable | Meaning | Default |
| --- | --- | --- |
| `CURRICULUM_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `curriculum` module's repository, exactly like the other modules' storage drivers | `auto` |

- `docs/configuration.md` gains the storage variable, and `.env.example` gains the same, matching the
  other modules. **No other configuration is added.**

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a unit is text and carries no attachment.
- **`ADR-005` (Redis)** — no caching or rate limiting; units are durable PostgreSQL (and an in-memory
  list in tests).
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the console is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (PostgreSQL — one new table) and `ADR-009` (NB-UX — the mobile-first admin console
the screen aligns), plus the already-built `identity` session surface.

## 11. Testing Plan (`§7.3`)

- **Unit (domain rules):** the closed level set accepts only the seven levels; a blank summary resolves
  to `undefined`; the title cap (`160`) and subject cap (`80`) hold; the update schema accepts only
  `draft`/`published`; `canCurate` passes only for `admin`.
- **Unit (service):** `createCurriculumUnit` stamps a unit with the acting administrator's id, a fresh
  id, the resolved level/subject, `status: "draft"`, and the create/update times; a blank summary leaves
  `summary` absent; an invalid body raises `CURRICULUM_VALIDATION_FAILED` (`400`); a non-administrator
  raises `CURRICULUM_FORBIDDEN` (`403`) before any write; an unknown id on the transition raises
  `CURRICULUM_NOT_FOUND` (`404`); a `draft → published` transition returns the updated record.
- **Unit (memory store):** `createUnit` persists and returns the record, `listUnits` returns the
  roster, and `updateUnitStatus` mutates the status.
- **Integration (routes):** `401` unauthenticated; `403` for an authenticated non-administrator; a `201`
  for an administrator create that echoes the unit as a draft; a `400` for an invalid body that stores
  nothing; a `200` for the publish transition; a `404` for an unknown id; and that a prohibited write
  stores nothing.
- **Component:** `/admin/curriculum` renders the "Session unavailable" fallback for an anonymous
  visitor; renders the "Administrator access required" notice for a non-administrator; renders the
  console for an administrator; lists a curated unit; submits the create payload
  (`{ title, level, subject, summary: "" }`) to `/api/curriculum`; and PATCHes `{ id, status:
  "published" }` for the publish control, surfacing a server error without losing the form.
- **Integration (migration):** the migration `up` creates `curriculum_units` (columns and PK) and `down`
  drops it.
- **Manual:** run with `CURRICULUM_STORAGE_DRIVER=memory`; register an administrator; open
  `/admin/curriculum` from the `/admin` index; add a unit; publish it; confirm the roster and the
  Published count update and that the request returned `201`/`200`.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **non-administrator** curates or reads the syllabus | Medium | `canCurate` gates every use case and the page re-checks it; the endpoints return `CURRICULUM_FORBIDDEN` (`403`) and tests assert the gate (§7, §11) |
| A unit is attributed to **another member** | Low | The curator is taken only from the session and no `createdBy` is accepted from the body (§7) |
| A **malformed unit** silently persists (empty title/subject or an unknown level) | Medium | The create schema requires a non-empty title/subject and a closed level set, and an invalid body is a `400` that stores nothing, never a silent write (§6, §11) |
| A **status write** targets an unknown id and appears to succeed | Low | `setCurriculumUnitStatus` raises `CURRICULUM_NOT_FOUND` (`404`) when the repository returns no record (§6, §11) |
| A **decorative Stitch figure** (enrolment chart, subject heatmap) is faked with no backing | Low | Those figures have no domain backing and are omitted per `ADR-001`; the hero shows only the two figures the record can produce (§1, §4, §13) |
| A **new module** adds cross-module coupling or a cycle | Low | `curriculum` depends only on `platform` (the leaf) and imports identity **types only** (§8) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is
> the resolved form of the Definition of Ready.

1. **Surface — a new protected `/admin/curriculum` page.** The Stitch "Curriculum Control" screen
   becomes a real `/admin/curriculum` route reached from a new link on the `/admin` index; it is already
   covered by the existing `/admin/:path*` middleware matcher, and the page re-checks the session and
   the `admin` gate server-side (§3, §7).
2. **Backend — a new `curriculum` module with a single table.** The class-level syllabus is a product
   domain of its own, so it lives in a dedicated module (domain → application → infrastructure → api →
   ui) with a `curriculum_units` table keyed by a surrogate `id` and recording `created_by` — not folded
   into `content` (which owns research items) and not into `platform` (the domain-free leaf) (§5, §8, §9).
3. **Scope — curate and publish.** The first cut creates a unit as a draft and moves it between `draft`
   and `published`; unit editing beyond the status transition, resource attachments, and a learner-facing
   read surface are deferred (§4).
4. **Level — a closed set of seven class levels.** The Stitch select's options
   (`class-6`…`class-10`, `ssc`, `hsc`) are the module's closed set, so the stored record is always a
   supported level (§5, §6).
5. **Lifecycle — a two-state curation transition.** A unit is created `draft` and an administrator
   publishes it (or moves it back); there is no review queue, because the publisher is the curator —
   this grounds the Stitch activity feed's "approved" line (§5, §7).
6. **Honesty — omit the unbacked Stitch figures.** The enrolment charts and per-subject heatmaps have no
   domain backing, so they are omitted rather than faked; the hero reports only Published / Drafts,
   counted from the record (`ADR-001`, §4).
7. **Island — one `"use client"` console.** The create form, the roster, and the publish control are a
   single leaf island; the page stays a server component (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the
`POST`/`PATCH /api/curriculum` endpoints and the new `CURRICULUM_VALIDATION_FAILED`/`CURRICULUM_FORBIDDEN`/
`CURRICULUM_NOT_FOUND` codes), [data-models.md](data-models.md) (the `CurriculumUnit` type, the
`curriculum_units` table, the repository and store, and the `CURRICULUM_STORAGE_DRIVER`),
[module-boundaries.md](module-boundaries.md) (the new module and its single `platform` edge),
[system-overview.md](system-overview.md) (the module map and the `/admin/curriculum` surface),
[server-vs-client-components.md](server-vs-client-components.md) (the `curriculum-console.tsx` island),
[configuration.md](../configuration.md) and [.env.example](../../.env.example) (the one new storage
variable), and the [index](README.md) entry are updated; the migration is added with a working `down`;
and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `curriculum_units`) → curriculum domain (`CurriculumLevel`/
`CurriculumStatus`/`CurriculumUnit`/`CurriculumActor`/repository/store types → `CurriculumError` and the
`CURRICULUM_*` codes → `curriculum-config.ts` default + driver resolver → `canCurate` → the create/update
schemas) → infrastructure (memory store: `createUnit`/`listUnits`/`updateUnitStatus`, then the driver
selector and the PostgreSQL repository in the same order) → application (`parseCreateCurriculumUnitInput`,
`parseUpdateCurriculumUnitInput`, `listCurriculumUnits`, `createCurriculumUnit`, `setCurriculumUnitStatus`)
→ the curriculum endpoints (`app/api/curriculum/curriculum-actor.ts` and `route.ts`) → the
`/admin/curriculum` page (`app/curriculum-session.ts`, the `curriculum-console.tsx` island, `page.tsx`)
→ the `/admin` link and the `.curriculum-*` CSS → tests → docs update. Follow the order used by the
feedback and settings slices ([feedback-slice.md](feedback-slice.md) §15, [settings-slice.md](settings-slice.md)
§15).
