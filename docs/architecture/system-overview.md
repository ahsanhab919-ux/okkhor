# System Overview

- Status: `Active`
- Related ADRs: `ADR-001`, `ADR-002`
- Owner: `Engineering Lead`

## 1. Purpose

Describe the shape of the `Journal Club Asia / Okkhor` system: what is deployed, how a
request flows through it, which modules exist, and which supporting decisions govern the
whole. This is the entry point for new contributors and the map that the other architecture
documents expand on.

## 2. What the System Is

`Okkhor` is a multilingual, AI-assisted research comprehension platform aimed at South Asian
users on low-end Android devices and unstable networks. The web product is built as a single
Next.js application that renders a Bangla-first public experience, a phone-first identity
surface, and (later) authenticated learner and scholar workspaces.

At the current stage the deployed product is intentionally narrow:

- a public landing experience (`/`)
- a phone-first authentication surface (`/auth`)
- two view-open surfaces (`/community`, `/scholar-verify`) whose write actions stay gated at the API edge
- a public research-comprehension read path (`/content`, `/content/[id]`)
- a per-member "My Library" (`/library`) over saved research items
- a per-member notifications inbox (`/notifications`) over moderation, report, reply, and
  verification-decision outcomes
- journal-club sessions (`/sessions`, `/sessions/[id]`) — scholar/admin-scheduled live readings of a
  published research item, with going/not-going RSVPs
- member profile pages — the owner's `/profile` and a public footprint at `/u/[id]`
- member account settings (`/settings`) — an editable display name and email plus a persisted
  per-member preferences record (theme, font size, and notification and accessibility toggles)
- member security settings (`/settings/security`) — the account's active sessions, each revocable on
  its own, and a change-password form that signs out every other session (see
  [security-settings-slice.md](security-settings-slice.md))
- a per-member feedback form (`/feedback`) — a categorised message with an optional contact email,
  persisted per submission and attributed to its author
- an administrator curriculum console (`/admin/curriculum`) — curate a class-level syllabus unit as a
  draft and publish it (see [curriculum-slice.md](curriculum-slice.md))
- a learner-facing Learning Path (`/learning`) — the published class-level syllabus grouped Class 6 →
  HSC, with a class-level filter (see [learning-path-slice.md](learning-path-slice.md))
- a ranked community hub (`/community`) — an anonymous per-thread score with up/down voting, the
  Trending / Newest / Top orderings, and a live "Recent Comments" rail on the discussion surface (see
  [community-ranking-slice.md](community-ranking-slice.md))
- an administrator payments console (`/admin/payments`) — record a revenue entry as pending, then
  settle it (see [payments-slice.md](payments-slice.md))
- an administrator video studio (`/admin/video`) — compose a video production and advance it through
  queued → in production → published (see [video-studio-slice.md](video-studio-slice.md))
- an administrator Broadcast Center (`/admin/communications`) — compose an announcement and publish it
  to deliver one notification per member in its target segment (see
  [broadcast-center-slice.md](broadcast-center-slice.md))
- an administrator moderation console (`/admin/community`) over the discussion surface
- a member report path over threads and replies, with an administrator triage queue
  (`/admin/community/reports`)
- an administrator console overview (`/admin`) that indexes the moderation, report, and
  verification queues with figures counted from the records
- an administrator scholar roster (`/admin/scholars`) over the verification record — the verified
  scholars and the applications still awaiting a decision, each counted from its own credentials
- an administrator analytics canvas (`/admin/analytics`) charting the real distributions — research
  by topic, visible threads by category, and applications by status
- an administrator member roster (`/admin/users`) over the identity record — every member, the roles
  they hold, and when they last signed in, projected without contact points or credentials
- an administrator system configuration surface (`/admin/settings`) that reports the configuration
  the process resolves — the runtime status, the session and reset-code lifetimes, and the auth
  attempt budgets — and edits nothing, because the platform persists no settings
- an administrator AI summarization surface (`/admin/ai`) that reports the summarization provider
  the process resolves — the driver, the resolved provider, the model, the request timeout, and
  whether the API key is set — together with how much of the archive carries a Bangla summary, and
  runs no pipeline
