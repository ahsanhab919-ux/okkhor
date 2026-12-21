# Architecture Docs

Store system design, module contracts, failure handling, and architecture-specific implementation guides here.

## Current Documents

- `system-overview.md` - the system shape, runtime topology, request lifecycle, and module map (`ADR-001`, `ADR-002`)
- `module-boundaries.md` - module layering, dependency direction, and boundary review rules (`ADR-001`)
- `api-contracts.md` - the HTTP surface, request/response shapes, error envelope, and cookies
- `api-tree.md` - the generated, module-grouped catalog of every route (`npm run api:tree`; source of truth is the OpenAPI spec)
- `data-models.md` - domain types, PostgreSQL schema, in-memory store, and driver selection
- `server-vs-client-components.md` - server-first rendering rules and the client-island inventory (`ADR-002`)
- `cacheable-public-surface.md` - the public-surface caching architecture behind `ADR-012`: the cache-key and surrogate-key taxonomy, the outbox-backed invalidation contract, the lane model (precomputed artifact, shell-and-islands, ISR, dynamic, media), the locale-in-URL layout restructure, the cache-hit-ratio SLOs, the rendering gate, and the phased rollout (status: `Proposed` design)
- `operational-calendar.md` - thirty-first workstream: the `ADR-008` operational-calendar module — a durable calendar of known regional demand events, a readiness view derived from the 24-hour trigger rule, and reversible human-confirmed preparation actions (workstream W2; status: `Implemented`)
- `authentication-backend-slice.md` - auth domain flow, persistence behavior, migration workflow, and validation notes
- `content-comprehension-slice.md` - first product slice: research-item read path (status: Implemented; read path only)
- `content-authoring-slice.md` - second product slice: create/edit/publish research items (status: Implemented)
- `scholar-verification-slice.md` - third product slice: credentials application and admin review granting the `scholar` role (status: Implemented)
- `community-slice.md` - fourth product slice: member-authored discussion threads and replies (status: Implemented)
- `discovery-slice.md` - fifth product slice: keyword/metadata search over research and community, the `ADR-006` fallback baseline (status: Implemented)
- `ai-summarization-slice.md` - sixth product slice: AI-generated English + Bangla summaries on publish (status: Implemented)
- `library-slice.md` - seventh product slice: per-member saved research items ("My Library") (status: Implemented)
- `member-profile-slice.md` - eighth product slice: member profile pages (`/profile` and `/u/[id]`) (status: Implemented)
- `community-moderation-slice.md` - ninth product slice: administrator moderation of threads and replies (hide/restore, lock/unlock) (status: Implemented)
- `topic-browse-slice.md` - tenth product slice: browse research tags and community categories (`/topics`, `/tags/[tag]`, `/categories/[category]`) (status: Implemented)
- `password-reset-delivery-slice.md` - eleventh product slice: password-reset delivery over SMS/email channels, a 6-digit reset code, and an optional account email (status: Implemented)
- `member-reporting-slice.md` - twelfth product slice: member reporting of threads/replies and an administrator triage queue (status: Implemented)
- `notifications-slice.md` - thirteenth product slice: a per-member notification inbox with best-effort delivery of moderation/report outcomes (status: Implemented)
- `reply-notifications-slice.md` - fourteenth product slice: reply notifications delivered to a thread's author and prior participants (status: Implemented)
- `verification-notifications-slice.md` - fifteenth product slice: verification-decision notifications delivered to the applicant on approve/reject (status: Implemented)
- `unread-badge-slice.md` - sixteenth product slice: a live unread count badge on the workspace sidebar's Notifications entry (status: Implemented)
- `journal-club-sessions-slice.md` - seventeenth product slice: scholar/admin-scheduled journal-club sessions on a published research item, going/not-going RSVPs, and RSVP/cancel notifications (status: Implemented)
- `content-review-slice.md` - eighteenth product slice: the five-state research-item lifecycle (`draft → submitted → under_review → published | changes_requested`) mirroring the verification lifecycle, an admin submission queue and publish/request-changes decision, the AI-summarization trigger moved to submit, and decision notifications (status: Implemented)
- `media-ingestion-slice.md` - nineteenth product slice: bulk upload & ingestion — object storage (R2/S3, `ADR-003`), presigned direct-to-storage uploads, a verified ingestion batch flow, and asset tagging, as a new `media` module (status: Implemented)
- `settings-slice.md` - twentieth product slice: member account settings (`/settings`) — an editable display name + email and a persisted `MemberPreferences` record (theme, font size, notification and accessibility toggles), as a new `settings` module (status: Implemented)
- `feedback-slice.md` - twenty-first product slice: member feedback (`/feedback`) — a category + message + optional contact-email form persisted per member, as a new `feedback` module (status: Implemented)
- `curriculum-slice.md` - twenty-second product slice: administrator curriculum control (`/admin/curriculum`) — a curatable, draft→published class-level syllabus, as a new `curriculum` module (status: Implemented)
- `payments-slice.md` - twenty-third product slice: administrator payments & revenue (`/admin/payments`) — a record-then-settle revenue ledger in whole taka, as a new `payments` module (status: Implemented)
- `subscription-payment-flow.md` - the member-facing subscription & payment journey end to end: Netflix's reference funnel (screen inventory + interaction patterns), Okkhor's implementation, the gap list, and the post-payment Thank-You / transaction-confirmation surface (status: `Implemented`)
- `video-studio-slice.md` - twenty-fourth product slice: administrator video studio (`/admin/video`) — a compose-then-advance video production tracker (`queued → in production → published`), as a new `video` module (status: Implemented)
- `broadcast-center-slice.md` - twenty-fifth product slice: administrator Broadcast Center (`/admin/communications`) — an announcement composer whose publish really fans out one `announcement` notification per segment recipient, as a new `communications` module (status: Implemented)
- `security-settings-slice.md` - twenty-sixth product slice: member Security settings (`/settings/security`) — the owner's active sessions with per-session sign-out and a change-password form that revokes every other session, backed by the existing `auth_sessions` record with no migration (status: Implemented)
- `learning-path-slice.md` - twenty-seventh product slice: the learner-facing Learning Path (`/learning`) — the published class-level syllabus grouped Class 6 → HSC with a `?level=` filter, read ungated at the composition root (published-only read, no migration, no endpoint) (status: Implemented)
- `community-ranking-slice.md` - twenty-eighth product slice: community ranking — an anonymous thread up/down vote and derived score, the Trending/Newest/Top sorts (`newest` keyset-paginated, `top`/`trending` bounded score leaderboards), and a live "Recent Comments" rail, as a widened `community` module (status: Implemented)
- `notification-preferences-slice.md` - twenty-ninth product slice: notification-preferences enforcement — the persisted `emailDispatch`/`systemPush` toggles made to govern delivery at the composition-root producer seams, no new module, table, or endpoint (workstream W1; status: `Implemented`)
- `thread-saves-slice.md` - thirtieth product slice: saved community threads — an idempotent save/unsave with a viewer-scoped `savedByViewer` flag and a saved-thread filter, as a widened `community` module (workstream W4; status: `Implemented`)
- `weekly-roundups-slice.md` - thirty-second product slice: the opt-in weekly roundups digest producer, honouring `weeklyRoundups` (default off) and `emailDispatch`, scheduled by the `ADR-008` in-repo runner (workstream W1.1; status: `Implemented`)
- `bangla-localization-slice.md` - thirty-third product slice: Bangla copy localization of the member-facing UI via an in-repo catalog + t() helper (request-scoped cookie locale, English default), delivered strictly last (workstream W3; status: `Implemented`)
- `nbu-ux-and-phone-first-identity.md` - NBU UX rules and phone-first identity implementation guidance
- `scholar-os-shell-slice.md` - `ADR-010` rollout step 5: the ported okhor-new Scholar OS chrome under `app/(okhor)/scholar-os` over six real `/scholar-os/*` routes (screens still placeholders; status: `Implemented`)
- `scholar-os-analytics-slice.md` - `ADR-010` rollout step 5, first screen: the okhor-new Analytics dashboard ported into `/scholar-os/analytics` (range switch, CSV export toast, topic→search jump), the first placeholder replaced (status: `Implemented`)
- `scholar-os-creator-studio-slice.md` - `ADR-010` rollout step 5, second screen: the okhor-new Creator Studio publish form ported into `/scholar-os/creator-studio` (media source toggle, bilingual metadata, assets, pricing, visibility, live preview; publish validates + routes, persistence deferred), the second placeholder replaced (status: `Implemented`)
- `consumer-inbox-slice.md` - `ADR-010` rollout step 5, consumer shell: the okhor-new Notification Center ported into a new `/inbox` route under `OkkhorConsumerShell` (status line, mark-all, Today / Earlier This Week / Archive Updates groups, unread highlight; row click marks read then follows the stored `href`), backed by the real `notifications` module — the legacy `/notifications` route is untouched and the shell's bell now targets `/inbox` (status: `Implemented`)
- `episodes-slice.md` - thirty-fourth product slice: paper-backed episodes — the phase-one Supabase tables (`episodes`, `episode_caption_tracks`, `episode_publishing_preferences`, the `content_items` paper-citation columns) made to do real work end to end: staff link a paper, a video, and captions and submit a draft; the episode's author publishes it directly, gated per author by a `hold_for_review` preference, while an administrator may review, unpublish, or take down any episode; the public `/archive` catalog and `/archive/[id]` player serve a free, paper-backed episode to a signed-out visitor (with an idempotent seed and bilingual launch captions), under the ported consumer and admin shells (status: `Implemented`; paid membership deferred; the later self-publishing migration `20261211140000` replaced the original `episode_publishers` grant model)
- `watch-resume-slice.md` - thirty-fifth product slice: account-backed watch resume and telemetry — the `watch_progress` table made to do real work: the player writes throttled progress to the account (plus an unmount flush), resume follows the member across devices, and the Scholar OS Analytics workspace renders live watch-time, completion, active-engagement, and retention figures (churn, the completion funnel, and platform vitality stay reference benchmarks), as a new `watch-progress` module with one write endpoint (`POST /api/watch/progress`) and no new migration (status: `Implemented`)
- `admin-auth-slice.md` - WP-C admin sign-in hardening: a dedicated RFC 6238 TOTP second factor for administrators (secret AES-256-GCM-encrypted under `AUTH_JWT_SECRET`, ±1 step, replay-guarded), ten single-use recovery codes, a dedicated `okkhor_admin_totp` handle and `/auth/admin` screen, and a queryable `auth_admin_audit` trail behind `GET /api/admin/audit` — the member email/SMS step-up path is untouched (status: `Implemented`)
- `watch-catalog-slice.md` - WP-D player/archive truthfulness + scale (audit A6/A7/A9/A10): the `/archive` Watch catalog is the one canonical archive surface (`/content` now `permanentRedirect`s to it), every card attribute comes from the monograph's real published episode via the exported `toArchiveEpisodes` adapter (no synthetic rails or hash-assigned disciplines), and catalogue-wide filtering/pagination (query, topic, discipline, sort, keyset cursor) is resolved server-side with the URL as the source of truth (status: `Implemented`)
- `admin-console-slice.md` - WP-E admin-console consolidation (audit A8): the two parallel admin consoles reduced to one survivor, `/admin-console` — every legacy `/admin/**` leaf now `permanentRedirect`s into its console counterpart (query string forwarded via `app/admin/_redirect-to-console.ts`), the five legacy admin layouts and their gate test are deleted, residual in-app `/admin` links are repointed, and `ADMIN_CONSOLE_NAV` is extended with the five console-only screens (status: `Implemented`)

## Expected Future Additions

No designed workstream remains. **W1.1 — the weekly-roundups digest — is now `Implemented`**: the
`ADR-008` in-repo runner (`app/scheduler/**`, started from `instrumentation.ts`) calls the delivered
`deliverWeeklyRoundups` producer on a weekly cadence, so the digest actually sends
([weekly-roundups-slice.md](weekly-roundups-slice.md)).

What is left is the set of **honest omissions** named *inside* individual slices, each gated on a
trigger rather than scheduled work — they are not queued here:

- **Timed session reminders** (journal-club-sessions-slice.md §4, §10) — now unblocked in principle
  by the runner, but not designed as a slice.
- **Scheduled/timed publication** (content-review-slice.md §4) — needs the same kind of schedule.
- **Broadcast scheduling / segmentation** (broadcast-center-slice.md §4) — deferred.
- **Per-type notification preferences** beyond `emailDispatch` (notifications-slice.md,
  notification-preferences-slice.md §4) — a general per-type model is deferred.
- **Per-member personalised digests** (weekly-roundups-slice.md §4, §13 O3) — needs per-member
  activity reads that do not exist.

