# Data Models

- Status: `Active`
- Related ADRs: `ADR-004` (PostgreSQL), `ADR-005` (Redis)
- Owner: `Engineering Lead`

## 1. Purpose

Define the data the system owns: the domain types the code speaks in, the PostgreSQL schema
that persists them, the in-memory equivalent used in tests, and the optional ephemeral store.
This is the schema of record for the `auth_*` tables, `content_items`,
`scholar_verifications`, `community_threads`, `community_replies`, `community_reports`,
`community_thread_votes`, `community_thread_saves`,
`saved_items`, `notifications`, `journal_club_sessions`, `session_rsvps`, `media_batches` /
`media_assets`, `member_preferences`, `feedback_submissions`, `curriculum_units`, `revenue_entries`,
`video_productions`, `announcements`, `operational_calendar_events`, and
`operational_calendar_actions`,
and the contract every repository implementation must satisfy.

## 2. Domain Types

Identity types are defined in `src/modules/identity/domain/auth-types.ts` (§2.1–§2.5, §2.22),
content types in `src/modules/content/domain/content-types.ts` (§2.6), verification types
in `src/modules/verification/domain/verification-types.ts` (§2.7), community types in
`src/modules/community/domain/community-types.ts` (§2.8), library types in
`src/modules/library/domain/library-types.ts` (§2.11), media types in
`src/modules/media/domain/media-types.ts` (§2.15), settings types in
`src/modules/settings/domain/settings-types.ts` (§2.16), and feedback types in
`src/modules/feedback/domain/feedback-types.ts` (§2.17), curriculum types in
`src/modules/curriculum/domain/curriculum-types.ts` (§2.18), and payments types in
`src/modules/payments/domain/payment-types.ts` (§2.19), and video types in
`src/modules/video/domain/video-types.ts` (§2.20), and communications types in
`src/modules/communications/domain/announcement-types.ts` (§2.21), and operational-calendar types in
`src/modules/operational-calendar/domain/calendar-types.ts` (§2.23). Types are the shared language;
storage is an implementation detail behind each module's repository interface
(`AuthRepository`, `ContentRepository`, `VerificationRepository`, `CommunityRepository`,
`LibraryRepository`, `MediaRepository`, `SettingsRepository`, `FeedbackRepository`,
`CurriculumRepository`, `RevenueRepository`, `VideoRepository`, `AnnouncementRepository`,
`CalendarRepository`).

### 2.1 `UserProfile`

The publicly safe view of a user (no secrets).

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key |
| `phoneNumber` | `string` | Normalized `+880…`, unique |
| `email` | `string`, optional | Secondary recovery contact (password reset); **not unique**, never in `PublicProfile` |
| `displayName` | `string` | 2–80 chars |
| `locale` | `string` | Defaults to `bn-BD` |
| `roles` | `("learner" \| "scholar" \| "admin")[]` | Defaults to `["learner"]` |
| `createdAt` | `string` (ISO) | |
| `updatedAt` | `string` (ISO) | |
| `lastLoginAt` | `string` (ISO), optional | Set on session creation |
| `passwordUpdatedAt` | `string` (ISO) | Set on register and password reset |

The profile read surface exports `PublicProfile = { id, displayName, roles, createdAt }` (via
`getPublicProfile` in `auth-service.ts`): the identity fields a member profile may show. It
never carries `phoneNumber`, `email`, `passwordHash`, or `passwordUpdatedAt`, so a profile page
cannot leak a member's contact details (see [member-profile-slice.md](member-profile-slice.md) §7,
[password-reset-delivery-slice.md](password-reset-delivery-slice.md) §5). The `email` is captured
optionally at registration and is editable by its owner through `PATCH /api/auth/profile`
(§3.1, §6).

### 2.2 `UserRecord = UserProfile & { passwordHash: string }`

The stored form. `passwordHash` never leaves the application layer — `sanitizeUser()`
strips it before any value is returned to a route or a client.

### 2.3 `AuthSessionRecord`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID |
| `userId` | `string` | FK → `auth_users.id` |
| `refreshTokenHash` | `string` | SHA-256 of the refresh token (never the raw token) |
| `createdAt` | `string` (ISO) | |
| `expiresAt` | `string` (ISO) | Refresh-token lifetime |
| `revokedAt` | `string` (ISO), optional | Set on logout, refresh rotation, or password reset |

### 2.4 `PasswordResetRecord`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID |
| `userId` | `string` | FK → `auth_users.id` |
| `tokenHash` | `string` | SHA-256 of the reset code, unique |
| `createdAt` | `string` (ISO) | |
| `expiresAt` | `string` (ISO) | |
| `usedAt` | `string` (ISO), optional | Set on successful confirm |

