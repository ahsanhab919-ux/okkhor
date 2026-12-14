# Module Boundaries

- Status: `Active`
- Related ADR: `ADR-001` (Adopt Modular Monolith)
- Owner: `Engineering Lead`

## 1. Purpose

`ADR-001` chooses a modular monolith: one deployable, many internal modules with explicit
boundaries. That decision only holds if the boundaries are actually maintained. This
document defines the module layout, the allowed dependency direction, and the review checks
that keep the monolith modular instead of slowly decaying into a ball of mud.

Because the decision is enforced by discipline rather than by the network, this file is the
authority contributors and reviewers cite when a boundary is questioned.

## 2. The Rule

Code is organized **by domain module**, not by technical layer across the whole repository.

- Every domain lives under `src/modules/<module>/`.
- Each module owns its own layers; there is no shared `src/services`, `src/utils`, or
  global controller/model layer.
- Cross-module access happens through a module's **public surface** (its exported
  functions and types). Reaching into another module's internals is a boundary violation.

This is the difference between ADR-001's Option A and Option C: the structure is imposed
up front so that later extraction, if ever needed, is a refactor rather than a rescue.

## 3. Layers and Dependency Direction

Each module is layered internally. Dependencies point **inward and downward**:

```
        ui  ──┐
             ├──► application ──► domain
        api ─┘         │
                      ▼
              infrastructure ──► domain
```

Reading that as rules:

1. `domain` depends on **nothing** in the module except other `domain` files. It holds
   types, config constants, pure helpers, schemas, and errors. No I/O, no framework imports,
   no database clients.
2. `application` depends on `domain`. It orchestrates use cases and is the place business
   rules live. It may call `infrastructure` **only** through the interfaces declared in
   `domain`.
3. `infrastructure` depends on `domain` (to implement the interfaces) and on external
   libraries (database drivers, Redis, etc.). It never depends on `application`, `api`, or
   `ui`.
4. `api` and `ui` are the outer edges. They depend on `application` / `domain` and adapt
   them to HTTP or to React. They contain no business rules.
5. `client` (only where present) is browser-only code, marked `"use client"`. It depends on
   `domain` types only; it talks to the server through HTTP, never by importing server-only
   code.

## 4. Layer Responsibilities

| Layer | Contains | Must not contain |
| --- | --- | --- |
| `domain` | Types, config constants, pure validators/schemas, error classes, JWT/phone helpers | I/O, `process.env` reads that change behaviour per deployment except through documented config helpers, framework imports |
| `application` | Use cases (`registerUser`, `loginUser`, rate-limit enforcement), orchestration, repository selection | HTTP types (`NextRequest`), React, direct SQL |
| `infrastructure` | Driver implementations (PostgreSQL, memory, Redis), connection config | Business rules, HTTP shaping |
| `api` | Route-level HTTP adapters, request parsing helpers, cookie/error shaping | Domain logic, direct database calls |
| `ui` | React components and page shells | Direct data-layer access from the server, business rules |
| `client` | `"use client"` browser helpers (fetch wrappers, interactive widgets) | Server-only imports (`node:*`, repository modules) |

## 5. Module Inventory

### 5.1 `identity` — implemented, fully layered

```
src/modules/identity/
  domain/         auth-config.ts, auth-errors.ts, auth-jwt.ts,
                  auth-navigation.ts, auth-schemas.ts, auth-types.ts, phone-auth.ts,
                  auth-codes.ts         (6-digit reset-code generation + length constant)
  application/    auth-service.ts, auth-rate-limit.ts
  infrastructure/ auth-repository.ts  (driver selector)
                  auth-store.ts       (in-memory repository)
                  postgres-auth-repository.ts
  api/            auth-http.ts        (cookie + error helpers)
  client/         session-client.ts   ("use client" session fetch helpers)
  ui/             auth-page-shell.tsx, credential-auth-panel.tsx,
                  protected-workspace-shell.tsx,
                  profile-card.tsx      (server-safe member header)
                  profile-hero.tsx      (the one profile identity header, /account/profile + /u/[id])
                  member-avatar.ts      (the generated, deterministic avatar mark — shared with the chrome)
                  email-settings-form.tsx (owner-only account-email island on /profile)
                  security-workbench.tsx (the active-sessions + change-password island on /settings/security)
```

`identity` is the reference example for the layering. New modules should follow it.

### 5.2 `platform` — implemented, partially layered

```
src/modules/platform/
  domain/         runtime-status.ts
                  notification-types.ts    (NotificationDestination/Message/Channel port)
  infrastructure/ ephemeral-store.ts       (memory/Redis selector)
                  postgres-config.ts       (shared pool config)
                  notification-channel.ts  (channel driver selector + fan-out)
                  log-notification-channel.ts    (dev/test channel + recorded test double)
                  sms-notification-channel.ts    (HTTPS gateway channel)
                  email-notification-channel.ts  (HTTPS gateway channel; skips without an email)
```

`platform` holds cross-cutting concerns that are not owned by a single product domain. It
currently has no `application`, `api`, or `ui` layer; add those only when a use case needs
them.

The **password-reset-delivery slice** adds the notification port here (not a new module): a
channel is cross-cutting infrastructure, exactly like the ephemeral store, so it lives in
`platform` and `identity` consumes it ([password-reset-delivery-slice.md](password-reset-delivery-slice.md)
§8). The port types are identity-agnostic — they carry only contact points and text — so
`platform` still imports no domain module.

### 5.3 `experience` — implemented, not yet layered

```
src/modules/experience/
  site-content.ts   (static content model)
  localize.ts       (per-locale label builders over the catalog)
  ui.tsx            (shared presentational components)
  i18n/             (locale catalog: locale.ts, index.ts, messages/{en,bn}/*)
  ui/               (locale-switch.tsx — the one client island)
```

`experience` holds the public marketing/presentation content and shared UI building blocks.
It is currently flat. When it grows real behaviour (data fetching, personalization), it must
be split into the standard layers; until then a flat module is acceptable because it has no
application or infrastructure logic to separate.

The **bangla-localization slice** adds the locale catalog and the `t()` helper here, in `i18n/`, co-located with `site-content.ts` (`bangla-localization-slice.md` §8). The catalog is presentation data owned by `experience`; it adds **no new module and no new cross-module edge** — the active locale is read at the composition root (`app/i18n.ts`), and the module still imports `identity` **types only**. Widening `site-content.ts`'s label maps to per-locale maps keeps the render boundary where it was, and the catalog stays server-side.

### 5.4 `content` — implemented, fully layered

```
src/modules/content/
  domain/         content-types.ts, content-errors.ts, content-pagination.ts
  application/    content-service.ts      (list/get use cases, cursor codec)
  infrastructure/ content-repository.ts   (driver selector)
                  content-store.ts        (in-memory repository)
                  postgres-content-repository.ts
  api/            content-http.ts         (response + error shaping)
  ui/             content-views.tsx       (server-safe presentational components)
```

`content` owns the research-comprehension read path. It depends on `platform` for the shared
Postgres pool config and on nothing else at module level; it does not import `identity`. It
is the second fully-layered module after `identity` and should be read alongside it when
adding a new domain.

The **topic-browse slice** widens `content`'s read surface with two public reads — the
distinct-published-tag rollup and the published-by-tag list — both owned by the module and
exercised at the composition root (`app/topics`, `app/tags/[tag]`). No new module or edge is
added.