- an administrator content register (`/admin/content`) listing every research item in the archive
  with its classification, status, and summary state, filterable by status, read-only
- an administrator submission-review surface (`/admin/content/review` and `/admin/content/review/[id]`)
  that reads a submitted research item's source abstract beside its Bangla summary and records the
  editorial decision — claim, publish, or request changes — publishing the item into the public
  archive and notifying its author (see [content-review-slice.md](content-review-slice.md))
- an administrator communications surface (`/admin/communications`) reporting the delivery channels
  a member notification resolves to — the driver, the resolved channels, and whether each gateway is
  configured — and the outcomes the platform sends, read-only
- an administrator bulk-upload and ingestion surface (`/admin/upload` and `/admin/upload/[id]`) that
  registers a batch of media files against declared metadata, uploads the bytes directly to object
  storage through short-lived presigned URLs, verifies each upload, tags the assets, and publishes or
  discards the batch (see [media-ingestion-slice.md](media-ingestion-slice.md))
- browse surfaces — a public topics index (`/topics`) with research-by-tag (`/tags/[tag]`)
  and members-only threads-by-category (`/categories/[category]`)
- JSON APIs for identity and content, and a health probe
- a **localized member-facing UI** — every member-facing page and island renders in the active locale (`en` or `bn`); the locale is resolved **request-scoped** from the `okkhor_locale` cookie, `app/layout.tsx` sets `<html lang>` from it, and the copy comes from an in-repo catalog at `src/modules/experience/i18n` (see [bangla-localization-slice.md](bangla-localization-slice.md))

Deeper domains named in `ADR-001` (Video Processing, Video Delivery, Search,
Recommendations, Rules Engine, Localization, Analytics, Operational Intelligence) are
**not yet implemented**. They are planned and will be added as modules under the same
architecture, not as separate deployments.

## 3. Architecture Style

The system is a **modular monolith** (`ADR-001`): one primary deployable application with
explicit internal module boundaries and in-process communication. Extracting a service is a
future option justified only by measured pain (independent scale, deployment risk, or
ownership cadence), never by architectural fashion.

The practical consequences that are visible in the code:

- code is organized **by domain module** under `src/modules/**`, not by technical layer alone
- each module layers itself as `domain` → `application` → `infrastructure` → `api` → `ui`
- cross-module access goes through a module's public functions, not into its internals
- one Next.js build produces the whole web app + API surface

See [module-boundaries.md](module-boundaries.md) for the layering rules and dependency
direction, and `docs/adr/ADR-001-adopt-modular-monolith.md` for the decision record.

## 4. Technology Baseline

| Concern | Choice | Reference |
| --- | --- | --- |
| Application framework | Next.js (App Router), TypeScript | `ADR-002` |
| Rendering model | Server components by default | `ADR-002`, [server-vs-client-components.md](server-vs-client-components.md) |
| Primary datastore | PostgreSQL | `ADR-004` |
| Cache / ephemeral state | Redis (optional, degrades to in-memory) | `ADR-005` |
| Runtime entry | Next.js route handlers (`runtime = "nodejs"`) + middleware | this repo |
| Asset storage | Cloudflare R2 (S3-compatible; the storage boundary and presigned direct upload are implemented, transcoding/CDN still planned) | `ADR-003`, [media-ingestion-slice.md](media-ingestion-slice.md) |
| Semantic discovery | Qdrant (planned, not yet adopted in code) | `ADR-006` |
| Offline behaviour | Offline-first where client context requires it (planned) | `ADR-007` |
| Identity model | Phone-first identity, icon-driven NB-UX | `ADR-009` |
| Runtime config | `next.config.ts` → `reactStrictMode: true` | this repo |

## 5. Runtime Topology

