# API Tree

- Status: `Active`
- Related ADRs: `ADR-002`, `ADR-011`
- Generated: **do not edit by hand** — run `npm run api:tree` after `npm run spec:build`
- Source of truth: `postman/specs/okkhor-api.openapi.yaml`

The Okkhor HTTP surface: **30 modules, 144 paths, 198 operations**. Grouped by module (OpenAPI tag). Auth is a session (`okkhor_access` cookie) unless the row is marked public. Failures use the shared `{ error: { code, message } }` envelope.

## Legend

- **Auth** — `session` = a valid `okkhor_access` cookie is required; `public` = no session.
- **Failures** — the declared 4xx/5xx status codes, for quick error-shape reference.

## Health (2)

[Phase 1] Liveness and readiness probes. Public.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | public | — | Liveness probe |
| `GET` | `/api/health/ready` | public | 503 | Readiness probe |

## Auth (30)

[Phase 1] Registration, sign-in, step-up, tokens, verification, and password lifecycle.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/admin/recovery` | session | 400, 401, 403, 429, 500 | Redeem an administrator recovery code |
| `POST` | `/api/auth/admin/totp` | session | 400, 401, 403, 429, 500 | Confirm an administrator authenticator code |
| `POST` | `/api/auth/admin/totp/enroll` | session | 400, 401, 403, 429, 500 | Confirm a first-time administrator authenticator enrolment |
| `POST` | `/api/auth/login` | public | 400, 401, 409, 429, 500 | Sign in |
| `POST` | `/api/auth/login-code/confirm` | public | 400, 401, 409, 429, 500 | Confirm a passwordless 6-digit sign-in code |
| `POST` | `/api/auth/login-code/request` | public | 400, 429, 500 | Request a passwordless 6-digit sign-in code |
| `POST` | `/api/auth/login/step-up` | session | 400, 401, 429, 500 | Confirm a sign-in step-up code |
| `POST` | `/api/auth/login/step-up/request` | public | 401, 429, 500 | Resend a sign-in step-up code |
| `POST` | `/api/auth/logout` | session | 500 | Sign out |
| `POST` | `/api/auth/owner/login` | public | 400, 401, 429, 500 | Begin an owner sign-in |
| `POST` | `/api/auth/owner/logout` | session | 500 | Sign the owner out |
| `POST` | `/api/auth/owner/refresh` | session | 401, 403, 429, 500 | Rotate the owner refresh token |
| `POST` | `/api/auth/owner/totp` | session | 400, 401, 403, 429, 500 | Confirm an owner authenticator code |
| `POST` | `/api/auth/owner/totp/enroll` | session | 400, 401, 403, 429, 500 | Confirm a first-time owner authenticator enrolment |
| `PATCH` | `/api/auth/password` | session | 400, 401, 429, 500 | Change the caller's password |
| `POST` | `/api/auth/password-reset/confirm` | public | 400, 429, 500 | Confirm a password reset |
| `POST` | `/api/auth/password-reset/request` | public | 400, 429, 500 | Request a password reset code |
| `PATCH` | `/api/auth/profile` | session | 400, 401, 500 | Update the caller's profile |
| `GET` | `/api/auth/refresh` | session | — | The silent refresh hop |
| `POST` | `/api/auth/refresh` | session | 401, 429, 500 | Rotate the refresh token |
| `POST` | `/api/auth/register` | public | 400, 409, 429, 500 | Register a new member |
| `GET` | `/api/auth/session` | session | 401, 500 | Read the current session |
| `GET` | `/api/auth/sessions` | session | 401, 500 | List the caller's active sessions |
| `DELETE` | `/api/auth/sessions/{id}` | session | 401, 404, 500 | Revoke one of the caller's sessions |
| `POST` | `/api/auth/sessions/revoke-all` | session | 401, 500 | Sign out every other device |
| `POST` | `/api/auth/verify-email` | public | 401, 429, 500 | Resend the email-verification code |
| `POST` | `/api/auth/verify-email/confirm` | public | 400, 401, 429, 500 | Confirm the email-verification code |
| `POST` | `/api/auth/verify-phone` | public | 400, 401, 409, 429, 500 | Set the mobile number and send a code |
| `DELETE` | `/api/auth/verify-phone` | public | 401, 500 | Remove the mobile number |
| `POST` | `/api/auth/verify-phone/confirm` | public | 400, 401, 429, 500 | Confirm the phone-verification code |

## Account (9)

[Phase 1] The caller's own sessions, member profiles/PINs, and remembered devices.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/account/devices` | session | 401, 500 | List the caller's devices |
| `PATCH` | `/api/account/devices/{id}` | session | 400, 401, 404, 500 | Rename one of the caller's devices |
| `DELETE` | `/api/account/devices/{id}` | session | 401, 404, 500 | Sign out one of the caller's devices |
| `GET` | `/api/account/profiles` | session | 401, 500 | List member sub-profiles and tier profile allowance |
| `POST` | `/api/account/profiles` | session | 400, 401, 403, 500 | Create a member sub-profile within plan allowance |
| `PATCH` | `/api/account/profiles/{id}` | session | 400, 401, 404, 500 | Update a member sub-profile |
| `DELETE` | `/api/account/profiles/{id}` | session | 400, 401, 404, 500 | Delete a non-default member sub-profile |
| `POST` | `/api/account/profiles/{id}/verify-pin` | session | 400, 401, 403, 404, 500 | Verify a 4-digit Profile Lock PIN |
| `GET` | `/api/account/sessions` | session | 401, 500 | List the caller's sessions or activity history |