The **content-review slice** widens `content` in place with the editorial lifecycle — the
five-state `ResearchItemStatus`, the `content-state.ts` helpers (`canAuthorEdit`,
`canReviewStatus`), the `canReviewContent` administrator rule, the three review use cases
(`listItemsForReview`, `getItemForReview`, `reviewContentItem`), the `content-review.tsx` island,
and the `CONTENT_STATUS_LABELS` map — plus three review routes and two admin pages owned by the
composition root. It adds **no module and no edge**: the `content`↔`notifications` join is the
composition-root producer `app/api/content/notify-producers.ts`
([content-review-slice.md](content-review-slice.md)).

### 5.5 `verification` — implemented, fully layered

```
src/modules/verification/
  domain/         verification-types.ts, verification-errors.ts,
                  verification-schemas.ts, verification-authorization.ts,
                  verification-state.ts
  application/    verification-service.ts   (save/submit/decide use cases)
  infrastructure/ verification-repository.ts (driver selector)
                  verification-store.ts        (in-memory repository)
                  postgres-verification-repository.ts
  api/            verification-http.ts       (response + error shaping)
  ui/             verification-form.tsx       (applicant island)
                  verification-review.tsx     (admin decision island)
```

`verification` owns the scholar-verification application and its review state machine. Like
`content`, it depends on `platform` for the shared Postgres pool config and does not import
`identity`; the role *grant* on approval is performed by the composition root (`app/**`)
calling identity's `grantUserRole` public surface.

### 5.6 `community` — implemented, fully layered

```
src/modules/community/
  domain/         community-types.ts, community-errors.ts,
                  community-schemas.ts, community-pagination.ts,
                  community-authorization.ts  (canModerate — admin-only moderator gate)
  application/    community-service.ts      (list/create/read/reply + moderation + ranking use cases, cursor codec)
  infrastructure/ community-repository.ts   (driver selector)
                  community-store.ts         (in-memory repository)
                  postgres-community-repository.ts
  api/            community-http.ts         (response + error shaping)
  ui/             thread-form.tsx           (create island)
                  reply-form.tsx             (reply island)
                  thread-list.tsx            (shared server-safe discussion list)
                  moderation-controls.tsx    (admin hide/restore + lock/unlock island)
                  report-controls.tsx        (member report island)
                  report-triage-controls.tsx (admin resolve/dismiss island)
                  thread-vote-controls.tsx   (member up/down vote island)
```

`community` owns member-authored discussion: threads, their flat, chronological replies, and an
anonymous per-thread vote whose sum is the thread's score. It
depends on `platform` for the shared Postgres pool config and imports identity **types only**
(`UserRole`); the acting member is resolved in the composition root (`app/**`) and passed in as
`{ id, roles }`. It does not import `content` or `verification`.

The **community-moderation slice** extends the same module with no new module, entity, or
infrastructure: `community-authorization.ts` mirrors verification's `verification-authorization.ts`
(the admin-only `canModerate`, the precedent for `canReview`), the moderation state lives on the
existing `CommunityThread`/`CommunityReply` types, and `moderation-controls.tsx` is a second `ui`
island alongside the create/reply forms. The moderator surfaces are composed in `app/admin/community/**`
and the actor is resolved by `app/community-session.ts` — the same composition-root pattern as the
rest of `community`.

The **topic-browse slice** likewise stays internal to `community`: it adds two visible-only
repository reads (the distinct-category rollup and the threads-by-category list) and no new
module, entity, or edge. The category pages are composed in `app/categories/**` and reuse the
existing `ThreadList` presentational component.

The **member-reporting slice** also stays internal to `community` and adds **no new module and
no cross-module edge**: the report entity lives in the existing `community-types.ts`, the two
error codes in `community-errors.ts`, the `createReportSchema`/`resolveReportSchema` in
`community-schemas.ts`, the use cases in `community-service.ts`, the repository methods in
`community-store.ts`/`postgres-community-repository.ts`, and two new `ui` islands
(`report-controls.tsx` for the member, `report-triage-controls.tsx` for the admin). The member
write path is composed at `app/community/[id]/page.tsx`, the admin queue at
`app/admin/community/reports/page.tsx`, and the actor is still resolved by
`app/community-session.ts`; reports reuse the moderation slice's hide/restore use cases for the
inline action rather than introducing a new visibility mechanism.

The **community-ranking slice** likewise stays internal to `community` and adds **no new module and
no cross-module edge**: the vote/sort vocabulary lives in the existing `community-types.ts`, the
trending window and score comparator in `community-pagination.ts`, the vote schema in
`community-schemas.ts`, the use cases in `community-service.ts`, the repository methods in
`community-store.ts`/`postgres-community-repository.ts`, and one `ui` island
(`thread-vote-controls.tsx`). The vote write is composed in
`app/api/community/threads/[id]/vote/route.ts`, the sort tabs and the "Recent Comments" rail in
`app/community/page.tsx`, and the actor is still resolved by `app/community-session.ts`; the
identity join (author names) stays at the composition root.

The **thread-saves slice** likewise stays internal to `community` and adds **no new module and no
cross-module edge**: the bookmark vocabulary lives in the existing `community-types.ts`, the save
schema in `community-schemas.ts`, the use cases in `community-service.ts`, the repository methods in
`community-store.ts`/`postgres-community-repository.ts`, and one `ui` island
(`thread-save-controls.tsx`). The save write is composed in
`app/api/community/threads/[id]/save/route.ts`, the per-card save state, the `?saved=1` filter, and
the "Saved" nav entry in `app/community/page.tsx`, and the actor is still resolved by
`app/community-session.ts`; the viewer-scoped `savedByViewer` flag is seeded through the module's
own read and never widens `listThreads`, so `GET /api/community/threads` is unchanged.

### 5.7 `search` — implemented, fully layered

```
src/modules/search/
  domain/         search-types.ts, search-errors.ts,
                  search-schemas.ts         (query schema + tokenizer)
  application/    search-service.ts         (scoring, merge, sort, pagination)
  infrastructure/ search-repository.ts      (driver selector)
                  search-store.ts            (in-memory repository)
                  postgres-search-repository.ts
  api/            search-http.ts            (response + error shaping)
  ui/             search-form.tsx           (query island)
                  search-results.tsx         (results view)
```

`search` owns the discovery read model: it projects published research and community threads
into a flat `SearchDocument` list, scores them per query token, and returns ranked hits. It
depends on `platform` for the shared Postgres pool config and imports content/community
**types only** (`ResearchItem`, `CommunityThread`). The in-memory repository composes their
memory repositories (`getMemoryContentRepository`, `getMemoryCommunityRepository`) to build
the read model; the PostgreSQL repository queries `content_items` and `community_threads`
directly. It is strictly read-only and owns no writes.

### 5.8 `summarization` — implemented, fully layered

```
src/modules/summarization/
  domain/         summarization-types.ts    (SummarizeInput, SummaryResult, SummaryProvider)
                  summarization-errors.ts   (AI_* codes)
                  summarization-schemas.ts  (input + provider-output schemas)
  application/    summarization-service.ts  (validate -> provider -> validate output)
  infrastructure/ summary-provider.ts       (AI_SUMMARY_DRIVER selector)
                  fake-summary-provider.ts
                  gemini-summary-provider.ts
  api/            summarization-http.ts     (response + error shaping)
```