```
                    ┌─────────────────────────────────────────────┐
   Browser  ──────► │  Next.js application (modular monolith)      │
   (low-end         │  ┌────────────┐   ┌──────────────────────┐   │
    Android)        │  │ middleware │──►│ app/ routes & pages  │   │
                    │  └────────────┘   └──────────┬───────────┘   │
                    │                              │               │
                    │                   ┌──────────▼───────────┐   │
                    │                   │ src/modules/**       │   │
                    │                   │  identity            │   │
                    │                   │  platform            │   │
                    │                   │  experience          │   │
                    │                   │  content             │   │
                    │                   │  library             │   │
                    │                   └──────┬───────┬───────┘   │
                    └──────────────────────────┼───────┼───────────┘
                                               │       │
                        ┌──────────────────────▼─┐   ┌─▼───────────────────┐
                        │ PostgreSQL (primary)   │   │ Redis (optional)    │
                        │ auth_users,            │   │ rate-limit counters │
                        │ auth_sessions,         │   │ (degrades to memory)│
                        │ auth_password_resets,  │   └─────────────────────┘
                        │ content_items,         │
                        │ saved_items            │
                        └────────────────────────┘
```

Both backing stores are **optional at boot**:

- **PostgreSQL** is selected when `DATABASE_URL` is present (`AUTH_STORAGE_DRIVER=auto`).
  Without it, and outside tests, the app fails fast with a misconfiguration error.
- **Redis** is selected when `REDIS_URL` is present (`EPHEMERAL_STORAGE_DRIVER=auto`).
  Without it the app still runs, using an in-process counter store.

The driver-selection pattern is shared across both boundaries (see
[data-models.md](data-models.md) §5).

The password-reset flow adds one **outbound** dependency beyond the diagram: the `platform`
notification channels POST to the configured SMS/email gateways. Delivery is optional — `auto`
degrades to the dev/test `log` channel (see [data-models.md](data-models.md) §5.11,
[password-reset-delivery-slice.md](password-reset-delivery-slice.md) §9). The `notifications`
slice reuses that same outbound path: a moderation outcome (a hidden thread/reply, or a closed
report), a new reply, or a scholar verification decision, is persisted to the recipient's inbox and
delivered through the same channels, again best-effort ([notifications-slice.md](notifications-slice.md)
§8, §9.2; [reply-notifications-slice.md](reply-notifications-slice.md) §8, §9;
[verification-notifications-slice.md](verification-notifications-slice.md) §7, §8).

The **unread-badge slice** adds a small **read surface** on top of that inbox: the shared workspace
shell (`identity` `ProtectedWorkspaceShell`) fetches the caller's unread count from
`GET /api/notifications/unread-count` and passes it to `experience`'s `AppSidebar`, which renders a
count badge on the `Notifications` entry — visible on every protected page. The count is read once
on load and re-read after a mark-read (a `okkhor:inbox-changed` window event); it is never polled,
adds no table or migration, and is best-effort chrome that degrades to "no badge"
([unread-badge-slice.md](unread-badge-slice.md) §3, §8).

The **journal-club-sessions slice** adds a new protected surface (`/sessions`, `/sessions/[id]`) and
an outbound path on top of the inbox: a host schedules a session on a published research item, a
member RSVPs going or not going, and a self-confirmation, a reschedule, or a cancellation is
persisted to the recipient's inbox and delivered through the same `platform` channels — again
best-effort, so a failed gateway never changes the RSVP or the host's action
([journal-club-sessions-slice.md](journal-club-sessions-slice.md) §7, §8).

The **media-ingestion slice** adds a second outbound dependency, and the platform's first
**object-storage** boundary: the `media` module's `ObjectStore` port is served by a memory driver
(dev/test) or a Cloudflare R2 (S3-compatible) driver selected by `MEDIA_OBJECT_DRIVER`
([data-models.md](data-models.md) §5.13, [media-ingestion-slice.md](media-ingestion-slice.md) §8).
It is the first driver that makes **outbound network calls** — a signed `HEAD` to verify an object and
a signed `DELETE` to remove one. Crucially, the file **bytes never pass through the application**: the
server hands the browser short-lived presigned URLs (hand-rolled SigV4, no `@aws-sdk/*`), and the
browser `PUT`s directly to R2. The workflow metadata (batches and assets) persists in the same
PostgreSQL/memory store as every other domain; only the object bytes live in R2. When the object
driver is unconfigured the upload surface reports it plainly rather than faking a store.

