# Content Review Slice

- Status: `Implemented` (eighteenth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [content-authoring-slice.md](content-authoring-slice.md) (the authoring write path
  whose **status boundary** this slice narrows — an author saves a `draft` or submits it for review;
  publishing becomes an administrator decision here), [content-comprehension-slice.md](content-comprehension-slice.md)
  (the public read path a published item lands on), [scholar-verification-slice.md](scholar-verification-slice.md)
  (the **verification lifecycle** this slice deliberately mirrors — apply → submitted → admin
  review → approved/rejected), [ai-summarization-slice.md](ai-summarization-slice.md) (the summary
  generator, whose trigger this slice moves from publish to **submit**), and
  [notifications-slice.md](notifications-slice.md) / [verification-notifications-slice.md](verification-notifications-slice.md)
  (the notification port and the composition-root producer pattern reused to tell an author the
  decision)

## 1. Purpose

`Journal Club Asia / Okkhor` is a Bangla-first research product. Its members read published research
items, discuss them in the community, and save them to a library. The authoring slice gave scholars a
way to write an item — but it let the **author publish their own work directly** (`draft → published`),
which is a trust and quality hole: there is no editorial control over what reaches the public archive,
and the AI summary fires on the author's own publish.

This document is the design/architecture note and Definition of Ready for the **eighteenth product
slice — submission review**:

- a **five-state research-item lifecycle** — `draft → submitted → under_review → published |
  changes_requested` — that **mirrors the scholar-verification lifecycle** already shipped;
- a **submit** transition owned by the author (`draft`/`changes_requested` → `submitted`);
- an **administrator review** — a queue, a detail, and a decision (`claim`, `publish`, or `request
  changes`) owned by an `admin`;
- the **AI summarization trigger moved from publish to submit**, so a reviewer reads a
  summary-bearing item and the administrator's publish is a pure editorial decision;
- **notifications** through the **existing** `notifications` module and `platform` channels, reused
  unchanged: `content_approved` on publish and `content_changes_requested` on a send-back;
- an **admin review surface** at `/admin/content/review` and `/admin/content/review/[id]` with a
  decision island.

It is an **in-place slice**: it does **not** add a module, a table, a channel, or an infrastructure
ADR. It widens the existing `content` module (one state helper, one authorization rule, three service
use cases, three routes, two admin pages, one client island, two notification types, one
composition-root producer) and narrows the authoring contract it was built on.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | An author submits a research item; an administrator reads it and either **publishes** it into the public archive or **requests changes**; the author is told the outcome — so nothing reaches `/content` without a review, and the AI summary is generated before a human sees the item (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the `content` authoring write path (already built); the `content` published read path (already built); the `summarization` module and its composition helper (already built — the trigger moves from publish to submit); the `identity` module's session/roles and `getNotificationDestinationById` (already built, reused unchanged); the `platform` notification port and channels (already built, reused unchanged); the `notifications` module (already built, reused unchanged); `ADR-009` (authorization) already governs the `admin` gate |
| Risk level understood | **Medium** — additive on the read side, but it **narrows an existing authoring contract** (a writer that set `published` now cannot), it is the first in-place widening of the `content` status model, and it must keep the "never publish without a summary" invariant while moving the generation trigger; each is a bounded, testable property (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted. (It has been accepted; see §13.)

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A scholar writes a research item at `/studio`, leaves the Bangla summary blank, and
chooses **Submit for review**. The platform generates the Bangla summary, stores it, and returns the
English preview to the author without saving it. The item now sits in the administrator's
`/admin/content/review` queue; the author cannot edit it further. An administrator opens it, sees the
source abstract beside the Bangla summary, and either **Publishes** it — it appears on `/content` and
the author's inbox shows "Your submission was published" — or **Requests changes** with a note; the
item returns to the author as a `draft`-like `changes_requested` state whose inbox shows "Changes
were requested on your submission". A learner can neither submit nor review. Nothing an author writes
reaches the public archive without an administrator's publish.

Acceptance criteria (all met):

- [x] `ResearchItemStatus` is the five-state union `draft | submitted | under_review | published |
      changes_requested`; the author may set only `draft`/`submitted` (`AuthoringStatus`) and an
      administrator may set only `under_review`/`published`/`changes_requested` (`ReviewStatus`).
- [x] `POST`/`PATCH /api/content/items` reject `under_review`/`published`/`changes_requested` with
      `400 CONTENT_VALIDATION_FAILED`; an authoring write never sets `publishedAt`, `submittedAt`,
      `reviewedBy`, or `reviewedAt` except through the submit transition that stamps `submittedAt`.
- [x] Submitting (`POST` creating `submitted`, or `PATCH` moving `draft`/`changes_requested` →
      `submitted`) triggers AI summarization when the item has no Bangla summary; the summary is
      persisted, the transient English preview is returned, and a provider failure returns
      `502 AI_SUMMARY_FAILED` while the item **stays** a `draft` (no partial submit).
- [x] An item that is `submitted`, `under_review`, or `published` is **frozen** to its author: any
      further authoring write returns `409 CONTENT_CONFLICT`.
- [x] Only an `admin` can read the review queue/detail and record a decision; a non-admin receives
      `403 CONTENT_FORBIDDEN`, and an unauthenticated request `401`.
- [x] `GET /api/content/reviews` lists items newest-edited first, optionally narrowed by a valid
      `status`; an unknown `status` is `400`. `GET /api/content/reviews/[id]` returns one item
      regardless of status, or `404`.
- [x] `PATCH /api/content/reviews/[id]` records a decision — `under_review` (claim), `published`, or
      `changes_requested`; a decision on an item that is not `submitted`/`under_review` is `409`, and
      a stale `updatedAt` is `409`.
- [x] Publishing requires a non-empty `summaryBn` (the AI summary generated on submit satisfies it),
      stamps `publishedAt` **once**, and records `reviewedBy`/`reviewedAt`; the decision also clears
      `reviewNote` when none is supplied.
- [x] A `published` or `changes_requested` decision creates **one** notification for the author
      (`content_approved` / `content_changes_requested`), keyed on
      `content_<outcome>:<itemId>:<reviewedAt>` so a retried identical decision is a no-op; a
      reviewer is never notified of their own decision, and no notification failure can fail the
      decision.
- [x] An authoring UI still lives at `/studio`, but its status choices are `Draft` and **Submit for
      review**; a non-editable item renders a "locked" panel, and a successful submit shows the
      transient AI English summary.
- [x] An administrator review surface exists at `/admin/content/review` (the intake queue) and
      `/admin/content/review/[id]` (the decision, with an Archival-Status timeline derived from the
      real lifecycle fields), gated to `admin` by both the edge middleware and a route layout.
- [x] `content_items` gains `review_note`, `reviewed_by`, `submitted_at`, and `reviewed_at` via a
      migration with a working `down`; the in-memory store mirrors the new columns.
- [x] Unit tests cover the narrowed schemas, the review service (role denial, status guard, stale
      conflict, publish invariant), and the state helper; integration tests cover the three review
      routes, the producer, the admin pages, and the migration.

## 4. Scope

**In scope:**

- the five-state `ResearchItemStatus` and the `AuthoringStatus` / `ReviewStatus` narrowing
  (`content-types.ts`, `content-schemas.ts`)
- the lifecycle helper `content-state.ts` (`canAuthorEdit`, `canReviewStatus`) and the `admin`
  review rule `canReviewContent` (`content-authorization.ts`)
- review use cases in `content-service.ts`: `listItemsForReview`, `getItemForReview`,
  `reviewContentItem` (+ the private `assertCanReview` / `assertPublishableSummary`)
- three endpoints: the queue, the detail, and the decision (§6)
- the AI-summarization trigger move (publish → submit) and the renamed composition helper
  (`app/api/content/items/summarize-on-submit.ts`)
- a composition-root producer helper (`app/api/content/notify-producers.ts`) that reuses the
  `notifications` module for the decision notice
- two new notification types: `content_approved`, `content_changes_requested`
- an admin queue at `/admin/content/review`, a decision page at `/admin/content/review/[id]`, a
  layout gate, and one client island (`content-review.tsx`)
- the `CONTENT_STATUS_LABELS` exhaustive map
- one additive migration adding four columns to `content_items`

**Explicitly out of scope (deferred):**

- **multi-reviewer assignment / round-robin** — any admin may take any item; a claimed item is not
  locked to one reviewer
- **review threads / comments** — a single free-text `reviewNote` on the latest decision; inline
  comments or a discussion are a follow-up
- **version history / diffs** — the item stores its latest state only; a full revision log is a
  follow-up (and would need an audit table)
- **scheduled / timed publication** — publishing is synchronous; "publish at a future time" needs a
  scheduler, which does not exist (`ADR-008`'s own sequenced work)
- **withdrawal / unpublish** — an author cannot pull a published item back; that would be a further
  transition
- **bulk review actions** — one item at a time; a bulk queue action is a follow-up (and pairs with
  the Admin bulk-upload slice)
- **appeal / escalation** — a `changes_requested` outcome is final until the author resubmits
- **notification preferences / muting of decision notices** — not built (mirrors the notifications
  slice's §4 deferral)
- **localization of the decision copy** — a single English template per notification type this slice

Keeping the slice in place (no new module, no new table, one migration that only **adds** nullable
columns) keeps it on `ADR-004` plus the already-built `platform` port and `notifications` module,
and triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

The slice widens `src/modules/content/domain/content-types.ts`:

| Type | Fields |
| --- | --- |
| `ResearchItemStatus` | `"draft" \| "submitted" \| "under_review" \| "published" \| "changes_requested"` |
| `RESEARCH_ITEM_STATUSES` | Every lifecycle status in workflow order (iteration + validation source) |
| `AuthoringStatus` | `"draft" \| "submitted"` — the only statuses an author may set |
| `ReviewStatus` | `"under_review" \| "published" \| "changes_requested"` — the only statuses a reviewer may set |
| `ResearchItem` | + `reviewNote?` (moderator-authored, never public), `reviewedBy?`, `submittedAt?`, `reviewedAt?` |
| `CreateItemInput` / `UpdateItemInput` | `status?: AuthoringStatus` (was able to carry `published`) |
| `ReviewItemInput` | `{ status: ReviewStatus; reviewNote?: string; updatedAt?: string }` |

The lifecycle helper `src/modules/content/domain/content-state.ts`:

| Constant / Function | Contract |
| --- | --- |
| `AUTHOR_EDITABLE_STATUSES` | `["draft", "changes_requested"]` — the states an author may edit/resubmit |
| `REVIEWABLE_STATUSES` | `["submitted", "under_review"]` — the states a reviewer may decide |
| `canAuthorEdit(status)` | `true` for a `draft` or a `changes_requested` item; `false` for `submitted`/`under_review`/`published` |
| `canReviewStatus(status)` | `true` only for `submitted`/`under_review` |

New authorization in `src/modules/content/domain/content-authorization.ts`:

| Function | Contract |
| --- | --- |
| `canReviewContent(roles)` | `admin` only — mirrors `canModerate`/`canReviewVerification`, keeping "who may publish to the archive" an administrator power |

New schemas in `src/modules/content/domain/content-schemas.ts`:

| Schema | Contract |
| --- | --- |
| `authoringStatusSchema` | `z.enum(["draft", "submitted"])` — used by `createItemSchema`/`updateItemSchema` |
| `reviewStatusSchema` | `z.enum(["under_review", "published", "changes_requested"])` |
| `reviewItemSchema` | `{ status: ReviewStatus; reviewNote?: string; updatedAt?: string }` |

Notes:

- **The status boundary is narrowed at the schema, not only the service.** An authoring write that
  carries `published`/`under_review`/`changes_requested` fails `authoringStatusSchema` and returns
  `400 CONTENT_VALIDATION_FAILED`, so publishing can never reach the authoring path even by a direct
  API call (§7).
- **The lifecycle mirrors the verification lifecycle.** `draft`↔`rejected`, `submitted`↔`submitted`,
  `under_review`↔`submitted` (claimed), `published`↔`approved`, `changes_requested`↔`rejected`; the
  `submittedAt`/`reviewedAt`/`reviewedBy`/`reviewNote` column set is the same set the
  `scholar_verifications` table already carries (§13.1).
- **`publishedAt` is the only public-read key.** The public list still filters `status =
  'published'`; no review-state code path reaches the read model.
- **`reviewNote` is never public.** It is returned only by the review detail read (admin-gated) and is
  surfaced to the author only as the reason for `changes_requested` through the workspace, not on the
  public page.

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the standard
error envelope). The three review routes require an authenticated `admin` session; the authoring
routes are unchanged except for the narrowed `status` (§4.11, §4.12 of the contract).

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/content/reviews` | The review queue, newest-edited first, optional `?status=` | session + `canReviewContent` (admin) |
| `GET` | `/api/content/reviews/[id]` | One item for review, any status | session + `canReviewContent` (admin) |
| `PATCH` | `/api/content/reviews/[id]` | Record a decision (claim / publish / send back) | session + `canReviewContent` (admin) |

### 6.1 `GET /api/content/reviews`

- **Query:** `status` (optional) — one of the five lifecycle statuses; an unknown value is `400`.
- **Success** `200`: `{ "items": [ { "…ResearchItem…" } ] }` — every item newest-edited first,
  narrowed to `status` when supplied (`updatedAt`/`id` descending).
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403), `CONTENT_VALIDATION_FAILED` (400
  — an unknown `status`), `CONTENT_UNKNOWN` (500).

### 6.2 `GET /api/content/reviews/[id]`

- **Success** `200`: `{ "item": { "…ResearchItem…" } }` — the item regardless of status.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403), `CONTENT_ITEM_NOT_FOUND` (404),
  `CONTENT_UNKNOWN` (500).

### 6.3 `PATCH /api/content/reviews/[id]`

- **Request:** `{ "status": "under_review" | "published" | "changes_requested", "reviewNote"?: "…", "updatedAt"?: "…" }`.
- **Success** `200`: `{ "item": { "…ResearchItem…" } }` — the item with the new status, `reviewedBy`,
  `reviewedAt`, and (for `published`) `publishedAt`. When the decision is `published` or
  `changes_requested` the author is additionally notified (§6.4/§7); the response is unchanged.
- **Errors:** `CONTENT_VALIDATION_FAILED` (400 — an unknown `status`, or a publish with no Bangla
  summary), `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403 — the caller is not an admin),
  `CONTENT_ITEM_NOT_FOUND` (404), `CONTENT_CONFLICT` (409 — the item is not `submitted`/`under_review`,
  or `updatedAt` is stale), `CONTENT_UNKNOWN` (500).

### 6.4 Behaviour notes (shape unchanged)

- **`GET`** routes never notify.
- **`PATCH`** notifies the author **only** for a `published` or `changes_requested` decision; a
  `under_review` claim notifies no one.
- Every notification is created **after** the decision commits and can never fail the request (§7).
- The **authoring** routes (§4.11/§4.12) now accept `draft | submitted` only; a submit triggers AI
  summarization (§4.24) and a write to a frozen item is `409`.

### 6.5 Error codes

The `content` module reuses its existing envelope codes
(`src/modules/content/domain/content-errors.ts`); the slice adds no new code:

| Code | Status | Meaning |
| --- | --- | --- |
| `CONTENT_VALIDATION_FAILED` | 400 | A field is invalid — a bad payload, a `status` an author may not set, or a publish with no summary |
| `CONTENT_FORBIDDEN` | 403 | The caller is not an administrator (review), or not the item's author (authoring) |
| `CONTENT_ITEM_NOT_FOUND` | 404 | The item id is unknown |
| `CONTENT_CONFLICT` | 409 | A stale `updatedAt`, a frozen item, or a decision on a non-reviewable item |

`AUTH_UNAUTHORIZED` and `CONTENT_UNKNOWN` are the module's reused envelope codes; `NOTIFICATION_*`
codes are unchanged on the notification path.

## 7. Authorization Model

- **Reviewing is an administrator power.** `listItemsForReview`, `getItemForReview`, and
  `reviewContentItem` each `assertCanReview`; a non-admin receives `CONTENT_FORBIDDEN` (`403`). The
  rule is enforced in the service, not only the route or the page, so it holds for every caller
  (`ADR-009`).
- **Authoring is narrowed, not widened.** `createItem`/`updateItem` keep the `canAuthor` gate
  (`scholar`/`admin`) and gain the lifecycle guard: an item that is `submitted`/`under_review`/
  `published` is frozen to the author (`409`), and the authoring schema rejects any status other than
  `draft`/`submitted` (`400`).
- **A decision cannot race a write.** `reviewContentItem` reads the item, checks `canReviewStatus`,
  compares the client's `updatedAt`, and writes through `updateItemIfUnchanged`, so a decision on an
  item an author somehow changed concurrently returns `409` rather than overwriting it.
- **A notification never fails its producer.** The producer runs **after** the decision commits and
  is best-effort: a persistence or delivery failure is logged and swallowed. Reversing this —
  letting a notification failure fail a decision — is explicitly forbidden (§3, §12).
- **Self-suppression.** When the acting reviewer is also the item's author (an admin reviewing their
  own submission), no notification is created; an item with no recorded author is likewise skipped.
- **Delivery is server-side only.** The producer resolves the author's contact points through
  identity's existing `getNotificationDestinationById` and passes them to `createNotification` as
  delivery-only data. The notification carries the outcome and a workspace link — never the review
  note, the reviewer's identity, or the item's content.
- **Composition root.** The routes resolve the actor with the existing
  `app/api/content/content-actor.ts`; the pages resolve the current user with `getCommunityViewer`.
  The producer helper lives in `app/api/content/notify-producers.ts`. The `content` module imports no
  other domain module — the author's contact points are resolved in `app/**` (§8).

## 8. Module Placement and Dependencies

```
src/modules/content/
  domain/    content-types.ts        (change: five-state ResearchItemStatus, AuthoringStatus,
                                             ReviewStatus, ReviewItemInput, + review fields)
             content-schemas.ts      (change: authoringStatusSchema narrowed; + reviewStatusSchema,
                                             reviewItemSchema)
             content-state.ts        (new: canAuthorEdit, canReviewStatus)
             content-authorization.ts (change: + canReviewContent — admin)
  application/ content-service.ts    (change: + listItemsForReview, getItemForReview,
                                             reviewContentItem, assertCanReview,
                                             assertPublishableSummary; narrow createItem/updateItem)
  ui/        content-status-labels.ts (new: CONTENT_STATUS_LABELS — exhaustive Record)
             content-review.tsx       (new: "use client" decision island)
             item-editor-form.tsx     (change: status choices Draft / Submit for review; locked panel;
                                             transient English summary on submit)
src/modules/notifications/
  domain/    notification-types.ts   (change: + content_approved | content_changes_requested)
app/
  api/content/items/summarize-on-submit.ts (renamed/widened from summarize-on-publish.ts:
                                             the trigger is now the submit transition)
  api/content/notify-producers.ts    (new: composition-root producer helper)
  api/content/reviews/route.ts       (new: GET the queue)
  api/content/reviews/[id]/route.ts  (new: GET the detail, PATCH the decision → producer)
  admin/content/review/layout.tsx    (new: the admin gate + workspace shell)
  admin/content/review/page.tsx      (new: the submission queue)
  admin/content/review/[id]/page.tsx (new: the decision page + Archival-Status timeline)
  admin/content/page.tsx             (change: five-status filter tabs; links into the review queue)
  admin/page.tsx                     (change: a "Review queue" console entry)
  studio/page.tsx                    (change: links review-state items to the Studio editor)
migrations/20261129090000_add_content_item_review.cjs (new: four nullable columns)
```

- **No new module, no new edge.** An editorial review of a research item is a `content` concern
  (the item's own lifecycle), not a new domain, so the slice **widens `content` in place** rather than
  adding a module — keeping `content` the single owner of `ResearchItem` and its states. `content`
  keeps its existing edges only (`platform` for the Postgres pool; identity/content **types** where
  it must name them) ([module-boundaries.md](module-boundaries.md) §5.2).
- **The producers join at the composition root, not in a module.** Exactly as
  `app/community-session.ts` resolves the acting member and the sessions producer joins `sessions`
  and `notifications`, the new `app/api/content/notify-producers.ts` owns the ordering "after the
  decision commits, resolve the author and create the notification". `content` never imports
  `notifications`, and `notifications` never imports `content`; the two are joined only in `app/**`
  ([module-boundaries.md](module-boundaries.md) §6 rule 4).
- **The channel fan-out is reused unchanged.** The decision notice is delivered through the existing
  `getNotificationChannels()` via the unchanged `createNotification`; no new channel, transport, or
  driver variable is added for delivery. Only the two new `NotificationType` values are added.
- **Two admin pages, one island, no nav change required.** `content-review.tsx` is a small
  `"use client"` leaf (`useState` for the note + three decision handlers) joining the client inventory
  ([server-vs-client-components.md](server-vs-client-components.md) §5); the queue page, the decision
  page, and the layout stay server components. The admin console gains one entry and the content
  register gains two.

## 9. Persistence and Migration

New migration `migrations/20261129090000_add_content_item_review.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the four columns).

### 9.1 `content_items` — four added columns

| Column | Type | Constraints |
| --- | --- | --- |
| `review_note` | `text` | nullable |
| `reviewed_by` | `text` | nullable |
| `submitted_at` | `text` | nullable |
| `reviewed_at` | `text` | nullable |

- Every column is **nullable and additive**, so the migration rewrites no existing row and adds no
  lock beyond the `alter table … add column`s. Existing seeded rows simply carry `null`s.
- `reviewed_by` stores a bare member id as `text` with **no cross-table foreign key**, matching
  `author_id`/`updated_by` — the same convention as `scholar_verifications.reviewed_by`.
- The `content_items_status_published_at_idx` list index keeps serving the public read unchanged;
  the review queue reads `listItems` (all statuses, `updated_at desc, id desc`), which the existing
  authoring read already covers — **no new index is added** this slice.

**Queries:**

- **Queue:** `select … from content_items order by updated_at desc, id desc` (optionally
  `where status = $1`).
- **Detail:** `select … from content_items where id = $1`.
- **Decision:** `update content_items set status = $1, review_note = $2, reviewed_by = $3,
  reviewed_at = $4, published_at = $5, updated_at = $6 where id = $7 and updated_at = $8` — the
  conditional write the service turns into a `409`.

The in-memory path mirrors all of it: `ResearchItem` gains the four optional fields,
`updateItemIfUnchanged` persists them, and `listItems`/`getItemById` return them unchanged.

### 9.2 Configuration

- **No new configuration variable.** The slice adds no storage driver, no channel, and no
  credential: it reuses `CONTENT_STORAGE_DRIVER`, `NOTIFICATION_CHANNEL_DRIVER`, and the
  `NOTIFICATION_*` gateway variables unchanged. `docs/configuration.md` only restates that AI
  summarization now fires on **submit** rather than publish.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; a review handles text (an abstract, a summary, a note).
- **`ADR-005` (Redis)** — no new caching or rate limiting; the decision is durable PostgreSQL (and
  maps in tests), and the notification uses the existing channels.
- **`ADR-006` (Qdrant)** — no semantic search; the queue is an `updatedAt` scan.
- **`ADR-007` (offline)** — the queue, the decision, and the authoring submit are online-only.
- **`ADR-008` (calendar-aware operations)** — **deliberately not triggered.** Publishing is
  synchronous; **scheduled/timed publication** is deferred precisely because it needs a scheduler,
  which is `ADR-008`'s own sequenced work and is sequenced behind its own ADR (§4). This slice does
  not build that scheduler.
- **`ADR-009` (authorization model)** — **triggered as designed, not newly.** The review gate is a
  `roles`-based capability check (`canReviewContent`), the same shape as `canModerate` and
  `canReviewVerification`; no new authorization model is introduced.

Uses only `ADR-004` (PostgreSQL — four new columns) plus `ADR-009`'s existing capability check and
the already-built `platform` notification port and `summarization`/`identity`/`notifications`
modules.

## 11. Testing Plan (`§7.3`)

- **Unit (schemas):** `authoringStatusSchema` accepts only `draft`/`submitted` (a `published` body is
  rejected); `reviewStatusSchema` accepts only `under_review`/`published`/`changes_requested`;
  `reviewItemSchema` requires a `status` and accepts an optional `reviewNote`/`updatedAt`.
- **Unit (state):** `canAuthorEdit` is `true` for `draft`/`changes_requested` and `false` for
  `submitted`/`under_review`/`published`; `canReviewStatus` is `true` only for
  `submitted`/`under_review`.
- **Unit (service):** `listItemsForReview`/`getItemForReview`/`reviewContentItem` reject a non-admin
  (`CONTENT_FORBIDDEN`); `reviewContentItem` rejects a non-reviewable item and a stale `updatedAt`
  (`CONTENT_CONFLICT`), accepts a claim/publish/send-back, stamps `reviewedBy`/`reviewedAt`, sets
  `publishedAt` once, and rejects a publish with no `summaryBn` (`CONTENT_VALIDATION_FAILED`);
  `createItem`/`updateItem` reject a frozen item (`409`).
- **Unit (summarization trigger):** the composition helper summarizes on a submit transition only
  (`POST` creating `submitted`, or `PATCH` → `submitted`), keeps an author-written summary, and never
  summarizes a plain edit or an administrator's publish.
- **Integration (routes):** `401` unauthenticated on the three review routes; a learner is `403` on
  all three; an admin lists the queue and narrows by a valid `status` (an unknown `status` is `400`);
  the detail returns one item or `404`; a `PATCH` publish returns the item and creates one
  `content_approved` for the author; a `changes_requested` decision creates one
  `content_changes_requested`; a retried identical decision creates none; a reviewer who is also the
  author is not notified; a decision response is unchanged (and still succeeds) when the channel send
  throws; the migration `up`/`down` against PostgreSQL.
- **Integration (authoring narrowing):** a `POST`/`PATCH` carrying `published` returns `400`; a submit
  persists the generated `summaryBn` and returns the transient `summaryEn`; a provider failure on
  submit returns `502` and leaves the item a `draft`; a write to a `submitted` item returns `409`.
- **Component:** `/admin/content` renders the five-status filter tabs and links review-state rows into
  the queue; `/admin/content/review` renders the restricted screen for a non-admin and the queue for
  an admin; `/admin/content/review/[id]` renders the abstract, the Bangla summary, the decision
  island, and the Archival-Status timeline derived from the real fields; the island claims, publishes,
  and requests changes; the Studio editor lists `Draft` / `Submit for review` and shows the transient
  English summary on submit.
- **Manual:** run with `NOTIFICATION_CHANNEL_DRIVER=log` and `CONTENT_STORAGE_DRIVER=memory`;
  register a scholar and an admin; submit an item with a blank summary as the scholar; open
  `/admin/content/review` as the admin; publish it and confirm it appears on `/content` and the
  scholar's `/notifications` shows the approval; submit a second item and request changes, then
  confirm the scholar sees the send-back and can resubmit.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **non-administrator reviews or publishes** | **High** | `listItemsForReview`/`getItemForReview`/`reviewContentItem` assert `canReviewContent` in the service, not only the route/page; a non-admin receives `403`, and a test asserts it (§7, §11) |
| An **author publishes their own item** (the hole this slice closes) | **High** | The authoring schema rejects `under_review`/`published`/`changes_requested` (`400`) and the authoring service freezes a `submitted`/`under_review`/`published` item (`409`); both are unit-tested (§5, §7, §11) |
| Moving the summary trigger to submit **lets an item reach a reviewer without a summary** | Medium | The submit transition generates and persists the summary before the item becomes `submitted`, and a provider failure blocks the submit (`502`) so the item stays a `draft` (§3, §6.4) |
| **Publishing without a summary** | **High** | `reviewContentItem` calls `assertPublishableSummary` before the write; a publish with an empty `summaryBn` is `400` and the write never commits (§3, §5, §11) |
| A decision **races an authoring write** (lost update) | Medium | The decision compares the client's `updatedAt` and writes through `updateItemIfUnchanged`, returning `409` rather than overwriting (§7) |
| Narrowing the authoring contract **breaks an existing caller** | Medium | The change is deliberate and documented as a breaking narrowing in [content-authoring-slice.md](content-authoring-slice.md) and [api-contracts.md](api-contracts.md); every seed/test that set `published` was converted to the submit → review-publish flow (§13.6) |
| An author **edits an item a reviewer is holding** | Medium | A `submitted`/`under_review`/`published` item is frozen to the author (`409`), so a reviewer reads a stable version (§5, §7) |
| A notification failure **fails the decision** it reports on | **High** | The producer runs after the decision commits and is fully best-effort — persistence and send failures are logged and swallowed; a test throws in the channel and asserts the decision response is unchanged (§7, §11) |
| The decision notice **double-notifies** on a retry or leaks the review note | Medium | The `content_<outcome>:<itemId>:<reviewedAt>` dedupe key makes a retried identical decision a no-op, and the notification carries only the outcome and a workspace link — never the note or the reviewer's identity (§5, §6.4, §7) |
| A reviewer **messages themselves** by deciding their own submission | Low | Self-suppression: no notification when the actor is the item's author (§7) |
| An in-place widening of `content` **adds cross-module coupling** | Low | The slice adds no module edge; the producer is joined solely in `app/**`, and `content`/`notifications` never import each other (§8; [module-boundaries.md](module-boundaries.md) §8) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was merged; this is the
> resolved form of the Definition of Ready.

1. **Lifecycle — mirror the scholar-verification lifecycle.** The research-item lifecycle becomes the
   five-state `draft → submitted → under_review → published | changes_requested`, exactly mirroring
   the verification lifecycle already shipped (apply → submitted → admin review → approved/rejected).
   This reuses the `submittedAt`/`reviewedAt`/`reviewedBy`/`reviewNote` shape, the queue pattern, and
   the decision-notification pattern rather than inventing a second editorial model (§3, §5, §13.1).
2. **The author's status boundary is narrowed.** An author may set only `draft` or `submitted`;
   `published`, `under_review`, and `changes_requested` move to the administrator. The narrowing is
   enforced in the schema (`400`) and the service (`409`), and is recorded as a breaking change to the
   authoring contract ([content-authoring-slice.md](content-authoring-slice.md) §13.2) (§5, §7).
3. **The AI-summarization trigger moves from publish to submit.** Because an author can no longer
   publish, the summary must be generated when the author **submits** — so a reviewer reads a
   summary-bearing item and the administrator's publish is a pure editorial decision. The composition
   helper is renamed `summarize-on-submit.ts`; an author-written summary still wins, and a provider
   failure still blocks the transition (§3, §6.4, §8).
4. **Reviewing — administrators only.** `canReviewContent` grants the queue, the detail, and the
   decision to `admin` alone, mirroring `canModerate`/`canReviewVerification`. Keys and capabilities
   stay a verified/`admin` power (§5, §7).
5. **Decisions — claim, publish, or send back.** A decision is one of `under_review` (claim),
   `published`, or `changes_requested`, with an optional `reviewNote`. A claim notifies no one; a
   publish or a send-back notifies the author exactly once. There is no bulk action, no multi-reviewer
   assignment, and no version history this slice (§4, §6).
6. **Notifications — the decision outcome only; reuse unchanged.** A `published` outcome creates one
   `content_approved` for the author; a `changes_requested` outcome creates one
   `content_changes_requested`. Both reuse the existing `notifications` module, `platform` channels,
   and `getNotificationDestinationById` unchanged, keyed on
   `content_<outcome>:<itemId>:<reviewedAt>`, with self-suppression and a never-fail-the-decision
   guarantee. **Timed publication** and **review-comment threads** are deferred (§4, §6.4, §10).
7. **Module home — widen `content` in place.** An editorial review is the item's own lifecycle, so it
   lives in the existing `content` module rather than a new `reviews` module; the slice adds three
   routes, two pages, one island, and four nullable columns, and adds no module edge. The producer
   that joins `content` to `notifications` lives in `app/**` (§8).
8. **Access — the review surface is an admin surface.** Both pages sit behind the auth middleware
   (`/admin/:path*`) and a route `layout.tsx` that enforces `canReviewContent`, consistent with the
   other `/admin` pages; the admin console gains a **Review queue** entry and the content register
   links every review-state row into the queue (§6, §8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the three review
endpoints, the narrowed authoring `status`, the moved summarization trigger, and the `/admin/content`
gate), [data-models.md](data-models.md) (the five-state union, `AuthoringStatus`/`ReviewStatus`, the
four new `content_items` columns, the migration, and the review repository methods),
[content-authoring-slice.md](content-authoring-slice.md) (the narrowed authoring contract, the
`submittedAt` stamp, and the frozen-item `409`), [module-boundaries.md](module-boundaries.md) (the
in-place widening of `content` and the composition-root producer wiring),
[system-overview.md](system-overview.md) (the review surface and the producer step),
[server-vs-client-components.md](server-vs-client-components.md) (the `content-review.tsx` island and
the "on submit" editor preview), [notifications-slice.md](notifications-slice.md) (the two new
`NotificationType` values), [ai-summarization-slice.md](ai-summarization-slice.md) (publish → submit),
[configuration.md](../configuration.md) (the submit wording), and the [index](README.md) entry are
updated; the migration is added with a working `down`; and the slice status plus the index entry are
flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (add the four `content_items` columns) → content domain (the five-state
union + `AuthoringStatus`/`ReviewStatus`/`ReviewItemInput` → `content-state.ts` → `canReviewContent`
→ the narrowed `authoringStatusSchema` + `reviewStatusSchema`/`reviewItemSchema`) → application
(`createItem`/`updateItem` lifecycle guard, then `listItemsForReview`, `getItemForReview`,
`reviewContentItem`, `assertCanReview`/`assertPublishableSummary`) → infrastructure (the in-memory
store's four new fields on `updateItemIfUnchanged`, then the PostgreSQL repository in the same order)
→ the two new `NotificationType` values → the composition-root helper (`summarize-on-submit.ts`
widened from publish to submit) → the `notifyContentReviewDecision` producer → the review routes
(`/api/content/reviews`, `/api/content/reviews/[id]`) with the actor helper and the producer call →
the admin surface (`content-review.tsx` island, `content-status-labels.ts`, the queue page, the
decision page with the Archival-Status timeline, and the `layout.tsx` gate) → the Studio editor's
`Draft`/`Submit for review` choices and the transient English summary → the admin-console and content-
register links → tests → docs update. Follow the order used by the authoring and verification slices
([content-authoring-slice.md](content-authoring-slice.md) §14,
[scholar-verification-slice.md](scholar-verification-slice.md) §15).