The record shape is unchanged by the password-reset-delivery slice: `tokenHash` is still the
SHA-256 hash of the token, but the plaintext that is hashed is now the **6-digit numeric reset
code** (not a 48-character hex string), so it is typeable on a phone
([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §5, §9). The record stays
single-use (`usedAt`) and time-boxed (`PASSWORD_RESET_MAX_AGE_SECONDS`).

### 2.5 Token claim types

`AccessTokenClaims` (`sub`, `sessionId`, `phoneNumber`, `roles`, `type: "access"`) and
`RefreshTokenClaims` (`sub`, `sessionId`, `type: "refresh"`) describe the JWT payloads. The
raw token values are only ever held in memory or in httpOnly cookies — persisted state keeps
the SHA-256 *hash* of the refresh token, and reset tokens are likewise only stored hashed.

### 2.6 `ResearchItem` (content)

The research-comprehension unit and its editorial lifecycle. Defined in
`src/modules/content/domain/content-types.ts`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key, used as the `/content/[id]` path segment |
| `title` | `string` | Source-language title |
| `abstract` | `string` | Source-language abstract |
| `summaryBn` | `string` | Bangla comprehension summary (the product value). Optional to save (a draft stores `""`); required to publish, and generated by the AI on **submit** when blank (see §2.10, `ai-summarization-slice.md`, `content-review-slice.md`) |
| `sourceLanguage` | `string` | Abstract language, defaults to `en` |
| `tags` | `string[]` | Stored as `jsonb` |
| `status` | `ResearchItemStatus` | The five-state lifecycle `draft \| submitted \| under_review \| published \| changes_requested`; only `published` items are listable/readable (see `content-review-slice.md`) |
| `sourceUrl` | `string`, optional | External source link |
| `publishedAt` | `string` (ISO), optional | Set once by an administrator's publish; keyset-pagination sort key |
| `authorId` | `string`, optional | Set on create; the authoring user (see `content-authoring-slice.md`) |
| `updatedBy` | `string`, optional | Set on create and every update |
| `reviewNote` | `string`, optional | The reviewer's note on the latest decision; moderator-authored, never public (see `content-review-slice.md`) |
| `reviewedBy` | `string`, optional | The administrator who made the latest review decision |
| `submittedAt` | `string` (ISO), optional | When the author last submitted the item for review |
| `reviewedAt` | `string` (ISO), optional | When the latest review decision was recorded |
| `createdAt` | `string` (ISO) | |
| `updatedAt` | `string` (ISO) | Doubles as the optimistic-concurrency token |

`ResearchItemStatus` is the five-state union in workflow order (`RESEARCH_ITEM_STATUSES`);
`AuthoringStatus` (`draft \| submitted`) narrows the statuses an author may set, and
`ReviewStatus` (`under_review \| published \| changes_requested`) the statuses an administrator
may set. The lifecycle helpers live in `content-state.ts` (`canAuthorEdit`, `canReviewStatus`) —
see [content-review-slice.md](content-review-slice.md).

Related types: `ContentAuthor` (`{ id, roles }`), `CreateItemInput`,
`UpdateItemInput` (adds the optional `updatedAt` concurrency token), `ReviewItemInput`
(`{ status: ReviewStatus; reviewNote?; updatedAt? }`), and `ContentRepository`
(`listPublishedItems`, `listItems`, `getPublishedItemById`, `getPublishedItemsByIds`,
`listPublishedItemsByAuthor`, `listDistinctPublishedTags`, `listPublishedItemsByTag`,
`getItemById`, `createItem`, `updateItemIfUnchanged`).
`listPublishedItems`/`getPublishedItemById`/`getPublishedItemsByIds` are the public read path
(published only); `listPublishedItemsByAuthor` is the profile read (one author's published
items, `publishedAt` descending); `listDistinctPublishedTags` and `listPublishedItemsByTag`
are the browse reads (see `topic-browse-slice.md`) — the former returns published
counts keyed by tag (`TagCount = { tag, count }`, count descending then tag ascending), the
latter returns one exact tag's published items `publishedAt` descending, capped by `limit`;
`listItems`/`getItemById` are the authoring path and return drafts too. Pagination types:
`ContentCursor = { publishedAt, id }`, `ListPublishedItemsOptions`, `ListPublishedItemsResult`,
`ListItemsByAuthorOptions` (`{ limit }`), and `ListPublishedItemsByTagOptions` (`{ limit }`).

### 2.7 `ScholarVerification` (verification)

The scholar-verification application. Defined in
`src/modules/verification/domain/verification-types.ts`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key |
| `applicantId` | `string` | The applying user; unique (one application per user) |
| `status` | `"draft" \| "submitted" \| "approved" \| "rejected"` | Applicant-editable while `draft`/`rejected`; reviewable while `submitted` |
| `displayName` | `string` | Public-facing name |
| `degrees` | `VerificationDegree[]` | Stored as `jsonb`; each `{ degreeType, institution, year, evidenceUrl? }` |
| `affiliations` | `VerificationAffiliation[]` | Stored as `jsonb`; each `{ role, organization, since, evidenceUrl? }` |
| `portfolio` | `string` | Selected publications / documentary work |
| `specializations` | `string[]` | Stored as `jsonb` |
| `languages` | `string[]` | Stored as `jsonb` |
| `reviewNote` | `string`, optional | Set on a decision; cleared on any applicant write |
| `reviewedBy` | `string`, optional | Admin id that decided the application |
| `submittedAt` | `string` (ISO), optional | Stamped on every transition to `submitted` |
| `reviewedAt` | `string` (ISO), optional | Stamped on a decision |
| `createdAt` | `string` (ISO) | |
| `updatedAt` | `string` (ISO) | Doubles as the optimistic-concurrency token |

Related types: `VerificationStatus`, `VerificationDegree`, `VerificationAffiliation`,
`VerificationActor` (`{ id, roles }`), `SaveVerificationInput` (all fields optional; `status`
restricted to `draft | submitted`), `DecideVerificationInput` (`status: approved | rejected`),
and `VerificationRepository` (`getByApplicantId`, `getById`, `listByStatus`, `create`,
`updateIfUnchanged`). The role rule (`canReview`, admins only) and the state rule
(`canApplicantEdit`, `canReviewStatus`) live in `verification-authorization.ts` and
`verification-state.ts`.

### 2.8 `CommunityThread` and `CommunityReply` (community)

The member-authored discussion thread and its replies. Defined in
`src/modules/community/domain/community-types.ts`.

`CommunityThread`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key, used as the `/community/[id]` path segment |
| `authorId` | `string` | The creating member, stamped from the session |
| `title` | `string` | 1–200 chars |
| `body` | `string` | 1–10000 chars |
| `category` | `string` | Free-text label (trimmed, 2–60), default `General` |
| `createdAt` | `string` (ISO) | List sort key |
| `updatedAt` | `string` (ISO) | |
| `moderationState` | `"visible" \| "hidden"` | Soft, reversible moderator state; member reads omit `hidden` |
| `locked` | `boolean` | Public: a locked thread is readable but accepts no replies |
| `moderatedBy?` | `string` | Moderator audit trail — stripped from member reads |
| `moderatedAt?` | `string` (ISO) | Moderator audit trail — stripped from member reads |
| `moderationNote?` | `string` | Optional moderator note — stripped from member reads |

`CommunityReply`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key |
| `threadId` | `string` | The parent thread |
| `authorId` | `string` | The replying member, stamped from the session |
| `body` | `string` | 1–10000 chars |
| `createdAt` | `string` (ISO) | Reply sort key (ascending) |
| `moderationState` | `"visible" \| "hidden"` | Soft, reversible moderator state; member reads omit `hidden` |
| `moderatedBy?` | `string` | Moderator audit trail — stripped from member reads |
| `moderatedAt?` | `string` (ISO) | Moderator audit trail — stripped from member reads |
| `moderationNote?` | `string` | Optional moderator note — stripped from member reads |

The member-filed report about a thread or reply, and its triage record. Defined in
`src/modules/community/domain/community-types.ts`.

`CommunityReport`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | UUID, primary key |
| `reporterId` | `string` | The reporting member, stamped from the session; admin-only on reads |
| `targetType` | `"thread" \| "reply"` | What is being reported |
| `targetId` | `string` | The reported thread or reply id |
| `reason` | `ReportReason` | `spam \| harassment \| misinformation \| off-topic \| other` |
| `detail?` | `string` | Optional free-text note, ≤ 1000 chars |
| `status` | `ReportStatus` | `open \| resolved \| dismissed`; new reports start `open` |
| `createdAt` | `string` (ISO) | Queue sort key (descending) |
| `resolvedBy?` | `string` | Moderator audit trail |
| `resolvedAt?` | `string` (ISO) | Moderator audit trail |
| `resolutionNote?` | `string` | Optional moderator note written on resolve/dismiss |

Related types: `ModerationState = "visible" | "hidden"`, `ModerationAction = "hide" | "restore" |
"lock" | "unlock"`, `ModerateThreadInput`, `ModerateReplyInput`, `CommunityThreadSummary`
(`CommunityThread & { replyCount; score }`, both derived on the list read), `CommunityThreadDetail`
(`{ thread, replies }`), `CommunityActor` (`{ id, roles }`), `CreateThreadInput`,
`CreateReplyInput`, `CommunityCursor = { createdAt, id }`, `ListThreadsOptions`,
`ListThreadsByCategoryOptions` (`{ limit?; cursor? }`), `TagCount`-style `CategoryCount`
(`{ category, count }`), `ListRepliesOptions`, `ListThreadsResult`,
`ReportTargetType = "thread" | "reply"`, `ReportStatus = "open" | "resolved" | "dismissed"`,
`ReportReason = "spam" | "harassment" | "misinformation" | "off-topic" | "other"`,
`CreateReportInput` (`{ targetType, targetId, reason, detail? }`),
`ResolveReportInput` (`{ action: "resolve" | "dismiss"; note? }`),
`ReportQueueEntry` (`{ report, thread, reply? }`, the joined triage read),
`ListReportsOptions` (`{ status?; limit }`), the ranking vocabulary —
`ThreadVoteValue = 1 | -1`, `ThreadVote` (`{ threadId, voterId, value, createdAt, updatedAt }`),
`ThreadSort = "newest" | "top" | "trending"`,
`ThreadVoteInput` (`{ value: ThreadVoteValue | 0 }`, `0` clears),
`ThreadVoteResult` (`{ threadId, score, myVote }`), and `RecentReply` (`{ reply, thread }`) —
and the save vocabulary —
`ThreadSave` (`{ threadId, userId, savedAt }`),
`ThreadSaveInput` (`{ saved: boolean }`, the intended final state),
`ThreadSaveResult` (`{ threadId, saved }`) —
and `CommunityRepository`
(`listThreads`, `listThreadsByAuthor`, `listDistinctCategories`, `listThreadsByCategory`,
`getThreadById`, `createThread`, `listRepliesByThreadId`, `createReply`,
`getReplyById`, `updateThreadModeration`, `updateReplyModeration`,
`createReport`, `getReportById`, `listReports`, `updateReport`,
`setThreadVote`, `clearThreadVote`, `getThreadScore`, `listThreadVotesByVoter`, `listRecentReplies`,
`setThreadSave`, `clearThreadSave`, `listThreadSavesByUser`, `listThreadsSavedByUser`).
`createReport` is **idempotent per member and item** — the unique triple
`(reporterId, targetType, targetId)` means a second report by the same member on the same item
returns the pre-existing report rather than creating a duplicate (`member-reporting-slice.md` §5).
`listReports` filters by `status` (the queue passes `open`) and orders by `createdAt`/`id`
descending. The report is deliberately **decoupled from visibility**: filing one never changes
the target's `moderationState`; only an explicit hide/restore moderation action does
(`member-reporting-slice.md` §7).
`listThreadsByAuthor` is the profile read (one author's threads, `createdAt` descending) and is
always visible-only. `listDistinctCategories` and `listThreadsByCategory` are the browse reads
(see `topic-browse-slice.md`): the former returns visible-thread counts keyed by category
(`CategoryCount = { category, count }`, count descending then category ascending), the latter
returns one category's visible threads `createdAt` descending with keyset pagination — **both
are always visible-only**, so a hidden thread can never leak through a category count or list.
`replyCount` is derived, never stored — a correlated subquery in PostgreSQL, a scan over the
replies map in memory. `score` is derived the same way (`community-ranking-slice.md` §5): the sum
of a thread's vote rows, a correlated `SUM(value)` subquery in PostgreSQL and a scan over the
`threadVotes` map in memory. The vote is **idempotent per member and thread** — one row per
`(threadId, voterId)`, so a change of mind overwrites rather than accumulating, and a repeated vote
request is a no-op (`community-ranking-slice.md` §5, §9).
**Moderation visibility is a repository rule** (`community-moderation-slice.md` §5):
`listThreads`/`listRepliesByThreadId` take an `includeHidden?` flag that only the moderator
surfaces pass, so the member list, the thread detail, the profile list, and the derived
`replyCount` all omit hidden rows from one place. `getThreadById` returns a row in **any** state;
the service decides whether the caller may see it.

### 2.9 Search read model (search)

The discovery read model. These types are **derived** — nothing here is persisted; `search`
projects published research and community threads into a flat list at read time. Defined in
`src/modules/search/domain/search-types.ts`.

`SearchKind` = `"research" | "thread"`; `SearchSort` = `"relevance" | "newest"`.

`SearchDocument` (a projection of one `ResearchItem` or `CommunityThread`):

| Field | Type | Notes |
| --- | --- | --- |
| `kind` | `SearchKind` | Which source produced the row |
| `id` | `string` | Source row id |
| `title` | `string` | Scored field |
| `body` | `string` | Research: `abstract + summaryBn`; thread: `body`. Scored field |
| `tags` | `string[]` | Research tags, or the thread category. Scored field |
| `authorId` | `string?` | For the author filter |
| `createdAt` | `string` (ISO) | Sort key |

`SearchQuery` — what the repository receives: `{ tokens, kind?, tags?, category?, authorId?,
limit }`. `tokens` are lower-cased query words; the repository requires **every** token to
appear (AND), case-insensitively, in the title, body, or tag text.

`SearchCriteria` — the normalized query the service works with: `{ query, kind?, tag?,
category?, author?, sort, limit }`.

`SearchHit` — a scored `SearchDocument`: `{ kind, id, title, excerpt, tags, authorId?,
createdAt, href, score }`. `excerpt` is the body trimmed to 180 chars with a `…` suffix;
`href` is `/content/[id]` for research and `/community/[id]` for threads.

`SearchResult` = `{ hits: SearchHit[]; total: number }` — `hits` is the paginated slice,
`total` is the count before slicing.

`SearchRepository` = `{ searchDocuments(query: SearchQuery): Promise<SearchDocument[]> }`. The
in-memory implementation composes the content and community memory stores; the PostgreSQL
implementation runs an `ILIKE`-per-token query over `content_items` (`status = 'published'`)
and `community_threads`.

### 2.10 Summarization types (summarization)

The AI summarization contract. These types are **derived** — the English summary is never
persisted and the module has no store. Defined in
`src/modules/summarization/domain/summarization-types.ts`.

`SummarizeInput` = `{ title, abstract, sourceLanguage }` — the plain input a provider receives.
The module never imports the content module; the composition root passes these fields.

`SummaryResult` = `{ summaryEn, summaryBn }` — both non-empty (≤ 5000 chars). Only `summaryBn`
is persisted (into the item's `summaryBn`); `summaryEn` is a transient preview returned in the
publish response.

`SummaryProvider` = `{ summarize(input: SummarizeInput): Promise<SummaryResult> }` — implemented
by the deterministic fake provider (test) and the Gemini provider.

### 2.11 `SavedItem` (library)

The per-member save relation — a member's saved research item. Defined in
`src/modules/library/domain/library-types.ts`.

| Field | Type | Notes |
| --- | --- | --- |
| `userId` | `string` | The acting member; the save is scoped to this id |
| `itemId` | `string` | The saved research item; the `(userId, itemId)` pair is the identity, so a save carries **no** surrogate id |
| `savedAt` | `string` (ISO) | The list sort key (descending) |

Related types: `LibraryActor` (`{ id, roles }`, resolved from identity at the composition
root), `SaveItemInput` (`{ itemId }`), `ListSavedItemsInput` (`{ limit? }`),
`ListSavedItemsOptions` (`{ limit }`), `LibraryStore` (`{ saves: Map<string, SavedItem> }`,
keyed `${userId}:${itemId}`), and `LibraryRepository` (`listSavedItems`, `isItemSaved`,
`saveItem`, `removeSavedItem`, `countSavedItems`). `saveItem` is an idempotent upsert on
`(userId, itemId)`: it returns the save that is stored afterwards (the new one, or the
pre-existing save); `countSavedItems` is the profile rollup (the exact number the member has
saved). The module
stores **no item content** — it imports content **types only** where it must name an item;
hydration and the published-item check happen at the composition root (§8 of
[library-slice.md](library-slice.md)).

### 2.12 Notification types (platform)

The cross-cutting notification contract — the port `identity` delivers password-reset codes
through. These types are **derived** — the module has no store. Defined in
`src/modules/platform/domain/notification-types.ts`.

`NotificationDestination` = `{ phoneNumber: string; email?: string }` — the recipient's contact
points.

`NotificationMessage` = `{ destination; subject; body }` — the plain message a channel sends.

`NotificationChannel` = `{ kind: "sms" | "email" | "log"; send(message: NotificationMessage):
Promise<void> }` — a channel skips itself when its required contact point is missing (the email
channel needs `destination.email`). The port is deliberately identity-agnostic (it carries only
contact points and text), so it can serve a future verification or moderation notification without
a new abstraction ([module-boundaries.md](module-boundaries.md) §5.2).

### 2.13 `Notification` (notifications)

The member inbox entry — an outcome a producer recorded for a member. Defined in
`src/modules/notifications/domain/notification-types.ts`.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (uuid), generated by the service |
| `recipientId` | `string` | The notified member; the inbox is scoped to this id |
| `type` | `"content_hidden" \| "report_resolved" \| "report_dismissed" \| "reply_posted" \| "verification_approved" \| "verification_rejected" \| "session_confirmed" \| "session_updated" \| "session_cancelled" \| "weekly_roundup"` | The outcome; each value has exactly one producer |
| `title` | `string` | Producer-written headline |
| `body` | `string` | Producer-written outcome text; never the moderation note, the moderator's identity, or the report's detail |
| `href` | `string` | The in-app link the inbox entry points at |
| `dedupeKey` | `string` | The item this entry is about; `(recipientId, dedupeKey)` is the idempotency identity |
| `readAt` | `string` (ISO) | Absent until the member marks it read |
| `createdAt` | `string` (ISO) | The list sort key (descending), then `id` descending |

Related types: `NotificationActor` (`{ id }`, resolved from identity at the composition root),
`CreateNotificationInput` (`{ recipientId, type, title, body, href, dedupeKey, destination? }` —
`destination` is **delivery-only** and never persisted), `ListNotificationsInput` (`{ limit? }`),
`ListNotificationsOptions` (`{ limit }`), `CreateNotificationResult`
(`{ notification, created }`), `NotificationStore`
(`{ notifications: Map<string, Notification> }`), and `NotificationRepository`
(`createNotification`, `listNotifications`, `getNotificationById`, `markNotificationRead`,
`markAllNotificationsRead`, `countUnread`). `createNotification` is an idempotent insert on
`(recipientId, dedupeKey)`: it returns the entry that is stored afterwards (the new one, or the
pre-existing one) and whether this call created it; delivery happens **only** for a created entry.
`countUnread(recipientId)` is a read-only count of the member's entries with no `readAt` — the
sidebar badge ([unread-badge-slice.md](unread-badge-slice.md) §5).
The entry stores **no contact point** — the destination is resolved through identity at the
composition root and passed as delivery-only data
([notifications-slice.md](notifications-slice.md) §5, §7).

The **weekly-roundups producer (W1.1)** widens this module with no new table and no schema change.
`Notification.type` gains `weekly_roundup`, and `notification-types.ts` adds four plain-data types
the producer composes from: `WeeklyDigestSection` (`{ heading, count, href }` — one block of the
digest), `WeeklyDigestActivity` (the week's activity injected **as data** — `publishedItems`,
`threads`, `replies`, and `sessions`, each carrying only the fields the digest reads, so the module
never imports `content`, `community`, or `sessions`), `WeeklyDigest` (`{ weekKey, title, body, href,
sections }`), and `ComposeWeeklyDigestInput` (`{ userId, now, activity }`). The digest's `weekKey`
comes from the pure `isoWeekKey(instant)` helper in `notification-weeks.ts`, which returns the
ISO-8601 week identity `YYYY-Www` (week 1 contains the first Thursday; the year is the **ISO
week-year**, so `2025-12-29` → `2026-W01`). The producer writes through the existing
`createNotification` path with `dedupeKey: weekly_roundup:<weekKey>`, so the existing
`(recipientId, dedupeKey)` idempotency makes it **at most one digest per member per ISO week**
([weekly-roundups-slice.md](weekly-roundups-slice.md) §5, §9.1).

### 2.14 `JournalClubSession` and `SessionRsvp` (sessions)

A scheduled live reading of a published research item, and a member's RSVP to it. Defined in
`src/modules/sessions/domain/session-types.ts`.

`SessionStatus` = `"scheduled" | "cancelled"`.

`JournalClubSession`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (uuid), generated by the service |
| `hostId` | `string` | The acting member who scheduled it (a `scholar` or `admin`); a bare id, no foreign key |
| `researchItemId` | `string` | The published research item the session is held on; a bare id, no foreign key — the item's title is resolved in the composition root at read time |
| `title` | `string` | Session title (≤ 200) |
| `description` | `string` | Session description (≤ 2000); `""` when omitted — never a copy of the item's abstract/summary/tags |
| `scheduledAt` | `string` (ISO) | The session instant; must be in the future at schedule/edit time |
| `durationMinutes` | `number` | Positive whole minutes; defaults to `60` when a schedule omits it |
| `location` | `string` | The room or join link (≤ 500) |
| `status` | `SessionStatus` | `scheduled` until cancelled |
| `createdAt` | `string` (ISO) | Set at schedule time |
| `updatedAt` | `string` (ISO) | Bumped on every edit or cancel |
| `cancelledAt` | `string` (ISO) | Absent until cancelled |

`RsvpStatus` = `"going" | "not_going"`.

`SessionRsvp`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (uuid); stable per `(sessionId, memberId)` — a repeat or an opposite choice updates the same row |
| `sessionId` | `string` | The session; a bare id, no foreign key |
| `memberId` | `string` | The member who RSVP'd; a bare id, no foreign key |
| `status` | `RsvpStatus` | The member's choice |
| `createdAt` | `string` (ISO) | Set on the first RSVP |
| `updatedAt` | `string` (ISO) | Bumped when the status flips |

Derived read shapes: `SessionSummary` = `JournalClubSession & { goingCount: number }` (the list
entry — never a registrant list). `SessionDetail` = `JournalClubSession & { goingCount: number;
callerRsvp?: RsvpStatus }` — the detail read returns a **count and the caller's own status only**,
never another member's identity ([journal-club-sessions-slice.md](journal-club-sessions-slice.md)
§7, §12).

Related types: `SessionActor` = `{ id; roles }` (resolved from identity at the composition root),
`CreateSessionInput` (`{ researchItemId, title, description?, scheduledAt, durationMinutes?,
location }`), `UpdateSessionInput` (every field optional), `SetRsvpInput` (`{ status }`),
`ListSessionsOptions` (`{ limit }`), `SessionStore`
(`{ sessions: Map<string, JournalClubSession>; rsvps: Map<string, SessionRsvp> }`), and
`SessionRepository` (`createSession`, `updateSession`, `listSessions`, `getSessionById`,
`getRsvpBySessionAndMember`, `upsertRsvp`, `listRsvpsBySessionId`). `upsertRsvp` is idempotent on
`(sessionId, memberId)`; `listSessions` derives each `goingCount` and returns the sessions by
`scheduledAt` ascending then `id` ascending, truncated to `limit`
([journal-club-sessions-slice.md](journal-club-sessions-slice.md) §5, §9).

### 2.15 Media types (media)

A batch of binary assets uploaded and mapped together, and the assets themselves. Defined in
`src/modules/media/domain/media-types.ts`. The module stores each asset's object **key** and
verified metadata, **never the bytes** — the bytes live in object storage (`ADR-003`).

`MediaAssetKind` = `"video" | "document" | "image" | "archive" | "other"` (derived from the content
type at batch time by `classifyContentType`, editable afterwards). `MediaAssetStatus` =
`"pending" | "uploaded" | "failed"`. `MediaBatchStatus` = `"draft" | "published" | "discarded"`
(`published`/`discarded` are terminal).

`MediaBatch`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (uuid), generated by the service |
| `ownerId` | `string` | The administrator who created the batch; a bare id, no foreign key |
| `label` | `string` | Defaults to `Ingestion · <n> files` |
| `status` | `MediaBatchStatus` | `draft` until published or discarded |
| `createdAt` | `string` (ISO) | Set at creation |
| `updatedAt` | `string` (ISO) | Bumped on the lifecycle write; the optimistic-concurrency token |
| `publishedAt` | `string` (ISO) | Absent until published |

`MediaAsset`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (uuid), generated by the service |
| `batchId` | `string` | The owning batch; a real foreign key (`ON DELETE CASCADE`) in storage |
| `filename` | `string` | The client-supplied original name (display + object-key suffix) |
| `contentType` | `string` | The declared MIME type |
| `sizeBytes` | `number` | The declared size at presign; reconciled to the **stored** size on verification |
| `objectKey` | `string` | The object-storage key; the unique identity of the object |
| `kind` | `MediaAssetKind` | The mapping, pre-filled by the classifier |
| `tags` | `string[]` | Operator-applied tags (≤ 20) |
| `status` | `MediaAssetStatus` | `pending` → `uploaded` \| `failed` |
| `createdAt` | `string` (ISO) | |
| `uploadedAt` | `string` (ISO) | Set when the object is verified in storage |

Derived read shapes: `MediaBatchSummary` = `MediaBatch & { assetCount; uploadedCount }` (the register
entry — the counts are derived, never stored); `MediaBatchDetail` = `{ batch; assets }` (the
workbench detail read).

Related types: `MediaActor` (`{ id; roles }`, resolved from identity at the composition root),
`MediaFileInput` (`{ filename, contentType, sizeBytes }`), `CreateBatchInput`
(`{ label?, files }`), `UpdateAssetInput` (`{ kind?, tags? }`), `MediaUploadTicket`
(`{ assetId, objectKey, uploadUrl, expiresIn }`), `CreateBatchResult` (`{ batch, assets, uploads }`),
`MediaStore` (`{ batches: Map<string, MediaBatch>; assets: Map<string, MediaAsset> }`), and
`MediaRepository` (`createBatch`, `getBatchById`, `listBatches`, `listAssetsByBatchId`,
`getAssetById`, `updateAsset`, `updateBatchIfUnchanged`). `updateBatchIfUnchanged(batch,
expectedUpdatedAt)` writes the batch only when the stored `updatedAt` still matches and returns
`false` on a lost race — the optimistic-concurrency guard
([media-ingestion-slice.md](media-ingestion-slice.md) §5, §9).

The **object-storage port** `ObjectStore` — the platform's first outbound-network boundary — is also
declared here: `presignPut(input)`, `presignGet(key, expiresInSeconds)`, `head(key)` (the
upload-verification read; `undefined` when absent), `remove(key)` (best-effort), and
`publicUrl(key)`. It is implemented by the in-memory driver and the R2 driver
([media-ingestion-slice.md](media-ingestion-slice.md) §5.2, §8).

### 2.16 `MemberPreferences` (settings)

A member's persisted account preferences — the display/behaviour choices the `/settings` page
edits. Defined in `src/modules/settings/domain/settings-types.ts`. The record stores **only**
preferences keyed by user id; the display name and email it edits alongside are the identity
module's (`UserProfile`, §2.1), not duplicated here.

`ArchiveTheme` = `"dark" | "light" | "system"` (the default is `dark`; `light`/`system` are
persisted but the app still renders the dark chrome — a live light theme is deferred,
[settings-slice.md](settings-slice.md) §4).

`MemberPreferences`:

| Field | Type | Notes |
| --- | --- | --- |
| `userId` | `string` | The owning member; the primary key (a bare id, no foreign key) |
| `theme` | `ArchiveTheme` | Default `dark` |
| `fontScale` | `number` | Body font size in px; default `16`, allowed `12`–`24` |
| `emailDispatch` | `boolean` | Email notifications; default `true` |
| `systemPush` | `boolean` | In-app push notifications; default `true` |
| `weeklyRoundups` | `boolean` | Weekly digest; default `false` |
| `screenReaderOptimized` | `boolean` | Screen-reader mode; default `false` |
| `updatedAt` | `string` (ISO) | Set on every write |

Related types: `SettingsActor` (`{ id; roles }`, resolved from identity at the composition
root), `UpdatePreferencesInput` (every preference field optional — a partial the service merges
over the current record), `WeeklyRoundupRecipient` (`{ userId, emailDispatch }` — one opted-in
recipient), `SettingsStore` (`{ preferences: Map<string, MemberPreferences> }`,
keyed by `userId`), and `SettingsRepository` (`getPreferences(userId)`,
`upsertPreferences(preferences)`, `listWeeklyRoundupRecipients()`). `getPreferences` returns
`undefined` for a member who has never saved; the service substitutes `createDefaultPreferences`
(§2.16 defaults, from `settings-config.ts`) so a first read is always a complete record
([settings-slice.md](settings-slice.md) §5, §9).

The **weekly-roundups producer (W1.1)** adds one read — `listWeeklyRoundupRecipients()`, exported
from `settings-service.ts` and served by the memory and Postgres repositories. It returns exactly
the members whose **stored** `weeklyRoundups` is `true`, each with their `emailDispatch`, so a
member who has never saved a row (and therefore still has the default `weeklyRoundups: false`) is
never a recipient: only an explicit opt-in counts. The read adds **no column and no migration** —
`member_preferences` already carried `weekly_roundups` and `email_dispatch`
([weekly-roundups-slice.md](weekly-roundups-slice.md) §4, §9.2).

### 2.17 `FeedbackSubmission` (feedback)

A member's submitted feedback — a message the archive team can triage. Defined in
`src/modules/feedback/domain/feedback-types.ts`. Unlike `MemberPreferences` (one row per member,
§2.16), a member may send many submissions, so the record has a surrogate `id` and records its
`authorId`; it stores only the member's message, the resolved category, and an optional contact email.

`FeedbackCategory` = `"bug" | "feature" | "general" | "accuracy"` (the Stitch "Share Your Thoughts"
select's four options; an omitted category defaults to `general`).

`FeedbackSubmission`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (a fresh `randomUUID` per submission) |
| `authorId` | `string` | The submitting member (a bare id, no foreign key) |
| `category` | `FeedbackCategory` | Defaults to `general` |
| `message` | `string` | Required, non-empty, at most 5000 characters |
| `contactEmail` | `string` (optional) | The contact address the member supplied; absent when left blank |
| `createdAt` | `string` (ISO) | The submit time |

Related types: `FeedbackActor` (`{ id; roles }`, resolved from identity at the composition root),
`CreateFeedbackInput` (`{ message; category?; email? }` — the payload as received; the wire field is
`email`, the stored field `contactEmail`), `FeedbackStore` (`{ submissions: FeedbackSubmission[] }`,
an append-only list), and `FeedbackRepository` (`createSubmission(submission)` — append and return).
The service resolves the category default (`DEFAULT_FEEDBACK_CATEGORY`) and rejects an invalid
submission with `FEEDBACK_VALIDATION_FAILED` rather than persisting it
([feedback-slice.md](feedback-slice.md) §5, §6, §9).

### 2.18 `CurriculumUnit` (curriculum)

A class-level curriculum unit an administrator curates — the syllabus entry behind `/admin/curriculum`
(§13). Defined in `src/modules/curriculum/domain/curriculum-types.ts`. Like `FeedbackSubmission` (§2.17)
a single curriculum holds many units, so the record has a surrogate `id` and records its `createdBy`;
it stores only the unit's title, class level, subject, an optional summary, and its curation status.

`CurriculumLevel` = `"class-6" | "class-7" | "class-8" | "class-9" | "class-10" | "ssc" | "hsc"` (the
Stitch select's seven class levels).

`CurriculumStatus` = `"draft" | "published"` (a unit is created `draft`; an administrator publishes it).

`CurriculumUnit`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (a fresh `randomUUID` per unit) |
| `title` | `string` | Required, non-empty, at most 160 characters |
| `level` | `CurriculumLevel` | The class level (`class_level` in SQL) |
| `subject` | `string` | Required, non-empty, at most 80 characters |
| `summary` | `string` (optional) | A short description; absent when left blank |
| `status` | `CurriculumStatus` | `draft` on create (`DEFAULT_CURRICULUM_STATUS`) |
| `createdBy` | `string` | The curating administrator (a bare id, no foreign key) |
| `createdAt` | `string` (ISO) | The create time |
| `updatedAt` | `string` (ISO) | Set on every write (including a status transition) |

Related types: `CurriculumActor` (`{ id; roles }`, resolved from identity at the composition root),
`CreateCurriculumUnitInput` (`{ title; level; subject; summary? }` — the create payload as received),
`UpdateCurriculumUnitInput` (`{ id; status }` — the transition payload as received),
`CurriculumStore` (`{ units: CurriculumUnit[] }`), and `CurriculumRepository` (`createUnit(unit)`,
`listUnits()`, `updateUnitStatus(id, status, updatedAt)`). The `canCurate` gate
(`curriculum-authorization.ts`) admits only the `admin` role, and the service rejects an invalid unit
with `CURRICULUM_VALIDATION_FAILED` and an unknown id with `CURRICULUM_NOT_FOUND`
([curriculum-slice.md](curriculum-slice.md) §5, §6, §9).

The **learning-path slice** adds no type, no column, and no repository method: the learner-facing
`/learning` page reads the same `CurriculumUnit` through a new **ungated** `listPublishedCurriculumUnits`
use case, which filters `listUnits()` to `status === "published"` and orders by class level then title
([learning-path-slice.md](learning-path-slice.md) §5–§6). The display labels (`CURRICULUM_LEVEL_LABELS`,
`levelLabel`) live in `curriculum-labels.ts` so the console and the page share one source.

### 2.19 `RevenueEntry` (payments)

A revenue entry an administrator books in the ledger — the income record behind `/admin/payments`
(§13). Defined in `src/modules/payments/domain/payment-types.ts`. Like `CurriculumUnit` (§2.18) a
ledger holds many entries, so the record has a surrogate `id` and records its `recordedBy`; it stores
only a label, a revenue stream, a whole-taka amount, and its settlement status.

`RevenueSource` = `"subscription" | "episode" | "sponsorship" | "licensing"` (the Stitch screen's four
income streams).

`RevenueStatus` = `"pending" | "settled"` (an entry is recorded `pending`; an administrator settles it).

`RevenueEntry`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (a fresh `randomUUID` per entry) |
| `label` | `string` | Required, non-empty, at most 160 characters |
| `source` | `RevenueSource` | The revenue stream (`source` in SQL) |
| `amount` | `number` | A positive whole number of BDT taka (`integer` in SQL — see §3.18) |
| `status` | `RevenueStatus` | `pending` on record (`DEFAULT_REVENUE_STATUS`) |
| `recordedBy` | `string` | The recording administrator (a bare id, no foreign key) |
| `recordedAt` | `string` (ISO) | The record time |
| `updatedAt` | `string` (ISO) | Set on every write (including a status transition) |

Related types: `PaymentActor` (`{ id; roles }`, resolved from identity at the composition root),
`RecordRevenueInput` (`{ label; source; amount }` — the record payload as received),
`SettleRevenueInput` (`{ id; status }` — the transition payload as received),
`RevenueStore` (`{ entries: RevenueEntry[] }`), and `RevenueRepository` (`createEntry(entry)`,
`listEntries()`, `updateEntryStatus(id, status, updatedAt)`). The `canManagePayments` gate
(`payment-authorization.ts`) admits only the `admin` role, and the service rejects an invalid entry
with `PAYMENT_VALIDATION_FAILED` and an unknown id with `PAYMENT_NOT_FOUND`
([payments-slice.md](payments-slice.md) §5, §6, §9).

### 2.20 `VideoProduction` (video)

A video production an administrator composes and tracks — the production record behind `/admin/video`.
Defined in `src/modules/video/domain/video-types.ts`. Like `RevenueEntry` (§2.19) the studio holds many
productions, so the record has a surrogate `id` and records its `createdBy`; it stores only a title, a
narration language, a distribution format, and its production status.

`VideoLanguage` = `"bn" | "en"` (the narration languages a production is made in).

`VideoFormat` = `"landscape" | "portrait" | "square"` (the distribution formats a production is
delivered in).

`VideoStatus` = `"queued" | "in_production" | "published"` (a production is created `queued`; an
administrator advances it through production, and reopens a published one back to `queued`).

`VideoProduction`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (a fresh `randomUUID` per production) |
| `title` | `string` | Required, non-empty, at most 160 characters |
| `language` | `VideoLanguage` | The narration language (`language` in SQL) |
| `format` | `VideoFormat` | The distribution format (`format` in SQL) |
| `status` | `VideoStatus` | `queued` on compose (`DEFAULT_VIDEO_STATUS`) |
| `createdBy` | `string` | The composing administrator (a bare id, no foreign key) |
| `createdAt` | `string` (ISO) | The create time |
| `updatedAt` | `string` (ISO) | Set on every write (including a status transition) |

Related types: `VideoActor` (`{ id; roles }`, resolved from identity at the composition root),
`CreateProductionInput` (`{ title; language; format }` — the compose payload as received),
`AdvanceProductionInput` (`{ id; status }` — the transition payload as received),
`VideoStore` (`{ productions: VideoProduction[] }`), and `VideoRepository` (`createProduction(production)`,
`listProductions()`, `updateProductionStatus(id, status, updatedAt)`). The `canManageVideo` gate
(`video-authorization.ts`) admits only the `admin` role, and the service rejects an invalid production
with `VIDEO_VALIDATION_FAILED` and an unknown id with `VIDEO_NOT_FOUND`
([video-studio-slice.md](video-studio-slice.md) §5, §6, §9).

### 2.21 `Announcement` (communications)

An announcement an administrator composes and publishes to a member segment — the record behind the
Broadcast Center (`/admin/communications`). Defined in
`src/modules/communications/domain/announcement-types.ts`. Like `VideoProduction` (§2.20) the center
holds many announcements, so the record has a surrogate `id` and records its `createdBy`; it stores
only a title, a body, a target segment, a delivery channel, and its lifecycle status.

`AnnouncementSegment` = `"all" | "scholars"` (the member segment an announcement targets).

`AnnouncementChannel` = `"in_app" | "email"` (the delivery channel the announcement names).

`AnnouncementStatus` = `"draft" | "published"` (an announcement is created `draft`; publishing fans it
out, and reopening a published one returns it to `draft`).

`Announcement`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Surrogate id (a fresh `randomUUID` per announcement) |
| `title` | `string` | Required, non-empty, at most 160 characters |
| `body` | `string` | Required, non-empty, at most 2000 characters |
| `segment` | `AnnouncementSegment` | The target segment (`segment` in SQL) |
| `channel` | `AnnouncementChannel` | The named delivery channel (`channel` in SQL) |
| `status` | `AnnouncementStatus` | `draft` on compose (`DEFAULT_ANNOUNCEMENT_STATUS`) |
| `createdBy` | `string` | The composing administrator (a bare id, no foreign key) |
| `createdAt` | `string` (ISO) | The create time |
| `updatedAt` | `string` (ISO) | Set on every write (including a status transition) |

Related types: `AnnouncementActor` (`{ id; roles }`, resolved from identity at the composition root),
`CreateAnnouncementInput` (`{ title; body; segment; channel }` — the compose payload as received),
`AdvanceAnnouncementInput` (`{ id; status }` — the transition payload as received),
`AnnouncementStore` (`{ announcements: Announcement[] }`), and `AnnouncementRepository`
(`createAnnouncement(announcement)`, `listAnnouncements()`,
`updateAnnouncementStatus(id, status, updatedAt)`). The `canManageCommunications` gate
(`announcement-authorization.ts`) admits only the `admin` role, and the service rejects an invalid
announcement with `COMMUNICATIONS_VALIDATION_FAILED` and an unknown id with `COMMUNICATIONS_NOT_FOUND`
([broadcast-center-slice.md](broadcast-center-slice.md) §5, §6, §9). Publishing additionally delivers
one `announcement` `Notification` per recipient in the target segment (de-duplicated by
`dedupeKey: announcement:<id>`), created at the composition root — the `communications` module itself
imports no other domain module.

### 2.22 `ActiveSessionSummary` (identity)

A session as its **owner** sees it on the Security settings screen — the read model behind
`GET /api/auth/sessions` and `/settings/security`. Like `PublicProfile` (§2.1) it is a projection of a
stored record, not a stored record itself: it is derived from the owner's own `AuthSessionRecord`s and
deliberately drops the refresh-token hash and the user id, so no token material or ownership key ever
reaches the client.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | The `AuthSessionRecord.id` |
| `createdAt` | `string` (ISO) | When the session started |
| `expiresAt` | `string` (ISO) | The refresh-token lifetime |
| `isCurrent` | `boolean` | `true` for the session the owner is using (from their access token) |

`listActiveSessions` returns only sessions that are neither revoked nor expired, newest first
([security-settings-slice.md](security-settings-slice.md) §5, §6.1).

### 2.23 `CalendarEvent` (operational-calendar)

A known regional demand event the operational calendar tracks — the record behind the `ADR-008`
operational calendar (`/api/operational-calendar/**`). Defined in
`src/modules/operational-calendar/domain/calendar-types.ts`. It carries exactly the fourteen §3 fields
and holds no personal data: `region` is geographical only and is never derived from user tracking.

`CalendarRecurrence` = `"none" | "annual" | "monthly" | "weekly" | "custom"`.

`CalendarConfidence` = `"low" | "medium" | "high"`, and `CalendarImpact` = `"low" | "medium" | "high"`.

`CalendarEvent`:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Stable identifier (a fresh `randomUUID` per event) |
| `name` | `string` | Human label, e.g. `Eid-ul-Fitr 2027` |
| `windowStart` | `string` (ISO) | Start of the expected demand window |
| `windowEnd` | `string` (ISO) | End of the window; must be after `windowStart` |
| `timezone` | `string` | An explicit IANA zone (default `Asia/Dhaka`), recorded not implied |
| `region` | `string` | Geographic scope, e.g. `BD`; never derived from user tracking |
| `recurrence` | `CalendarRecurrence` | |
| `recurrenceRule` | `string`, optional | Required when `recurrence != "none"` |
| `confidence` | `CalendarConfidence` | |
| `expectedImpact` | `CalendarImpact` | Scales the readiness lead time (`operational-calendar.md` §4) |
| `criticalPaths` | `string[]` | Defaults to `[]` |
| `expiresAt` | `string` (ISO), optional | Required for every ad-hoc (`recurrence: "none"`) event |
| `owner` | `string` | Who maintains the entry |
| `notes` | `string`, optional | Context / prior-year observations |

Related types: `OperationalCalendarActor` (`{ id; roles }`, resolved from identity at the composition
root), `CreateCalendarEventInput` (the §3 fields beyond `id`), `PreparationActionKind` =
`"warm_cache" | "warm_manifest" | "reduce_background_jobs"`, `PreparationAction` (`{ id; eventId; kind;
confirmedBy; note?; createdAt }` — a **record of a human-confirmed, reversible decision**, not an
automation), `RecordPreparationActionInput` (`{ eventId; kind; note? }`), `CalendarStore` (`{ events;
actions }`), and `CalendarRepository` (`createEvent`, `listEvents`, `findEventById`, `createAction`,
`listActionsByEvent`). `canManageCalendar` (`calendar-authorization.ts`) admits only the `admin` role.
The service rejects an invalid event with `CALENDAR_VALIDATION_FAILED` and an unknown id with
`CALENDAR_NOT_FOUND`. The readiness engine (`calendar-readiness.ts`) is not a stored record: it derives
each event's state from the §4 trigger rule (`readinessStart = windowStart − leadTime`, floor 24
hours) ([operational-calendar.md](operational-calendar.md) §3, §4, §5).

## 3. PostgreSQL Schema

The `auth_*` tables (§3.1–§3.3) are created by
`migrations/20260718222000_create_auth_identity_tables.cjs`; `content_items` (§3.4) by
`migrations/20261128090000_create_content_items.cjs`, with the authorship columns added by
`migrations/20261128100000_add_content_item_authorship.cjs` (see `content-authoring-slice.md`),
and `scholar_verifications` (§3.5) by
`migrations/20261128110000_create_scholar_verifications.cjs` (see
`scholar-verification-slice.md`), and `community_threads`/`community_replies` (§3.6–§3.7) by
`migrations/20261128120000_create_community_tables.cjs` (see `community-slice.md`), and
`saved_items` (§3.8) by `migrations/20261128130000_create_saved_items.cjs` (see
`library-slice.md`); the two member-author indexes that back the profile reads are added by
`migrations/20261128140000_add_member_author_indexes.cjs` (see `member-profile-slice.md`); the
community moderation columns (§3.6–§3.7) by
`migrations/20261128160000_add_community_moderation.cjs` (see `community-moderation-slice.md`);
and the two topic-browse indexes (§3.4, §3.6) by
`migrations/20261128170000_add_topic_browse_indexes.cjs` (see `topic-browse-slice.md`); the
nullable `auth_users.email` column (§3.1) by
`migrations/20261128180000_add_user_email.cjs` (see `password-reset-delivery-slice.md`); and
`community_reports` (§3.9) by `migrations/20261128190000_create_community_reports.cjs` (see
`member-reporting-slice.md`); and `notifications` (§3.10) by
`migrations/20261128200000_create_notifications.cjs` (see `notifications-slice.md`); and
`journal_club_sessions`/`session_rsvps` (§3.11–§3.12) by
`migrations/20261128230000_create_journal_club_sessions.cjs` (see
`journal-club-sessions-slice.md`); `media_batches`/`media_assets` (§3.13–§3.14) by
`migrations/20261129100000_create_media_tables.cjs` (see
[media-ingestion-slice.md](media-ingestion-slice.md)); `member_preferences` (§3.15) by
`migrations/20261129120000_create_member_preferences.cjs` (see
[settings-slice.md](settings-slice.md)); and `feedback_submissions` (§3.16) by
`migrations/20261129140000_create_feedback_submissions.cjs` (see
[feedback-slice.md](feedback-slice.md)); and `curriculum_units` (§3.17) by
`migrations/20261129160000_create_curriculum_units.cjs` (see
[curriculum-slice.md](curriculum-slice.md)); and `revenue_entries` (§3.18) by
`migrations/20261129170000_create_revenue_entries.cjs` (see
[payments-slice.md](payments-slice.md)); and `video_productions` (§3.19) by
`migrations/20261129180000_create_video_productions.cjs` (see
[video-studio-slice.md](video-studio-slice.md)); and `announcements` (§3.20) by
`migrations/20261129190000_create_announcements.cjs` (see
[broadcast-center-slice.md](broadcast-center-slice.md)); and `community_thread_votes` (§3.21) by
`migrations/20261129200000_create_community_thread_votes.cjs` (see
[community-ranking-slice.md](community-ranking-slice.md)); and `community_thread_saves` (§3.22) by
`migrations/20261129210000_create_community_thread_saves.cjs` (see
[thread-saves-slice.md](thread-saves-slice.md)); and `operational_calendar_events` /
`operational_calendar_actions` (§3.23–§3.24) by
`migrations/20261129220000_create_operational_calendar.cjs` (see
[operational-calendar.md](operational-calendar.md)).
Timestamps are stored as ISO-8601
`text` (not `timestamptz`) because the domain deals in ISO strings and SQLite-free
portability is preferred over database-side timezone arithmetic; `roles`, `tags`, `degrees`,
`affiliations`, `specializations`, and `languages` are `jsonb`.

### 3.1 `auth_users`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `phone_number` | `text` | not null, **unique** |
| `email` | `text` | nullable (added by `20261128180000_add_user_email.cjs`) |
| `display_name` | `text` | not null |
| `locale` | `text` | not null |
| `roles` | `jsonb` | not null |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `last_login_at` | `text` | nullable |
| `password_updated_at` | `text` | not null |
| `password_hash` | `text` | not null |

### 3.2 `auth_sessions`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `user_id` | `text` | not null, FK → `auth_users(id)` `ON DELETE CASCADE` |
| `refresh_token_hash` | `text` | not null |
| `created_at` | `text` | not null |
| `expires_at` | `text` | not null |
| `revoked_at` | `text` | nullable |

Index: `auth_sessions_user_id_idx` on `user_id` (supports "revoke all sessions for a user").

### 3.3 `auth_password_resets`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `user_id` | `text` | not null, FK → `auth_users(id)` `ON DELETE CASCADE` |
| `token_hash` | `text` | not null, **unique** |
| `created_at` | `text` | not null |
| `expires_at` | `text` | not null |
| `used_at` | `text` | nullable |

### 3.4 `content_items`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `abstract` | `text` | not null |
| `summary_bn` | `text` | not null |
| `source_language` | `text` | not null, default `en` |
| `tags` | `jsonb` | not null, default `[]` |
| `status` | `text` | not null, default `draft` |
| `source_url` | `text` | nullable |
| `published_at` | `text` | nullable |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `author_id` | `text` | nullable (existing seeded rows predate authoring) |
| `updated_by` | `text` | nullable |
| `review_note` | `text` | nullable (latest reviewer note; never public) |
| `reviewed_by` | `text` | nullable (the administrator who decided) |
| `submitted_at` | `text` | nullable (when the author last submitted) |
| `reviewed_at` | `text` | nullable (when the latest decision was recorded) |

The four review columns are added by `migrations/20261129090000_add_content_item_review.cjs`
(see `content-review-slice.md`); all are nullable and additive, so existing rows carry `null`s.

Index: `content_items_status_published_at_idx` on `(status, published_at)` to support the
list query. The list read is a keyset query — `WHERE status = 'published' ORDER BY
published_at DESC, id DESC` — with the cursor encoded as `"<publishedAt>|<id>"`. The
authoring view (`listItems`) reads every status ordered by `updated_at DESC, id DESC`; the
administrator review queue reads the same (`listItems`, optionally narrowed to one status,
`content-review-slice.md` §6.1).
Index: `content_items_author_id_published_at_idx` on `(author_id, published_at)` to support the
profile read (`WHERE author_id = $1 AND status = 'published' ORDER BY published_at DESC, id
DESC LIMIT $2`).
Index: `content_items_tags_gin_idx` — a **GIN** index on `tags` — to support the browse reads:
the tag search (`WHERE status = 'published' AND tags @> $1::jsonb ORDER BY published_at DESC,
id DESC LIMIT $2`) and the distinct-tag rollup
(`FROM content_items, jsonb_array_elements_text(tags) AS tag WHERE status = 'published' GROUP BY
tag ORDER BY count DESC, tag ASC`). Both come from
`migrations/20261128170000_add_topic_browse_indexes.cjs` (see `topic-browse-slice.md`).

### 3.5 `scholar_verifications`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `applicant_id` | `text` | not null |
| `status` | `text` | not null, default `draft` |
| `display_name` | `text` | not null |
| `degrees` | `jsonb` | not null, default `[]` |
| `affiliations` | `jsonb` | not null, default `[]` |
| `portfolio` | `text` | not null, default `''` |
| `specializations` | `jsonb` | not null, default `[]` |
| `languages` | `jsonb` | not null, default `[]` |
| `review_note` | `text` | nullable |
| `reviewed_by` | `text` | nullable |
| `submitted_at` | `text` | nullable |
| `reviewed_at` | `text` | nullable |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

Indexes: `scholar_verifications_applicant_id_idx` on `applicant_id` (**unique** — one
application per user, enforced at the database) and `scholar_verifications_status_submitted_at_idx`
on `(status, submitted_at)` to support the review queue. The queue reads
`WHERE status = $1 ORDER BY submitted_at DESC, id DESC`; there is no `applicant_id` FK to
`auth_users` (modules stay decoupled, and identity owns its own table).

### 3.6 `community_threads`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `author_id` | `text` | not null |
| `title` | `text` | not null |
| `body` | `text` | not null |
| `category` | `text` | not null, default `General` |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `moderation_state` | `text` | not null, default `visible` (`visible` \| `hidden`) |
| `locked` | `boolean` | not null, default `false` |
| `moderated_by` | `text` | nullable — moderator id, no cross-module FK |
| `moderated_at` | `text` | nullable |
| `moderation_note` | `text` | nullable |

Index: `community_threads_created_at_id_idx` on `(created_at, id)` to support the keyset list
(`WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC`). The cursor is the same
`"<createdAt>|<id>"` codec used by the content read path.
Index: `community_threads_author_id_created_at_idx` on `(author_id, created_at)` to support the
profile read (`WHERE author_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`).
Index: `community_threads_category_created_at_idx` on `(category, created_at)` to support the
category browse read (`WHERE moderation_state = 'visible' AND category = $1 ORDER BY created_at
DESC, id DESC LIMIT $2`) and the distinct-category rollup
(`WHERE moderation_state = 'visible' GROUP BY category ORDER BY count DESC, category ASC`); it
comes from `migrations/20261128170000_add_topic_browse_indexes.cjs` (see `topic-browse-slice.md`).
The member list adds `AND moderation_state = 'visible'`; the moderator queue omits it. The
columns are added by `migrations/20261128160000_add_community_moderation.cjs`, all additive and
defaulted, so existing rows backfill to `visible`/`false` with no rewrite
(`community-moderation-slice.md` §9).

### 3.7 `community_replies`

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `thread_id` | `text` | not null |
| `author_id` | `text` | not null |
| `body` | `text` | not null |
| `created_at` | `text` | not null |
| `moderation_state` | `text` | not null, default `visible` (`visible` \| `hidden`) |
| `moderated_by` | `text` | nullable |
| `moderated_at` | `text` | nullable |
| `moderation_note` | `text` | nullable |

Index: `community_replies_thread_id_created_at_idx` on `(thread_id, created_at)` to support the
per-thread reply read (`WHERE thread_id = $1 ORDER BY created_at ASC, id ASC`). The member read
adds `AND moderation_state = 'visible'`; the moderator read omits it. There is no
`thread_id`/`author_id` foreign key (matching the authorship and `applicant_id` columns —
modules stay decoupled).

### 3.8 `saved_items`

| Column | Type | Constraints |
| --- | --- | --- |
| `user_id` | `text` | not null |
| `item_id` | `text` | not null |
| `saved_at` | `text` | not null |

Composite primary key `(user_id, item_id)` — the pair is the identity of a save, so a duplicate
save is impossible at the database. Index `saved_items_user_id_saved_at_item_id_idx` on
`(user_id, saved_at, item_id)` to support the newest-first list
(`WHERE user_id = $1 ORDER BY saved_at DESC, item_id DESC LIMIT $2`). There is no
`user_id`/`item_id` foreign key (matching the other authored columns — modules stay decoupled);
the item's existence and published status are checked at save time by the composition root
(see `library-slice.md` §7). The save is an idempotent upsert
(`INSERT … ON CONFLICT (user_id, item_id) DO NOTHING`), and removal is a plain
`DELETE … WHERE user_id = $1 AND item_id = $2` whose affected-row count is the result.

### 3.9 `community_reports`

The member-filed report about a thread or reply, and its moderator triage state. Created by
`migrations/20261128190000_create_community_reports.cjs` (`member-reporting-slice.md` §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `reporter_id` | `text` | not null |
| `target_type` | `text` | not null (`thread` \| `reply`) |
| `target_id` | `text` | not null |
| `reason` | `text` | not null |
| `detail` | `text` | nullable |
| `status` | `text` | not null, default `open` (`open` \| `resolved` \| `dismissed`) |
| `created_at` | `text` | not null |
| `resolved_by` | `text` | nullable |
| `resolved_at` | `text` | nullable |
| `resolution_note` | `text` | nullable |

Index `community_reports_reporter_target_uidx` — **unique** on
`(reporter_id, target_type, target_id)`: the idempotency guarantee (one report per member per
item), so a repeat report is a no-op at the database, not only in the service
(`member-reporting-slice.md` §7, §9). Index `community_reports_status_created_at_idx` on
`(status, created_at, id)` to support the queue read
(`WHERE status = $1 ORDER BY created_at DESC, id DESC LIMIT $2`, satisfied by a backward index
scan then a limit). There is **no cross-table foreign key**: `reporter_id`, `target_id`, and
`resolved_by` store bare ids as `text` (matching `author_id`/`moderated_by`), and `target_id`
is polymorphic, so it cannot carry a single FK. The file is a brand-new table, so the migration
rewrites no existing row and adds no locks beyond the `create table`.

The write is an **idempotent insert**
(`INSERT … ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING`, then a select-back by
the same triple), so the reporter always receives the stored report whether it was just created
or already existed. Triage is a plain
`UPDATE … SET status = $1, resolved_by = $2, resolved_at = $3, resolution_note = $4 WHERE id = $5`.
Writing a report **never touches** `community_threads.moderation_state` /
`community_replies.moderation_state` — filing never auto-hides; only an explicit hide/restore
moderation action changes visibility (`member-reporting-slice.md` §7).

### 3.10 `notifications`

The member inbox entry recorded by a producer (a hidden item's author, a closed report's reporter,
a member who is part of a thread that received a new reply, or an applicant whose scholar
verification was decided). Created by
`migrations/20261128200000_create_notifications.cjs` (`notifications-slice.md` §9.1).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `recipient_id` | `text` | not null |
| `type` | `text` | not null (`content_hidden` \| `report_resolved` \| `report_dismissed` \| `reply_posted` \| `verification_approved` \| `verification_rejected` \| `session_confirmed` \| `session_updated` \| `session_cancelled`) |
| `title` | `text` | not null |
| `body` | `text` | not null |
| `href` | `text` | not null |
| `dedupe_key` | `text` | not null |
| `read_at` | `text` | nullable (set when the member marks it read) |
| `created_at` | `text` | not null |

Index `notifications_recipient_dedupe_uidx` — **unique** on `(recipient_id, dedupe_key)`: the
idempotency guarantee (one notification per member per item), so a repeated moderation call — or a
re-hide after a restore — is a no-op at the database, not only in the service
(`notifications-slice.md` §7, §9). Index `notifications_recipient_created_at_idx` on
`(recipient_id, created_at, id)` to support the newest-first inbox read
(`WHERE recipient_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`). There is **no cross-table
foreign key**: `recipient_id` stores a bare id as `text` (matching `author_id`/`reporter_id`).
The write is an **idempotent insert**
(`INSERT … ON CONFLICT (recipient_id, dedupe_key) DO NOTHING RETURNING …`, then a select-back by
the pair), so the service always learns the stored row and whether it was new (delivery happens
only when it was). Mark-read is `UPDATE … SET read_at = $1 WHERE id = $2 AND read_at IS NULL`;
mark-all-read is `UPDATE … WHERE recipient_id = $2 AND read_at IS NULL`, returning the affected
count. The unread badge is a read-only `SELECT COUNT(*) … WHERE recipient_id = $1 AND read_at IS
NULL`, reusing the recipient index prefix and adding no index
([unread-badge-slice.md](unread-badge-slice.md) §9). The file is a brand-new table, so the
migration rewrites no existing row.

### 3.11 `journal_club_sessions`

A scheduled live reading of a published research item, created by a `scholar`/`admin` host. Created
by `migrations/20261128230000_create_journal_club_sessions.cjs` (`journal-club-sessions-slice.md`
§9.2).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `host_id` | `text` | not null (bare id, no foreign key) |
| `research_item_id` | `text` | not null (bare id, no foreign key) |
| `title` | `text` | not null |
| `description` | `text` | not null (may be `""`) |
| `scheduled_at` | `text` | not null (ISO-8601) |
| `duration_minutes` | `integer` | not null |
| `location` | `text` | not null |
| `status` | `text` | not null (`scheduled` \| `cancelled`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `cancelled_at` | `text` | nullable (set on cancel) |

Index `journal_club_sessions_scheduled_at_idx` on `(scheduled_at, id)` to support the list read
(`ORDER BY scheduled_at ASC, id ASC LIMIT $1`). There is **no cross-table foreign key**:
`host_id`/`research_item_id` store bare ids as `text` (matching `author_id`/`recipient_id`). The
`update` statement writes the mutable columns — `title`, `description`, `scheduled_at`,
`duration_minutes`, `location`, `status`, `updated_at`, `cancelled_at`. The file is a brand-new
table, so the migration rewrites no existing row.

### 3.12 `session_rsvps`

A member's RSVP to a session — either going or not going. Created by
`migrations/20261128230000_create_journal_club_sessions.cjs` (`journal-club-sessions-slice.md` §9.2).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `session_id` | `text` | not null (bare id, no foreign key) |
| `member_id` | `text` | not null (bare id, no foreign key) |
| `status` | `text` | not null (`going` \| `not_going`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

Index `session_rsvps_session_member_uidx` — **unique** on `(session_id, member_id)`: the
idempotency guarantee (one RSVP per member per session), so a repeat or an opposite choice is an
`ON CONFLICT (session_id, member_id) DO UPDATE` of the same row rather than a second insert
(`journal-club-sessions-slice.md` §5, §9). Index `session_rsvps_session_status_idx` on
`(session_id, status)` to support the going count and the cancellation-recipient read. There is
**no cross-table foreign key**: `session_id`/`member_id` store bare ids as `text`.

### 3.13 `media_batches`

A batch of binary assets uploaded and mapped together — the unit the ingestion workbench operates on.
Created by `migrations/20261129100000_create_media_tables.cjs`
([media-ingestion-slice.md](media-ingestion-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `owner_id` | `text` | not null (bare id, no foreign key) |
| `label` | `text` | not null |
| `status` | `text` | not null, default `draft` (`draft` \| `published` \| `discarded`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `published_at` | `text` | nullable (set on publish) |

Index `media_batches_created_at_idx` on `(created_at, id)` to support the register read
(`ORDER BY created_at DESC, id DESC`). There is **no cross-table foreign key**: `owner_id` stores a
bare member id as `text` (matching `author_id`/`recipient_id`).

### 3.14 `media_assets`

A single binary asset belonging to a batch — the module stores the object *key* and its verified
metadata, never the bytes. Created by `migrations/20261129100000_create_media_tables.cjs`
([media-ingestion-slice.md](media-ingestion-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `batch_id` | `text` | not null, FK → `media_batches(id)` `ON DELETE CASCADE` |
| `filename` | `text` | not null |
| `content_type` | `text` | not null |
| `size_bytes` | `bigint` | not null — the 2 GiB ingestion ceiling overflows `integer` |
| `object_key` | `text` | not null |
| `kind` | `text` | not null, default `other` |
| `tags` | `jsonb` | not null, default `[]` |
| `status` | `text` | not null, default `pending` (`pending` \| `uploaded` \| `failed`) |
| `created_at` | `text` | not null |
| `uploaded_at` | `text` | nullable (set on verification) |

Indexes: `media_assets_batch_id_idx` on `(batch_id, created_at, id)` for the per-batch asset read;
`media_assets_object_key_uidx` — **unique** on `object_key`, so an object key resolves to exactly one
asset. `batch_id` **is** a real foreign key with `ON DELETE CASCADE` (an asset has no meaning without
its batch); the postgres `listBatches` derives `count(a.id)` and
`count(a.id) FILTER (WHERE a.status = 'uploaded')` over a `LEFT JOIN media_assets a ON a.batch_id =
b.id`, and `updateBatchIfUnchanged` issues `UPDATE media_batches SET … WHERE id = $1 AND updated_at =
$8` (the optimistic-concurrency guard). The file creates two brand-new tables, so the migration
rewrites no existing row.

### 3.15 `member_preferences`

A member's persisted account preferences — one row per member, keyed by the member id. Created by
`migrations/20261129120000_create_member_preferences.cjs` ([settings-slice.md](settings-slice.md)
§9).

| Column | Type | Constraints |
| --- | --- | --- |
| `user_id` | `text` | primary key (bare id, no foreign key) |
| `theme` | `text` | not null, default `dark` (`dark` \| `light` \| `system`) |
| `font_scale` | `integer` | not null, default `16` (`12`–`24`) |
| `email_dispatch` | `boolean` | not null, default `true` |
| `system_push` | `boolean` | not null, default `true` |
| `weekly_roundups` | `boolean` | not null, default `false` |
| `screen_reader_optimized` | `boolean` | not null, default `false` |
| `updated_at` | `text` | not null |

There is **no cross-table foreign key**: `user_id` stores a bare member id as `text` (matching
`author_id`/`recipient_id`). The table has a single-column `text` primary key but defines **no
secondary index** — every read is a primary-key lookup by `user_id`, and the postgres
`upsertPreferences` issues `INSERT … ON CONFLICT (user_id) DO UPDATE`. The migration creates one
brand-new table and rewrites no existing row.

### 3.16 `feedback_submissions`

A member's submitted feedback — one row per submission, keyed by a surrogate id. Created by
`migrations/20261129140000_create_feedback_submissions.cjs`
([feedback-slice.md](feedback-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `author_id` | `text` | not null (bare id, no foreign key) |
| `category` | `text` | not null (`bug` \| `feature` \| `general` \| `accuracy`) |
| `message` | `text` | not null |
| `contact_email` | `text` | nullable |
| `created_at` | `text` | not null |

There is **no cross-table foreign key**: `author_id` stores a bare member id as `text` (matching
`author_id`/`recipient_id`). The table has a single-column `text` primary key and defines **no
secondary index** — the slice has a write path only, and the postgres repository issues a single
`INSERT … RETURNING *`. The migration creates one brand-new table and rewrites no existing row.

### 3.17 `curriculum_units`

A class-level curriculum unit an administrator curates — one row per unit, keyed by a surrogate id.
Created by `migrations/20261129160000_create_curriculum_units.cjs`
([curriculum-slice.md](curriculum-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `class_level` | `text` | not null (`class-6` \| `class-7` \| `class-8` \| `class-9` \| `class-10` \| `ssc` \| `hsc`) |
| `subject` | `text` | not null |
| `summary` | `text` | nullable |
| `status` | `text` | not null (`draft` \| `published`) |
| `created_by` | `text` | not null (bare id, no foreign key) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

There is **no cross-table foreign key**: `created_by` stores a bare administrator id as `text`
(matching `author_id`/`owner_id`). The table has a single-column `text` primary key and defines **no
secondary index**; the postgres `listUnits` reads the roster newly-created-first
(`ORDER BY created_at DESC, id DESC`) and the `updateUnitStatus` issues
`UPDATE … WHERE id = $1 RETURNING …`. The migration creates one brand-new table and rewrites no
existing row.

### 3.18 `revenue_entries`

A revenue entry an administrator books in the ledger — one row per entry, keyed by a surrogate id.
Created by `migrations/20261129170000_create_revenue_entries.cjs`
([payments-slice.md](payments-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `label` | `text` | not null |
| `source` | `text` | not null (`subscription` \| `episode` \| `sponsorship` \| `licensing`) |
| `amount` | `integer` | not null (whole BDT taka, positive) |
| `status` | `text` | not null (`pending` \| `settled`) |
| `recorded_by` | `text` | not null (bare id, no foreign key) |
| `recorded_at` | `text` | not null |
| `updated_at` | `text` | not null |

There is **no cross-table foreign key**: `recorded_by` stores a bare administrator id as `text`
(matching `created_by`/`author_id`). `amount` is the one deliberate deviation from the ISO-`text`
convention — whole taka is naturally an integer, so the column is numeric rather than `text`; every
other column is `text`. The table has a single-column `text` primary key and defines **no secondary
index**; the postgres `listEntries` reads the ledger newest-recorded-first
(`ORDER BY recorded_at DESC, id DESC`) and the `updateEntryStatus` issues
`UPDATE … WHERE id = $1 RETURNING …`. The migration creates one brand-new table and rewrites no
existing row.

### 3.19 `video_productions`

A video production an administrator tracks — one row per production, keyed by a surrogate id.
Created by `migrations/20261129180000_create_video_productions.cjs`
([video-studio-slice.md](video-studio-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `title` | `text` | not null |
| `language` | `text` | not null (`bn` \| `en`) |
| `format` | `text` | not null (`landscape` \| `portrait` \| `square`) |
| `status` | `text` | not null (`queued` \| `in_production` \| `published`) |
| `created_by` | `text` | not null (bare id, no foreign key) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

There is **no cross-table foreign key**: `created_by` stores a bare administrator id as `text`
(matching `created_by`/`author_id`). Every column is `text`, matching the ISO-`text` convention —
this table has **no numeric column**. The table has a single-column `text` primary key and defines
**no secondary index**; the postgres `listProductions` reads the roster newest-created-first
(`ORDER BY created_at DESC, id DESC`) and the `updateProductionStatus` issues
`UPDATE … WHERE id = $1 RETURNING …`. The migration creates one brand-new table and rewrites no
existing row.

### 3.20 `announcements`

An announcement an administrator tracks — one row per announcement, keyed by a surrogate id.
Created by `migrations/20261129190000_create_announcements.cjs`
([broadcast-center-slice.md](broadcast-center-slice.md) §9).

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

There is **no cross-table foreign key**: `created_by` stores a bare administrator id as `text`
(matching `created_by`/`author_id`). Every column is `text`, matching the ISO-`text` convention —
this table has **no numeric column**. The table has a single-column `text` primary key and defines
**no secondary index**; the postgres `listAnnouncements` reads the history newest-created-first
(`ORDER BY created_at DESC, id DESC`) and the `updateAnnouncementStatus` issues
`UPDATE … WHERE id = $1 RETURNING …`. The migration creates one brand-new table and rewrites no
existing row.

### 3.21 `community_thread_votes`

A single member's vote on a single thread. Created by
`migrations/20261129200000_create_community_thread_votes.cjs`
([community-ranking-slice.md](community-ranking-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `thread_id` | `text` | not null |
| `voter_id` | `text` | not null |
| `value` | `integer` | not null (`1` or `-1`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |

Composite primary key `(thread_id, voter_id)` — the pair is the identity of a vote, so one member
holds at most one vote per thread and a duplicate is impossible at the database
(`community-ranking-slice.md` §5, §9). Index `community_thread_votes_voter_id_idx` on
`(voter_id, thread_id)` to support the per-voter read (the hub seeds each card's arrow state in one
query rather than one per card); the primary key already covers the `thread_id` lookup the score
aggregation uses. There is **no cross-table foreign key**: `thread_id` and `voter_id` store bare ids
as `text` (matching `author_id`/`moderated_by`), so modules stay decoupled. The write is an
**idempotent upsert**
(`INSERT … ON CONFLICT (thread_id, voter_id) DO UPDATE SET value = EXCLUDED.value,
updated_at = EXCLUDED.updated_at`) and clearing is a plain
`DELETE … WHERE thread_id = $1 AND voter_id = $2`; the thread's `score` is the correlated
`COALESCE((SELECT SUM(value) …), 0)::int` subquery added to the list/author/category reads. The
migration creates one brand-new table, so it rewrites no existing row.

### 3.22 `community_thread_saves`

A single member's bookmark on a single thread. Created by
`migrations/20261129210000_create_community_thread_saves.cjs`
([thread-saves-slice.md](thread-saves-slice.md) §9).

| Column | Type | Constraints |
| --- | --- | --- |
| `thread_id` | `text` | not null |
| `user_id` | `text` | not null |
| `saved_at` | `text` | not null |

Composite primary key `(thread_id, user_id)` — the pair is the identity of a save, so one member
holds at most one bookmark per thread and a duplicate is impossible at the database
(`thread-saves-slice.md` §5, §9). Index
`community_thread_saves_user_id_saved_at_thread_id_idx` on `(user_id, saved_at, thread_id)` to
support the per-user, newest-saved-first read (the hub seeds each card's save state in one query
rather than one per card, and `?saved=1` reads the same index); the primary key already covers the
`thread_id` lookup. There is **no cross-table foreign key**: `thread_id` and `user_id` store bare
ids as `text` (matching `author_id`/`voter_id`), so modules stay decoupled. The save is an
**idempotent write**
(`INSERT … ON CONFLICT (thread_id, user_id) DO NOTHING`, so a re-save keeps the original `saved_at`)
and clearing is a plain `DELETE … WHERE thread_id = $1 AND user_id = $2`. The migration creates one
brand-new table, so it rewrites no existing row.

### 3.23 `operational_calendar_events`

A known regional demand event on the `ADR-008` operational calendar — one row per event, keyed by a
surrogate id, one column per §3 field. Created by
`migrations/20261129220000_create_operational_calendar.cjs`
([operational-calendar.md](operational-calendar.md) §3, §10).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `name` | `text` | not null |
| `window_start` | `text` | not null |
| `window_end` | `text` | not null |
| `timezone` | `text` | not null (an explicit IANA zone) |
| `region` | `text` | not null (geographical only) |
| `recurrence` | `text` | not null (`none` \| `annual` \| `monthly` \| `weekly` \| `custom`) |
| `recurrence_rule` | `text` | nullable (required when `recurrence != 'none'`) |
| `confidence` | `text` | not null (`low` \| `medium` \| `high`) |
| `expected_impact` | `text` | not null (`low` \| `medium` \| `high`) |
| `critical_paths` | `text[]` | not null, default `'{}'` |
| `expires_at` | `text` | nullable (required for an ad-hoc event) |
| `owner` | `text` | not null |
| `notes` | `text` | nullable |

There is **no cross-table foreign key**: the calendar is internal operational data and holds no
personal data. Every column is `text` except `critical_paths`, which is a `text[]` (the one array
column in the schema, matching the domain's `string[]`). Index
`operational_calendar_events_window_start_idx` on `(window_start)` backs the list read's
`ORDER BY window_start ASC, id ASC`. The migration creates one brand-new table and rewrites no
existing row.

### 3.24 `operational_calendar_actions`

A recorded, human-confirmed, reversible preparation action taken for one calendar event (a
cache/manifest warm or a background-job reduction). Created by the same migration as §3.23
([operational-calendar.md](operational-calendar.md) §6, §10).

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `event_id` | `text` | not null |
| `kind` | `text` | not null (`warm_cache` \| `warm_manifest` \| `reduce_background_jobs`) |
| `confirmed_by` | `text` | not null (the administrator who confirmed it; bare id, no foreign key) |
| `note` | `text` | nullable |
| `created_at` | `text` | not null |

There is **no cross-table foreign key**: `event_id` and `confirmed_by` store bare ids as `text`, so
modules stay decoupled. Every column is `text`. Index `operational_calendar_actions_event_id_idx` on
`(event_id)` backs the per-event read's `WHERE event_id = $1 ORDER BY created_at ASC, id ASC`. A row
is a **record** of a decision, never an automation — the platform does not itself warm a cache or
manifest, or reduce jobs. The migration creates one brand-new table and rewrites no existing row.

### 3.25 Migration Operations

Managed by `node-pg-migrate` (config keys kebab-case, `single-transaction: true`). See
`docs/configuration.md` for commands. The auth migration's `down` drops the three tables in
dependent order (`auth_password_resets`, then the index, then `auth_sessions`, then
`auth_users`); the content migration's `down` drops the index, then `content_items`; the
authorship migration's `down` drops `author_id` and `updated_by`; the verification migration's
`down` drops both indexes, then `scholar_verifications`; the community migration's `down` drops
both indexes, then `community_replies`, then `community_threads`; the library migration's
`down` drops the index, then `saved_items`; the member-profile migration's `down` drops the two
author indexes (`community_threads_author_id_created_at_idx` then
`content_items_author_id_published_at_idx`) and touches no table; the community-moderation
migration's `down` drops the reply moderation columns before the thread moderation columns;
the topic-browse migration's `down` drops both browse indexes
(`community_threads_category_created_at_idx` then `content_items_tags_gin_idx`) and touches no
table; the email migration's `down` drops the `email` column from `auth_users` and touches no
other column; the community-reports migration's `down` drops `community_reports` (and with
it both of its indexes) and touches no other table; and the notifications migration's `down`
drops `notifications` (and with it both of its indexes) and touches no other table; and the
journal-club-sessions migration's `down` drops all three indexes
(`session_rsvps_session_status_idx`, then `session_rsvps_session_member_uidx`, then
`journal_club_sessions_scheduled_at_idx`), then `session_rsvps`, then `journal_club_sessions`;
and the content-review migration's `down` drops `review_note`, `reviewed_by`, `submitted_at`,
and `reviewed_at` from `content_items` and touches no other column; and the media-ingestion
migration's `down` drops all three indexes (`media_assets_object_key_uidx`, then
`media_assets_batch_id_idx`, then `media_batches_created_at_idx`), then `media_assets`, then
`media_batches`; and the member-preferences migration's `down` drops
`member_preferences` (a single table, no indexes) and touches no other table; and the
feedback-submissions migration's `down` drops `feedback_submissions` (a single table, no indexes)
and touches no other table; and the curriculum-units migration's `down` drops `curriculum_units`
(a single table, no indexes) and touches no other table; and the revenue-entries migration's `down`
drops `revenue_entries` (a single table, no indexes) and touches no other table; and the
video-productions migration's `down` drops `video_productions` (a single table, no indexes) and
touches no other table; and the announcements migration's `down` drops `announcements` (a single
table, no indexes) and touches no other table; and the community-thread-votes migration's `down`
drops `community_thread_votes` (and with it its single index) and touches no other table; and the
community-thread-saves migration's `down` drops the index
(`community_thread_saves_user_id_saved_at_thread_id_idx`) then `community_thread_saves`, and
touches no other table; and the operational-calendar migration's `down` drops both indexes
(`operational_calendar_actions_event_id_idx` then `operational_calendar_events_window_start_idx`),
then `operational_calendar_actions`, then `operational_calendar_events`, and touches no other table.

## 4. In-Memory Store

### 4.1 Identity store

Defined in `src/modules/identity/infrastructure/auth-store.ts`. `AuthStore` mirrors the
schema with four `Map`s:

| Map | Key → Value |
| --- | --- |
| `usersById` | `id` → `UserRecord` |
| `usersByPhone` | `phoneNumber` → `id` (the unique index) |
| `sessionsById` | `id` → `AuthSessionRecord` |
| `passwordResetById` | `id` → `PasswordResetRecord` |

`listSessionsByUserId` and `getPasswordResetByTokenHash` are linear scans over the maps,
which is correct at test scale. The store is cached on `globalThis` so hot reloads do not
lose data, and `resetAuthStoreForTesting()` replaces it between tests.

### 4.2 Content store

Defined in `src/modules/content/infrastructure/content-store.ts`. `ContentStore` holds a
single `items: Map<string, ResearchItem>` keyed by `id`. `listPublishedItems` filters to
`status === "published"`, sorts by `publishedAt`/`id` descending, applies the keyset cursor,
and slices to the requested limit; `getPublishedItemById` returns `undefined` for drafts or
unknown ids; `listPublishedItemsByAuthor` filters to one author's published items sorted by
`publishedAt`/`id` descending and truncates to the limit; `listDistinctPublishedTags` scans the
items, counts published items per tag, and returns `TagCount`s sorted by count descending then
tag ascending; `listPublishedItemsByTag` filters to published items carrying the exact tag,
sorted by `publishedAt`/`id` descending and truncated to the limit. The authoring methods
mirror the read path: `listItems` returns every status
sorted by `updatedAt`/`id` descending, `getItemById` returns drafts too, and
`updateItemIfUnchanged` writes only when the stored `updatedAt` matches the expected value
(returning `false` otherwise, which the service turns into a `409`). The same store serves the
administrator review path (`content-review-slice.md`): `listItems` is the queue and
`updateItemIfUnchanged` persists the review fields (`reviewNote`/`reviewedBy`/`submittedAt`/
`reviewedAt`) alongside a status change. Like the identity store
it is cached on `globalThis` (`__okkhorContentStore`) and replaced between tests by
`resetContentStoreForTesting()`.

### 4.3 Verification store

Defined in `src/modules/verification/infrastructure/verification-store.ts`.
`VerificationStore` holds a single `verifications: Map<string, ScholarVerification>` keyed by
`id`. `getByApplicantId` is a linear scan (correct at test scale), `listByStatus` filters by
`status` and sorts by `updatedAt`/`id` descending, and `updateIfUnchanged` writes only when the
stored `updatedAt` matches the expected value (returning `false` otherwise, which the service
turns into a `409`). Like the other stores it is cached on `globalThis`
(`__okkhorVerificationStore`) and replaced between tests by `resetVerificationStoreForTesting()`.

### 4.4 Community store

Defined in `src/modules/community/infrastructure/community-store.ts`. `CommunityStore` holds
five `Map`s: `threads: Map<string, CommunityThread>`, `replies: Map<string, CommunityReply>`,
`reports: Map<string, CommunityReport>` keyed by `id`,
`threadVotes: Map<string, ThreadVote>` keyed `${threadId}:${voterId}` (so one vote per member per
thread is structural, mirroring the composite primary key), and
`threadSaves: Map<string, ThreadSave>` keyed `${threadId}:${userId}` (one bookmark per member per
thread, mirroring its composite primary key). `listThreads` filters to visible threads unless
`includeHidden`, orders by the requested `sort` (`newest` sorts by `createdAt`/`id` descending and
applies the keyset cursor; `top` and `trending` are bounded leaderboards sorted by derived score
descending, `trending` also dropping threads older than the 7-day window), derives
`replyCount` by scanning the replies map, derives each thread's `score` by summing the votes map
(skipping the cursor and the `nextCursor` for the leaderboard sorts), and slices to the requested
limit (returning a
`nextCursor` while a further page remains). `listRepliesByThreadId` filters by `threadId` and
sorts ascending, omitting hidden replies unless `includeHidden`; `listThreadsByAuthor` filters
to one author's **visible** threads sorted by `createdAt`/`id` descending and derives
`replyCount` and `score` for each; `listDistinctCategories` counts **visible** threads per category and
returns `CategoryCount`s sorted by count descending then category ascending;
`listThreadsByCategory` returns one category's **visible** threads sorted by `createdAt`/`id`
descending with the same keyset cursor and derived `replyCount`/`score`. `getReplyById` returns a reply
in any state; `updateThreadModeration` and
`updateReplyModeration` overwrite the stored row's moderation columns. The reporting methods
mirror the persistence path: `createReport` scans the `reports` map for a matching
`(reporterId, targetType, targetId)` and returns the existing report if found (the in-memory
form of the unique index), `getReportById` looks a report up by id, `listReports` filters by
`status` (the queue passes `open`) and sorts by `createdAt`/`id` descending before slicing to
the limit, and `updateReport` overwrites the stored row's triage columns. The ranking methods
mirror the vote path: `setThreadVote` upserts the `${threadId}:${voterId}` entry (preserving the
existing `createdAt` when the member already had a vote), `clearThreadVote` deletes it,
`getThreadScore` sums the thread's votes, `listThreadVotesByVoter` returns the member's votes for
the given thread ids, and `listRecentReplies` filters to visible replies on visible threads, sorts
`createdAt`/`id` descending, pairs each with its thread, and truncates to the limit. The save methods
mirror the bookmark path: `setThreadSave` upserts the `${threadId}:${userId}` entry (preserving the
existing `savedAt` when the member already had a save, so a repeat is a no-op), `clearThreadSave`
deletes it, `listThreadSavesByUser` returns the member's saves for the given thread ids (the per-card
seed), and `listThreadsSavedByUser` filters to the member's saves on **visible** threads, orders by
`savedAt`/`threadId` descending, derives `replyCount`/`score` for each, and truncates to the limit.
Like the other stores
it is cached on `globalThis`
(`__okkhorCommunityStore`) and replaced between tests by `resetCommunityStoreForTesting()`.

### 4.5 Search read model (no store)

`search` has no store of its own. Its in-memory repository
(`src/modules/search/infrastructure/search-store.ts`) is a stateless projection: on each
`searchDocuments` call it reads `getMemoryContentRepository().listItems()` and
`getMemoryCommunityRepository().listThreads(...)`, filters them, and returns `SearchDocument`s.
It is cached on `globalThis` (`__okkhorMemorySearchRepository`) but holds no data, so it needs
no reset hook — resetting the content and community stores is enough.

### 4.6 Library store

Defined in `src/modules/library/infrastructure/library-store.ts`. `LibraryStore` holds a single
`saves: Map<string, SavedItem>` keyed `${userId}:${itemId}` — the pair is the save's identity,
mirroring the composite primary key. `listSavedItems` filters to the member's saves, sorts by
`savedAt` descending then `itemId` descending, and truncates to the requested limit;
`isItemSaved` is a map lookup; `saveItem` is an idempotent upsert that returns the pre-existing
save when the pair is already present; `countSavedItems` counts the member's saves (the profile
rollup). Like the other stores it is cached on `globalThis`
(`__okkhorLibraryStore` / `__okkhorMemoryLibraryRepository`) and replaced between tests by
`resetLibraryStoreForTesting()`.

### 4.7 Notifications store

Defined in `src/modules/notifications/infrastructure/notification-store.ts`.
`NotificationStore` holds a single `notifications: Map<string, Notification>` keyed by `id`.
`createNotification` scans for a matching `(recipientId, dedupeKey)` and returns the existing entry
if found (the in-memory form of the unique index), otherwise inserts and reports `created: true`;
`listNotifications` filters to the member's entries, sorts by `createdAt` descending then `id`
descending, and truncates to the limit; `getNotificationById` is a map lookup;
`markNotificationRead` sets `read_at` on an unread entry (returning the existing one unchanged when
already read); `markAllNotificationsRead` sets `read_at` on every unread entry of the member and
returns the count; `countUnread` scans the member's entries and counts those with no `read_at` (the
in-memory form of the badge's read-only count). Like the other stores it is cached on `globalThis`
(`__okkhorNotificationStore` / `__okkhorMemoryNotificationRepository`) and replaced between tests
by `resetNotificationStoreForTesting()`.

### 4.8 Sessions store

Defined in `src/modules/sessions/infrastructure/session-store.ts`. `SessionStore` holds two maps:
`sessions: Map<string, JournalClubSession>` and `rsvps: Map<string, SessionRsvp>`, both keyed by
`id`. `createSession`/`updateSession` are map writes; `listSessions` sorts the sessions by
`scheduledAt` ascending then `id` ascending, truncates to `limit`, and attaches a derived
`goingCount` (counted from the RSVP rows — never stored); `getSessionById` is a map lookup;
`getRsvpBySessionAndMember` scans for the `(sessionId, memberId)` pair; `upsertRsvp` updates the
existing row for that pair (keeping its `id`) or inserts a new one — the in-memory form of the
unique index; `listRsvpsBySessionId` filters the RSVP map. Like the other stores it is cached on
`globalThis` (`__okkhorSessionStore` / `__okkhorMemorySessionRepository`) and replaced between
tests by `resetSessionStoreForTesting()`.

### 4.9 Media store

Defined in `src/modules/media/infrastructure/media-store.ts`. `MediaStore` holds two maps:
`batches: Map<string, MediaBatch>` and `assets: Map<string, MediaAsset>`, both keyed by `id`.
`createBatch` writes the batch and its assets; `updateAsset` is an asset map write; `listBatches`
sorts newest-created first and attaches the derived `assetCount`/`uploadedCount`;
`listAssetsByBatchId` filters the asset map and sorts oldest-first (upload order);
`getBatchById`/`getAssetById` are map lookups; `updateBatchIfUnchanged` compares the stored
`updatedAt` before writing (returning `false` on a mismatch — the in-memory form of the
concurrency guard). Like the other stores it is cached on `globalThis`
(`__okkhorMediaStore` / `__okkhorMemoryMediaRepository`) and replaced between tests by
`resetMediaStoreForTesting()`. The **object store** has its own dev/test driver
(`memory-object-store.ts`): a process-global `Map` of object metadata (never bytes) with a
`simulateUpload(key, size)` / `has(key)` stand-in for the browser's direct `PUT`, cached on
`globalThis` (`__okkhorMemoryObjectStore`) and cleared by `resetMemoryObjectStoreForTesting()`
([media-ingestion-slice.md](media-ingestion-slice.md) §5.2, §9.3).

### 4.10 Settings store

Defined in `src/modules/settings/infrastructure/settings-store.ts`. `SettingsStore` holds a single
`preferences: Map<string, MemberPreferences>` keyed by `userId`. `getPreferences` is a map lookup
(returning `undefined` for a member who has never saved) and `upsertPreferences` is a map write
(the in-memory form of `INSERT … ON CONFLICT (user_id) DO UPDATE`). Like the other stores it is
cached on `globalThis` (`__okkhorSettingsStore` / `__okkhorMemorySettingsRepository`) and replaced
between tests by `resetSettingsStoreForTesting()` ([settings-slice.md](settings-slice.md) §9).

### 4.11 Feedback store

Defined in `src/modules/feedback/infrastructure/feedback-store.ts`. `FeedbackStore` holds a single
`submissions: FeedbackSubmission[]` — an **append-only** list — and `createSubmission` pushes the
record and returns it (the in-memory form of the postgres `INSERT … RETURNING *`). Like the other
stores it is cached on `globalThis` (`__okkhorFeedbackStore` / `__okkhorMemoryFeedbackRepository`) and
replaced between tests by `resetFeedbackStoreForTesting()` ([feedback-slice.md](feedback-slice.md) §9).

### 4.12 Curriculum store

Defined in `src/modules/curriculum/infrastructure/curriculum-store.ts`. `CurriculumStore` holds a single
`units: CurriculumUnit[]`; `createUnit` pushes the record, `listUnits` returns a copy (the in-memory form
of `ORDER BY created_at DESC, id DESC`), and `updateUnitStatus` finds the matching record, mutates its
status and update time, and returns `undefined` when no id matches (the in-memory form of
`UPDATE … RETURNING`). Like the other stores it is cached on `globalThis`
(`__okkhorCurriculumStore` / `__okkhorMemoryCurriculumRepository`) and replaced between tests by
`resetCurriculumStoreForTesting()` ([curriculum-slice.md](curriculum-slice.md) §9).

### 4.13 Revenue store

Defined in `src/modules/payments/infrastructure/payment-store.ts`. `RevenueStore` holds a single
`entries: RevenueEntry[]`; `createEntry` pushes the record, `listEntries` returns a copy (the in-memory
form of `ORDER BY recorded_at DESC, id DESC`), and `updateEntryStatus` finds the matching record,
mutates its status and update time, and returns `undefined` when no id matches (the in-memory form of
`UPDATE … RETURNING`). Like the other stores it is cached on `globalThis`
(`__okkhorRevenueStore` / `__okkhorMemoryRevenueRepository`) and replaced between tests by
`resetRevenueStoreForTesting()` ([payments-slice.md](payments-slice.md) §9).

### 4.14 Video store

Defined in `src/modules/video/infrastructure/video-store.ts`. `VideoStore` holds a single
`productions: VideoProduction[]`; `createProduction` pushes the record, `listProductions` returns a
copy (the in-memory form of `ORDER BY created_at DESC, id DESC`), and `updateProductionStatus` finds
the matching record, mutates its status and update time, and returns `undefined` when no id matches
(the in-memory form of `UPDATE … RETURNING`). Like the other stores it is cached on `globalThis`
(`__okkhorVideoStore` / `__okkhorMemoryVideoRepository`) and replaced between tests by
`resetVideoStoreForTesting()` ([video-studio-slice.md](video-studio-slice.md) §9).

### 4.15 Communications store

Defined in `src/modules/communications/infrastructure/announcement-store.ts`. `AnnouncementStore`
holds a single `announcements: Announcement[]`; `createAnnouncement` pushes the record,
`listAnnouncements` returns a copy (the in-memory form of `ORDER BY created_at DESC, id DESC`), and
`updateAnnouncementStatus` finds the matching record, mutates its status and update time, and returns
`undefined` when no id matches (the in-memory form of `UPDATE … RETURNING`). Like the other stores it
is cached on `globalThis` (`__okkhorAnnouncementStore` / `__okkhorMemoryAnnouncementRepository`) and
replaced between tests by `resetAnnouncementStoreForTesting()`
([broadcast-center-slice.md](broadcast-center-slice.md) §9).

### 4.16 Operational calendar store

Defined in `src/modules/operational-calendar/infrastructure/calendar-store.ts`. `CalendarStore` holds
two arrays, `events: CalendarEvent[]` and `actions: PreparationAction[]`; `createEvent` pushes an
event, `listEvents` returns `events` sorted by `windowStart` then `id` ascending (the in-memory form
of `ORDER BY window_start ASC, id ASC`), `findEventById` returns the match or `undefined` (the
in-memory form of the lookup the record-action use case needs), `createAction` pushes an action, and
`listActionsByEvent` returns the matching actions sorted by `createdAt` then `id` ascending. Like the
other stores it is cached on `globalThis` (`__okkhorOperationalCalendarStore` /
`__okkhorMemoryOperationalCalendarRepository`) and replaced between tests by
`resetOperationalCalendarStoreForTesting()` ([operational-calendar.md](operational-calendar.md) §10).

## 5. Persistence Driver Selection

### 5.1 Auth repository

`src/modules/identity/infrastructure/auth-repository.ts` is the single decision point:

```
AUTH_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `AuthRepository` interface (11 methods). Application code
never imports a concrete implementation — it calls `getAuthRepository()`.

### 5.2 Ephemeral store (rate-limit counters)

`src/modules/platform/infrastructure/ephemeral-store.ts` follows the same pattern for the
`ADR-005` boundary:

```
EPHEMERAL_STORAGE_DRIVER = auto | memory | redis   (default: auto)
  memory → in-process counters
  redis  → Redis INCR + EXPIRE
  auto   → NODE_ENV === "test"       → memory
           else REDIS_URL present    → redis
           else                      → memory
```

Unlike the auth repository, a missing Redis is **not** an error: the store is optional by
design, and losing it degrades behaviour (rate limits become per-instance and best-effort)
rather than losing durable data. The interface is intentionally tiny:
`increment(key, windowSeconds)`.

### 5.3 PostgreSQL connection

`src/modules/platform/infrastructure/postgres-config.ts` holds the shared pool config and
reads pool settings from the environment:
`DB_POOL_MAX` (default 10), `DB_POOL_IDLE_TIMEOUT_MS` (10 000),
`DB_POOL_CONNECTION_TIMEOUT_MS` (5 000), `DB_POOL_MAX_USES` (7 500), and
`allowExitOnIdle` in non-production.

### 5.4 Content repository

`src/modules/content/infrastructure/content-repository.ts` is the single decision point for
the `content` module, using its own driver variable:

```
CONTENT_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `ContentRepository` interface. Application code calls
`getContentRepository()`; the driver is independent of `AUTH_STORAGE_DRIVER` so the two
modules can be pointed at different stores. The postgres browse reads are the tag search
(`tags @> $1::jsonb`, backed by the `content_items_tags_gin_idx` GIN index) and the
distinct-tag rollup (`jsonb_array_elements_text(tags)` grouped by tag) added by
`topic-browse-slice.md`.

### 5.5 Verification repository

`src/modules/verification/infrastructure/verification-repository.ts` is the single decision
point for the `verification` module, using its own driver variable:

```
VERIFICATION_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `VerificationRepository` interface. Application code calls
`getVerificationRepository()`; the driver is independent of `AUTH_STORAGE_DRIVER` and
`CONTENT_STORAGE_DRIVER`. The postgres `updateIfUnchanged` issues
`UPDATE … WHERE id = $1 AND updated_at = $n` and returns whether exactly one row matched.

### 5.6 Community repository

`src/modules/community/infrastructure/community-repository.ts` is the single decision point for
the `community` module, using its own driver variable:

```
COMMUNITY_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `CommunityRepository` interface. Application code calls
`getCommunityRepository()`; the driver is independent of the other modules' drivers. The
postgres list read is a keyset query with a correlated subquery for `replyCount`, and writes use
`INSERT … ON CONFLICT (id) DO UPDATE`. Moderation follows `community-moderation-slice.md` §9:
the member list/reply reads add `moderation_state = 'visible'` (the moderator reads omit it), the
`replyCount` subquery filters visible replies, and `updateThreadModeration`/`updateReplyModeration`
issue `UPDATE … SET moderation_state = $1, locked = $2, moderated_by = $3, moderated_at = $4,
moderation_note = $5 WHERE id = $6` (the reply form without `locked`). The postgres browse reads
added by `topic-browse-slice.md` are always visible-only: the category list
(`WHERE moderation_state = 'visible' AND category = $1`, with the same keyset cursor and
correlated visible `replyCount` subquery, backed by `community_threads_category_created_at_idx`)
and the distinct-category rollup (`WHERE moderation_state = 'visible' GROUP BY category`).
The ranking additions (`community-ranking-slice.md` §9) keep the same shape: the list/author/
category reads now select the derived `score` via a correlated
`COALESCE((SELECT SUM(value) FROM community_thread_votes WHERE thread_id = t.id), 0)::int`
subquery alongside `reply_count`, `listThreads` orders by score descending for the `top` sort (and
adds `t.created_at >= $n` for the `trending` window), while `setThreadVote` is the idempotent
upsert `INSERT … ON CONFLICT (thread_id, voter_id) DO UPDATE`, `clearThreadVote` a plain `DELETE`,
`getThreadScore` a single `SUM`, `listThreadVotesByVoter` a `voter_id = $1 AND thread_id =
ANY($2::text[])` select, and `listRecentReplies` a `community_replies ⨝ community_threads` join
filtered to visible rows on both sides, ordered `created_at DESC, id DESC` and limited.
The save additions (`thread-saves-slice.md` §9) keep the same shape: `setThreadSave` is the
idempotent `INSERT … ON CONFLICT (thread_id, user_id) DO NOTHING` (so a re-save keeps the original
`saved_at`), `clearThreadSave` a plain `DELETE`, `listThreadSavesByUser` a `user_id = $1 AND
thread_id = ANY($2::text[])` select, and `listThreadsSavedByUser` a
`community_thread_saves ⨝ community_threads` join filtered to visible threads, ordered
`saved_at DESC, thread_id DESC` and limited (backed by
`community_thread_saves_user_id_saved_at_thread_id_idx`).

### 5.7 Search repository

`src/modules/search/infrastructure/search-repository.ts` is the single decision point for the
`search` module, using its own driver variable:

```
SEARCH_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `SearchRepository` interface (a single `searchDocuments`
method). Application code calls `getSearchRepository()`; the driver is independent of the other
modules' drivers. Because `search` is read-only, the postgres implementation issues only
`SELECT`s — an `ILIKE`-per-token predicate ANDed together over `content_items`
(`status = 'published'`) and `community_threads`, with `tags @> $n::jsonb` for the research tag
filter and `category = $n` for the thread category filter.

### 5.8 Summarization provider selection

`src/modules/summarization/infrastructure/summary-provider.ts` is the single decision point for
the `summarization` module, using its own driver variable:

```
AI_SUMMARY_DRIVER = auto | fake | gemini   (default: auto)
  fake   → deterministic fake provider (no network)
  gemini → Google Gemini generateContent provider
  auto   → NODE_ENV === "test"          → fake
             else GEMINI_API_KEY present → gemini
             else                       → throw AI_UNAVAILABLE (misconfiguration)
```

This module has **no repository and no store**: the selector resolves a `SummaryProvider`, and
application code calls `getSummaryProvider()` (or `summarizeResearchItem`). The provider
credential (`GEMINI_API_KEY`) is read only in `infrastructure`. Unlike the storage drivers above,
`auto` without a credential throws `AI_UNAVAILABLE` (503) at call time rather than at import.

### 5.9 Library repository

`src/modules/library/infrastructure/library-repository.ts` is the single decision point for the
`library` module, using its own driver variable:

```
LIBRARY_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `LibraryRepository` interface. Application code calls
`getLibraryRepository()`; the driver is independent of the other modules' drivers. The postgres
`saveItem` issues `INSERT … ON CONFLICT (user_id, item_id) DO NOTHING RETURNING …` and falls
back to a `SELECT` for the stored row when the insert was a no-op (the idempotent re-save).

### 5.10 Notifications repository

`src/modules/notifications/infrastructure/notification-repository.ts` is the single decision point
for the `notifications` module, using its own driver variable:

```
NOTIFICATIONS_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `NotificationRepository` interface. Application code calls
`getNotificationRepository()`; the driver is independent of the other modules' drivers. The
postgres `createNotification` issues `INSERT … ON CONFLICT (recipient_id, dedupe_key) DO NOTHING
RETURNING …` and falls back to a `SELECT` for the stored row when the insert was a no-op (the
idempotent repeat). The postgres `countUnread` issues a single
`SELECT COUNT(*) … WHERE recipient_id = $1 AND read_at IS NULL`
([unread-badge-slice.md](unread-badge-slice.md) §9).

### 5.11 Notification channels (platform)

`src/modules/platform/infrastructure/notification-channel.ts` is the single decision point for the
cross-cutting notification port, using its own driver variable and mirroring the summarization
selector (§5.8):

```
NOTIFICATION_CHANNEL_DRIVER = auto | log | sms | email | sms+email   (default: auto)
  log        → the dev/test channel (records the message, no network)
  sms        → the SMS gateway channel
  email      → the email gateway channel
  sms+email  → both gateway channels
  auto       → NODE_ENV === "test"                     → [log]
               else every channel whose gateway URL is set → [sms?, email?]
               else NODE_ENV !== "production"           → [log]
               else                                     → []  (no channels)
```

The selector returns the resolved `NotificationChannel[]`; the identity use case
(`requestPasswordReset`) sends through all of them with per-channel failure isolation, and — since
the notifications slice — the `notifications` producers do the same through `createNotification`
(§2.13), resolving the recipient's contact points at the composition root via identity's
`getNotificationDestinationById`. Unlike the
storage drivers, the notification channels have **no repository and no store** — the `log` channel
records the last message on `globalThis` (with a `reset…ForTesting()` hook) purely so tests can
assert delivery without a network call. Each gateway channel POSTs a small JSON body with a bearer
header and aborts on its timeout (`NOTIFICATION_*_TIMEOUT_MS`), reading its credentials only in
`infrastructure` ([configuration.md](../configuration.md)).

### 5.12 Sessions repository

`src/modules/sessions/infrastructure/session-repository.ts` is the single decision point for the
`sessions` module, using its own driver variable:

```
SESSIONS_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `SessionRepository` interface. Application code calls
`getSessionRepository()`; the driver is independent of the other modules' drivers. The postgres
`listSessions` derives the going count in SQL —
`COUNT(r.member_id) FILTER (WHERE r.status = 'going') AS going_count` over a
`LEFT JOIN session_rsvps r ON r.session_id = s.id`, `GROUP BY s.id`, ordered by
`scheduled_at ASC, id ASC` — and the postgres `upsertRsvp` issues
`INSERT … ON CONFLICT (session_id, member_id) DO UPDATE SET status = EXCLUDED.status, updated_at =
EXCLUDED.updated_at RETURNING …` (the idempotent repeat)
([journal-club-sessions-slice.md](journal-club-sessions-slice.md) §9).

### 5.13 Media metadata repository and object store

The media-ingestion slice has **two** boundaries, each with its own selector.

`src/modules/media/infrastructure/media-repository.ts` selects the metadata repository exactly like
the other modules:

```
MEDIA_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

`src/modules/media/infrastructure/object-store.ts` selects the object store (`ADR-003`), the
platform's first outbound-network boundary:

```
MEDIA_OBJECT_DRIVER = auto | memory | r2   (default: auto)
  memory   → memory object store (dev/test; metadata only)
  r2       → R2 driver; throws fast if R2_ACCOUNT_ID / R2_ACCESS_KEY_ID /
             R2_SECRET_ACCESS_KEY / R2_BUCKET are not all set
  auto     → NODE_ENV === "test"          → memory
             else R2 fully configured     → r2
             else                         → memory
```

Both implementations satisfy the `ObjectStore` interface. The R2 driver
(`r2-object-store.ts`) signs URLs through R2's `S3-compatible` API in the `auto` region using the
hand-rolled SigV4 presigner (`sigv4.ts`) — no `@aws-sdk/*` dependency — and performs only a signed
`HEAD` (verify) and a signed `DELETE` (remove); `presignPut`/`presignGet` are pure URL construction.
The credentials are read only here, never returned to the caller
([media-ingestion-slice.md](media-ingestion-slice.md) §5.2, §7, §9.3).

### 5.14 Settings repository

`src/modules/settings/infrastructure/settings-repository.ts` is the single decision point for the
`settings` module, using its own driver variable:

```
SETTINGS_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `SettingsRepository` interface (`getPreferences`,
`upsertPreferences`). Application code calls `getSettingsRepository()`; the driver is independent
of the other modules' drivers. Like the `library` module the `auto` fallback **throws** on a
missing `DATABASE_URL` outside tests rather than silently degrading
([settings-slice.md](settings-slice.md) §5.14, §9).

### 5.15 Feedback repository

`src/modules/feedback/infrastructure/feedback-repository.ts` is the single decision point for the
`feedback` module, using its own driver variable:

```
FEEDBACK_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `FeedbackRepository` interface (`createSubmission`). Application
code calls `getFeedbackRepository()`; the driver is independent of the other modules' drivers. Like
the `settings` module the `auto` fallback **throws** on a missing `DATABASE_URL` outside tests rather
than silently degrading ([feedback-slice.md](feedback-slice.md) §5, §9).

### 5.16 Curriculum repository

`src/modules/curriculum/infrastructure/curriculum-repository.ts` is the single decision point for the
`curriculum` module, using its own driver variable:

```
CURRICULUM_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `CurriculumRepository` interface (`createUnit`, `listUnits`,
`updateUnitStatus`). Application code calls `getCurriculumRepository()`; the driver is independent of
the other modules' drivers. Like the `feedback` module the `auto` fallback **throws** on a missing
`DATABASE_URL` outside tests rather than silently degrading ([curriculum-slice.md](curriculum-slice.md)
§5, §9).

### 5.17 Revenue repository

`src/modules/payments/infrastructure/payment-repository.ts` is the single decision point for the
`payments` module, using its own driver variable:

```
PAYMENTS_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `RevenueRepository` interface (`createEntry`, `listEntries`,
`updateEntryStatus`). Application code calls `getRevenueRepository()`; the driver is independent of
the other modules' drivers. Like the `curriculum` module the `auto` fallback **throws** on a missing
`DATABASE_URL` outside tests rather than silently degrading ([payments-slice.md](payments-slice.md)
§5, §9).

### 5.18 Video repository

`src/modules/video/infrastructure/video-repository.ts` is the single decision point for the
`video` module, using its own driver variable:

```
VIDEO_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `VideoRepository` interface (`createProduction`, `listProductions`,
`updateProductionStatus`). Application code calls `getVideoRepository()`; the driver is independent of
the other modules' drivers. Like the `payments` module the `auto` fallback **throws** on a missing
`DATABASE_URL` outside tests rather than silently degrading ([video-studio-slice.md](video-studio-slice.md)
§5, §9).

### 5.19 Communications repository

`src/modules/communications/infrastructure/announcement-repository.ts` is the single decision point for
the `communications` module, using its own driver variable:

```
COMMUNICATIONS_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `AnnouncementRepository` interface (`createAnnouncement`,
`listAnnouncements`, `updateAnnouncementStatus`). Application code calls
`getAnnouncementRepository()`; the driver is independent of the other modules' drivers. Like the
`video` module the `auto` fallback **throws** on a missing `DATABASE_URL` outside tests rather than
silently degrading ([broadcast-center-slice.md](broadcast-center-slice.md) §5, §9).

### 5.20 Operational calendar repository

`src/modules/operational-calendar/infrastructure/calendar-repository.ts` is the single decision point
for the `operational-calendar` module, using its own driver variable:

```
OPERATIONAL_CALENDAR_STORAGE_DRIVER = auto | memory | postgres   (default: auto)
  memory   → memory repository
  postgres → postgres repository
  auto     → NODE_ENV === "test"        → memory
             else DATABASE_URL present  → postgres
             else                       → throw (misconfiguration)
```

Both implementations satisfy the `CalendarRepository` interface (`createEvent`, `listEvents`,
`findEventById`, `createAction`, `listActionsByEvent`). Application code calls
`getOperationalCalendarRepository()`; the driver is independent of the other modules' drivers. Like
the other storage modules the `auto` fallback **throws** on a missing `DATABASE_URL` outside tests
rather than silently degrading ([operational-calendar.md](operational-calendar.md) §10).

## 6. Data Classification and Handling

| Data | Classification | Handling rule |
| --- | --- | --- |
| `password_hash` | secret | bcryptjs, 12 salt rounds; never returned |
| `refresh_token_hash` | secret-derived | SHA-256; raw token only in the cookie |
| `token_hash` (reset) | secret-derived | SHA-256 of the 6-digit code; the plaintext exists only in the delivery call (and the dev-only `log` preview) |
| `phone_number` | personal | Stored normalized; hashed before use in any rate-limit key |
| `email` | personal | Stored as-is; a secondary recovery contact, returned only to its owner, never in `PublicProfile` |
| Member preferences | personal | Stored per member; returned only to their owner (`GET /api/settings`); carry no contact point and no credential |
| Feedback submissions | personal | Stored per member and attributable to their author; append-only and not readable through any surface this slice adds |
| Curriculum units | internal | Administrative syllabus content; admin-only at every boundary and attributable to the curating administrator; carry no credential and no personal data |
| Revenue entries | internal | Administrative financial records; admin-only at every boundary and attributable to the recording administrator; carry no credential and no personal data |
| Video productions | internal | Administrative production records; admin-only at every boundary and attributable to the composing administrator; carry no credential, no personal data, and no media |
| Announcements | internal | Administrative broadcast records; admin-only at every boundary and attributable to the composing administrator; publishing delivers a notification to each segment recipient, so a member sees only the announcement text addressed to them, never the roster of recipients |
| Rate-limit identifiers | personal | SHA-256 before entering the keyspace |

Raw refresh/reset codes and passwords are never written to durable storage, logs, or response
bodies; the reset code is delivered out of band (SMS, and email when one is on file), and the
`resetTokenPreview` appears **only** under the dev/test `log` channel outside production
([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §7).

## 7. Lifecycle and Retention

- **Sessions** expire after the refresh-token window (7 days) and are revoked on logout,
  rotation, or password reset. There is **no automatic pruning job yet** — expired session
  rows remain until a cleanup task exists.
- **Password resets** expire after 15 minutes and are single-use (`used_at`); no pruning job
  yet.
- **Rate-limit counters** are TTL-bound in Redis (or window-bound in memory) and need no
  pruning.

Automatic retention jobs are future work, not a current behaviour.

## 8. Adding a New Table

1. Add a migration under `migrations/` (kebab-case config, `single-transaction: true`),
   including a matching `down`.
2. Add or extend the domain types in the owning module's `domain/`.
3. Extend the `AuthRepository`-style interface and **both** implementations (memory +
   postgres).
4. Add a unit test for the memory path and an integration test against PostgreSQL.
5. Update this document's schema tables and classification table.

## 9. References

- `migrations/20260718222000_create_auth_identity_tables.cjs` — schema of record
- `src/modules/identity/domain/auth-types.ts` — domain types
- `src/modules/identity/infrastructure/auth-store.ts` — in-memory store
- `src/modules/identity/infrastructure/postgres-auth-repository.ts` — SQL implementation
- `migrations/20261128090000_create_content_items.cjs` — `content_items` schema of record
- `migrations/20261128100000_add_content_item_authorship.cjs` — authorship columns
- `migrations/20261129090000_add_content_item_review.cjs` — the review columns (`review_note`, `reviewed_by`, `submitted_at`, `reviewed_at`) on `content_items`
- `src/modules/content/domain/content-types.ts` — content domain types
- `src/modules/content/infrastructure/content-store.ts` — in-memory content store
- `src/modules/content/infrastructure/postgres-content-repository.ts` — content SQL implementation
- `migrations/20261128110000_create_scholar_verifications.cjs` — `scholar_verifications` schema of record
- `src/modules/verification/domain/verification-types.ts` — verification domain types
- `src/modules/verification/infrastructure/verification-store.ts` — in-memory verification store
- `src/modules/verification/infrastructure/postgres-verification-repository.ts` — verification SQL implementation
- `migrations/20261128120000_create_community_tables.cjs` — `community_threads`/`community_replies` schema of record
- `migrations/20261128160000_add_community_moderation.cjs` — moderation columns on `community_threads`/`community_replies`
- `src/modules/community/domain/community-types.ts` — community domain types
- `src/modules/community/infrastructure/community-store.ts` — in-memory community store
- `src/modules/community/infrastructure/postgres-community-repository.ts` — community SQL implementation
- `migrations/20261129200000_create_community_thread_votes.cjs` — `community_thread_votes` schema of record (thread up/down votes)
- `migrations/20261129210000_create_community_thread_saves.cjs` — `community_thread_saves` schema of record (member thread bookmarks)
- `migrations/20261128130000_create_saved_items.cjs` — `saved_items` schema of record
- `migrations/20261128140000_add_member_author_indexes.cjs` — member-author indexes for the profile reads
- `migrations/20261128170000_add_topic_browse_indexes.cjs` — GIN tag index on `content_items` and category index on `community_threads` for the browse reads
- `migrations/20261128180000_add_user_email.cjs` — nullable `email` column on `auth_users`
- `src/modules/platform/domain/notification-types.ts` — the notification port types
- `src/modules/platform/infrastructure/notification-channel.ts` — the notification-channel driver selector
- `src/modules/library/domain/library-types.ts` — library domain types
- `src/modules/library/infrastructure/library-store.ts` — in-memory library store
- `src/modules/library/infrastructure/postgres-library-repository.ts` — library SQL implementation
- `migrations/20261128190000_create_community_reports.cjs` — `community_reports` schema of record
- `migrations/20261128200000_create_notifications.cjs` — `notifications` schema of record
- `src/modules/notifications/domain/notification-types.ts` — notifications domain types
- `src/modules/notifications/infrastructure/notification-store.ts` — in-memory notifications store
- `src/modules/notifications/infrastructure/postgres-notification-repository.ts` — notifications SQL implementation
- `migrations/20261129100000_create_media_tables.cjs` — `media_batches`/`media_assets` schema of record
- `src/modules/media/domain/media-types.ts` — media domain types (including the `ObjectStore` port)
- `src/modules/media/infrastructure/media-store.ts` — in-memory media metadata store
- `src/modules/media/infrastructure/postgres-media-repository.ts` — media metadata SQL implementation
- `src/modules/media/infrastructure/memory-object-store.ts` — in-memory object store (dev/test)
- `src/modules/media/infrastructure/r2-object-store.ts` — R2 object-storage driver (`ADR-003`)
- `migrations/20261129120000_create_member_preferences.cjs` — `member_preferences` schema of record
- `src/modules/settings/domain/settings-types.ts` — settings domain types
- `src/modules/settings/domain/settings-config.ts` — preference defaults and the driver resolver
- `src/modules/settings/infrastructure/settings-store.ts` — in-memory settings store
- `src/modules/settings/infrastructure/postgres-settings-repository.ts` — settings SQL implementation
- `migrations/20261129140000_create_feedback_submissions.cjs` — `feedback_submissions` schema of record
- `src/modules/feedback/domain/feedback-types.ts` — feedback domain types
- `src/modules/feedback/domain/feedback-config.ts` — the default category and the driver resolver
- `src/modules/feedback/infrastructure/feedback-store.ts` — in-memory feedback store
- `src/modules/feedback/infrastructure/postgres-feedback-repository.ts` — feedback SQL implementation
- `migrations/20261129160000_create_curriculum_units.cjs` — `curriculum_units` schema of record
- `src/modules/curriculum/domain/curriculum-types.ts` — curriculum domain types
- `src/modules/curriculum/domain/curriculum-config.ts` — the default status and the driver resolver
- `src/modules/curriculum/infrastructure/curriculum-store.ts` — in-memory curriculum store
- `src/modules/curriculum/infrastructure/postgres-curriculum-repository.ts` — curriculum SQL implementation
- `migrations/20261129170000_create_revenue_entries.cjs` — `revenue_entries` schema of record
- `src/modules/payments/domain/payment-types.ts` — payments domain types
- `src/modules/payments/domain/payment-config.ts` — the default status and the driver resolver
- `src/modules/payments/infrastructure/payment-store.ts` — in-memory revenue store
- `src/modules/payments/infrastructure/postgres-payment-repository.ts` — revenue SQL implementation
- `migrations/20261129180000_create_video_productions.cjs` — `video_productions` schema of record
- `src/modules/video/domain/video-types.ts` — video domain types
- `src/modules/video/domain/video-config.ts` — the default status and the driver resolver
- `src/modules/video/infrastructure/video-store.ts` — in-memory video store
- `src/modules/video/infrastructure/postgres-video-repository.ts` — video SQL implementation
- `migrations/20261129190000_create_announcements.cjs` — `announcements` schema of record
- `src/modules/communications/domain/announcement-types.ts` — communications domain types
- `src/modules/communications/domain/announcement-config.ts` — the default status and the driver resolver
- `src/modules/communications/infrastructure/announcement-store.ts` — in-memory announcement store
- `src/modules/communications/infrastructure/postgres-announcement-repository.ts` — announcement SQL implementation
- `docs/configuration.md` — connection env vars and migration commands
- `docs/adr/ADR-004-adopt-postgresql-as-primary-source-of-truth.md`
- `docs/adr/ADR-005-adopt-redis-for-cache-and-ephemeral-state.md`