The **settings slice** adds a persisted, per-member preferences record — the platform's first
member-editable settings surface (distinct from the read-only `/admin/settings` configuration
report). The `settings` module stores one `member_preferences` row per member (theme, font size, and
notification and accessibility toggles) behind its own driver variable (`SETTINGS_STORAGE_DRIVER`);
the account display name and email the page edits alongside live in `identity`, so the module
persists preferences only, never contact points or credentials, and the `light`/`system` theme
choices are saved before a live light theme exists ([settings-slice.md](settings-slice.md) §8, §9).

The **feedback slice** adds a member feedback surface (`/feedback`), aligned to the Stitch "Share Your
Thoughts" screen. The `feedback` module stores one `feedback_submissions` row per submission (an
append-only table keyed by a surrogate id and recording the `authorId`) behind its own driver variable
(`FEEDBACK_STORAGE_DRIVER`); a submission carries only the member's message, the resolved category,
and an optional contact email, so it holds no credential and no attachment, and no surface reads it
back yet ([feedback-slice.md](feedback-slice.md) §8, §9).

The **curriculum slice** adds an administrator curriculum console (`/admin/curriculum`), aligned to the
Stitch "Curriculum Control" screen. The `curriculum` module stores one `curriculum_units` row per unit
(a surrogate id and the `createdBy`, with a `draft → published` curation lifecycle) behind its own
driver variable (`CURRICULUM_STORAGE_DRIVER`); a unit carries only its title, class level, subject, an
optional summary, and its status, so it holds no credential and no personal data. The Stitch enrolment
charts and subject heatmaps have no backing and are omitted, so the console reports only the two figures
the record produces — Published and Drafts ([curriculum-slice.md](curriculum-slice.md) §4, §8, §9).

The **payments slice** adds an administrator payments console (`/admin/payments`), aligned to the Stitch
"Payments & Revenue" screen. The `payments` module stores one `revenue_entries` row per entry (a
surrogate id and the `recordedBy`, with a `pending → settled` settlement lifecycle, and the amount as a
whole-taka `integer`) behind its own driver variable (`PAYMENTS_STORAGE_DRIVER`); an entry carries only
a label, a revenue stream, an amount, and its status, so it holds no credential and no personal data.
The Stitch revenue-over-time chart and payout schedule have no backing and are omitted, so the console
reports only the two totals the ledger produces — Settled and Pending
([payments-slice.md](payments-slice.md) §4, §8, §9).

The **video slice** adds an administrator video studio (`/admin/video`), aligned to the Stitch "AI Video
Studio - Okkhor Admin" screen. The `video` module stores one `video_productions` row per production (a
surrogate id and the `createdBy`, with a `queued → in_production → published` lifecycle, and the
narration language and distribution format as closed sets) behind its own driver variable
(`VIDEO_STORAGE_DRIVER`); a production carries only a title, a language, a format, and its status, so it
holds no credential, no personal data, and no media. The Stitch studio's generation controls and playback
surface have no encoder or provider behind them and are therefore omitted rather than faked; the surface
is stated to be a production **tracker** — it records and advances productions, it does not generate or
render them ([video-studio-slice.md](video-studio-slice.md) §4, §8, §9).

The **broadcast-center slice** adds an administrator Broadcast Center (`/admin/communications`),
aligned to the Stitch "Telecommunication - Okkhor Archive" screen. The `communications` module stores
one `announcements` row per announcement (a surrogate id and the `createdBy`, with a `draft → published`
lifecycle, and the target segment and the delivery channel as closed sets) behind its own driver
variable (`COMMUNICATIONS_STORAGE_DRIVER`); an announcement carries only a title, a plain-text message,
a segment, a channel, and its status, so it holds no credential and no personal data. Publishing is
real: the composition root joins identity's recipient readers and the `notifications` module to deliver
one `announcement` notification per recipient of the segment, reusing the same best-effort fan-out the
community producers use. The Stitch scheduling control, open/delivery analytics, and rich-text toolbar
have no backing and are omitted rather than faked, and only the two segments the platform can define —
every member, and scholars — are offered; the reach figures are live recipient counts
([broadcast-center-slice.md](broadcast-center-slice.md) §4, §8, §9).