## Content (13)

[Phase 1] Archive content items, personal study notes, and editorial reviews.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/content/items` | public | 400, 500 | List published research items |
| `POST` | `/api/content/items` | session | 400, 401, 403, 409, 500 | Create a research item |
| `GET` | `/api/content/items/{id}` | public | 404, 500 | Get a published research item |
| `PATCH` | `/api/content/items/{id}` | session | 400, 401, 403, 404, 409, 500 | Edit a research item |
| `PATCH` | `/api/content/items/{id}/notes` | session | 400, 401, 403, 404, 409, 500 | Correct the notes on a published item |
| `POST` | `/api/content/items/{id}/restore` | session | 401, 403, 404, 409, 500 | Restore a trashed item |
| `POST` | `/api/content/items/{id}/takedown` | session | 400, 401, 403, 404, 500 | Take a content item down |
| `POST` | `/api/content/items/{id}/trash` | session | 401, 403, 404, 500 | Trash my item |
| `POST` | `/api/content/items/{id}/unpublish` | session | 401, 403, 404, 409, 500 | Unpublish a content item |
| `GET` | `/api/content/reviews` | session | 400, 401, 403, 500 | List research items for review |
| `GET` | `/api/content/reviews/{id}` | session | 401, 403, 404, 500 | Get a research item for review |
| `PATCH` | `/api/content/reviews/{id}` | session | 400, 401, 403, 404, 409, 500 | Review a research item |
| `GET` | `/api/recommendations` | public | 400, 500 | Read similar items for a published item |

## Episodes (15)

[Phase 1 / Phase 2 Studio] Episode catalog (Phase 1); scholar self-publishing workspace (Phase 2).

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/episodes` | public | 400, 500 | List published episodes |
| `POST` | `/api/episodes` | session | 400, 401, 403, 500 | Create an episode |
| `GET` | `/api/episodes/{id}` | public | 404, 500 | Get a published episode |
| `PATCH` | `/api/episodes/{id}` | session | 400, 401, 403, 404, 409, 500 | Edit an episode |
| `POST` | `/api/episodes/{id}/publish` | session | 401, 403, 404, 409, 500 | Publish an episode |
| `POST` | `/api/episodes/{id}/restore` | session | 401, 403, 404, 409, 500 | Restore a trashed episode |
| `POST` | `/api/episodes/{id}/takedown` | session | 400, 401, 403, 404, 500 | Take an episode down |
| `POST` | `/api/episodes/{id}/trash` | session | 401, 403, 404, 500 | Trash my episode |
| `POST` | `/api/episodes/{id}/unpublish` | session | 401, 403, 404, 409, 500 | Unpublish an episode |
| `GET` | `/api/episodes/preferences/{authorId}` | session | 401, 403, 404, 500 | Read an author's publishing preference |
| `PUT` | `/api/episodes/preferences/{authorId}` | session | 400, 401, 403, 404, 500 | Set an author's publishing preference |
| `GET` | `/api/episodes/reviews` | session | 400, 401, 403, 500 | List episodes for review |
| `GET` | `/api/episodes/reviews/{id}` | session | 401, 403, 404, 500 | Get an episode for review |
| `PATCH` | `/api/episodes/reviews/{id}` | session | 400, 401, 403, 404, 409, 500 | Review an episode |
| `GET` | `/api/episodes/workspace` | session | 401, 403, 500 | List the episode workspace |

