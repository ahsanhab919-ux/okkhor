# Broadcast Center Slice

- Status: `Implemented`
- Related ADRs: `ADR-001` (modular monolith + honest surfaces), `ADR-002` (server-first rendering), `ADR-004` (PostgreSQL), `ADR-009` (role-based authorization)
- Owner: `Engineering Lead`
- Predecessors: [video-studio-slice.md](video-studio-slice.md) (twenty-fourth), [payments-slice.md](payments-slice.md) (twenty-third)

## 1. Purpose

Give the `/admin/communications` route a **real backend capability**. Today that surface is
deliberately read-only: it reports the channels a member notification resolves to and the outcomes
the platform produces, and composes nothing (`module-boundaries.md` §6, the communications-slice
paragraph). This slice turns it into the **Broadcast Center** the Stitch "Telecommunication -
Okkhor Archive" screen depicts — an administrator composes an announcement (title, message, target
segment, delivery channel), saves it, and publishes it, at which point the platform **really
delivers** one notification per member in the target segment.

The delivery machinery already exists: the `notifications` module persists a per-member notification
and best-effort delivers it through the resolved channels
([notifications-slice.md](notifications-slice.md)). The `notifications` slice deliberately deferred
*admin-broadcast* notifications ("this slice is system-to-member only"); this slice adds exactly that.

## 2. Definition of Ready (`§7.2`)

| Criterion | Status |
| --- | --- |
| A Stitch screen is identified | Yes — "Telecommunication - Okkhor Archive", `projects/12602671275614808942/screens/223792d3971f4d73811daa6a26afb3c6`; the matching composed design is the "Broadcast Center" (`design-screens/admin-communications.html`) |
| The owning route exists | Yes — `/admin/communications`, reached from the `/admin` hub |
| The backing infrastructure exists | Yes — the `notifications` module (persist + best-effort channel delivery) and the `platform` notification-channel port |
| The slice is honest | Yes — delivery is real; scheduling and open/delivery analytics have no backing and are omitted (`ADR-001`) |
| No new role | Yes — the existing `admin` role gates it (`ADR-009`) |

## 3. Business Outcome and Acceptance Criteria

- An administrator opens `/admin/communications` and sees a **Broadcast Center**: a composer
  (Announcement title, Message, Target segment, Delivery channel), the estimated reach for each
  segment, and the broadcast history.
- Creating an announcement records it as a `draft` and returns it; the history shows it immediately.
- Publishing an announcement flips it to `published` **and** delivers one `announcement` notification
  to every member of the target segment; reopening flips it back to `draft` and delivers nothing.
- The reach figure is the **live, real** recipient count for the segment — never an invented number.
- A non-administrator sees the restricted screen and no composer.

## 4. Scope

**In scope**

- A new `communications` module owning the `announcements` table and the
  `draft → published` lifecycle.
- Two admin-only endpoints, `POST` and `PATCH /api/communications`, returning `{ announcement }`.
- A **real fan-out on publish**: one `announcement` notification per recipient in the target
  segment, created through the `notifications` module from the composition root.
- The `/admin/communications` page becomes the Broadcast Center; it keeps the delivery-channel and
  member-outcome reports it already had (now including the new `announcement` outcome).

**Out of scope (omitted, not faked)**

- **Scheduling.** The Stitch "Schedule Delivery" control has no scheduler behind it, so it is omitted.
- **Open / delivery analytics.** The notifications module does not track opens; the history shows the
  real recipient count, not an open rate.
- **Rich-text formatting.** The Stitch composer's bold/italic/link/image toolbar has no backing
  renderer; the message is plain text.
- The `premium` / `inactive 30+ days` segments have no backing model (no subscription, no inactivity
  tracking), so only the two segments the platform can define — **all members** and **scholars** — are
  offered.

## 5. Core Entities and Domain Changes

```ts
// src/modules/communications/domain/announcement-types.ts
export const ANNOUNCEMENT_SEGMENTS = ["all", "scholars"] as const;
export type AnnouncementSegment = (typeof ANNOUNCEMENT_SEGMENTS)[number];

export const ANNOUNCEMENT_CHANNELS = ["in_app", "email"] as const;
export type AnnouncementChannel = (typeof ANNOUNCEMENT_CHANNELS)[number];

export const ANNOUNCEMENT_STATUSES = ["draft", "published"] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export type Announcement = {
  id: string;
  title: string;
  body: string;
  segment: AnnouncementSegment;
  channel: AnnouncementChannel;
  status: AnnouncementStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type AnnouncementActor = { id: string; roles: UserRole[] };
export type CreateAnnouncementInput = { title: string; body: string; segment: AnnouncementSegment; channel: AnnouncementChannel };
export type AdvanceAnnouncementInput = { id: string; status: AnnouncementStatus };

export type AnnouncementRepository = {
  createAnnouncement(announcement: Announcement): Promise<Announcement>;
  listAnnouncements(): Promise<Announcement[]>;
  updateAnnouncementStatus(id: string, status: AnnouncementStatus, updatedAt: string): Promise<Announcement | undefined>;
};
```

The **identity** module gains one public read for the composition root:

```ts
// src/modules/identity/application/auth-service.ts
export type BroadcastRecipient = { id: string; destination: NotificationDestination };

/** Every member's delivery target. Administrator-only (re-checked here). */
export async function listMemberRecipients(actor: AuthenticatedActor): Promise<BroadcastRecipient[]>;
/** Every member holding the `scholar` role. Administrator-only (re-checked here). */
export async function listScholarRecipients(actor: AuthenticatedActor): Promise<BroadcastRecipient[]>;
```

