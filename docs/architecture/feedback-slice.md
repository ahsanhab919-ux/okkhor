# Feedback Slice

- Status: `Implemented` (twenty-first product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [settings-slice.md](settings-slice.md) (the twentieth slice; this is the next product
  surface), [library-slice.md](library-slice.md) (the structural template — the last single-table,
  fully-layered module before this one)

## 1. Purpose

The Stitch design system carries a **"Share Your Thoughts"** screen
(`design-screens/thread-share.html`): a feedback form with a category select, a free-text message
box, an optional contact email, and two informational cards. The app has never had backing for it —
there is no feedback store, no `FEEDBACK_STORAGE_DRIVER`, and no route. Anyone wanting to report a
bug, suggest a feature, or flag a content-accuracy problem has only a dead end, while the shared
workspace sidebar has no Feedback entry at all.

This document is the design/architecture note and Definition of Ready for the **twenty-first product
slice — member feedback** — which gives that screen a real home:

- a new protected **`/feedback`** page, reached from a new sidebar entry;
- a **new `feedback` module** owning a persisted, append-only `FeedbackSubmission` record (one row
  per submission);
- one endpoint (`POST /api/feedback`) — the only new HTTP surface.

It is a **new-module slice**. It adds one module, one table, one page, one endpoint, one client
island, and one sidebar link — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A signed-in member can send the archive team a categorised message with an optional contact email, persisted per submission, replacing the Stitch screen's dead end (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity session (already built, consumed as an actor); the protected-workspace shell and the shared sidebar (already built, reused unchanged); the existing `Icon` set |
| Risk level understood | **Low** — the slice is additive and stores no secrets, but a submission must be attributable to its author and must never be readable by another member, and an invalid submission must fail loudly rather than silently persist (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member opens `/feedback` from the sidebar, picks a category, types a message, may add
a contact email, and sends. The submission is persisted and attributed to them, and the form
confirms delivery. No member ever observes another member's submissions.

Acceptance criteria:

- [ ] The sidebar carries a real `Feedback` entry that links to `/feedback`, and `/feedback` is a
      protected route (the middleware matcher gains `/feedback/:path*`).
- [ ] `POST /api/feedback` records the caller's submission and returns it with `201`; an
      unauthenticated request is rejected with `AUTH_UNAUTHORIZED` (`401`).
- [ ] The stored submission carries its `authorId`, a fresh surrogate `id`, the resolved `category`,
      the message, the optional contact email, and the submit time.
- [ ] An omitted category defaults to `general`; the message is required and non-empty; an unknown
      category, an empty/oversized message, or a malformed present email is rejected with
      `FEEDBACK_VALIDATION_FAILED` (`400`) and stores nothing.
- [ ] A submission with a blank email stores no `contactEmail` (the field is absent, not `""`).
- [ ] The `/feedback` page renders inside the workspace chrome with the member's own email prefilled,
      the category select, the message box, and the optional email input, over one Send action.
- [ ] The migration creates `feedback_submissions` with a working `down`; the in-memory store mirrors
      the table (append + read-back).
- [ ] Unit tests cover the schema bounds, the default category, the blank-email rule, and the append
      behaviour; integration tests cover the `201`/`401`/`400` paths, attribution, and the blank-email
      case; component tests cover the anonymous redirect, the rendered form, and the submit flow.
- [ ] The `/feedback` island is the **only** new client code — the page and layout stay server
      components.

## 4. Scope

**In scope:**

- a `FeedbackSubmission` domain entity and a new `feedback` module (domain → application →
  infrastructure → api → ui)
- one use case: `submitFeedback` (validate → stamp author/id/category/time → append)
- a protected `/feedback` page reached from a new sidebar entry, with one `"use client"` form island
  (category + message + optional email + Send)
- one endpoint (`POST /api/feedback`), one additive migration creating `feedback_submissions`, and
  the `FEEDBACK_STORAGE_DRIVER` variable

**Explicitly out of scope (deferred):**

- **an administrator triage queue** — the Stitch screen shows no admin surface, so no queue, no
  status field, and no admin page are added; a submission is append-only and private to its author
  until a queue is designed (§13).
- **submission notifications / acknowledgement email** — the form confirms delivery client-side; no
  `notifications` producer reads a submission yet, so nothing is wired into the inbox.
- **attachment upload** — the Stitch screen has no file input, so no `media` wiring is added.
- **the Stitch "Visit Documentation" / "Join Our Discord" cards** — those destinations have no
  backing, so the two informational cards instead link to **real** routes (`/community` and
  `/content`) rather than faking an external destination (§13).
- **localization of the feedback copy** — a single English template this slice.

Keeping the slice to one module, one table, one page, and one endpoint keeps it on `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/feedback/domain/feedback-types.ts`:

| Type | Fields |
| --- | --- |
| `FeedbackCategory` | `"bug" \| "feature" \| "general" \| "accuracy"` |
| `FeedbackSubmission` | `{ id; authorId; category; message; contactEmail?; createdAt }` |
| `FeedbackActor` | `{ id; roles }` (resolved from identity at the composition root) |
| `CreateFeedbackInput` | `{ message; category?; email? }` (the submit payload as received) |

Repository contract (`FeedbackRepository`):

| Method | Contract |
| --- | --- |
| `createSubmission(submission)` | Append the submission and return the stored record |

The in-memory `FeedbackStore` holds `submissions: FeedbackSubmission[]` (an append-only list).

Notes:

- **A submission has a surrogate `id` and records its `authorId`.** Unlike `member_preferences`
  (one row per member keyed by `userId`), a member may send many submissions, so the identity is a
  fresh `id` and the author is recorded on the row — every submission is attributable
  ([module-boundaries.md](module-boundaries.md) §6).
- **The submit payload names `email`, the record names `contactEmail`.** The wire field is the
  member-facing `email`; the stored field is `contactEmail`, so the module's own vocabulary is not
  confused with identity's account email (which it does not read).
- **Defaults live in one place.** `feedback-config.ts` exports `DEFAULT_FEEDBACK_CATEGORY` and the
  driver resolver; the schema, the selector, and the memory/postgres paths all read that single
  source of truth, mirroring the other modules' `*-config.ts` pattern.

## 6. API Contracts

The one endpoint follows [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). It requires **only an authenticated session** and is **owner-scoped** —
the author is taken from the session, never from the body.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/feedback` | Record the caller's feedback submission | session |

### 6.1 `POST /api/feedback`

- **Request:** `{ "category": "bug", "message": "…", "email": "scholar@example.ok" }`. `category` is
  one of `bug`, `feature`, `general`, `accuracy` and defaults to `general` when omitted; `message` is
  required and non-empty (at most 5000 characters); `email` is optional and, when present, must be a
  valid address (an empty string is treated as absent). Unknown keys are stripped.
- **Success** `201`: `{ "submission": { "…FeedbackSubmission…" } }` — the stored, attributed record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `FEEDBACK_VALIDATION_FAILED` (400 — an
  empty message, an unknown category, or a malformed email), `FEEDBACK_UNKNOWN` (500).

### 6.2 Error codes

New code, whose executable source of truth is
`src/modules/feedback/domain/feedback-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `FEEDBACK_VALIDATION_FAILED` | 400 | The submission body failed schema validation (empty message, unknown category, or a malformed email) |

`AUTH_UNAUTHORIZED` and `FEEDBACK_UNKNOWN` are the module's reused envelope codes.

## 7. Authorization Model

- **Submissions are owner-scoped on write.** The endpoint resolves the acting member
  (`resolveFeedbackActor`) and the service stamps **that** member's id as `authorId`. There is no
  author id in any request body, so a caller cannot attribute a submission to another member.
- **A submission is private to its author.** No read surface exposes submissions yet — not even to
  the author — so the write path is the only access this slice adds. When a triage queue lands it must
  gate reads to `admin` (§4, §13).
- **The page re-checks the session defensively.** The edge middleware gates `/feedback`, and the page
  resolves the viewer again server-side and redirects to `/auth?next=/feedback` when absent, so the
  surface never renders for an anonymous visitor; the endpoint independently returns `401`
  (`ADR-001`: authorization is enforced at server boundaries, never by the client).
- **A submission is not a secret, but it is personal.** The row stores a member's message and an
  optional contact point only — no password or token — so it carries no credential; it is still
  scoped per member and never exposed to another.
- **Composition root.** The endpoint resolves the actor with a new
  `app/api/feedback/feedback-actor.ts` (mirroring `app/api/library/library-actor.ts`); the page
  resolves the viewer with `app/feedback-session.ts`. The `feedback` module imports identity **types
  only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/feedback/
  domain/         feedback-types.ts        (new: FeedbackCategory/FeedbackSubmission/FeedbackActor/
                                           FeedbackRepository/FeedbackStore)
                  feedback-errors.ts        (new: FEEDBACK_* codes + FeedbackError)
                  feedback-config.ts        (new: DEFAULT_FEEDBACK_CATEGORY +
                                           resolveFeedbackRepositoryDriver)
                  feedback-schemas.ts       (new: createFeedbackSchema — required message)
  application/    feedback-service.ts      (new: parseCreateFeedbackInput, submitFeedback)
  infrastructure/ feedback-repository.ts   (new: driver selector)
                  feedback-store.ts          (new: in-memory repository)
                  postgres-feedback-repository.ts (new: SQL repository)
  api/            feedback-http.ts         (new: response + error shaping)
  ui/             feedback-form.tsx        (new: "use client" form island)
src/modules/experience/
  ui.tsx                                   (change: + a Feedback sidebar Link)
app/
  api/feedback/feedback-actor.ts           (new: composition-root actor helper)
  api/feedback/route.ts                    (new: POST — the submission)
  feedback-session.ts                      (new: composition-root viewer, mirrors settings-session.ts)
  feedback/layout.tsx                      (new: the protected shell)
  feedback/page.tsx                        (new: the form page)
app/globals.css                            (change: + the .feedback-* block)
middleware.ts                              (change: + "/feedback/:path*")
migrations/20261129140000_create_feedback_submissions.cjs  (new: the feedback_submissions table)
```

- **One new module, one new edge.** `feedback` owns a member-facing product concern (what members
  tell the archive team), so it is a module of its own. Its only dependency is `platform` (the shared
  Postgres pool config — the same single edge every storage module has), so it adds no
  module-to-module behaviour edge.
- **The page is composed in `app/**`.** `app/feedback/page.tsx` resolves the viewer (through identity)
  and passes the member's email to the island as a plain prop — the composition-root pattern the rest
  of the app uses.
- **One client island.** `feedback-form.tsx` is the only `"use client"` file the slice adds
  (`useState` + one `POST` fetch); the page, layout, and session helper stay server components
  ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **The sidebar link is presentation only.** `experience`'s `AppSidebar` gains a plain `Link`; it
  imports nothing new and stays presentational.

## 9. Persistence and Migration

New migration `migrations/20261129140000_create_feedback_submissions.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table).

### 9.1 `feedback_submissions` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `author_id` | `text` | not null |
| `category` | `text` | not null (`bug` \| `feature` \| `general` \| `accuracy`) |
| `message` | `text` | not null |
| `contact_email` | `text` | nullable |
| `created_at` | `text` | not null |

- `id` **is** the primary key (a surrogate id — a member may send many submissions), so **no**
  secondary index is needed for the write path, and there is **no cross-table foreign key**: it
  stores a bare `author_id` as `text`, matching `author_id`/`recipient_id`/`owner_id`.
- Every column is **new** (a brand-new table), so the migration rewrites no existing row and adds no
  locks beyond the `create table`.

**Query:**

- **Insert:** `insert into feedback_submissions (id, author_id, category, message, contact_email,
  created_at) values ($1, …, $6) returning *`.

The in-memory path mirrors it: `submissions: FeedbackSubmission[]`, and a `createSubmission` that
pushes the record and returns it.

### 9.2 Configuration

| Variable | Meaning | Default |
| --- | --- | --- |
| `FEEDBACK_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `feedback` module's repository, exactly like the other modules' storage drivers | `auto` |

- `docs/configuration.md` gains the storage variable, and `.env.example` gains the same, matching the
  other modules. **No other configuration is added.**

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a submission is text and carries no attachment.
- **`ADR-005` (Redis)** — no caching or rate limiting; submissions are durable PostgreSQL (and an
  in-memory list in tests).
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the feedback surface is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (PostgreSQL — one new table) and `ADR-009` (NB-UX — the mobile-first form the
screen aligns), plus the already-built `identity` session surface.

## 11. Testing Plan (`§7.3`)

- **Unit (schemas):** `createFeedbackSchema` defaults an omitted category to `general`, requires a
  non-empty message, accepts only the four categories, caps the message length, treats a blank email
  as absent and rejects a malformed present one, and strips unknown keys.
- **Unit (service):** `submitFeedback` stamps a submission with the acting member's id, a fresh id,
  the resolved category, and the submit time; a blank email leaves `contactEmail` absent; an empty
  message raises `FEEDBACK_VALIDATION_FAILED` (`400`); successive submissions append rather than
  overwrite.
- **Unit (memory store):** `createSubmission` persists a record and returns it.
- **Integration (routes):** `401` unauthenticated; a `201` for an authenticated submission with the
  author, category, and message echoed; the default category when none is sent; a `400` for an empty
  message that stores nothing; each member's submissions attributable to that member.
- **Component:** `/feedback` redirects an anonymous visitor to `/auth?next=/feedback`; a signed-in
  member renders the shell and the form with their email prefilled; the help cards point at real
  routes; submitting posts to `/api/feedback` and confirms delivery; a server error is surfaced
  without losing the message.
- **Integration (migration):** the migration `up` creates `feedback_submissions` (columns and PK) and
  `down` drops it.
- **Manual:** run with `FEEDBACK_STORAGE_DRIVER=memory`; register a member; open `/feedback` from the
  sidebar; pick a category, type a message, send; confirm the confirmation message and that the
  request returned `201`.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A member attributes a submission to **another member** | Medium | The author is taken only from the session and no author id is accepted from the body; a test asserts attribution (§7, §11) |
| A **malformed submission** silently persists (an empty message or unknown category) | Medium | `createFeedbackSchema` requires a non-empty message and a closed category set, and an invalid body is a `400` that stores nothing, never a silent write (§6, §11) |
| An **optional email** is stored as an empty string and later treated as a real address | Low | The schema transforms a blank email to `undefined`, so a blank field stores no `contactEmail`; a test asserts the absent case (§5, §11) |
| A submission could **leak** to another member once a read surface exists | Low | This slice adds no read surface and documents the `admin`-only rule any future triage queue must enforce (§4, §7) |
| A **new module** adds cross-module coupling or a cycle | Low | `feedback` depends only on `platform` (the leaf) and imports identity **types only** (§8) |
| The screen shows a control the platform **cannot honour** (attachments, external help links) | Low | Those Stitch elements have no backing and are omitted or pointed at real routes rather than faked (§4, §13) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is
> the resolved form of the Definition of Ready.

1. **Surface — a new protected `/feedback` page.** The Stitch "Share Your Thoughts" screen becomes a
   real `/feedback` route reached from a new sidebar entry; the middleware matcher gains
   `/feedback/:path*`, and the page re-checks the session server-side (§3, §7).
2. **Backend — a new `feedback` module with an append-only table.** A member's feedback is a product
   domain of its own, so it lives in a dedicated module (domain → application → infrastructure → api
   → ui) with a `feedback_submissions` table keyed by a surrogate `id` and recording `author_id` —
   not folded into `settings` (which owns one-row-per-member preferences) and not into `platform`
   (the domain-free leaf) (§5, §8, §9).
3. **Scope — submit and persist only.** The first cut records a submission and confirms delivery; the
   administrator triage queue, submission notifications, and attachments are deferred. A submission
   is private to its author until a queue is designed (§4).
4. **Category — a closed set defaulting to `general`.** The Stitch select's four options
   (`bug`/`feature`/`general`/`accuracy`) are the module's closed set; an omitted category resolves to
   `general` so the stored record is always categorised (§5, §6).
5. **Help cards — point at real routes.** The Stitch "Visit Documentation" / "Join Our Discord" cards
   have no backing, so they became links to `/community` and `/content`; nothing external is faked
   (§4).
6. **Island — one `"use client"` form.** The category/message/email controls over one Send action are
   a single leaf island; the page and layout stay server components (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the
`POST /api/feedback` endpoint and the new `FEEDBACK_VALIDATION_FAILED` code),
[data-models.md](data-models.md) (the `FeedbackSubmission` type, the `feedback_submissions` table, the
repository and store, and the `FEEDBACK_STORAGE_DRIVER`), [module-boundaries.md](module-boundaries.md)
(the new module and its single `platform` edge), [system-overview.md](system-overview.md) (the module
map and the `/feedback` surface), [server-vs-client-components.md](server-vs-client-components.md)
(the `feedback-form.tsx` island), [configuration.md](../configuration.md) and
[.env.example](../../.env.example) (the one new storage variable), and the [index](README.md) entry
are updated; the middleware matcher gains `/feedback/:path*`; the migration is added with a working
`down`; and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `feedback_submissions`) → feedback domain (`FeedbackCategory`/
`FeedbackSubmission`/`FeedbackActor`/repository/store types → `FeedbackError` and the `FEEDBACK_*`
codes → `feedback-config.ts` default + driver resolver → `createFeedbackSchema`) → infrastructure
(memory store: `createSubmission`, then the driver selector and the PostgreSQL repository in the same
order) → application (`parseCreateFeedbackInput`, `submitFeedback`) → the feedback endpoint
(`app/api/feedback/feedback-actor.ts` and `route.ts`) → the `/feedback` page
(`app/feedback-session.ts`, `layout.tsx`, the `feedback-form.tsx` island, `page.tsx`) → the sidebar
link, the middleware matcher, and the `.feedback-*` CSS → tests → docs update. Follow the order used
by the settings and library slices ([settings-slice.md](settings-slice.md) §15,
[library-slice.md](library-slice.md) §15).