## Archive (1)

[Phase 1] Public archive search.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/archive/search` | public | 400, 500 | Search the public archive |

## Search (1)

[Phase 1] Unified search.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/search` | session | 400, 401, 500 | Unified search |

## Library (5)

[Phase 1] The member's personal saved library.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/library` | session | 401, 500 | List the member's library |
| `GET` | `/api/library/items` | session | 401, 500 | List the member's saved item ids |
| `POST` | `/api/library/items` | session | 400, 401, 404, 500 | Save a research item |
| `GET` | `/api/library/items/{id}` | session | 401, 500 | Read whether an item is saved |
| `DELETE` | `/api/library/items/{id}` | session | 401, 500 | Remove a saved item |

## Media (10)

[Phase 1 / Phase 2 Studio] Media batches, R2 uploads, HLS manifests, and Cloudflare Stream tokens.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `PATCH` | `/api/media/assets/{id}` | session | 400, 401, 403, 404, 409, 500 | Correct a media asset mapping |
| `POST` | `/api/media/assets/{id}/complete` | session | 400, 401, 403, 404, 409, 500 | Complete a media asset upload |
| `POST` | `/api/media/assets/{id}/upload-url` | session | 401, 403, 404, 409, 500 | Re-issue an asset upload URL |
| `GET` | `/api/media/batches` | session | 401, 403, 500 | List media batches |
| `POST` | `/api/media/batches` | session | 400, 401, 403, 500 | Create a media batch |
| `GET` | `/api/media/batches/{id}` | session | 401, 403, 404, 500 | Get a media batch |
| `PATCH` | `/api/media/batches/{id}` | session | 400, 401, 403, 404, 409, 500 | Publish or discard a media batch |
| `GET` | `/api/media/hls/{episodeId}/{rendition}/index.m3u8` | public | 403, 404, 503 | Get an HLS variant playlist |
| `GET` | `/api/media/hls/{episodeId}/master.m3u8` | public | 403, 404, 503 | Get the HLS master playlist |
| `POST` | `/api/media/stream/{episodeId}/token` | session | 403, 404, 503 | Mint a Stream playback token |

## Playback (2)

[Phase 1] Playback session issuance.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/playback/stream` | session | 400, 401, 403, 404, 409, 500 | Open or heartbeat a playback stream |
| `DELETE` | `/api/playback/stream/{id}` | session | 401, 500 | Release a playback stream |

## Stream (1)

[Phase 1] Server-sent event stream.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/stream/events` | session | 401 | Subscribe to the member event stream |

## Watch (3)

[Phase 1] Account-backed playback progress and Continue Watching.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/watch/progress` | session | 401, 500 | List watch progress |
| `POST` | `/api/watch/progress` | session | 400, 401, 404, 500 | Record watch progress |
| `DELETE` | `/api/watch/progress` | session | 400, 401, 404, 500 | Remove watch history |

## Discovery (3)

[Phase 1] Additive Watch discovery zones, organizations (Big Tech & Universities), series, and section ordering.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/discovery/organizations/{slug}` | public | 404, 500 | Read a Company or University research landing payload |
| `GET` | `/api/discovery/series/{slug}` | public | 404, 500 | Read a Series landing payload with ordered seasons and episodes |
| `GET` | `/api/discovery/watch` | public | 500 | Read the additive Watch discovery catalog |

## Community (14)