The **security-settings slice** adds the member Security settings (`/settings/security`), aligned to
the Stitch "Security Settings" screen that the settings slice deliberately left as an honest omission.
It adds **no new module and no migration**: everything is backed by the existing `auth_sessions` table
and identity's existing session reads and writes. The page lists the caller's own active sessions
(created time, expiry, and a "This device" marker), lets them sign out any other session, and offers a
change-password form that — on success — revokes every session except the one the member is using.
Every operation is owner-scoped with no role check, and a foreign or unknown session id returns `404`,
so the endpoints cannot probe for other members' sessions. Two-factor authentication, per-device
labels, and a billing section have no backing and are omitted rather than faked
([security-settings-slice.md](security-settings-slice.md) §4, §8, §9).

The **learning-path slice** adds the learner-facing Learning Path (`/learning`) — the published-syllabus
read the curriculum slice deferred. It adds **no new module, no table, and no endpoint**: the page reads
the `curriculum` module's new ungated `listPublishedCurriculumUnits` use case at the composition root,
returning only `published` units, ordered by class level then title. The page groups them Class 6 → HSC
and narrows with a `?level=` filter (server-rendered links). It is public — a published unit is public
content, so the route sits outside every middleware matcher and no session is required — so no draft is
ever exposed. The Stitch screen's per-learner progress and completion rings have no backing record and
are omitted rather than faked ([learning-path-slice.md](learning-path-slice.md) §1, §4, §7).

The **community-ranking slice** gives the Stitch Community Hub's score column and sort tabs a real
backing. It widens the existing `community` module (no new module): one `community_thread_votes`
table holds one row per `(threadId, voterId)`, so a member's up (`+1`) or down (`-1`) vote is
**idempotent** — the client sends the intended final state and `0` clears it — and a thread's
**score is the derived sum** of its rows, shown on every card. `GET /api/community/threads` gains a
`?sort=` ordering: `newest` keeps the keyset cursor, while `top` (all-time) and `trending` (last 7
days) are bounded score leaderboards. Votes are **anonymous** — the score is public but who voted is
never rendered. The hub's "Recent Comments" rail reads the newest persisted replies (filtering hidden
replies and replies on hidden threads); the Stitch "Archive Pulse" statistics and the "Save" /
"Share Artifact" actions have no backing and are omitted rather than faked
([community-ranking-slice.md](community-ranking-slice.md) §4, §5, §13).

The **thread-saves slice** gives the Community Hub's per-card "Save" action a real backing, which the
ranking slice had left out. It widens the existing `community` module (no new module): one
`community_thread_saves` table holds one row per `(threadId, userId)`, so a member's bookmark is
**idempotent** — the client sends the intended final state (`true` saves, `false` removes) — and a
re-save keeps the original `savedAt`. `POST /api/community/threads/[id]/save` is the only new
endpoint; it is self-scoped (the member is the session user) and returns the caller's resulting
state. Each card's saved state is a **derived, viewer-scoped boolean** seeded in one query per page
(never a stored counter, `false` for signed-out readers), so it never widens `listThreads` and
`GET /api/community/threads` is unchanged. The hub also gains a server-rendered `?saved=1` filter —
the viewer's saved threads, visible-only and newest-saved-first — surfaced by a "Saved" nav entry;
the Stitch "Share Artifact" action still has no backing and is omitted rather than faked
([thread-saves-slice.md](thread-saves-slice.md) §4, §5, §13).

The **notification-preferences slice** gives the persisted `MemberPreferences` toggles real teeth
without a new module, table, or endpoint. A single composition-root helper
(`app/api/notification-preferences.ts`) reads a recipient's preferences through `settings`' public
`getPreferences` and returns the decision the producers act on: `systemPush: false` creates **no**
in-app row, and — because a notification is persisted *before* it is delivered — no external send
either; `emailDispatch: false` keeps the in-app row but drops the `email` contact point, so the SMS
channel still goes out. All five notification producers — community moderation, content review,
verification decisions, journal-club sessions, and the Broadcast Center fan-out — route through the
same gate, so the `settings`↔`notifications` join stays in `app/**` and neither module imports the
other. A preferences-read failure is logged and swallowed, failing **open** to normal delivery, so a
store blip can never silently drop a notification
([notification-preferences-slice.md](notification-preferences-slice.md) §3, §8, §13).