`summarization` is a leaf module: it produces an English + Bangla summary from a plain
`{ title, abstract, sourceLanguage }` input via its configured provider. It imports **no other
module** — not `content` (it is handed plain data) — and reads the provider credential only in
`infrastructure`. The `content` module does not import `summarization` either; the two are joined
only in the composition root (`app/api/content/items/**`), where a small helper
(`summarize-on-submit.ts`) owns the generate → inject → write ordering. See
[ai-summarization-slice.md](ai-summarization-slice.md) and
[content-review-slice.md](content-review-slice.md).

### 5.9 `library` — implemented, fully layered

```
src/modules/library/
  domain/         library-types.ts, library-errors.ts,
                  library-schemas.ts          (save schema)
  application/    library-service.ts          (save/list/remove/isSaved use cases)
  infrastructure/ library-repository.ts       (driver selector)
                  library-store.ts             (in-memory repository)
                  postgres-library-repository.ts
  api/            library-http.ts             (response + error shaping)
  ui/             save-item-button.tsx         (Save/Saved toggle + Remove island)
                  library-list.tsx             (server presentational list)
```

`library` owns per-member saved research items ("My Library"): it writes only to its one
`saved_items` table and stores no item content. It depends on `platform` for the shared Postgres
pool config and imports identity **types only** (`UserRole`) and content **types only**
(`ResearchItem`) where it must name them; the acting member, the saved-list hydration, and the
published-target check are all composition-root concerns resolved in `app/**` (via content's
`getPublishedItemsByIds` public surface). It does not import `content`, `search`, or
`verification` behaviour.

### 5.10 `notifications` — implemented, fully layered

```
src/modules/notifications/
  domain/         notification-types.ts, notification-errors.ts,
                  notification-weeks.ts         (isoWeekKey — pure ISO-8601 week identity)
                  notification-schemas.ts       (limit parsing)
  application/    notification-service.ts       (create + delivery, list/mark use cases,
                                                  composeWeeklyDigest, createWeeklyDigestNotification)
  infrastructure/ notification-repository.ts    (driver selector)
                  notification-store.ts          (in-memory repository)
                  postgres-notification-repository.ts
  api/            notification-http.ts          (response + error shaping)
  ui/             notification-list.tsx          (server presentational list)
                  notification-actions.tsx       (mark-read / mark-all-read island)
```

`notifications` owns the member inbox: it writes only to its one `notifications` table and stores
no contact points and no copies of moderated content. It depends on `platform` for the shared
Postgres pool config and the notification port (`notification-service.ts` imports
`getNotificationChannels`), and it imports **no other domain module**. The producers are joined to
it at the composition root: `app/api/community/notify-producers.ts` and
`app/api/verification/notify-producers.ts` resolve the recipient's contact points through identity's
`getNotificationDestinationById` and call `createNotification` after a write commits — a moderation
outcome, a new reply (deriving its recipients from the thread through community's public `getThread`),
or a scholar verification decision (notifying the applicant) — so neither `community`, `verification`,
nor `notifications` imports another of them.

The **weekly-roundups producer (W1.1)** widens this module's application surface without changing its
edges. The service adds a pure composer (`composeWeeklyDigest`) and a thin writer
(`createWeeklyDigestNotification`, `dedupeKey: weekly_roundup:<weekKey>`), and the domain adds the
pure `isoWeekKey(instant)` helper — all consuming activity as plain `WeeklyDigestActivity` data, so
the module still imports no domain module but `platform`. `app/api/notifications/roundup-producers.ts`
is the composition root that supplies that activity: it reads the week's published items (`content`),
threads and replies (`community`), and sessions (`sessions`), lists the opted-in recipients
(`settings` `listWeeklyRoundupRecipients`), resolves each recipient's contact point through
identity's `getNotificationDestinationById` when their `emailDispatch` is on, and calls the module's
public writer once per recipient — exporting one documented, idempotent hook (`deliverWeeklyRoundups`)
that the `ADR-008` scheduler calls (`app/scheduler/scheduled-jobs.ts`, started from
`instrumentation.ts`). It adds no new module, no new table, no new endpoint, and
no new module edge; like the other producers it is best-effort and per-recipient isolated
([weekly-roundups-slice.md](weekly-roundups-slice.md) §4, §6, §9).

### 5.11 `sessions` — implemented, fully layered

```
src/modules/sessions/
  domain/         session-types.ts, session-errors.ts,
                  session-authorization.ts          (host-role gate)
                  session-schemas.ts                (payload validation, limit clamp)
  application/    session-service.ts               (schedule/list/detail/edit/cancel/RSVP use cases)
  infrastructure/ session-repository.ts             (driver selector)
                  session-store.ts                  (in-memory repository)
                  postgres-session-repository.ts
  api/            session-http.ts                   (response + error shaping)
  ui/             session-list.tsx                   (server presentational list)
                  session-actions.tsx                (going/not-going RSVP island)
```

`sessions` owns journal-club sessions and their RSVPs: it writes only to its two tables
(`journal_club_sessions`, `session_rsvps`) and stores a bare `researchItemId`/`hostId`/`memberId`, so
it holds no copy of a research item and no member's name. It depends on `platform` for the shared
Postgres pool config (`postgres-session-repository.ts` imports `getPostgresPoolConfig`) and imports
**no other domain module**. The published-item check is a composition-root concern: `app/api/sessions/route.ts`
resolves the item through content's `getPublishedItemsByIds` before scheduling, and the pages resolve
the item's title and the host's display name in `app/**`. The session→notification producers are
joined at the composition root too: `app/api/sessions/session-notify.ts` resolves the going
registrants through the module's public `listGoingRsvpsBySessionId`, resolves each recipient's
contact points through identity's `getNotificationDestinationById`, and calls `createNotification`
after the write commits — so neither `sessions` nor `notifications` imports the other
([journal-club-sessions-slice.md](journal-club-sessions-slice.md) §7, §8).

### 5.12 `media` — implemented, fully layered

```
src/modules/media/
  domain/         media-types.ts, media-errors.ts, media-schemas.ts,
                  media-config.ts, media-state.ts,
                  media-authorization.ts       (canManageMedia — admin-only ingestion gate)
  application/    media-service.ts             (create/reissue/complete/map/list/detail/publish/discard)
  infrastructure/ media-repository.ts          (metadata-repository driver selector)
                  media-store.ts               (in-memory metadata repository)
                  postgres-media-repository.ts
                  object-store.ts              (object-store driver selector)
                  memory-object-store.ts       (in-memory object store + simulateUpload)
                  r2-object-store.ts           (R2 driver: presign + verify + remove)
                  sigv4.ts                     (hand-rolled SigV4 query-string presigner)
  api/            media-http.ts                (response + error shaping)
  ui/             media-status-labels.ts       (batch/asset/kind label maps)
                  bulk-upload-workbench.tsx    (the direct-upload island)
```

`media` owns bulk upload and ingestion: it stores a batch and its assets' **metadata** (including the
object key) and never the bytes — the bytes live in object storage (`ADR-003`). It is the platform's
first module with an **outbound-network `infrastructure` driver**: the `ObjectStore` port is declared
in `domain` and implemented by both the in-memory driver and the R2 driver, which signs URLs through
R2's `S3-compatible` API using the platform's own SigV4 presigner (no `@aws-sdk/*` dependency). It
depends on `platform` for the shared Postgres pool config (the same leaf edge the other storage
modules use) and imports identity **types only** (`UserRole`); the acting administrator is resolved in
the composition root (`app/api/media/media-actor.ts`, `app/community-session.ts`) and the admin pages
are composed in `app/admin/upload/**`, so the module imports no other domain module
([media-ingestion-slice.md](media-ingestion-slice.md) §7, §8).