[Phase 1] Threads, replies, votes, saves, reports, and moderation.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/community/categories` | session | 401, 500 | List the community category index |
| `POST` | `/api/community/moderation/replies/{id}` | session | 400, 401, 403, 404, 500 | Moderate a reply |
| `GET` | `/api/community/moderation/reports` | session | 401, 403, 500 | List the report moderation queue |
| `POST` | `/api/community/moderation/reports/{id}` | session | 400, 401, 403, 404, 500 | Resolve or dismiss a report |
| `GET` | `/api/community/moderation/threads` | session | 401, 403, 500 | List the moderation thread queue |
| `GET` | `/api/community/moderation/threads/{id}` | session | 401, 403, 404, 500 | Get a thread for moderation |
| `POST` | `/api/community/moderation/threads/{id}` | session | 400, 401, 403, 404, 500 | Moderate a thread |
| `POST` | `/api/community/reports` | session | 400, 401, 404, 500 | Report a thread or reply |
| `GET` | `/api/community/threads` | session | 401, 500 | List community threads |
| `POST` | `/api/community/threads` | session | 400, 401, 500 | Create a thread |
| `GET` | `/api/community/threads/{id}` | session | 401, 404, 500 | Get a thread with its replies |
| `POST` | `/api/community/threads/{id}/replies` | session | 400, 401, 404, 409, 500 | Reply to a thread |
| `POST` | `/api/community/threads/{id}/save` | session | 400, 401, 404, 500 | Save or unsave a thread |
| `POST` | `/api/community/threads/{id}/vote` | session | 400, 401, 404, 500 | Vote on a thread |

## Communications (3)

[Phase 1] Direct communications.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/communications` | session | 400, 401, 403, 500 | Compose an announcement |
| `PATCH` | `/api/communications` | session | 400, 401, 403, 404, 500 | Set an announcement's status |
| `DELETE` | `/api/communications` | session | 400, 401, 403, 404 | Delete an announcement |

## Notifications (6)

[Phase 1] Member notifications.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/notifications` | session | 401, 500 | List the caller's notifications |
| `DELETE` | `/api/notifications/{id}` | session | 401, 404, 500 | Dismiss a notification |
| `POST` | `/api/notifications/{id}/read` | session | 401, 404, 500 | Mark a notification read |
| `POST` | `/api/notifications/read-all` | session | 401, 500 | Mark all notifications read |
| `GET` | `/api/notifications/unread-count` | session | 401, 500 | Get the unread count |
| `POST` | `/api/notifications/webhooks/delivery` | public | 400, 401, 500 | Delivery gateway bounce/complaint callback |

## Feedback (1)

[Phase 1] Member feedback.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/feedback` | session | 400, 401, 500 | Submit feedback |

## Analytics (1)

[Phase 1] Client analytics ingestion.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/analytics/events` | public | 400, 500 | Record an analytics event |

## Institutional (1)

[Phase 1] Institutional inquiries.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/institutional-inquiries` | public | 400, 500 | Submit an institutional inquiry |

## Admin (36)

