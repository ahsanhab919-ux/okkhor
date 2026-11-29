# Payments Slice

- Status: `Implemented` (twenty-third product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-004`, `ADR-009`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [curriculum-slice.md](curriculum-slice.md) (the twenty-second slice; the structural
  template — the last single-table, fully-layered admin module before this one),
  [feedback-slice.md](feedback-slice.md) (the twenty-first slice; the closest append-then-list shape)

## 1. Purpose

The Stitch admin design system carries a **"Payments & Revenue"** screen
(`projects/12602671275614808942`, screen `4a3a26a537ae4724a486949aea78e92d`): a revenue ledger with a
summary of the money booked, a record panel, and a roster of income entries grouped by stream. The
shared admin surface's `payments` navigation entry points at a route the app has never had — there is
no revenue store, no `PAYMENTS_STORAGE_DRIVER`, no route, and no `payments` module. An administrator
wanting to book and settle the organisation's income has only a dead end.

This document is the design/architecture note and Definition of Ready for the **twenty-third product
slice — payments & revenue** — which gives that screen a real home:

- a new protected **`/admin/payments`** page, reached from the existing `/admin` index;
- a **new `payments` module** owning a persisted `RevenueEntry` record (one row per ledger entry);
- two endpoints (`POST` and `PATCH /api/payments`) — the only new HTTP surface.

It is a **new-module slice**. It adds one module, one table, one page, two endpoints, one client
island, and one `/admin` link — and nothing else.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | An administrator can book a revenue entry and settle it once the funds clear — replacing the Stitch screen's dead end (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); the identity session (already built, consumed as an actor); the protected-workspace shell (already built, reused unchanged); the existing `Icon` set; the existing `/admin/:path*` middleware matcher (no change needed) |
| Risk level understood | **Low** — the slice is additive and stores no secrets, but ledger administration must be admin-only at every server boundary and an invalid entry must fail loudly rather than silently persist (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** An administrator opens `/admin/payments`, fills in an entry's label, revenue stream, and
amount, and records it — it lands as a **pending** ledger entry. They then settle an entry (or reopen
it) from the roster. The roster and its totals read straight from the revenue ledger. No
non-administrator ever reads or writes an entry.

Acceptance criteria:

- [ ] `/admin/payments` is a protected route (covered by the existing `/admin/:path*` middleware
      matcher) reached from a new `Payments` link on the `/admin` index.
- [ ] `POST /api/payments` records an entry attributed to the caller and returns it with `201`; an
      unauthenticated request is rejected with `AUTH_UNAUTHORIZED` (`401`); a non-administrator is
      rejected with `PAYMENT_FORBIDDEN` (`403`).
- [ ] The stored entry carries a fresh surrogate `id`, the `label`, the `source`, the `amount`, the
      `status` (always `pending` on create), the `recordedBy`, and the record/update times.
- [ ] An unknown stream, an empty label, a non-positive or fractional amount, or an oversized field is
      rejected with `PAYMENT_VALIDATION_FAILED` (`400`) and stores nothing.
- [ ] `PATCH /api/payments` moves an entry's `status` between `pending` and `settled` and returns the
      updated entry; an unknown id is rejected with `PAYMENT_NOT_FOUND` (`404`).
- [ ] The `/admin/payments` page renders inside the workspace chrome with the `admin`-gated console —
      a record form over a ledger of entries, each with a Settle / Reopen control — and the hero totals
      (Settled / Pending), summed from the ledger.
- [ ] The migration creates `revenue_entries` (with `amount` as an `integer`) with a working `down`;
      the in-memory store mirrors the table (create + list + status update).
- [ ] Unit tests cover the schema bounds, the `admin`-only gate, the `404` update path, and the
      pending → settled transition; integration tests cover the `401`/`403`/`201`/`400`/`200`/`404`
      paths and that prohibited writes store nothing; component tests cover the anonymous and non-admin
      fallbacks, the rendered form, the POST payload, the PATCH payload, and server-error surfacing.
- [ ] The `payments-console.tsx` island is the **only** new client code — the page stays a server
      component.

## 4. Scope

**In scope:**

- a `RevenueEntry` domain entity and a new `payments` module (domain → application →
  infrastructure → api → ui)
- three use cases: `listRevenueEntries`, `recordRevenueEntry` (validate → stamp recorder/id/pending/
  time → append), and `setRevenueEntryStatus` (validate → transition → return)
- a protected `/admin/payments` page reached from a new `/admin` index link, with one `"use client"`
  console island (record form + ledger + settle control)
- two endpoints (`POST` / `PATCH /api/payments`), one additive migration creating `revenue_entries`,
  and the `PAYMENTS_STORAGE_DRIVER` variable

**Explicitly out of scope (deferred):**

- **the Stitch revenue-over-time chart and payout schedule** — those figures have no backing in the
  ledger (no per-period time series, no payout recipient, and no outbound-transfer record), so they are
  **omitted** rather than faked; the hero shows the two totals the ledger can honestly produce (Settled
  / Pending). This is the `ADR-001` loud-throw behaviour, recorded in the page's header comment (§13).
- **payouts to scholars** — every entry this slice stores is an **inflow**; an outbound payout is a
  separate concern with a recipient and a transfer lifecycle, so no payout path is added and the ledger
  holds only positive amounts.
- **editing an entry beyond the status transition** — an entry's label/stream/amount are set at
  record time; an edit surface is deferred until it is asked for. The one mutation this slice adds is
  the pending ↔ settled transition.
- **integration with a payment gateway / reconciliation** — the ledger is a manual book of record; no
  processor, no webhook, and no settlement import is wired.
- **a member-facing billing surface** — this slice is the administrator's ledger console only; no
  subscription, invoice, or checkout route is added, and the `subscription` stream is a manual label
  with no downstream billing consumer yet.
- **reporting/export of the ledger** — no CSV/report route; the totals are the only aggregation.
- **localization of the payments copy** — a single English template this slice.

Keeping the slice to one module, one table, one page, and two endpoints keeps it on `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/payments/domain/payment-types.ts`:

| Type | Fields |
| --- | --- |
| `RevenueSource` | `"subscription" \| "episode" \| "sponsorship" \| "licensing"` |
| `RevenueStatus` | `"pending" \| "settled"` |
| `RevenueEntry` | `{ id; label; source; amount; status; recordedBy; recordedAt; updatedAt }` |
| `PaymentActor` | `{ id; roles }` (resolved from identity at the composition root) |
| `RecordRevenueInput` | `{ label; source; amount }` (the record payload as received) |
| `SettleRevenueInput` | `{ id; status }` (the transition payload as received) |

Repository contract (`RevenueRepository`):

| Method | Contract |
| --- | --- |
| `createEntry(entry)` | Append the entry and return the stored record |
| `listEntries()` | Return every entry, newest-recorded first |
| `updateEntryStatus(id, status, updatedAt)` | Set the entry's status and update time, returning the updated record or `undefined` when the id is unknown |

The in-memory `RevenueStore` holds `entries: RevenueEntry[]`.

Notes:

- **An entry has a surrogate `id` and records its `recordedBy`.** A ledger holds many entries, so the
  identity is a fresh `id` and the recording administrator is stamped on the row — every entry is
  attributable ([module-boundaries.md](module-boundaries.md) §6).
- **The stream is a closed set.** The Stitch screen's four income streams are the module's closed set
  (`subscription`, `episode`, `sponsorship`, `licensing`); the record schema accepts only those, so the
  stored entry is always a supported stream.
- **The amount is a positive whole number of taka.** Every entry is an inflow, so `amount` is a
  positive integer (no fractional or negative amount, no currency of its own) — this is the one field
  that stores as an SQL `integer` rather than `text` (§9).
- **The lifecycle is a two-state settlement transition.** An entry is recorded `pending` and an
  administrator marks it `settled` once the funds clear (or reopens it); there is no review queue and
  no third state — the recorder **is** the settler (§7).
- **Defaults live in one place.** `payment-config.ts` exports `DEFAULT_REVENUE_STATUS` and the driver
  resolver; the service, the selector, and the memory/postgres paths all read that single source of
  truth, mirroring the other modules' `*-config.ts` pattern.
- **Formatting lives in the ui layer.** `payment-format.ts` exports `formatTaka` and
  `revenueSourceLabel` so the server page (the hero totals) and the console island (each row) render
  money and stream labels identically and never drift (§8).

## 6. API Contracts

The two endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the
standard error envelope). Both require an **administrator** session; the recorder is taken from the
session, never from the body.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `POST` | `/api/payments` | Record a revenue entry (as pending) | admin |
| `PATCH` | `/api/payments` | Set an entry's status (`pending` \| `settled`) | admin |

### 6.1 `POST /api/payments`

- **Request:** `{ "label": "March subscriptions", "source": "subscription", "amount": 5000 }`.
  `label` is required and non-empty (at most 160 characters); `source` is one of the four streams;
  `amount` is a positive whole number of taka (at most 100000000). Unknown keys are stripped.
- **Success** `201`: `{ "entry": { "…RevenueEntry…" } }` — the stored record, always
  `status: "pending"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `PAYMENT_FORBIDDEN` (403 — not an
  administrator), `PAYMENT_VALIDATION_FAILED` (400 — an empty label, an unknown stream, a
  non-positive/fractional amount, or an oversized field), `PAYMENT_UNKNOWN` (500).

### 6.2 `PATCH /api/payments`

- **Request:** `{ "id": "…", "status": "settled" }`. `id` is required and non-empty; `status` is one
  of `pending`, `settled`. Unknown keys are stripped.
- **Success** `200`: `{ "entry": { "…RevenueEntry…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `PAYMENT_FORBIDDEN` (403), `PAYMENT_VALIDATION_FAILED`
  (400 — a missing id or an unknown status), `PAYMENT_NOT_FOUND` (404 — an unknown id),
  `PAYMENT_UNKNOWN` (500).

The page additionally reads the ledger through the module's `listRevenueEntries` use case at the
composition root (no HTTP round-trip), so `GET` is intentionally not an endpoint.

### 6.3 Error codes

New codes, whose executable source of truth is
`src/modules/payments/domain/payment-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `PAYMENT_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty label, unknown stream, non-positive/fractional amount, or unknown status) |
| `PAYMENT_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `PAYMENT_NOT_FOUND` | 404 | The referenced entry id is unknown |
| `PAYMENT_UNKNOWN` | 500 | Unhandled failure (fallback) |

`AUTH_UNAUTHORIZED` is the module's reused envelope code.

## 7. Authorization Model

- **Ledger administration is administrator-only.** The endpoint resolves the acting member
  (`resolvePaymentActor`) and the service asserts `canManagePayments(actor.roles)` — the `admin` gate —
  before every read and write, so a non-administrator is rejected with `PAYMENT_FORBIDDEN` (`403`) at
  the server boundary.
- **The recorder is taken only from the session.** There is no `recordedBy` in any request body, so a
  caller cannot attribute an entry to another member.
- **The page re-checks the gate defensively.** The edge middleware gates `/admin/:path*`, and the page
  resolves the viewer again server-side and renders the restricted notice unless `canManagePayments`
  passes, so the console never renders for an anonymous visitor or a non-administrator; the endpoints
  independently return `401`/`403` (`ADR-001`: authorization is enforced at server boundaries, never by
  the client).
- **An entry is not a secret, but it is financial.** The row stores a label, a stream, an amount, and a
  status — no credential and no personal data — but the whole surface is admin-scoped and no
  member-facing read exposes it.
- **Composition root.** The endpoint resolves the actor with a new
  `app/api/payments/payment-actor.ts` (mirroring `app/api/curriculum/curriculum-actor.ts`); the page
  resolves the viewer with the existing `app/community-session.ts` (`getCommunityViewer`). The
  `payments` module imports identity **types only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/payments/
  domain/         payment-types.ts        (new: RevenueSource/RevenueStatus/RevenueEntry/
                                          PaymentActor/RevenueRepository/RevenueStore)
                  payment-errors.ts       (new: PAYMENT_* codes + PaymentError)
                  payment-config.ts       (new: DEFAULT_REVENUE_STATUS +
                                          resolvePaymentRepositoryDriver)
                  payment-authorization.ts (new: canManagePayments — the admin gate)
                  payment-schemas.ts      (new: record/settle schemas)
  application/    payment-service.ts      (new: parse helpers, list/record/setStatus use cases)
  infrastructure/ payment-repository.ts   (new: driver selector)
                  payment-store.ts        (new: in-memory repository)
                  postgres-payment-repository.ts (new: SQL repository)
  api/            payment-http.ts         (new: response + error shaping)
  ui/             payment-format.ts       (new: taka + stream-label formatting)
                  payments-console.tsx    (new: "use client" console island)
app/
  api/payments/payment-actor.ts           (new: composition-root actor helper)
  api/payments/route.ts                   (new: POST + PATCH)
  admin/payments/page.tsx                 (new: the admin leaf page; reuses community-session)
  admin/page.tsx                          (change: + a Payments link)
app/globals.css                           (change: + the .payments-* block)
migrations/20261129170000_create_revenue_entries.cjs  (new: the revenue_entries table)
```

- **One new module, one new edge.** `payments` owns an administrative product concern (the revenue
  ledger), so it is a module of its own. Its only dependency is `platform` (the shared Postgres pool
  config — the same single edge every storage module has), so it adds no module-to-module behaviour
  edge.
- **The page is composed in `app/**`.** `app/admin/payments/page.tsx` resolves the viewer (through the
  existing `community-session` helper), asserts the `admin` gate, and passes the entries to the island
  as a plain prop — the composition-root pattern the rest of the app uses.
- **One client island.** `payments-console.tsx` is the only `"use client"` file the slice adds
  (`useState` + `POST`/`PATCH` fetches); the page, the session helper, and `payment-format.ts` stay
  server-safe ([server-vs-client-components.md](server-vs-client-components.md) §5).
- **No middleware change.** `/admin/payments` is already covered by the existing `/admin/:path*`
  matcher, so `middleware.ts` is untouched.
- **The `/admin` link is presentation only.** `app/admin/page.tsx` gains a plain `Link`; it imports
  nothing new and stays presentational.

## 9. Persistence and Migration

New migration `migrations/20261129170000_create_revenue_entries.cjs` (kebab-case config,
`single-transaction: true`, with a working `down` that drops the table).

### 9.1 `revenue_entries` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `label` | `text` | not null |
| `source` | `text` | not null (`subscription` \| `episode` \| `sponsorship` \| `licensing`) |
| `amount` | `integer` | not null (whole BDT taka, positive) |
| `status` | `text` | not null (`pending` \| `settled`) |
| `recorded_by` | `text` | not null |
| `recorded_at` | `text` | not null |
| `updated_at` | `text` | not null |

- `id` **is** the primary key (a surrogate id — one entry per row), so **no** secondary index is needed
  for the read path, and there is **no cross-table foreign key**: it stores a bare `recorded_by` as
  `text`, matching `created_by`/`author_id` on the other tables.
- **`amount` is stored as an SQL `integer`, not `text`.** Whole taka is naturally an integer, so the
  column is numeric — the one deliberate deviation from the ISO-`text` convention the other tables use
  for their scalar fields. It is the only column in this table that is not `text`.
- Every column is **new** (a brand-new table), so the migration rewrites no existing row and adds no
  locks beyond the `create table`.

**Queries:**

- **Insert:** `insert into revenue_entries (id, label, source, amount, status, recorded_by, recorded_at,
  updated_at) values ($1, …, $8) returning …`.
- **List:** `select … from revenue_entries order by recorded_at desc, id desc`.
- **Update status:** `update revenue_entries set status = $2, updated_at = $3 where id = $1
  returning …`.

The in-memory path mirrors it: `entries: RevenueEntry[]`, with a `createEntry` that pushes the record, a
`listEntries` that returns a copy, and an `updateEntryStatus` that mutates the matching record's status
and update time (returning `undefined` when no id matches).

### 9.2 Configuration

| Variable | Meaning | Default |
| --- | --- | --- |
| `PAYMENTS_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `payments` module's repository, exactly like the other modules' storage drivers | `auto` |

- `docs/configuration.md` gains the storage variable, and `.env.example` gains the same, matching the
  other modules. **No other configuration is added.**

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; an entry is a label, a stream, and a number, and carries no attachment.
- **`ADR-005` (Redis)** — no caching or rate limiting; entries are durable PostgreSQL (and an in-memory
  list in tests).
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the console is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour.

Uses only `ADR-004` (PostgreSQL — one new table) and `ADR-009` (NB-UX — the mobile-first admin console
the screen aligns), plus the already-built `identity` session surface.

## 11. Testing Plan (`§7.3`)

- **Unit (domain rules):** `recordRevenueEntrySchema` rejects an empty label, an unknown stream, a
  non-positive amount, and a fractional amount, and accepts a valid entry; `settleRevenueEntrySchema`
  accepts only `pending`/`settled`; `canManagePayments` passes only for `admin`.
- **Unit (service):** `recordRevenueEntry` stamps an entry with the acting administrator's id, a fresh
  id, `status: "pending"`, and the record/update times; a non-administrator raises
  `PAYMENT_FORBIDDEN` (`403`) before any write; a non-positive amount raises
  `PAYMENT_VALIDATION_FAILED` (`400`) and stores nothing; an unknown id on the transition raises
  `PAYMENT_NOT_FOUND` (`404`); a `pending → settled` transition returns the updated record.
- **Unit (memory store):** `createEntry` persists and returns the record, `listEntries` returns the
  ledger, and `updateEntryStatus` mutates the status (and returns `undefined` for an unknown id).
- **Integration (routes):** `401` unauthenticated; `403` for an authenticated non-administrator; a
  `201` for an administrator record that echoes the entry as pending; a `400` for an invalid body that
  stores nothing; a `200` for the settle transition; a `404` for an unknown id; and that a prohibited
  write stores nothing.
- **Component:** `/admin/payments` renders the "Session unavailable" fallback for an anonymous
  visitor; renders the "Administrator access required" notice for a non-administrator; renders the
  console for an administrator; lists a recorded entry with its stream, amount, and status; submits the
  record payload (`{ label, source, amount }`) to `/api/payments`; and PATCHes `{ id, status: "settled" }`
  for the settle control, surfacing a server error without losing the form.
- **Integration (migration):** the migration `up` creates `revenue_entries` (columns and PK) and `down`
  drops it.
- **Manual:** run with `PAYMENTS_STORAGE_DRIVER=memory`; register an administrator; open
  `/admin/payments` from the `/admin` index; record an entry; settle it; confirm the ledger and the
  Settled / Pending totals update and that the request returned `201`/`200`.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| A **non-administrator** records or reads the ledger | Medium | `canManagePayments` gates every use case and the page re-checks it; the endpoints return `PAYMENT_FORBIDDEN` (`403`) and tests assert the gate (§7, §11) |
| An entry is attributed to **another member** | Low | The recorder is taken only from the session and no `recordedBy` is accepted from the body (§7) |
| A **malformed entry** silently persists (empty label, unknown stream, or a non-positive amount) | Medium | The record schema requires a non-empty label, a closed stream set, and a positive whole-taka amount, and an invalid body is a `400` that stores nothing, never a silent write (§6, §11) |
| A **status write** targets an unknown id and appears to succeed | Low | `setRevenueEntryStatus` raises `PAYMENT_NOT_FOUND` (`404`) when the repository returns no record (§6, §11) |
| A **decorative Stitch figure** (revenue-over-time chart, payout schedule) is faked with no backing | Low | Those figures have no domain backing and are omitted per `ADR-001`; the hero shows only the two totals the ledger can produce (§1, §4, §13) |
| The **`amount` numeric column** diverges from the ISO-`text` convention | Low | The deviation is deliberate and documented here and in [data-models.md](data-models.md) §3.18: whole taka is naturally an integer, and only this one column is numeric (§9) |
| A **new module** adds cross-module coupling or a cycle | Low | `payments` depends only on `platform` (the leaf) and imports identity **types only** (§8) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was implemented; this is
> the resolved form of the Definition of Ready.

1. **Surface — a new protected `/admin/payments` page.** The Stitch "Payments & Revenue" screen becomes
   a real `/admin/payments` route reached from a new link on the `/admin` index; it is already covered
   by the existing `/admin/:path*` middleware matcher, and the page re-checks the session and the
   `admin` gate server-side (§3, §7).
2. **Backend — a new `payments` module with a single table.** The revenue ledger is a product domain of
   its own, so it lives in a dedicated module (domain → application → infrastructure → api → ui) with a
   `revenue_entries` table keyed by a surrogate `id` and recording `recorded_by` — not folded into
   `content` (which owns research items) and not into `platform` (the domain-free leaf) (§5, §8, §9).
3. **Scope — record and settle.** The first cut records an entry as pending and moves it between
   `pending` and `settled`; entry editing beyond the status transition, gateway integration, a
   member-facing billing surface, and reporting are deferred (§4).
4. **Stream — a closed set of four income streams.** The Stitch screen's streams (`subscription`,
   `episode`, `sponsorship`, `licensing`) are the module's closed set, so the stored entry is always a
   supported stream (§5, §6).
5. **Amount — a positive whole number of taka in an SQL `integer`.** Every entry is an inflow, so the
   amount is a positive integer stored numerically rather than as `text`; payouts are a separate
   concern and are out of scope (§4, §5, §9).
6. **Lifecycle — a two-state settlement transition.** An entry is recorded `pending` and an
   administrator settles it (or reopens it); there is no review queue, because the recorder is the
   settler (§5, §7).
7. **Honesty — omit the unbacked Stitch figures.** The revenue-over-time chart and the payout schedule
   have no domain backing, so they are omitted rather than faked; the hero reports only Settled / Pending,
   summed from the ledger (`ADR-001`, §4).
8. **Island — one `"use client"` console.** The record form, the ledger, and the settle control are a
   single leaf island, with the shared money/stream formatting in `payment-format.ts`; the page stays a
   server component (§8).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the
`POST`/`PATCH /api/payments` endpoints and the new `PAYMENT_VALIDATION_FAILED`/`PAYMENT_FORBIDDEN`/
`PAYMENT_NOT_FOUND` codes), [data-models.md](data-models.md) (the `RevenueEntry` type, the
`revenue_entries` table, the repository and store, and the `PAYMENTS_STORAGE_DRIVER`),
[module-boundaries.md](module-boundaries.md) (the new module and its single `platform` edge),
[system-overview.md](system-overview.md) (the module map and the `/admin/payments` surface),
[server-vs-client-components.md](server-vs-client-components.md) (the `payments-console.tsx` island),
[configuration.md](../configuration.md) and [.env.example](../../.env.example) (the one new storage
variable), and the [index](README.md) entry are updated; the migration is added with a working `down`;
and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `revenue_entries`) → payments domain (`RevenueSource`/
`RevenueStatus`/`RevenueEntry`/`PaymentActor`/repository/store types → `PaymentError` and the
`PAYMENT_*` codes → `payment-config.ts` default + driver resolver → `canManagePayments` → the
record/settle schemas) → infrastructure (memory store:
`createEntry`/`listEntries`/`updateEntryStatus`, then the driver selector and the PostgreSQL repository
in the same order) → application (`parseRecordRevenueEntryInput`, `parseSettleRevenueEntryInput`,
`listRevenueEntries`, `recordRevenueEntry`, `setRevenueEntryStatus`) → the payments endpoints
(`app/api/payments/payment-actor.ts` and `route.ts`) → the `/admin/payments` page (`payment-format.ts`,
the `payments-console.tsx` island, `page.tsx`) → the `/admin` link and the `.payments-*` CSS → tests →
docs update. Follow the order used by the curriculum and feedback slices
([curriculum-slice.md](curriculum-slice.md) §15, [feedback-slice.md](feedback-slice.md) §15).