### 5.13 `settings` — implemented, fully layered

```
src/modules/settings/
  domain/         settings-types.ts, settings-errors.ts,
                  settings-config.ts          (default constants + driver selector + createDefaultPreferences)
                  settings-schemas.ts          (partial preferences-update schema)
  application/    settings-service.ts          (get/update preferences use cases)
  infrastructure/ settings-repository.ts       (driver selector)
                  settings-store.ts             (in-memory repository)
                  postgres-settings-repository.ts
  api/            settings-http.ts             (response + error shaping)
  ui/             settings-workbench.tsx        (the account/appearance/notifications/accessibility island)
                  settings-nav.tsx             (the shared Account | Security sub-nav)
```

`settings` owns a member's persisted account preferences (`MemberPreferences`): one row per member in
its single `member_preferences` table, keyed by `user_id` (no surrogate id), holding only the
member's own display choices — no password, token, contact point, or avatar. It depends on `platform`
for the shared Postgres pool config (`postgres-settings-repository.ts` imports `getPostgresPoolConfig`)
— the same leaf edge the other storage modules use — and imports identity **types only** (`UserRole`).
The acting member is resolved in the composition root (`app/api/settings/settings-actor.ts`,
`app/settings-session.ts`) and the `/settings` page is composed in `app/**`. The **account edit**
(display name + email) is not this module's: it is a widening of identity's existing
`PATCH /api/auth/profile` route through a new `updateProfile` use case, so the two surfaces join in
`app/**` and `settings` imports no other domain module ([settings-slice.md](settings-slice.md) §7, §8).

The **preferences-rendering pass** adds one **presentation** import: `settings/ui/settings-workbench.tsx`
imports `experience/ui/consumer/{theme,viewer-preferences}.ts` so the island and the consumer shell
apply a `theme`/`fontScale`/`screenReaderOptimized` choice through one shared vocabulary. The edge is
one-way (`settings → experience`), sits on the same axis the app already uses (`experience → identity`/
`platform`), adds no behaviour dependency and no cycle, and is recorded in
[settings-slice.md](settings-slice.md) §4/§8.

The **weekly-roundups producer (W1.1)** adds one public read to this module —
`listWeeklyRoundupRecipients()`, returning the members whose stored `weeklyRoundups` is `true` with
their `emailDispatch`. It reads only the module's own `member_preferences` table, adds no column and
no migration, and is consumed at the composition root by `app/api/notifications/roundup-producers.ts`
so `settings` still imports no other domain module
([weekly-roundups-slice.md](weekly-roundups-slice.md) §4, §6, §9.2).

### 5.14 `feedback` — implemented, fully layered

```
src/modules/feedback/
  domain/         feedback-types.ts, feedback-errors.ts,
                  feedback-config.ts           (default category + driver selector)
                  feedback-schemas.ts           (create-submission schema)
  application/    feedback-service.ts          (parse + submit use case)
  infrastructure/ feedback-repository.ts       (driver selector)
                  feedback-store.ts             (in-memory repository)
                  postgres-feedback-repository.ts
  api/            feedback-http.ts             (response + error shaping)
  ui/             feedback-form.tsx            (the category/message/email island)
```

`feedback` owns a member's submitted feedback (`FeedbackSubmission`): an **append-only** row per
submission in its single `feedback_submissions` table, keyed by a surrogate `id` and recording the
`authorId`, so every submission is attributable to its author but a member may send many. It holds
only the member's message, the resolved category, and an optional contact email — no credential and no
attachment. It depends on `platform` for the shared Postgres pool config
(`postgres-feedback-repository.ts` imports `getPostgresPoolConfig`) — the same leaf edge the other
storage modules use — and imports identity **types only** (`UserRole`). The acting member is resolved
in the composition root (`app/api/feedback/feedback-actor.ts`, `app/feedback-session.ts`) and the
`/feedback` page is composed in `app/**`, so `feedback` imports no other domain module
([feedback-slice.md](feedback-slice.md) §7, §8).

### 5.15 `curriculum` — implemented, fully layered

```
src/modules/curriculum/
  domain/         curriculum-types.ts, curriculum-errors.ts,
                  curriculum-config.ts         (default status + driver selector)
                  curriculum-authorization.ts  (canCurate — the admin gate)
                  curriculum-schemas.ts        (create/update schemas)
                  curriculum-labels.ts         (class-level display labels, shared with /learning)
  application/    curriculum-service.ts       (list + parse + create + setStatus + published learner read)
  infrastructure/ curriculum-repository.ts    (driver selector)
                  curriculum-store.ts          (in-memory repository)
                  postgres-curriculum-repository.ts
  api/            curriculum-http.ts          (response + error shaping)
  ui/             curriculum-console.tsx      (the create-form + roster island)
```