[Phase 1] Administrator-only operations, editorial spotlight settings, and Owner staff RBAC.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/admin/audit` | session | 401, 403, 500 | Read the admin authn audit trail |
| `GET` | `/api/admin/content-audit` | session | 401, 403, 500 | Read the content audit ledger |
| `POST` | `/api/admin/discovery/collections` | session | 400, 401, 403 | Create an editorial collection |
| `PATCH` | `/api/admin/discovery/collections/{slug}` | session | 400, 401, 403, 404, 500 | Update an editorial collection |
| `PUT` | `/api/admin/discovery/episodes/{id}` | session | 400, 401, 403, 404, 500 | Assign an episode to multiple Discovery Zones, Organizations, and Series |
| `POST` | `/api/admin/discovery/organizations` | session | 400, 401, 403, 500 | Create or update a discovery organization |
| `DELETE` | `/api/admin/discovery/organizations` | session | 400, 401, 403, 404 | Delete a discovery organization |
| `PUT` | `/api/admin/discovery/sections` | session | 400, 401, 403, 500 | Update Watch page section ordering and visibility |
| `POST` | `/api/admin/discovery/series` | session | 400, 401, 403, 500 | Create or update a Series with Seasons |
| `DELETE` | `/api/admin/discovery/series` | session | 400, 401, 403, 404 | Delete a discovery series |
| `GET` | `/api/admin/edge-config` | session | 401, 403, 502 | Read live Cloudflare Workers KV edge configuration |
| `POST` | `/api/admin/edge-config` | session | 401, 403, 502 | Purge Cloudflare zone edge cache |
| `PUT` | `/api/admin/edge-config` | session | 400, 401, 403, 502 | Update Cloudflare Workers KV edge configuration |
| `GET` | `/api/admin/episodes/{id}/media-extras` | session | 401, 403, 404 | Read episode preview clip URL and reference assets |
| `PUT` | `/api/admin/episodes/{id}/media-extras` | session | 400, 401, 403 | Update episode preview clip URL or attach a reference asset |
| `DELETE` | `/api/admin/episodes/{id}/media-extras` | session | 400, 401, 403 | Remove a reference asset from an episode |
| `POST` | `/api/admin/membership-payments/{id}/refund` | session | 400, 401, 403, 404, 409, 500 | Refund a membership payment |
| `GET` | `/api/admin/notifications/suppressions` | session | 401, 403, 500 | List notification delivery suppressions |
| `DELETE` | `/api/admin/notifications/suppressions/{id}` | session | 401, 403, 404, 500 | Clear a notification delivery suppression |
| `GET` | `/api/admin/tasks` | session | 401, 403, 500 | List admin tasks |
| `POST` | `/api/admin/tasks` | session | 400, 401, 403, 500 | Create an admin task |
| `PATCH` | `/api/admin/tasks` | session | 400, 401, 403, 404, 500 | Update an admin task |
| `DELETE` | `/api/admin/tasks` | session | 400, 401, 403, 404, 500 | Delete an admin task |
| `POST` | `/api/admin/users/{id}/roles` | session | 400, 401, 403, 404, 409, 500 | Grant a role to a user |
| `DELETE` | `/api/admin/users/{id}/roles` | session | 400, 401, 403, 404, 409, 500 | Revoke a role from a user |
| `POST` | `/api/admin/users/{id}/support` | session | 400, 401, 403, 404 | Run a member support action |
| `GET` | `/api/admin/watch-spotlight` | session | 401, 403, 500 | Read the Watch discipline spotlight setting |
| `PUT` | `/api/admin/watch-spotlight` | session | 400, 401, 403, 500 | Update the Watch discipline spotlight setting |
| `GET` | `/api/metrics` | session | 401, 403, 500 | Read in-process counters and gauges |
| `GET` | `/api/owner/staff` | session | 401, 403, 500 | List the scoped staff directory |
| `POST` | `/api/owner/staff` | session | 400, 401, 403, 409, 429, 500 | Invite a scoped staff account |
| `POST` | `/api/owner/staff/{id}/deactivate` | session | 400, 401, 403, 404, 429, 500 | Deactivate a staff account |
| `POST` | `/api/owner/staff/{id}/reset-totp` | session | 401, 403, 404 | Reset a staff member's TOTP authenticator |
| `POST` | `/api/owner/staff/{id}/scopes` | session | 400, 401, 403, 404, 429, 500 | Grant a staff scope |
| `PUT` | `/api/owner/staff/{id}/scopes` | session | 400, 401, 403, 404, 429, 500 | Replace a staff account's full scope set |
| `DELETE` | `/api/owner/staff/{id}/scopes` | session | 400, 401, 403, 404, 429, 500 | Revoke a staff scope |

## Verification (6)

[Phase 1] Scholar application intake (`/scholar-verify`) and admin review queue.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/verification/application` | session | 401, 500 | Read my verification application |
| `POST` | `/api/verification/application` | session | 400, 401, 409, 500 | Create my verification application |
| `PATCH` | `/api/verification/application` | session | 400, 401, 404, 409, 500 | Save or submit my verification application |
| `GET` | `/api/verification/applications` | session | 400, 401, 403, 500 | List verification applications for review |
| `GET` | `/api/verification/applications/{id}` | session | 401, 403, 404, 500 | Read a verification application for review |
| `PATCH` | `/api/verification/applications/{id}` | session | 400, 401, 403, 404, 409, 500 | Decide a verification application |

## Sessions (6)