The **operational-calendar workstream (W2)** delivers `ADR-008`'s rollout Steps 3–6 as a genuine new
module (`operational-calendar`), API-only with no page or island. It stores one
`operational_calendar_events` row per known regional demand event — exactly the fourteen §3 fields,
from `windowStart`/`windowEnd` and an explicit IANA `timezone` through `confidence`, `expectedImpact`,
`criticalPaths`, and an `expiresAt` required for every ad-hoc (`recurrence: none`) entry — behind its
own driver variable (`OPERATIONAL_CALENDAR_STORAGE_DRIVER`). A pure readiness engine
(`calendar-readiness.ts`) applies the §4 trigger rule — `readinessStart = windowStart − leadTime`, with
the handbook's 24-hour floor and impact-scaled lead times (`high` = 72h) — to classify each event as
`scheduled`, `watching`, `open`, `in_window`, `closed`, or `expired`, and the readiness view surfaces
the fixed §5 checklist beside the open events. The only write beyond an event is a **recorded
preparation action**: `GET`/`POST /api/operational-calendar/actions` records a human-confirmed,
reversible action (`warm_cache`, `warm_manifest`, or `reduce_background_jobs`) in
`operational_calendar_actions`. The module never itself warms a cache, warms a manifest, or reduces a
job — that would be autonomous user-visible degradation, which `ADR-008` §6 forbids — so it records
the human decision and leaves execution to the operator
([operational-calendar.md](operational-calendar.md) §4, §6, §10).

The **weekly-roundups slice (W1.1)** gives the persisted `weeklyRoundups` toggle (default off) a
producer. It adds **no new module, table, migration, endpoint, or UI**: the `notifications` module
gains a `weekly_roundup` outcome plus a pure ISO-week composer (`composeWeeklyDigest` /
`createWeeklyDigestNotification`, keyed on `weekly_roundup:<weekKey>` by the existing
`(recipient_id, dedupe_key)` idempotency), and `settings` gains one read
(`listWeeklyRoundupRecipients`). A single composition-root hook,
`app/api/notifications/roundup-producers.ts` `deliverWeeklyRoundups(now?)`, joins the week's real
activity from content/community/sessions with the opted-in recipients from settings and writes one
in-app digest per member per ISO week, delivering an outbound email only when the member's
`emailDispatch` is on. Like every producer it is best-effort and per-recipient isolated, and it is
now **scheduled**: the `ADR-008` runner (`app/scheduler/recurring-job-runner.ts` — cadence only, with a
per-job interval guard, no overlap, and per-job failure isolation) is wired from
`app/scheduler/scheduled-jobs.ts` and started once per server boot by `instrumentation.ts`, calling
`deliverWeeklyRoundups` on a one-ISO-week interval. One digest per member per week stays structural in
the producer's dedupe key, not in the cadence.
Honest omission (`ADR-001`): the digest counts only activity it can actually read and never invents
a figure ([weekly-roundups-slice.md](weekly-roundups-slice.md) §4, §8, §14).

## 6. Request Lifecycle

1. **Edge middleware** (`middleware.ts`) runs for the protected matchers
   (`/search/:path*`, `/sessions/:path*`, `/studio/:path*`, `/admin/:path*`,
   `/library/:path*`, `/notifications/:path*`, `/profile/:path*`, `/settings/:path*`,
   `/feedback/:path*`). It verifies the access-token cookie at the edge and redirects to
   `/auth?next=…` when the token is missing or invalid. `/community`, `/categories`, and
   `/scholar-verify` are intentionally **view-open** — the edge rewrites them to their default
   locale and lets an anonymous visitor through — while their write actions stay gated at the API
   edge (`resolveCommunityActor`, `resolveVerificationActor` → 401).