`curriculum` owns the administrator-curated class-level syllabus (`CurriculumUnit`): one row per unit in
its single `curriculum_units` table, keyed by a surrogate `id` and recording the `createdBy`, with a
two-state `draft → published` curation lifecycle. It holds only the unit's title, class level, subject,
an optional summary, and its status — no credential, no personal data, and no attachment. It depends on
`platform` for the shared Postgres pool config (`postgres-curriculum-repository.ts` imports
`getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
**types only** (`UserRole`). The acting administrator is resolved in the composition root
(`app/api/curriculum/curriculum-actor.ts`, `app/curriculum-session.ts`) and the `/admin/curriculum` page
is composed in `app/**`, so `curriculum` imports no other domain module
([curriculum-slice.md](curriculum-slice.md) §7, §8). The **learning-path slice** adds the module's one
public read (`listPublishedCurriculumUnits`, ungated and published-only); the learner-facing `/learning`
page is composed at the root too, so the module's dependency direction is unchanged
([learning-path-slice.md](learning-path-slice.md) §7, §8).

### 5.16 `payments` — implemented, fully layered

```
src/modules/payments/
  domain/         payment-types.ts, payment-errors.ts,
                  payment-config.ts            (default status + driver selector)
                  payment-authorization.ts     (canManagePayments — the admin gate)
                  payment-schemas.ts           (record/settle schemas)
  application/    payment-service.ts           (list + parse + record + setStatus use cases)
  infrastructure/ payment-repository.ts        (driver selector)
                  payment-store.ts             (in-memory repository)
                  postgres-payment-repository.ts
  api/            payment-http.ts              (response + error shaping)
  ui/             payment-format.ts            (taka + stream-label formatting)
                  payments-console.tsx         (the record-form + ledger island)
```

`payments` owns the administrator-booked revenue ledger (`RevenueEntry`): one row per entry in its
single `revenue_entries` table, keyed by a surrogate `id` and recording the `recordedBy`, with a
two-state `pending → settled` settlement lifecycle. It holds only the entry's label, revenue stream, a
whole-taka amount, and its status — no credential, no personal data, and no attachment. It depends on
`platform` for the shared Postgres pool config (`postgres-payment-repository.ts` imports
`getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
**types only** (`UserRole`). The acting administrator is resolved in the composition root
(`app/api/payments/payment-actor.ts`, and the page reuses `app/community-session.ts`) and the
`/admin/payments` page is composed in `app/**`, so `payments` imports no other domain module
([payments-slice.md](payments-slice.md) §7, §8).

### 5.17 `video` — implemented, fully layered

```
src/modules/video/
  domain/         video-types.ts               (VideoProduction + repository contract)
                  video-errors.ts
                  video-config.ts              (default status + driver selector)
                  video-authorization.ts       (canManageVideo — the admin gate)
                  video-schemas.ts             (create/advance schemas)
  application/    video-service.ts             (list + parse + create + setStatus use cases)
  infrastructure/ video-repository.ts          (driver selector)
                  video-store.ts               (in-memory repository)
                  postgres-video-repository.ts
  api/            video-http.ts                (response + error shaping)
  ui/             video-format.ts              (status/language/format labels)
                  video-studio-console.tsx     (the compose-form + productions island)
```

`video` owns the administrator video production tracker (`VideoProduction`): one row per production in
its single `video_productions` table, keyed by a surrogate `id` and recording the `createdBy`, with a
three-state `queued → in_production → published` lifecycle. It holds only the production's title, a
closed-set narration language, a closed-set distribution format, and its status — no credential, no
personal data, and no media. It depends on `platform` for the shared Postgres pool config
(`postgres-video-repository.ts` imports `getPostgresPoolConfig`) — the same leaf edge the other storage
modules use — and imports identity **types only** (`UserRole`). The acting administrator is resolved in
the composition root (`app/api/video/video-actor.ts`, and the page reuses `app/community-session.ts`)
and the `/admin/video` page is composed in `app/**`, so `video` imports no other domain module
([video-studio-slice.md](video-studio-slice.md) §7, §8).

### 5.18 `communications` — implemented, fully layered

```
src/modules/communications/
  domain/         announcement-types.ts             (Announcement + repository contract)
                  announcement-errors.ts
                  announcement-config.ts            (default status + driver selector)
                  announcement-authorization.ts     (canManageCommunications — the admin gate)
                  announcement-schemas.ts           (create/advance schemas)
  application/    announcement-service.ts           (list + parse + create + setStatus use cases)
  infrastructure/ announcement-repository.ts        (driver selector)
                  announcement-store.ts             (in-memory repository)
                  postgres-announcement-repository.ts
  api/            announcement-http.ts              (response + error shaping)
  ui/             announcement-format.ts            (segment/channel/status labels)
                  broadcast-center-console.tsx      (the composer + history island)
```

`communications` owns the administrator Broadcast Center (`Announcement`): one row per announcement in
its single `announcements` table, keyed by a surrogate `id` and recording the `createdBy`, with a
two-state `draft → published` lifecycle. It holds only a title, a plain-text message, a closed-set
target segment, a closed-set delivery channel, and its status — no credential, no personal data, and no
media. It depends on `platform` for the shared Postgres pool config
(`postgres-announcement-repository.ts` imports `getPostgresPoolConfig`) — the same leaf edge the other
storage modules use — and imports identity **types only** (`UserRole`). The acting administrator is
resolved in the composition root (`app/api/communications/communications-actor.ts`, and the page reuses
`app/community-session.ts`); the fan-out a publish triggers joins identity's recipient readers and the
`notifications` module in the composition root (`app/api/communications/broadcast-producers.ts`),
mirroring `app/api/community/notify-producers.ts`, so `communications` imports no other domain module
([broadcast-center-slice.md](broadcast-center-slice.md) §7, §8).

### 5.19 `operational-calendar` — implemented, fully layered (API-only)

```
src/modules/operational-calendar/
  domain/         calendar-types.ts             (CalendarEvent + readiness/action types + repository contract)
                  calendar-config.ts            (timezone/lead-time constants + driver selector)
                  calendar-checklist.ts         (the fixed readiness checklist + action definitions)
                  calendar-readiness.ts         (the pure readiness engine — the trigger rule, §4)
                  calendar-errors.ts
                  calendar-authorization.ts     (canManageCalendar — the admin gate)
                  calendar-schemas.ts           (create-event / record-action schemas)
  application/    calendar-service.ts           (list + parse + create + readiness + record use cases)
  infrastructure/ calendar-repository.ts        (driver selector)
                  calendar-store.ts             (in-memory repository)
                  postgres-calendar-repository.ts
  api/            calendar-http.ts              (response + error shaping)
```

`operational-calendar` owns the `ADR-008` operational calendar: one row per event in its
`operational_calendar_events` table (the fourteen §3 fields) plus a recorded-action row per
human-confirmed, reversible preparation action in `operational_calendar_actions`, and a pure
readiness view derived from the §4 trigger rule (`readinessStart = windowStart - leadTime(...)`,
floor 24 hours). It is deliberately **API-only** — no `ui` island and no page — because it exposes
internal operational data rather than a member-facing surface
([operational-calendar.md](operational-calendar.md) §6). It depends on `platform` for the shared
Postgres pool config (`postgres-calendar-repository.ts` imports `getPostgresPoolConfig`) — the same
leaf edge the other storage modules use — and imports identity **types only** (`UserRole`). It adds
no edge to any other domain module: the `/api/operational-calendar/**` routes are composed in
`app/**` and the actor is resolved in `app/api/operational-calendar/calendar-actor.ts`, so
`operational-calendar` imports no other module. A recorded action is a **record of a
human-confirmed decision**, never an automation — the module does not warm a cache, warm a
manifest, or reduce jobs itself ([operational-calendar.md](operational-calendar.md) §6, §10).

## 6. Cross-Module Rules

Current dependency edges (verified in code):

- `app/**` (routes, pages) depends on `identity`, `platform`, `experience`, `content`,
  `verification`, `community`, `search`, `summarization`, `library`, `notifications`,
  `sessions`, `media`, `settings`, `feedback`, `curriculum`, `payments`, `video`,
  `communications`, and `operational-calendar`.
- `identity` depends on `platform` for the ephemeral store (`auth-rate-limit.ts` imports
  `getEphemeralStore`) and for the notification port (the password-reset use case imports
  `getNotificationChannels`). Both are the same existing `identity → platform` edge; the slice
  adds no new module edge.
- `content` depends on `platform` for the shared Postgres pool config
  (`postgres-content-repository.ts` imports `getPostgresPoolConfig`).
- `verification` depends on `platform` for the shared Postgres pool config
  (`postgres-verification-repository.ts` imports `getPostgresPoolConfig`).
- `community` depends on `platform` for the shared Postgres pool config
  (`postgres-community-repository.ts` imports `getPostgresPoolConfig`).
- `experience` imports `identity` **types only** (`UserProfile`) for presentational props.
- `community` imports `identity` **types only** (`UserRole`) for its actor type.
- `search` depends on `platform` for the shared Postgres pool config
  (`postgres-search-repository.ts` imports `getPostgresPoolConfig`).
- `search` imports `content` and `community` **types only** (`ResearchItem`, `CommunityThread`)
  for the read model, and its in-memory repository composes their memory repositories
  (`getMemoryContentRepository`, `getMemoryCommunityRepository`) to build the read model. This
  read-only composition edge is accepted in [discovery-slice.md](discovery-slice.md) because
  `search` never writes and never exposes member-only data beyond its gated surface.
- `library` depends on `platform` for the shared Postgres pool config
  (`postgres-library-repository.ts` imports `getPostgresPoolConfig`).
- `library` imports identity **types only** (`UserRole`) and content **types only**
  (`ResearchItem`) where it must name them. The acting member is resolved in the composition
  root (`app/api/library/library-actor.ts`), and the saved-list hydration and published-target
  check go through content's `getPublishedItemsByIds` public surface in `app/**`; the module
  itself never reads `content_items`.
- The **member-profile slice** adds no new module and no new cross-module edge. It widens
  existing public surfaces — identity `getPublicProfile`, content
  `listPublishedItemsByAuthor`, community `listThreadsByAuthor`, and library
  `countSavedItems` — all resolved by the composition root (`app/profile/**`, `app/u/**`) and
  joined there. The identity join (display name, roles, member-since) happens in `app/**`, so
  no module ever resolves a member's name, and the profile pages read the same
  modules-import-types-only rule as the rest of the app.
- The **community-moderation slice** adds no new module and no new cross-module edge. It is
  entirely internal to `community` (a new domain authorization helper, new use cases, new
  repository methods, and one `ui` island); the moderator routes and pages are composed in
  `app/admin/community/**`, and the acting administrator is resolved by the shared
  `app/community-session.ts` composition-root helper.
- The **topic-browse slice** adds no new module and no new cross-module edge. The browse reads
  live in the modules that already own the data — content `listDistinctPublishedTags` /
  `listPublishedItemsByTag`, community `listDistinctCategories` / `listThreadsByCategory` — and
  the composition root (`app/topics/**`, `app/tags/**`, `app/categories/**`) joins them. The
  community reads stay visible-only at the repository, so the browse surfaces never widen what
  a member can see beyond the existing discussion list.
- The **password-reset-delivery slice** adds no new module and no new cross-module edge. It
  adds the notification port + channels to `platform` (the established leaf dependency) and
  consumes them from `identity`'s existing `platform` edge; the identity-side additions (the
  `email` field on `UserProfile`, the 6-digit code generator, the `setEmail` use case, the
  confirm rate-limit scope, and the `email-settings-form.tsx` island) all stay internal to
  `identity`. The one new endpoint (`PATCH /api/auth/profile`) is composed in
  `app/api/auth/profile/route.ts`, the sole composition root for the email edit.
- `notifications` depends on `platform` for the shared Postgres pool config
  (`postgres-notification-repository.ts` imports `getPostgresPoolConfig`) and for the
  notification port (`notification-service.ts` imports `getNotificationChannels` — the same
  `platform` edge password reset uses). It imports **no other domain module**.
- The **notifications slice** adds one new module (`notifications`, §5.10) and no edge between
  `community` and `notifications`. The producers are joined at the composition root:
  `app/api/community/notify-producers.ts` (renamed from `notify-moderation.ts` by the
  [reply-notifications slice](reply-notifications-slice.md), which added a reply producer) turns a
  community outcome — a thread hide, a reply hide, a report resolve/dismiss, or a new reply — into a
  `createNotification` call, resolving the recipient's contact points through identity's
  `getNotificationDestinationById` — a new identity public function that stays within identity's
  existing `platform` edge. The three producer routes (`app/api/community/moderation/**`) and the
  reply route (`app/api/community/threads/[id]/replies/route.ts`) invoke the helper after their
  already-authorized use case commits; the inbox routes (`app/api/notifications/**`) and the
  `/notifications` page are composed in `app/**`, so no module reaches into another.
- The **verification-notifications slice** adds no module and no edge. Its producer is a second
  composition-root helper, `app/api/verification/notify-producers.ts` (mirroring the community one),
  which turns a scholar decision into a `createNotification` call for the applicant, resolving their
  contact points through identity's `getNotificationDestinationById`. The decision route
  (`app/api/verification/applications/[id]/route.ts`) invokes it after `decideApplication` (and the
  approval grant) commits, so neither `verification` nor `notifications` imports the other.
- The **unread-badge slice** adds no module and no edge. It adds one read-only repository method
  (`NotificationRepository.countUnread`) and one use case (`countUnreadNotifications`) inside
  `notifications`, exposed through one route (`app/api/notifications/unread-count/route.ts`). The
  badge is chrome, so the fetch lives in `identity`'s `ProtectedWorkspaceShell` — which already
  imports `experience`'s `AppSidebar` and calls the app's own session API — and the number is passed
  to `experience`'s `AppSidebar` as a plain `unreadCount` prop, so `experience` stays presentational
  and imports nothing new. The inbox's mark-read islands (`notifications` `ui`) and the shared shell
  are decoupled by a `okkhor:inbox-changed` window event rather than an import in either direction.
  No module imports another module's UI ([unread-badge-slice.md](unread-badge-slice.md) §8).
- The **admin member roster slice** adds no module and no edge. It adds one read-only repository
  method (`AuthRepository.listUsers`) and one use case (`listMembers`) inside `identity`, plus the
  `MemberRosterEntry` projection type — which carries no phone number, email, or password field — and
  composes them in one route (`app/admin/users/page.tsx`). `listMembers` re-checks the `admin` role
  itself, exactly like `grantUserRole`, so the roster never depends on the caller's gate. The page is
  reached from the `/admin` console hub, which is how the admin family is discovered.
- The **system configuration slice** adds no module, no edge, and no persistence. The platform has no
  settings store and no settings table, so the route (`app/admin/settings/page.tsx`) only composes
  reads that already exist — `platform`'s `getRuntimeStatus`/`getPlatformHighlights`, `identity`'s
  `AUTH_RATE_LIMITS`, and the token/reset-code lifetimes from `auth-config` — and renders them
  read-only, inventing no control the platform cannot honour (`ADR-001`). Like the other console
  surfaces it is reached from the `/admin` hub.
- The **AI summarization slice** adds no module, no edge, and no persistence. It centralises the
  summarization configuration (`AI_SUMMARY_DRIVER`, `GEMINI_MODEL`, `AI_SUMMARY_TIMEOUT_MS`) in one
  domain file (`summarization-config.ts`) that the provider selector and the Gemini provider now read
  through, so the route (`app/admin/ai/page.tsx`) reports exactly the values a publish would use —
  the resolved provider, model, and timeout — alongside the summary coverage counted from `content`'s
  `listContentItems`. It edits nothing and runs nothing (`ADR-001`), and is reached from the `/admin`
  hub.
- The **content register slice** adds no module, no edge, and no persistence. It adds one read route
  (`app/admin/content/page.tsx`) that composes `content`'s `listContentItems` and renders it as a
  filterable table — title, source language, tags, status, and whether the item carries the Bangla
  summary a publish requires. The Stitch "Bulk Upload & Ingestion" screen it aligns has no backing
  here (no file storage, no upload endpoint, and no ingestion queue), so it uploads nothing and edits
  nothing (`ADR-001`), and is reached from the `/admin` hub.
- The **communications slice** adds no module, no edge, and no persistence. It centralises the
  notification delivery configuration (`NOTIFICATION_CHANNEL_DRIVER`, and the gateway URLs) in one
  domain file (`platform/domain/notification-channel-config.ts`) that the channel selector
  (`platform/infrastructure/notification-channel.ts`) now reads through, so the route
  (`app/admin/communications/page.tsx`) reports exactly the channels a send would resolve to —
  alongside the catalogue of outcomes the `notifications` module produces. The Stitch "Communications"
  screen it aligns is a broadcast/segment composer with no backing (no broadcast, no segment, and no
  composer), so it composes nothing and sends nothing (`ADR-001`), and is reached from the `/admin`
  hub.
- The **journal-club-sessions slice** adds one new module (`sessions`, §5.11) and no edge between
  `sessions` and `notifications`. `sessions` depends on `platform` for the shared Postgres pool
  config only (the same leaf edge the other storage modules use). Every cross-module join happens in
  the composition root: `app/api/sessions/route.ts` checks the item is published through content's
  `getPublishedItemsByIds`, the `/sessions` pages resolve the item title and host name through
  content/identity, and the producer helper `app/api/sessions/session-notify.ts` derives the going
  recipients through the module's public `listGoingRsvpsBySessionId`, resolves their contact points
  through identity's `getNotificationDestinationById`, and calls `createNotification` after the
  session/RSVP write commits — so neither module imports the other
  ([journal-club-sessions-slice.md](journal-club-sessions-slice.md) §7, §8).
- The **content-review slice** adds no module and no edge. It **widens `content` in place** (§5.4)
  with the five-state lifecycle, the state helper, the `canReviewContent` rule, the three review use
  cases, the three review routes, and the two admin pages; the AI-summarization trigger moves from
  publish to **submit** inside the same `app/api/content/items/**` helper. The one new cross-module
  join is the composition-root producer `app/api/content/notify-producers.ts`, which turns a
  `published`/`changes_requested` decision into a `createNotification` for the author, resolving their
  contact points through identity's `getNotificationDestinationById` — so neither `content` nor
  `notifications` imports the other ([content-review-slice.md](content-review-slice.md) §7, §8).
- The **media-ingestion slice** adds one new module (`media`, §5.12) and one edge: `media` depends on
  `platform` for the shared Postgres pool config (`postgres-media-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the admin pages are composed in
  `app/admin/upload/**` and the actor is resolved by `app/api/media/media-actor.ts`, so `media` imports
  no other module. Its `ObjectStore` port is the platform's first **outbound-network** boundary (the
  R2 driver, `ADR-003`), declared in `domain` and implemented in `infrastructure`
  ([media-ingestion-slice.md](media-ingestion-slice.md) §7, §8).
- The **settings slice** adds one new module (`settings`, §5.13) and one edge: `settings` depends on
  `platform` for the shared Postgres pool config (`postgres-settings-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the `/settings` page and the two
  settings endpoints are composed in `app/**` (`app/settings-session.ts`, `app/api/settings/**`), and
  the account edit (display name + email) is a **widening of identity's existing**
  `PATCH /api/auth/profile` route (through the new `updateProfile` use case), not a new cross-module
  edge ([settings-slice.md](settings-slice.md) §7, §8).
- The **feedback slice** adds one new module (`feedback`, §5.14) and one edge: `feedback` depends on
  `platform` for the shared Postgres pool config (`postgres-feedback-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the `/feedback` page and the one
  feedback endpoint are composed in `app/**` (`app/feedback-session.ts`, `app/api/feedback/**`), and
  the actor is resolved in `app/api/feedback/feedback-actor.ts`, so `feedback` imports no other module
  ([feedback-slice.md](feedback-slice.md) §7, §8).
- The **curriculum slice** adds one new module (`curriculum`, §5.15) and one edge: `curriculum` depends
  on `platform` for the shared Postgres pool config (`postgres-curriculum-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the `/admin/curriculum` page and
  the two curriculum endpoints are composed in `app/**` (`app/curriculum-session.ts`,
  `app/api/curriculum/**`), and the actor is resolved in `app/api/curriculum/curriculum-actor.ts`, so
  `curriculum` imports no other module ([curriculum-slice.md](curriculum-slice.md) §7, §8).
- The **payments slice** adds one new module (`payments`, §5.16) and one edge: `payments` depends
  on `platform` for the shared Postgres pool config (`postgres-payment-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the `/admin/payments` page and
  the two payments endpoints are composed in `app/**` (`app/api/payments/**`, and the page reuses
  `app/community-session.ts`), and the actor is resolved in `app/api/payments/payment-actor.ts`, so
  `payments` imports no other module ([payments-slice.md](payments-slice.md) §7, §8).
- The **video slice** adds one new module (`video`, §5.17) and one edge: `video` depends on
  `platform` for the shared Postgres pool config (`postgres-video-repository.ts` imports
  `getPostgresPoolConfig`) — the same leaf edge the other storage modules use — and imports identity
  **types only** (`UserRole`). It adds no edge to any domain module: the `/admin/video` page and the
  two video endpoints are composed in `app/**` (`app/api/video/**`, and the page reuses
  `app/community-session.ts`), and the actor is resolved in `app/api/video/video-actor.ts`, so
  `video` imports no other module ([video-studio-slice.md](video-studio-slice.md) §7, §8).
- The **broadcast-center slice** adds one new module (`communications`, §5.18) and one edge:
  `communications` depends on `platform` for the shared Postgres pool config
  (`postgres-announcement-repository.ts` imports `getPostgresPoolConfig`) — the same leaf edge the
  other storage modules use — and imports identity **types only** (`UserRole`). It adds no edge to any
  domain module: the `/admin/communications` page and the two communications endpoints are composed in
  `app/**` (`app/api/communications/**`, and the page reuses `app/community-session.ts`), the actor is
  resolved in `app/api/communications/communications-actor.ts`, and the publish fan-out joins identity
  and `notifications` in `app/api/communications/broadcast-producers.ts`, so `communications` imports no
  other module ([broadcast-center-slice.md](broadcast-center-slice.md) §7, §8).
- The **security-settings slice** adds **no new module** and **no new cross-module edge**. It widens
  `identity` — three `application` use cases (`listActiveSessions`, `revokeSession`, `changePassword`),
  one domain type (`ActiveSessionSummary`), one schema (`passwordChangeSchema`), two error codes, and
  one `ui` island (`security-workbench.tsx`) — none of which imports another domain module. It adds one
  shared `ui` file to `settings` (`settings-nav.tsx`), which also imports no other domain module (it
  links only). The three endpoints (`app/api/auth/sessions`, `app/api/auth/sessions/[id]`,
  `app/api/auth/password`) and the `/settings/security` page are composed in `app/**`, with the
  owner-scoped actor resolved in `app/api/auth/security-actor.ts`, so neither module gains an edge to
  the other ([security-settings-slice.md](security-settings-slice.md) §7, §8).
- The **learning-path slice** adds **no new module** and **no new cross-module edge**. It widens
  `curriculum` — one `application` use case (`listPublishedCurriculumUnits`, the ungated published-only
  learner read) and one `domain` file (`curriculum-labels.ts`, the class-level labels the console now
  shares) — and adds no `ui` file, because the `/learning` page is a server component composed in
  `app/**`, not a module island. `curriculum` still imports no other domain module
  ([learning-path-slice.md](learning-path-slice.md) §7, §8).
- The **community-ranking slice** adds **no new module** and **no new cross-module edge**. It widens
  `community` in place — a new `community_thread_votes` table, one vote use case plus two reads, the
  `sort` option on the existing list read, and one `ui` island (`thread-vote-controls.tsx`) — and the
  hub's sort tabs and "Recent Comments" rail are composed in `app/community/page.tsx`, the only
  composition root. `community` still imports identity **types only** and no other domain module
  ([community-ranking-slice.md](community-ranking-slice.md) §7, §8).
- The **thread-saves slice** adds **no new module** and **no new cross-module edge**. It widens
  `community` in place — a new `community_thread_saves` table, one save use case plus two reads
  (`listViewerThreadSaves`, `listSavedThreads`), and one `ui` island (`thread-save-controls.tsx`) —
  and the hub's per-card save state, its `?saved=1` filter, and its "Saved" nav entry are composed in
  `app/community/page.tsx`, the only composition root. It never widens the shared `listThreads` read,
  so `GET /api/community/threads` is unchanged, and `community` still imports identity **types only**
  and no other domain module ([thread-saves-slice.md](thread-saves-slice.md) §7, §8).
- The **notification-preferences slice** adds **no new module** and **no new cross-module edge**. It
  adds one composition-root helper, `app/api/notification-preferences.ts`, whose
  `resolveNotificationDelivery(recipientId, destination)` reads the recipient's `MemberPreferences`
  through `settings`' existing public `getPreferences` use case (with a minimal `SettingsActor`
  `{ id, roles: [] }`) and returns the delivery decision — a `deliver` boolean gate plus a possibly
  email-stripped `NotificationDestination`. The five existing producers
  (`app/api/community/notify-producers.ts`, `app/api/content/notify-producers.ts`,
  `app/api/verification/notify-producers.ts`, `app/api/sessions/session-notify.ts`, and
  `app/api/communications/broadcast-producers.ts`) each call it immediately before their
  `createNotification`, so the `settings`↔`notifications` join lives only at the composition root:
  `settings` never imports `notifications` and vice versa, and neither the `notifications` nor the
  `platform` module changes ([notification-preferences-slice.md](notification-preferences-slice.md)
  §8, §13).
- The **operational-calendar workstream (W2)** adds one new module (`operational-calendar`,
  §5.19) and one edge: `operational-calendar` depends on `platform` for the shared Postgres pool
  config (`postgres-calendar-repository.ts` imports `getPostgresPoolConfig`) — the same leaf edge
  the other storage modules use — and imports identity **types only** (`UserRole`). It adds no edge
  to any domain module: the `/api/operational-calendar/**` routes are composed in `app/**`, and the
  actor is resolved in `app/api/operational-calendar/calendar-actor.ts`, so `operational-calendar`
  imports no other module. It ships no `ui` island (the surface is API-only), and a recorded
  preparation action is a human-confirmed, reversible record — the module never warms a cache, warms
  a manifest, or reduces jobs itself ([operational-calendar.md](operational-calendar.md) §6, §10).
- The **weekly-roundups slice (W1.1)** adds **no new module**, **no new table**, **no migration**, and
  **no new cross-module edge**. It widens two existing modules in place — `notifications` (the
  `weekly_roundup` type value, the four digest types, the pure `isoWeekKey` helper, and the
  `composeWeeklyDigest`/`createWeeklyDigestNotification` use cases) and `settings` (the
  `listWeeklyRoundupRecipients` read) — neither of which gains an import of another domain module.
  One new composition-root file, `app/api/notifications/roundup-producers.ts`, exports the sole
  documented, idempotent hook `deliverWeeklyRoundups(now?)`: it joins content `listPublishedItems`,
  community `listThreads`/`listRecentReplies`, sessions `listSessions`, settings
  `listWeeklyRoundupRecipients`, and identity `getNotificationDestinationById`, then calls the
  notifications public writer once per opted-in recipient — so the `content`/`community`/`sessions`/
  `settings`↔`notifications` joins all live in `app/**` and no module imports another. The producer is
  **scheduled**: the W2 `ADR-008` runner (`app/scheduler/recurring-job-runner.ts` +
  `app/scheduler/scheduled-jobs.ts`, started from `instrumentation.ts`) calls the hook on a weekly
  cadence — the runner lives in `app/**` too, so no cron dependency and no module edge is added
  ([weekly-roundups-slice.md](weekly-roundups-slice.md) §4.1, §14).

Rules that follow:

1. **No cycles.** A module must not import from a module that imports it. If two modules
   need each other, extract the shared contract into a lower-level module (or `platform`).
2. **Types may be shared; behaviour may not be reached into.** Importing an exported domain
   *type* from another module is allowed. Importing another module's internal implementation
   file is not.
3. **`platform` is a leaf dependency.** Cross-cutting utilities live there so domain modules
   do not depend on each other for infrastructure concerns.
4. **The app layer is the only composition root.** Wiring modules together for a route or
   page happens in `app/**`, not inside a module.

## 7. Public Surface

A module's public surface is its exported functions and types. Practically:

- Other modules may import: exported types (`auth-types.ts`), and documented entry points
  such as `getEphemeralStore`, `getRuntimeStatus`, `enforceAuthRateLimit`.
- Other modules must **not** import: repository implementations, driver selectors' internals,
  `ui` components of another module (unless the component is explicitly exported for reuse),
  or `client` helpers.

When a module needs a new capability exposed, add it to the module's public surface
deliberately rather than importing a deeper file.

## 8. Boundary Review Checklist

Use this when reviewing a change that touches more than one module, or that adds a new
module:

- [ ] The new code sits in the correct module and the correct layer.
- [ ] Dependencies still point inward/downward (no `domain` importing `infrastructure`, etc.).
- [ ] No new cross-module import reaches past a public surface.
- [ ] No import cycle was introduced.
- [ ] `domain` stays free of I/O and framework imports.
- [ ] Business rules are in `application`, not in `api`/`ui`.
- [ ] Any new infrastructure driver follows the selector pattern in §5.1 / §5.2.

## 9. Validation and Success Metrics

`ADR-001` defines the success conditions; this document operationalizes them:

- the repository is scaffolded by clear module boundaries (see §5)
- new features can be added without cross-module sprawl (§6, §8)
- local development stays simple (one app, one test command)
- deployment and rollback stay low-friction (single deployable)
- architecture reviews show low hidden coupling (the checklist in §8)

## 10. Applied Example

A new "community feed" feature would:

1. add `src/modules/community/` with `domain` (post types), `application` (list/create use
   cases), `infrastructure` (repository + driver selector), and `api` (if it exposes HTTP);
2. import `identity` **types** for author identity, and `platform` for any cross-cutting
   concern;
3. be composed into `app/community/**` — the existing protected route — which is the only
   place the modules are wired together.

It would **not** import the identity repository, reach into another module's `ui`, or add a
shared `src/lib` catch-all.

## 11. Escape Hatch

If a module must be extracted into its own service, the trigger and process are defined in
`ADR-001` §"Rollback or Exit Strategy": extract on **measured pain** (independent scale,
repeatedly risky deploys, or a distinct ownership cadence), one domain at a time, keeping
the same layer structure so the move is mechanical rather than architectural.