[Phase 2 — Dormant] Scheduled live research sessions (hidden from Phase 1 consumer UI).

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/sessions` | session | 401, 500 | List research sessions |
| `POST` | `/api/sessions` | session | 400, 401, 403, 500 | Schedule a research session |
| `GET` | `/api/sessions/{id}` | session | 401, 404, 500 | Read a research session |
| `PATCH` | `/api/sessions/{id}` | session | 400, 401, 403, 404, 500 | Edit a research session |
| `POST` | `/api/sessions/{id}/cancel` | session | 401, 403, 404, 500 | Cancel a research session |
| `POST` | `/api/sessions/{id}/rsvp` | session | 400, 401, 404, 500 | Set my RSVP for a session |

## OperationalCalendar (7)

[Phase 1 Staff] Operational calendar events, actions, and readiness.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/operational-calendar/actions` | session | 401, 403, 500 | List preparation actions for an event |
| `POST` | `/api/operational-calendar/actions` | session | 400, 401, 403, 404, 500 | Record a preparation action |
| `GET` | `/api/operational-calendar/events` | session | 401, 403, 500 | List calendar events |
| `POST` | `/api/operational-calendar/events` | session | 400, 401, 403, 500 | Record a calendar event |
| `PATCH` | `/api/operational-calendar/events` | session | 400, 401, 403, 404 | Update an operational calendar event |
| `DELETE` | `/api/operational-calendar/events` | session | 400, 401, 403, 404 | Delete an operational calendar event |
| `GET` | `/api/operational-calendar/readiness` | session | 401, 403, 500 | Read the readiness view |

## Payments (5)

[Phase 1] Viewer membership payments and provider webhooks.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/payments` | session | 400, 401, 403, 500 | Record a revenue entry |
| `PATCH` | `/api/payments` | session | 400, 401, 403, 404, 500 | Advance a revenue entry's status |
| `POST` | `/api/payments/checkout` | session | 400, 401, 404, 500 | Start a membership checkout |
| `GET` | `/api/payments/webhooks/{provider}` | public | 405 | Provider browser-redirect callback |
| `POST` | `/api/payments/webhooks/{provider}` | public | 400, 409, 500 | Provider payment callback (webhook) |

## Curriculum (3)

[Phase 1] Curricula.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/curriculum` | session | 400, 401, 403, 500 | Create a curriculum unit |
| `PATCH` | `/api/curriculum` | session | 400, 401, 403, 404, 500 | Advance a curriculum unit's status |
| `DELETE` | `/api/curriculum` | session | 400, 401, 403, 404 | Delete a curriculum unit |

## Video (3)

[Phase 1] Video records.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/video` | session | 400, 401, 403, 500 | Compose a video production |
| `PATCH` | `/api/video` | session | 400, 401, 403, 404, 500 | Advance a video production's status |
| `DELETE` | `/api/video` | session | 400, 401, 403, 404 | Delete a video production |

## Membership (4)

[Phase 1] The caller's viewer membership state.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/membership` | session | 401, 500 | Read my membership state |
| `POST` | `/api/membership/cancel` | session | 401, 500 | Cancel my membership |
| `DELETE` | `/api/membership/cancel` | session | 401, 500 | Resume my membership |
| `GET` | `/api/membership/payments` | session | 401, 500 | List my payment history |

## Settings (2)

[Phase 1] The caller's account preferences.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/settings` | session | 401, 500 | Read my account preferences |
| `PATCH` | `/api/settings` | session | 400, 401, 500 | Update my account preferences |

## Platform (2)

[Phase 1] Cross-cutting platform endpoints.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `POST` | `/api/csp-report` | public | — | Collect a CSP violation report |
| `GET` | `/api/viewer` | public | 500 | Read the viewer cluster |

## Payouts (3)

Scholar withdrawal requests and the administrator payout queue.

| Method | Path | Auth | Failures | Summary |
| --- | --- | --- | --- | --- |
| `GET` | `/api/payouts` | session | 401, 500 | List payout requests |
| `POST` | `/api/payouts` | session | 400, 401, 500 | Open a payout request |
| `PATCH` | `/api/payouts/{id}` | session | 400, 401, 403, 404, 500 | Decide a payout request |