2. **Route handler** (`app/api/**/route.ts`) or **server component** (`app/**/page.tsx`)
   runs on the Node.js runtime.
3. The handler/page calls into a **module's public surface** (for example
   `src/modules/identity/application/auth-service.ts`).
4. The module resolves its **infrastructure driver** (PostgreSQL or in-memory) lazily and
   returns plain domain data.
5. The route handler shapes the HTTP response; cookies are set via
   `src/modules/identity/api/auth-http.ts`.
6. The password-reset request additionally performs an **outbound delivery** step: the identity
   use case mints a 6-digit code and hands a `NotificationMessage` to the resolved `platform`
   notification channels (SMS always, email too when the account has one). The send is
   server-side only, so the neutral HTTP response is unchanged and the code never reaches the
   browser ([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §7, §9).
7. A moderation outcome, a new reply, a scholar verification decision, or a journal-club session
   event (an RSVP confirmation, or a reschedule/cancellation to the going registrants) additionally
   performs a **persist-then-deliver** step: the `notifications` slice writes a record to the
   recipient's inbox and hands a `NotificationMessage` to the same `platform` channels. The write
   happens first and the send is best-effort, so a failed gateway never changes the producer's
   response ([notifications-slice.md](notifications-slice.md) §7, §8;
   [reply-notifications-slice.md](reply-notifications-slice.md) §6, §7;
   [verification-notifications-slice.md](verification-notifications-slice.md) §7, §8;
   [journal-club-sessions-slice.md](journal-club-sessions-slice.md) §7, §8). Every such producer now
   gates delivery on the recipient's persisted `MemberPreferences` through the shared composition-root
   helper `app/api/notification-preferences.ts`: `systemPush: false` skips the write entirely, and
   `emailDispatch: false` keeps the row but drops the email contact point (see §5,
   [notification-preferences-slice.md](notification-preferences-slice.md) §7, §8).
8. A media upload splits into a **direct-to-storage** step: an admin registers a batch (metadata only)
   through the media API, then asks for a **presigned upload ticket** per file — the route handler
   mints a short-lived URL through the `ObjectStore` and returns it, and the browser `PUT`s the bytes
   straight to object storage, so the application never proxies them. The admin then confirms each
   upload, and the handler issues a signed `HEAD` to object storage to read the stored size before
   marking the asset `uploaded`; publishing or discarding the batch follows
   ([media-ingestion-slice.md](media-ingestion-slice.md) §6, §7).

Middleware is intentionally thin: it only gates routes. Authorization that depends on
business state is enforced inside the application layer (`ADR-001`: authorization rules must
be enforced at server boundaries inside the monolith). The administrator consoles follow the
same rule: the `/admin/community` layout resolves the viewer in the composition root
(`app/community-session.ts`) and renders the restricted screen unless `canModerate` passes,
and the moderation routes re-check the same admin-only gate server-side. The member report
path adds a member write surface on the thread page and an administrator triage queue at
`/admin/community/reports` behind the same gate; a filed report never changes a target's
visibility — only an explicit hide/restore action does
([member-reporting-slice.md](member-reporting-slice.md) §7).

## 7. Module Map

| Module | Location | Responsibility | Status |
| --- | --- | --- | --- |
| `identity` | `src/modules/identity/**` | Registration, login, sessions (owner listing + revocation), password change, password reset, route protection | Implemented |
| `platform` | `src/modules/platform/**` | Runtime status/highlights, the cross-cutting ephemeral store, and the notification channels (SMS/email/log) | Implemented |
| `experience` | `src/modules/experience/**` | Public site content, the in-repo locale catalog + `t()` helper, and presentational/UI building blocks | Implemented |
| `content` | `src/modules/content/**` | Research-item comprehension: published list/detail read path | Implemented (read path) |
| `library` | `src/modules/library/**` | Per-member saved research items ("My Library") | Implemented |
| `notifications` | `src/modules/notifications/**` | Per-member inbox: persistence + best-effort delivery of moderation/report/reply/verification-decision outcomes | Implemented |
| `sessions` | `src/modules/sessions/**` | Journal-club sessions on published research items: host scheduling, edit/cancel, and going/not-going RSVPs | Implemented |
| `media` | `src/modules/media/**` | Bulk upload & ingestion: media batches, object storage (R2/S3-compatible), presigned direct uploads, upload verification, and asset tagging | Implemented |
| `settings` | `src/modules/settings/**` | Per-member account preferences for the `/settings` surface: persisted theme, font size, and notification/accessibility toggles | Implemented |
| `feedback` | `src/modules/feedback/**` | Per-member feedback for the `/feedback` surface: an append-only, author-attributed submission (category, message, optional contact email) | Implemented |
| `curriculum` | `src/modules/curriculum/**` | Administrator curriculum control for the `/admin/curriculum` surface: a curatable class-level syllabus unit with a `draft → published` lifecycle, plus the public published-only learner read behind `/learning` | Implemented |
| `payments` | `src/modules/payments/**` | Administrator payments & revenue for the `/admin/payments` surface: a whole-taka revenue ledger with a `pending → settled` lifecycle | Implemented |
| `video` | `src/modules/video/**` | Administrator video studio for the `/admin/video` surface: a video production tracker with a `queued → in_production → published` lifecycle | Implemented |
| `communications` | `src/modules/communications/**` | Administrator Broadcast Center for the `/admin/communications` surface: an announcement composer with a `draft → published` lifecycle whose publish fans out one notification per segment recipient | Implemented |
| `operational-calendar` | `src/modules/operational-calendar/**` | `ADR-008` operational calendar for the `/api/operational-calendar/**` surface (API-only): durable regional demand events, a readiness view derived from the 24-hour trigger rule, and recorded reversible preparation actions | Implemented |

Planned domains (Search, Recommendations, Localization, Analytics, Rules
Engine, Operational Intelligence) do not exist yet and must not be simulated ahead of a
triggering workload. See `ADR_IMPLEMENTATION_GAP_AUDIT.md` for the current per-ADR status.

## 8. Documentation Map

- [module-boundaries.md](module-boundaries.md) — layering, dependency rules, module contracts
- [api-contracts.md](api-contracts.md) — the HTTP surface, payloads, error envelope, cookies
- [data-models.md](data-models.md) — domain types and the PostgreSQL/memory persistence model
- [server-vs-client-components.md](server-vs-client-components.md) — rendering boundary rules
- [authentication-backend-slice.md](authentication-backend-slice.md) — identity deep dive
- [content-comprehension-slice.md](content-comprehension-slice.md) — the content read-path slice
- [nbu-ux-and-phone-first-identity.md](nbu-ux-and-phone-first-identity.md) — NB-UX and identity UX
- `docs/adr/` — the decision records this overview summarizes

## 9. Current Constraints and Non-Goals

- **Not a microservices system.** No inter-service network calls, message brokers, or
  service mesh are part of the design at this stage.
- **Not offline-first yet.** `ADR-007` is deferred until a client context that requires it
  exists.
- **Not a multi-region deployment.** Regional delivery concerns are noted in the ADRs but
  not implemented.
- **No asset pipeline yet — but object storage now exists.** `ADR-003`'s object-storage boundary,
  presigned direct upload, and ingestion flow are implemented by the `media` slice
  ([media-ingestion-slice.md](media-ingestion-slice.md)); transcoding, a CDN/edge signing layer, and a
  shared media library remain deferred until their workloads appear.

## 10. Recommended Next Step

The next architectural work should follow the triggers recorded per ADR rather than
speculation. `ADR-008`'s rollout Steps 3–6 are now realised — the `operational-calendar` module
(workstream W2) closes its opened gate — and the weekly-roundups digest (workstream W1.1) is now
**scheduled**: the in-repo `ADR-008` runner (`app/scheduler/**`, started from `instrumentation.ts`)
calls the producer's hook on a weekly cadence, so W1.1 is `Implemented`.
`ADR-003`'s storage boundary is now realised (the `media` slice), so only
its transcoding/CDN layers wait on their workloads; keep `ADR-006` / `ADR-007` deferred until their
workloads appear.