The **notifications** module's `NotificationType` union gains one member: `"announcement"`.

## 6. API Contracts

### 6.1 `POST /api/communications`

Admin only. Body `{ title, body, segment, channel }`. Creates a `draft`; returns `201` with
`{ announcement }`.

### 6.2 `PATCH /api/communications`

Admin only. Body `{ id, status }`. Sets the status; returns `200` with `{ announcement }`. When the
new status is `published`, the route **after** the write fans out one `announcement` notification per
recipient of the announcement's segment (best-effort; a delivery failure is logged and never fails
the response).

### 6.3 Error codes

| Code | Status | Meaning |
| --- | --- | --- |
| `COMMUNICATIONS_VALIDATION_FAILED` | 400 | The body failed validation |
| `COMMUNICATIONS_FORBIDDEN` | 403 | The actor is not an administrator |
| `COMMUNICATIONS_NOT_FOUND` | 404 | No announcement with that id |
| `COMMUNICATIONS_UNKNOWN` | 500 | Unhandled failure |

## 7. Authorization Model

`canManageCommunications(roles)` restricts the surface and both endpoints to `admin` (`ADR-009`). The
decision is re-applied in the application layer (`requireAnnouncementManager`) and again inside
identity's `listMemberRecipients` / `listScholarRecipients`, so the fan-out cannot be driven by an
unprivileged caller. The composing administrator is recorded as `created_by`.

## 8. Module Placement and Dependencies

A new `communications` module (`domain` → `application` → `infrastructure` → `api` → `ui`). It
depends on `platform` for the shared Postgres pool config (the same leaf edge every storage module
uses) and imports identity **types only** (`UserRole`). It imports **no other domain module**: the
recipient lookup (identity) and the fan-out (notifications) are joined in the composition root
(`app/api/communications/**`), mirroring `app/api/community/notify-producers.ts`.

## 9. Persistence and Migration

### 9.1 `announcements` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `body` | `text` | not null |
| `segment` | `text` | not null (`all` \| `scholars`) |
| `channel` | `text` | not null (`in_app` \| `email`) |
| `status` | `text` | not null (`draft` \| `published`) |
| `created_by` | `text` | not null (bare id, no foreign key) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

Every column is `text`; the table has a single-column `text` primary key and defines **no secondary
index**. `listAnnouncements` reads newest-created-first (`ORDER BY created_at DESC, id DESC`) and
`updateAnnouncementStatus` issues `UPDATE … WHERE id = $1 RETURNING …`. Created by
`migrations/20261129190000_create_announcements.cjs`; the `down` drops `announcements`.

### 9.2 Configuration

`COMMUNICATIONS_STORAGE_DRIVER = auto | memory | postgres` (default `auto`), resolved exactly like
the other storage modules' drivers. The example default is `postgres`.

## 10. What This Does Not Trigger

No scheduler, no segmentation model, no open tracking, no rich-text renderer, no new role, no
change to `middleware.ts` (`/admin/:path*` already covers the route).

## 11. Testing Plan (`§7.3`)

- **Unit** — validation (blank title/body, unknown segment/channel), the `draft` default, the status
  transition, the 404, and the authorization gate.
- **Migration** — the table shape and the `down`.
- **Integration (routes)** — `POST` creates a draft (201); `PATCH` publishes and 403s for a
  non-admin; publishing delivers one notification per segment recipient; a validation failure is 400.
- **Integration (page)** — the restricted screen, the composer + history, the reach figures, and the
  delivery-channel report.

## 12. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Fan-out is heavy for a very large segment | It runs after the write, best-effort, and is idempotent per `(recipientId, dedupeKey)`; a bounded, admin-initiated action |
| A delivery failure fails the request | Every failure is logged and swallowed, exactly as the existing producers do |
| Re-publish duplicates notifications | The `announcement:<id>` dedupe key makes the fan-out idempotent |
| The composer implies reach it cannot measure | The reach figure is a real recipient count; open/delivery analytics are omitted and said so |

## 13. Resolved Decisions

1. **Deliver, don't just record.** The route's trustworthy capability is delivery, so publishing
   fans out real notifications rather than storing a message nobody receives.
2. **Two segments only.** `all` and `scholars` are the only segments the platform can define; the
   unbacked Stitch segments are omitted rather than simulated.
3. **Keep the honest reports.** The delivery-channel and member-outcome panels stay; the latter gains
   the new `announcement` outcome (enforced at compile time by the `Record<NotificationType, …>`).
4. **Composition-root fan-out.** Neither `communications` nor `notifications` imports the other (or
   identity); the join lives in `app/api/communications/**`.

## 14. Definition of Done (`§7.3`)

- [ ] `npm run lint` — 0 errors; `npm run typecheck` — clean
- [ ] `npm test` — green, with the new unit/integration/migration tests
- [ ] `npm run build` — `/admin/communications` and `/api/communications` present
- [ ] Docs updated: `api-contracts.md`, `data-models.md`, `module-boundaries.md`,
      `system-overview.md`, `server-vs-client-components.md`, `configuration.md`, and this note's
      index entry

## 15. Recommended Implementation Order

1. The `communications` domain (types, errors, config, authorization, schemas).
2. The application service and the infrastructure (store, repository selector, postgres repository).
3. The migration and its test.
4. The identity recipient readers and the `announcement` notification type.
5. The two endpoints, the `notify-producers` helper, and the page + island.
6. The tests, then the docs.
