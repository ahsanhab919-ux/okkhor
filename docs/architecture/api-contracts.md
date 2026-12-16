# API Contracts

- Status: `Active`
- Related ADR: `ADR-002`
- Owner: `Engineering Lead`

## 1. Purpose

Define the HTTP contract of the application: every route the app exposes, its request and
response shape, its cookies, its status codes, and its error envelope. Client code, tests,
and future frontends should be able to integrate against this document without reading the
route files.

## 2. Conventions

- **Base path:** all routes live under `app/api/**` and are served by Next.js route handlers
  with `runtime = "nodejs"` (except the edge middleware, which is not an API route).
- **Content type:** requests and responses are `application/json`. Handlers call
  `request.json()` directly, so a malformed body surfaces as an unexpected failure.
- **Authentication:** access is carried by the `okkhor_access` httpOnly cookie. The cookie is
  set on register/login/refresh and cleared on logout/refresh-failure. No `Authorization`
  header is used.
- **Error envelope:** every handled failure returns

  ```json
  { "error": { "code": "AUTH_INVALID_CREDENTIALS", "message": "Invalid phone number or password." } }
  ```

  Unhandled failures return `{ "error": { "code": "AUTH_UNKNOWN", "message": "Unexpected authentication failure." } }`
  with status `500`. The content endpoints reuse the same envelope with their own `CONTENT_*`
  codes (see §4.9–§4.12 and §6), the verification endpoints with their own `VERIFICATION_*`
  codes (see §4.13–§4.18 and §6), the community endpoints with their own `COMMUNITY_*`
  codes (see §4.19–§4.22 and §4.29–§4.32 and §6), the library endpoints with their own
  `LIBRARY_*` codes (see §4.25–§4.27 and §6), and the settings endpoints with their own
  `SETTINGS_*` codes (see §4.57–§4.58 and §6), and the feedback endpoint with its own
  `FEEDBACK_*` codes (see §4.59 and §6).
- **Validation:** request bodies are validated with Zod schemas in
  `src/modules/identity/domain/auth-schemas.ts`. The first validation issue message becomes
  the `AUTH_VALIDATION_FAILED` message (`400`). Content writes use
  `src/modules/content/domain/content-schemas.ts`, where the same rule yields
  `CONTENT_VALIDATION_FAILED` (`400`); verification writes use
  `src/modules/verification/domain/verification-schemas.ts`, yielding
  `VERIFICATION_VALIDATION_FAILED` (`400`); community writes use
  `src/modules/community/domain/community-schemas.ts`, yielding
  `COMMUNITY_VALIDATION_FAILED` (`400`); library writes use
  `src/modules/library/domain/library-schemas.ts`, yielding
  `LIBRARY_VALIDATION_FAILED` (`400`); settings writes use
  `src/modules/settings/domain/settings-schemas.ts`, yielding
  `SETTINGS_VALIDATION_FAILED` (`400`); and feedback writes use
  `src/modules/feedback/domain/feedback-schemas.ts`, yielding
  `FEEDBACK_VALIDATION_FAILED` (`400`).

## 3. Cookie Contract

| Cookie | Value | Max-Age | Flags |
| --- | --- | --- | --- |
| `okkhor_access` | JWT access token (`type: "access"`) | 900 s (15 min) | `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/` |
| `okkhor_refresh` | Opaque JWT refresh token (`type: "refresh"`) | 604800 s (7 days) | `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/` |

Both cookies are written by `setAuthCookies` and cleared by `clearAuthCookies` in
`src/modules/identity/api/auth-http.ts`. Clearing sets the value to `""` with `Max-Age=0`.

## 4. Endpoints

### 4.1 `POST /api/auth/register`

Create a phone-first account and start a session.

- **Request**

  ```json
  {
    "phoneNumber": "01712345678",
    "displayName": "Rahim Uddin",
    "password": "secret123",
    "locale": "bn-BD",
    "roles": ["learner"],
    "email": "rahim@example.com"
  }
  ```

  `phoneNumber` is normalized to the `+880` form before storage; `locale` defaults to
  `bn-BD`; `roles` defaults to `["learner"]`. `password` must be ≥ 8 characters with at least
  one letter and one number. `email` is **optional** (validated when present, ≤ 160 chars, an
  empty string is treated as no email); it is a secondary recovery contact, not an identifier —
  it is not unique and never appears in `PublicProfile` (`password-reset-delivery-slice.md` §5).

- **Success** `200`

  ```json
  {
    "user": { "id": "…", "phoneNumber": "+8801712345678", "displayName": "Rahim Uddin",
              "locale": "bn-BD", "roles": ["learner"], "createdAt": "…",
              "updatedAt": "…", "passwordUpdatedAt": "…", "lastLoginAt": "…" },
    "tokenMeta": { "accessExpiresAt": "…", "refreshExpiresAt": "…" }
  }
  ```

  Sets both auth cookies. The raw tokens are **never** returned in the body.

- **Errors:** `AUTH_VALIDATION_FAILED` (400), `AUTH_USER_EXISTS` (409),
  `AUTH_RATE_LIMITED` (429).

### 4.2 `POST /api/auth/login`

- **Request:** `{ "phoneNumber": "01712345678", "password": "secret123" }`
- **Success** `200`: same shape as register (`user` + `tokenMeta`), sets both cookies.
- **Errors:** `AUTH_INVALID_CREDENTIALS` (401 — returned for both unknown phone and wrong
  password), `AUTH_VALIDATION_FAILED` (400), `AUTH_RATE_LIMITED` (429).
- **Side effects:** rotates the session — a new session row is created and the user's
  `lastLoginAt`/`updatedAt` are updated.

### 4.3 `POST /api/auth/refresh`

Rotates the refresh token. Body is ignored; the refresh token is read from the cookie.

- **Success** `200`: same shape as register/login, sets both cookies.
  The presented refresh token is revoked and a new session is issued.
- **Errors:** `AUTH_UNAUTHORIZED` (401, `"Refresh token is required."`) when no cookie is
  present; `AUTH_UNAUTHORIZED` / `AUTH_TOKEN_INVALID` (401) otherwise.
- **On any error:** both cookies are cleared.

### 4.4 `POST /api/auth/logout`

Idempotent. Body ignored; the refresh token is read from the cookie.

- **Success** `200`: `{ "success": true }`. Both cookies are cleared. Revokes the session if
  the refresh token is still valid; succeeds silently otherwise.

### 4.5 `GET /api/auth/session`

Resolve the current user from the access-token cookie.

- **Request:** no body. Uses `okkhor_access`.
- **Success** `200`:

  ```json
  { "user": { "…UserProfile…" }, "sessionId": "…" }
  ```

- **Errors:** `AUTH_UNAUTHORIZED` (401) when the cookie is missing, the token is invalid, or
  the user no longer exists.

### 4.6 `POST /api/auth/password-reset/request`

- **Request:** `{ "phoneNumber": "01712345678" }`
- **Success** `200`. Always `accepted: true` to avoid disclosing whether an account exists:

  ```json
  { "accepted": true, "message": "If the account exists, a reset instruction has been issued." }
  ```

  When the account exists, a **6-digit numeric reset code** is minted (stored only as a SHA-256
  hash) and **delivered out of band**: always over SMS to the account phone, and over email too
  whenever the account has an email. The response is **identical** whether the account is
  unknown, the delivery failed, or the send succeeded — so it cannot be used to test account
  existence. A per-channel failure is logged server-side and never stops the other channel
  (`password-reset-delivery-slice.md` §7, §9).

  The `resetTokenPreview` and `expiresAt` fields are returned **only** under the dev/test `log`
  channel **and only** when `NODE_ENV !== "production"` — the local-work affordance. Under the
  real channels (and in production generally) the response never contains the code.

  ```json
  { "accepted": true, "message": "If the account exists, a reset instruction has been issued.",
    "resetTokenPreview": "194270", "expiresAt": "…" }
  ```

  Delivery is selected by `NOTIFICATION_CHANNEL_DRIVER`
  (`auto | log | sms | email | sms+email`); see [configuration.md](../configuration.md).

- **Errors:** `AUTH_VALIDATION_FAILED` (400), `AUTH_RATE_LIMITED` (429).

### 4.7 `POST /api/auth/password-reset/confirm`

- **Request:** `{ "token": "194270", "newPassword": "newsecret123" }` — `token` is the
  **6-digit numeric reset code** (exactly `\d{6}`).
- **Success** `200`: `{ "success": true, "message": "Password updated successfully." }`.
- **Side effects:** the password hash and `passwordUpdatedAt` are updated, the reset code is
  marked used, and **all active sessions for the user are revoked**.
- **Errors:** `AUTH_RESET_INVALID` (400 — unknown, used, or expired code),
  `AUTH_VALIDATION_FAILED` (400), `AUTH_RATE_LIMITED` (429 — the confirm endpoint is
  rate-limited so the short code cannot be brute-forced within its lifetime; see §5).

### 4.8 `GET /api/health`

- **Success** `200`:

  ```json
  {
    "name": "Okkhor", "status": "ok", "architecture": "modular-monolith",
    "defaultLocale": "bn-BD", "summary": "…", "timestamp": "…"
  }
  ```

- Sets `Cache-Control: no-store`. No auth required.

### 4.9 `GET /api/content/items`

List published research items (content read path), newest first. Public — no auth required.

- **Query:** `?limit=&cursor=`
  - `limit` — page size, default `20`, clamped to `[1, 50]`.
  - `cursor` — opaque keyset cursor returned as `nextCursor` by a previous page.
- **Success** `200`:

  ```json
  {
    "items": [ { "…ResearchItem…" } ],
    "nextCursor": "…"
  }
  ```

  `nextCursor` is present only when a further page exists; omit it for the final page.
- **Errors:** `CONTENT_INVALID_CURSOR` (400) when `cursor` is malformed,
  `CONTENT_UNKNOWN` (500) for an unhandled failure. Draft items are never returned.

### 4.10 `GET /api/content/items/[id]`

Fetch one published research item by id. Public — no auth required.

- **Request:** `id` is the item UUID path segment.
- **Success** `200`: `{ "item": { "…ResearchItem…" } }`.
- **Errors:** `CONTENT_ITEM_NOT_FOUND` (404) when the id is unknown or the item is not
  published; `CONTENT_UNKNOWN` (500) for an unhandled failure.

### 4.11 `POST /api/content/items`

Create a research item (content write path). Requires an authenticated session with an author
role (`scholar` or `admin`) — see [content-authoring-slice.md](content-authoring-slice.md).

- **Request**

  ```json
  {
    "title": "…",
    "abstract": "…",
    "summaryBn": "…",
    "sourceLanguage": "en",
    "tags": ["…"],
    "sourceUrl": "…",
    "status": "draft"
  }
  ```

  `title` and `abstract` are required and non-empty; `summaryBn` is optional to save (a blank
  summary is generated when the author submits — see §4.24); `tags` defaults to `[]`;
  `sourceLanguage` defaults to `en`; `status` defaults to `draft` (`draft | submitted` — an author
  may not publish; publishing is a review decision, §4.49). The creating user is stamped as
  `authorId` and `updatedBy`. A `published`/`under_review`/`changes_requested` status is rejected
  with `CONTENT_VALIDATION_FAILED`, and `publishedAt`/`submittedAt`/`reviewedBy`/`reviewedAt` are
  never set by an authoring write.

- **Success** `201`: `{ "item": { "…ResearchItem…" } }`. When the new item is `submitted`, the
  response additionally carries a transient `summary` block (§4.24) and `submittedAt` is stamped.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CONTENT_FORBIDDEN` (403 —
  authenticated non-author such as `learner`), `CONTENT_VALIDATION_FAILED` (400),
  `AI_SUMMARY_FAILED` (502) / `AI_UNAVAILABLE` (503) when submitting and summarization fails,
  `CONTENT_UNKNOWN` (500).

### 4.12 `PATCH /api/content/items/[id]`

Edit an existing research item and/or submit it for review (`draft → submitted`). Requires an
authenticated session with an author role (`scholar` or `admin`). An item that is already
`submitted`, `under_review`, or `published` is frozen to its author and rejects any edit with
`CONTENT_CONFLICT` (409); it becomes editable again when changes are requested.

- **Request:** any subset of the create fields, plus `updatedAt` — the `updatedAt` the client
  last read, used as the optimistic-concurrency token.

  ```json
  { "title": "…", "status": "submitted", "updatedAt": "2026-11-28T10:00:00.000Z" }
  ```

- **Success** `200`: `{ "item": { "…ResearchItem…" } }`. The transition to `submitted` stamps
  `submittedAt`, clears any earlier review (`reviewNote`, `reviewedBy`, `reviewedAt`), and adds the
  transient `summary` block (§4.24). Every write stamps `updatedBy` and bumps `updatedAt`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403), `CONTENT_VALIDATION_FAILED`
  (400), `CONTENT_ITEM_NOT_FOUND` (404 — unknown id), `CONTENT_CONFLICT` (409 — `updatedAt` did
  not match the stored version, so the newer version is not overwritten), `AI_SUMMARY_FAILED` (502) /
  `AI_UNAVAILABLE` (503) when the edit submits the item and summarization fails,
  `CONTENT_UNKNOWN` (500).

The read endpoints (§4.9, §4.10) are unchanged and stay public.

### 4.13 `GET /api/verification/application`

Return the caller's own scholar-verification application. Requires an authenticated session
(any role). See [scholar-verification-slice.md](scholar-verification-slice.md).

- **Request:** no body. Uses `okkhor_access`.
- **Success** `200`: `{ "application": { "…ScholarVerification…" } }`, or
  `{ "application": null }` when the caller has not started an application.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `VERIFICATION_UNKNOWN` (500).

### 4.14 `POST /api/verification/application`

Create the caller's application (a draft, or directly submitted when `status: "submitted"`).
One application per user.

- **Request**

  ```json
  {
    "displayName": "Dr. Nadia Islam",
    "degrees": [{ "degreeType": "PhD", "institution": "University of Dhaka", "year": "2018" }],
    "affiliations": [{ "role": "Associate Professor", "organization": "CRMH", "since": "2021" }],
    "portfolio": "…",
    "specializations": ["history of science"],
    "languages": ["bn", "en"],
    "status": "draft"
  }
  ```

  Every field is optional; `status` accepts only `draft | submitted` (default `draft`).
  Submitting requires a display name, at least one degree, and a portfolio.
- **Success** `201`: `{ "application": { "…ScholarVerification…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VERIFICATION_VALIDATION_FAILED` (400 — bad body or an
  incomplete submission), `VERIFICATION_CONFLICT` (409 — an application already exists),
  `VERIFICATION_UNKNOWN` (500).

### 4.15 `PATCH /api/verification/application`

Edit the caller's draft (or edit and resubmit a rejected one), or submit it
(`status: "submitted"`). Carries the `updatedAt` the client last read as the
optimistic-concurrency token.

- **Request:** any subset of the create fields, plus `updatedAt`.

  ```json
  { "portfolio": "…", "status": "submitted", "updatedAt": "2026-11-28T10:00:00.000Z" }
  ```

- **Success** `200`: `{ "application": { "…ScholarVerification…" } }`. Any applicant write
  clears a previous review (`reviewNote`/`reviewedBy`/`reviewedAt`); a transition to
  `submitted` stamps `submittedAt`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VERIFICATION_APPLICATION_NOT_FOUND` (404 — the caller
  has no application), `VERIFICATION_VALIDATION_FAILED` (400), `VERIFICATION_CONFLICT` (409 —
  the application is submitted/approved, or `updatedAt` did not match), `VERIFICATION_UNKNOWN`
  (500).

### 4.16 `GET /api/verification/applications`

The review queue. Requires an authenticated session with the `admin` role.

- **Query:** `?status=` — optional filter, one of `draft | submitted | approved | rejected`.
- **Success** `200`: `{ "applications": [ { "…ScholarVerification…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VERIFICATION_FORBIDDEN` (403 — authenticated
  non-admin), `VERIFICATION_VALIDATION_FAILED` (400 — unknown status filter),
  `VERIFICATION_UNKNOWN` (500).

### 4.17 `GET /api/verification/applications/[id]`

Fetch one application for review. Requires the `admin` role.

- **Success** `200`: `{ "application": { "…ScholarVerification…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VERIFICATION_FORBIDDEN` (403),
  `VERIFICATION_APPLICATION_NOT_FOUND` (404), `VERIFICATION_UNKNOWN` (500).

### 4.18 `PATCH /api/verification/applications/[id]`

Approve or reject a submitted application. Requires the `admin` role.

- **Request:** `{ "status": "approved" | "rejected", "reviewNote": "…", "updatedAt": "…" }`.
  `reviewNote` and `updatedAt` are optional; `status` is required.
- **Success** `200`: `{ "application": { "…ScholarVerification…" } }`. The reviewer and time are
  stamped (`reviewedBy`, `reviewedAt`). **On approval the route grants the applicant the
  `scholar` role** by calling identity's `grantUserRole` (the composition root in `app/**`);
  the grant is idempotent.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `VERIFICATION_FORBIDDEN` (403),
  `VERIFICATION_VALIDATION_FAILED` (400), `VERIFICATION_APPLICATION_NOT_FOUND` (404),
  `VERIFICATION_CONFLICT` (409 — the application is not `submitted`, or `updatedAt` did not
  match), `VERIFICATION_UNKNOWN` (500).
- **Side effect:** on a successful `200`, the route creates a `verification_approved` or
  `verification_rejected` notification for the applicant
  ([verification-notifications-slice.md](verification-notifications-slice.md)). It is best-effort —
  the `200` response is unchanged even if a notification cannot be stored or delivered — keyed on
  the decision (`verification_<status>:<applicationId>:<reviewedAt>`) so a retried decision is a
  no-op while a later decision on the same application notifies again, and the notification carries
  neither the review note nor the reviewer's identity.

### 4.19 `GET /api/community/threads`

List discussion threads, newest first. Requires an authenticated session (any role). See
[community-slice.md](community-slice.md).

- **Query:** `?limit=&cursor=&sort=`
  - `limit` — page size, default `20`, clamped to `[1, 50]`.
  - `cursor` — opaque keyset cursor returned as `nextCursor` by a previous page. Honored **only**
    by the `newest` sort.
  - `sort` — `newest` (default) \| `top` \| `trending` ([community-ranking-slice.md](community-ranking-slice.md)).
    `top` ranks by score all-time and `trending` by score within the last 7 days; both are bounded
    leaderboards that ignore `cursor` and return no `nextCursor`. An unrecognised value falls back
    to `newest`.
- **Success** `200`:

  ```json
  {
    "threads": [ { "…CommunityThreadSummary…" } ],
    "nextCursor": "…"
  }
  ```

  Each summary is a `CommunityThread` plus a derived `replyCount` and a derived `score` (the sum
  of the thread's votes; `community-ranking-slice.md` §5). `nextCursor` is present only when a
  further page exists. Threads moderated to `hidden` are omitted, and `replyCount` counts
  only visible replies ([community-moderation-slice.md](community-moderation-slice.md)).
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `COMMUNITY_INVALID_CURSOR` (400)
  when `cursor` is malformed, `COMMUNITY_UNKNOWN` (500).

> **Saved filter (no contract change).** `/community?saved=1` narrows the hub to the viewer's saved
> threads. This is a **page-level** read at the composition root — the page calls the community
> module's `listSavedThreads` use case in-process, visible-only and newest-saved-first — so this
> endpoint is unchanged and gains no `saved` query parameter
> ([thread-saves-slice.md](thread-saves-slice.md) §7).

### 4.20 `POST /api/community/threads`

Create a thread. Requires an authenticated session (any role).

- **Request**

  ```json
  { "title": "…", "body": "…", "category": "General" }
  ```

  `title` (1–200) and `body` (1–10000) are required and non-empty; `category` is optional
  (trimmed, 2–60) and defaults to `General`. The creating user is stamped as `authorId` from
  the session — the body never supplies it.
- **Success** `201`: `{ "thread": { "…CommunityThread…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400),
  `COMMUNITY_UNKNOWN` (500).

### 4.21 `GET /api/community/threads/[id]`

Read one thread with its replies (chronological, oldest first). Requires an authenticated
session (any role).

- **Request:** `id` is the thread UUID path segment.
- **Success** `200`: `{ "thread": { "…CommunityThread…" }, "replies": [ { "…CommunityReply…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_THREAD_NOT_FOUND` (404 — also returned when the
  thread is moderated to `hidden`, indistinguishable from an unknown thread),
  `COMMUNITY_UNKNOWN` (500). Hidden replies and the moderator audit fields are never returned to a
  member read.

### 4.22 `POST /api/community/threads/[id]/replies`

Add a reply to a thread. Requires an authenticated session (any role).

- **Request:** `{ "body": "…" }` (required, 1–10000). `authorId` is stamped from the session;
  the parent thread must exist.
- **Success** `201`: `{ "reply": { "…CommunityReply…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400),
  `COMMUNITY_THREAD_NOT_FOUND` (404 — unknown or hidden parent thread),
  `COMMUNITY_THREAD_LOCKED` (409 — the thread is locked), `COMMUNITY_UNKNOWN` (500).
- **Side effect:** on a successful `201`, the route creates a `reply_posted` notification for the
  thread's author and the authors of its prior visible replies, excluding the replier
  ([reply-notifications-slice.md](reply-notifications-slice.md)). It is best-effort — the `201`
  response is unchanged even if a notification cannot be stored or delivered — and the notification
  carries no reply text and no replier identity.

### 4.23 `GET /api/search`

Unified keyword/metadata search over published research items and community threads. Requires
an authenticated session (any role). See [discovery-slice.md](discovery-slice.md).

- **Query:** `?q=&kind=&tag=&category=&author=&sort=&limit=`
  - `q` — required; trimmed, 1–120 characters. Every whitespace-separated token must appear
    (case-insensitively) in a document's title, body, or tag/category text.
  - `kind` — `all` (default) \| `research` \| `thread`.
  - `tag` — research-tag filter (restricts to research items).
  - `category` — community-category filter (restricts to threads).
  - `author` — an author id; narrows both research items and threads to that member.
  - `sort` — `relevance` (default) \| `newest`.
  - `limit` — default `20`, clamped to `[1, 50]`.
- **Success** `200`:

  ```json
  { "hits": [ { "…SearchHit…" } ], "total": 12 }
  ```

  Each hit is `{ kind, id, title, excerpt, tags, authorId?, createdAt, href, score }`. `href` is
  `/content/[id]` for research and `/community/[id]` for threads. `total` is the match count
  before the `limit` truncation.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SEARCH_VALIDATION_FAILED` (400), `SEARCH_UNKNOWN` (500).

### 4.24 AI summarization on submit

Summarization has **no dedicated endpoint**. It runs inside the authoring writes
(§4.11, §4.12) when the write submits the item, so it is reachable only through the
scholar/admin-gated authoring path. See
[ai-summarization-slice.md](ai-summarization-slice.md).

- **Trigger:** a submit transition — `POST` creating a `submitted` item, or `PATCH` moving a
  `draft` (or `changes_requested`) item to `submitted`. An edit that is not a submit does **not**
  invoke the provider, and neither does the administrator's later publish decision (§4.49): the
  item reaches review already carrying the Bangla summary that publishing requires.
- **Behaviour:** the item's `title` and `abstract` are sent to the configured summarization
  provider ([configuration.md](../configuration.md) → `AI_SUMMARY_DRIVER`), which returns an
  English summary and a Bangla (`bn-BD`) summary. The **Bangla** summary is persisted into the
  item's `summaryBn` **only when the author left it blank** — the author's own text always wins.
  The English summary is **never** persisted.
- **Success:** the submit response adds an optional transient block:

  ```json
  {
    "item": { "…ResearchItem…" },
    "summary": { "summaryEn": "…", "summaryBn": "…" }
  }
  ```

  `summary` is present whenever the write submitted the item. A client may ignore it; only the
  English preview is lost. The `summaryBn` inside `summary` is the provider's output and may
  differ from the persisted `item.summaryBn` when the author's text was kept.
- **Failure:** if the provider call fails or returns an unusable response, the write is not
  attempted and the item stays as it was (a draft, or a `changes_requested` item). The response is
  `502`/`503` with the codes below. A submitted item therefore always carries a non-empty
  `summaryBn`, which is what lets the review agent publish it without regenerating anything.
- **Schema relaxation:** `summaryBn` is optional to **save** (a draft stores `""`) and required to
  **publish**; a publish decision on an item with an empty `summaryBn` is rejected with
  `CONTENT_VALIDATION_FAILED` (400).
- **Errors:** `AI_SUMMARY_FAILED` (502), `AI_UNAVAILABLE` (503), `AI_UNKNOWN` (500).

### 4.25 `GET /api/library`

List the caller's saved research items, hydrated to full research items, newest-saved first.
Requires an authenticated session (any role). See [library-slice.md](library-slice.md).

- **Query:** `?limit=`
  - `limit` — page size, default `20`, clamped to `[1, 50]`.
- **Success** `200`:

  ```json
  { "items": [ { "item": { "…ResearchItem…" }, "savedAt": "2026-11-28T10:00:00.000Z" } ], "total": 3 }
  ```

  Each entry pairs the hydrated research item with the save time. The composition root
  hydrates each saved `itemId` through the content module; a save whose item is no longer
  published (unpublished or deleted) is silently omitted, so `total` counts only the
  hydrated entries.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `LIBRARY_VALIDATION_FAILED` (400),
  `LIBRARY_UNKNOWN` (500).

### 4.26 `POST /api/library/items`

Save a published research item to the caller's library. Requires an authenticated session
(any role).

- **Request:** `{ "itemId": "…" }` — `itemId` is a non-empty string (1–200 chars) naming a
  **published** research item. The published check is done at the composition root through the
  content module.
- **Success** `201`: `{ "item": { "userId": "…", "itemId": "…", "savedAt": "…" } }` — or `200`
  with the existing save when the item was already saved. The write is idempotent on
  `(userId, itemId)`, so a second save never creates a duplicate.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `LIBRARY_VALIDATION_FAILED` (400 — bad body),
  `LIBRARY_ITEM_NOT_FOUND` (404 — unknown or unpublished item), `LIBRARY_UNKNOWN` (500).

### 4.27 `DELETE /api/library/items/[id]`

Remove a saved item. Requires an authenticated session (any role).

- **Request:** `id` is the research-item id path segment.
- **Success** `200`: `{ "removed": true | false }` — idempotent; `false` when nothing was saved.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `LIBRARY_UNKNOWN` (500).

### 4.28 Member profile pages (no HTTP endpoint)

The member-profile slice adds **no** HTTP endpoint. `/profile` and `/u/[id]` are
server-rendered pages that read the existing public module surfaces in-process (identity
`getPublicProfile`, content `listPublishedItemsByAuthor`, community `listThreadsByAuthor`,
library `countSavedItems`) and never round-trip through the browser, so there is no new
contract to version here. See [member-profile-slice.md](member-profile-slice.md) and §7 for
how the pages are gated.

### 4.29 `GET /api/community/moderation/threads`

The moderator queue: discussion threads, newest first, **hidden ones included**. Requires an
authenticated session holding the `admin` role. See
[community-moderation-slice.md](community-moderation-slice.md).

- **Query:** `?limit=`
  - `limit` — page size, default `20`, clamped to `[1, 50]` (the same clamp as §4.19).
- **Success** `200`: `{ "threads": [ { "…CommunityThreadSummary…" } ] }` — each summary carries
  `moderationState` and `locked`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_UNKNOWN` (500).

### 4.30 `GET /api/community/moderation/threads/[id]`

Read one thread with **all** of its replies (hidden ones included, oldest first), plus the
moderator audit fields. Requires the `admin` role.

- **Request:** `id` is the thread UUID path segment.
- **Success** `200`:
  `{ "thread": { "…CommunityThread…" }, "replies": [ { "…CommunityReply…" } ] }`, with
  `moderatedBy`/`moderatedAt`/`moderationNote` present.
- **Errors:** `COMMUNITY_THREAD_NOT_FOUND` (404), `AUTH_UNAUTHORIZED` (401),
  `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_UNKNOWN` (500).

### 4.31 `POST /api/community/moderation/threads/[id]`

Apply a thread moderation action. Requires the `admin` role.

- **Request:** `{ "action": "hide" | "restore" | "lock" | "unlock", "note": "…" }` — `action`
  is required; `note` is optional (trimmed, ≤ 500).
- **Success** `200`: `{ "thread": { "…CommunityThread…" } }` — the updated thread, with the
  action stamped as `moderatedBy`/`moderatedAt` (and `moderationNote` when supplied).
- **Behaviour:** on a `hide` action the route additionally notifies the thread's author through the
  `platform` channels (unless the moderator is the author); the response is **unchanged**, and the
  notification is created after the moderation write and is best-effort, so it can never fail the
  request. `restore`/`lock`/`unlock` notify no one. See
  [notifications-slice.md](notifications-slice.md) §6.4.
- **Errors:** `COMMUNITY_VALIDATION_FAILED` (400), `AUTH_UNAUTHORIZED` (401),
  `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_THREAD_NOT_FOUND` (404), `COMMUNITY_UNKNOWN` (500).

### 4.32 `POST /api/community/moderation/replies/[id]`

Apply a reply moderation action. Requires the `admin` role.

- **Request:** `{ "action": "hide" | "restore", "note": "…" }` — replies accept `hide` and
  `restore` only; `note` is optional (trimmed, ≤ 500).
- **Success** `200`: `{ "reply": { "…CommunityReply…" } }`.
- **Behaviour:** on a `hide` action the route additionally notifies the reply's author (unless the
  moderator is the author); the response is **unchanged**, and the notification is best-effort so it
  can never fail the request. `restore` notifies no one. See
  [notifications-slice.md](notifications-slice.md) §6.4.
- **Errors:** `COMMUNITY_VALIDATION_FAILED` (400), `AUTH_UNAUTHORIZED` (401),
  `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_REPLY_NOT_FOUND` (404), `COMMUNITY_UNKNOWN` (500).

### 4.33 `PATCH /api/auth/profile`

The owner-only account edit — the display name and/or the account email. Requires an authenticated
session (any role); session-checked from `okkhor_access`. Introduced as the email edit
([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §6) and widened by the
settings slice to also carry the display name ([settings-slice.md](settings-slice.md) §6).

- **Request:** `{ "displayName": "…", "email": "member@example.com" }` — at least one field. A
  `displayName` (trimmed, 2–80 chars) sets the name; `email` sets the recovery contact, and an
  empty `email` string clears it. `email` is optional in the account and validated when present
  (≤ 160 chars); it is a secondary recovery contact, not an identifier — it is **not unique** and
  never appears in `PublicProfile`. Sending a key with a value does the write; sending an empty
  body is a `400`.
- **Success** `200`: `{ "user": { "…UserProfile…" } }` — the updated profile (with `email` present
  only when one is set).
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `AUTH_VALIDATION_FAILED` (400 — a
  malformed email, a display name outside 2–80 characters, or an empty body).

### 4.34 `POST /api/community/reports`

A member reports a **visible** thread or reply. Requires an authenticated session (any role);
reporting is role-free, like posting. See
[member-reporting-slice.md](member-reporting-slice.md) §6.1.

- **Request:** `{ "targetType": "thread" | "reply", "targetId": "…", "reason": "…", "detail": "…" }`
  — `reason` is one of `spam`, `harassment`, `misinformation`, `off-topic`, `other`; `detail` is
  optional (trimmed, ≤ 1000).
- **Success** `200`: `{ "report": { "…CommunityReport…" } }` — the new report, or the caller's
  **pre-existing** report for the same item (idempotent: one report per member per item). The
  response always carries `status: "open"` for a new report.
- **Errors:** `COMMUNITY_VALIDATION_FAILED` (400), `AUTH_UNAUTHORIZED` (401),
  `COMMUNITY_REPORT_TARGET_NOT_FOUND` (404 — the target is unknown **or** hidden, the same answer a
  member read gives), `COMMUNITY_UNKNOWN` (500).

### 4.35 `GET /api/community/moderation/reports`

The report queue: reports with the content they point at, newest first. Requires the `admin` role.
See [member-reporting-slice.md](member-reporting-slice.md) §6.2.

- **Query:** `?status=&limit=`
  - `status` — `open` | `resolved` | `dismissed`; default `open`.
  - `limit` — page size, default `20`, clamped to `[1, 50]`.
- **Success** `200`:
  `{ "entries": [ { "report": { "…CommunityReport…" }, "thread": { "…CommunityThread…" },
  "reply": { "…CommunityReply…" } } ] }` — `reply` is present only for a reply report. This is a
  moderator-only surface, so `report.reporterId` is present here and stripped from every
  member-facing response.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_UNKNOWN` (500).

### 4.36 `POST /api/community/moderation/reports/[id]`

Close a report as resolved or dismissed. Requires the `admin` role. Closing a report does **not**
change the reported content's visibility — hiding stays a separate moderation action (§4.31–§4.32).
See [member-reporting-slice.md](member-reporting-slice.md) §6.3.

- **Request:** `{ "action": "resolve" | "dismiss", "note": "…" }` — `action` is required; `note` is
  optional (trimmed, ≤ 500).
- **Success** `200`: `{ "report": { "…CommunityReport…" } }` — the closed report, with
  `status`/`resolvedBy`/`resolvedAt` (and `resolutionNote` when supplied).
- **Behaviour:** on a `resolve`/`dismiss` action the route additionally notifies the report's
  reporter (unless the moderator is the reporter); the response is **unchanged**, and the
  notification is best-effort so it can never fail the request. See
  [notifications-slice.md](notifications-slice.md) §6.4.
- **Errors:** `COMMUNITY_VALIDATION_FAILED` (400), `AUTH_UNAUTHORIZED` (401),
  `COMMUNITY_FORBIDDEN` (403), `COMMUNITY_REPORT_NOT_FOUND` (404), `COMMUNITY_UNKNOWN` (500).

### 4.37 `GET /api/notifications`

The caller's inbox, newest first. Requires an authenticated session (any role); owner-scoped to
that session's member. See [notifications-slice.md](notifications-slice.md) §6.1.

> **Note (weekly roundups, W1.1).** The notifications surface is **unchanged** by the weekly
> roundups digest producer — no route, verb, parameter, or response is added. The producer writes
> an in-app row of a new `Notification.type` value (`weekly_roundup`, see
> [data-models.md](data-models.md) §2.13) through the same `createNotification` path, so the existing
> `GET /api/notifications` (§4.37) and `GET /api/notifications/unread-count` (§4.40) read it like any
> other type. The producer still exposes no HTTP endpoint of its own; it is called by the in-repo
> `ADR-008` scheduler (`app/scheduler/**`, started from `instrumentation.ts`) on a weekly cadence
> ([weekly-roundups-slice.md](weekly-roundups-slice.md) §4, §14).

- **Query:** `?limit=` — page size, default `20`, clamped to `[1, 50]`.
- **Success** `200`: `{ "notifications": [ { "…Notification…" } ] }` — the caller's notifications,
  newest first.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `NOTIFICATION_UNKNOWN` (500).

### 4.38 `POST /api/notifications/[id]/read`

Mark one of the caller's notifications read. Requires an authenticated session (any role);
owner-scoped. See [notifications-slice.md](notifications-slice.md) §6.2.

- **Request:** no body.
- **Success** `200`: `{ "notification": { "…Notification…" } }` — the notification with `readAt`
  set; repeated calls return the same read notification (idempotent).
- **Errors:** `AUTH_UNAUTHORIZED` (401), `NOTIFICATION_NOT_FOUND` (404 — an unknown id **or** a
  notification that belongs to another member; the same response in both cases, so the path is not
  an existence oracle), `NOTIFICATION_UNKNOWN` (500).

### 4.39 `POST /api/notifications/read-all`

Mark every unread notification of the caller read. Requires an authenticated session (any role);
owner-scoped. See [notifications-slice.md](notifications-slice.md) §6.3.

- **Request:** no body.
- **Success** `200`: `{ "updated": 3 }` — the number of notifications marked read.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `NOTIFICATION_UNKNOWN` (500).

### 4.40 `GET /api/notifications/unread-count`

The caller's unread notification count — the number the workspace sidebar badge shows. Requires an
authenticated session (any role); owner-scoped to that session's member, exactly like
`GET /api/notifications`. See [unread-badge-slice.md](unread-badge-slice.md) §6.1.

- **Request:** no body and no query parameter.
- **Success** `200`: `{ "unread": 2 }` — the number of the caller's notifications with no `readAt`
  (`0` when none); a plain non-negative integer.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `NOTIFICATION_UNKNOWN` (500).

### 4.41 `GET /api/sessions`

The journal-club session list, soonest first, each with its derived `goingCount`. Requires an
authenticated session (any role). See [journal-club-sessions-slice.md](journal-club-sessions-slice.md)
§6.1.

- **Query:** `?limit=` — page size, default `20`, clamped to `[1, 50]` (an absent/non-numeric/
  non-positive value falls back to the default rather than failing).
- **Success** `200`: `{ "sessions": [ { "…SessionSummary…" } ] }` — the sessions ordered by
  `scheduledAt` ascending, then `id` ascending.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_UNKNOWN` (500).

### 4.42 `POST /api/sessions`

Schedules a session on a published research item. Requires an authenticated session holding a host
role (`scholar` or `admin`); a `learner` is rejected with `SESSION_FORBIDDEN` (403). See
[journal-club-sessions-slice.md](journal-club-sessions-slice.md) §6.3.

- **Request:** `{ "researchItemId": "…", "title": "…", "description": "…"?, "scheduledAt": "…",
  "durationMinutes": 60?, "location": "…" }`.
- **Success** `201`: `{ "session": { "…JournalClubSession…" } }` — `hostId` is the caller,
  `status` is `scheduled`, and `durationMinutes` defaults to `60` when omitted.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_FORBIDDEN` (403), `SESSION_VALIDATION_FAILED`
  (400 — a schema failure, a `scheduledAt` that is not in the future, or a `researchItemId` that
  does not resolve to a **published** item — the item check runs in the composition root),`SESSION_UNKNOWN` (500).

### 4.43 `GET /api/sessions/[id]`

One session with its derived `goingCount` and the caller's own RSVP, when they have set one. Requires
an authenticated session (any role). See [journal-club-sessions-slice.md](journal-club-sessions-slice.md)
§6.2.

- **Request:** no body.
- **Success** `200`: `{ "session": { "…SessionDetail…" } }` — the session plus `goingCount` and
  `callerRsvp` (`"going"`/`"not_going"`, absent when the caller has not RSVP'd). The read returns a
  **count and the caller's own status only** — never another member's identity.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_NOT_FOUND` (404), `SESSION_UNKNOWN` (500).

### 4.44 `PATCH /api/sessions/[id]`

Edits a session's mutable fields (`title`, `description`, `scheduledAt`, `durationMinutes`,
`location`) — a partial change. Only the host or an administrator may edit; anyone else is
`SESSION_FORBIDDEN` (403). See [journal-club-sessions-slice.md](journal-club-sessions-slice.md) §6.4.

- **Request:** any subset of `{ "title", "description", "scheduledAt", "durationMinutes", "location" }`.
- **Success** `200`: `{ "session": { "…JournalClubSession…" } }` — the updated session. When the edit
  moved `scheduledAt`, the route best-effort notifies every **going** registrant (type
  `session_updated`) after the write commits; the response is unchanged by a delivery failure.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_FORBIDDEN` (403 — an unknown id is `404`, not
  `403`), `SESSION_NOT_FOUND` (404), `SESSION_VALIDATION_FAILED` (400 — a schema failure, a
  `scheduledAt` that is not in the future, or an edit to a `cancelled` session), `SESSION_UNKNOWN` (500).

### 4.45 `POST /api/sessions/[id]/cancel`

Cancels a session. Only the host or an administrator may cancel; anyone else is `SESSION_FORBIDDEN`
(403). Idempotent — cancelling an already-cancelled session returns it unchanged without a second
write. See [journal-club-sessions-slice.md](journal-club-sessions-slice.md) §6.5.

- **Request:** no body.
- **Success** `200`: `{ "session": { "…JournalClubSession…" } }` — `status` is `cancelled` and
  `cancelledAt` is set. Every **going** registrant is best-effort notified (type `session_cancelled`)
  after the write commits; a repeat cancel re-notifies no one.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_FORBIDDEN` (403), `SESSION_NOT_FOUND` (404),
  `SESSION_UNKNOWN` (500).

### 4.46 `POST /api/sessions/[id]/rsvp`

Sets the caller's own RSVP for a session. Requires an authenticated session (any role). One row per
`(sessionId, memberId)`, so a repeat or an opposite choice updates the same row. See
[journal-club-sessions-slice.md](journal-club-sessions-slice.md) §6.6.

- **Request:** `{ "status": "going" | "not_going" }`.
- **Success** `200`: `{ "rsvp": { "…SessionRsvp…" } }` — the stored RSVP. When the status is
  `going`, the caller is best-effort notified (type `session_confirmed`, dedupe key
  `session_confirmed:<sessionId>`); a re-RSVP going neither re-notifies nor re-sends.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `SESSION_VALIDATION_FAILED` (400 — an unknown `status` or an
  RSVP to a `cancelled` session), `SESSION_NOT_FOUND` (404), `SESSION_UNKNOWN` (500).

### 4.47 `GET /api/content/reviews`

The administrator submission register — every research item, newest-edited first, optionally
narrowed to one status. Requires an authenticated session with the `admin` role. See
[content-review-slice.md](content-review-slice.md).

- **Request:** optional query `status` — one of the five `ResearchItemStatus` values
  (`draft | submitted | under_review | published | changes_requested`). Uses `okkhor_access`.
- **Success** `200`: `{ "items": [ { "…ResearchItem…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CONTENT_FORBIDDEN` (403 — an
  authenticated non-admin), `CONTENT_VALIDATION_FAILED` (400 — unknown `status` filter),
  `CONTENT_UNKNOWN` (500).

### 4.48 `GET /api/content/reviews/[id]`

One research item for review, whatever its status. Requires the `admin` role. This is the
reviewer's read path — the authoring writes (§4.11, §4.12) return the author's own view instead.

- **Success** `200`: `{ "item": { "…ResearchItem…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403), `CONTENT_ITEM_NOT_FOUND` (404 —
  unknown id), `CONTENT_UNKNOWN` (500).

### 4.49 `PATCH /api/content/reviews/[id]`

Record the reviewer's decision on a submission: claim it, publish it, or send it back. Requires
the `admin` role.

- **Request**

  ```json
  { "status": "published", "reviewNote": "…", "updatedAt": "2026-11-28T10:00:00.000Z" }
  ```

  `status` is `under_review | published | changes_requested`; `reviewNote` is optional (stored
  when present, delivered back to the author on `changes_requested`); `updatedAt` is the
  optimistic-concurrency token.

- **Success** `200`: `{ "item": { "…ResearchItem…" } }`. Every decision stamps `reviewedBy` and
  `reviewedAt`; claiming (`under_review`) is an observation only; `published` stamps `publishedAt`
  once; `changes_requested` returns the item to the author with the note.
- **Notifications:** a `published` or `changes_requested` decision on **someone else's** submission
  writes one best-effort notification to the author (type `content_approved` or
  `content_changes_requested`, dedupe key `content_<outcome>:<itemId>:<reviewedAt>`). A reviewer
  deciding their own submission is not notified, and a notification failure never fails the
  decision. See [notifications-slice.md](notifications-slice.md).
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CONTENT_FORBIDDEN` (403), `CONTENT_VALIDATION_FAILED`
  (400 — an unknown decision or a publish without a Bangla summary), `CONTENT_ITEM_NOT_FOUND` (404),
  `CONTENT_CONFLICT` (409 — a stale `updatedAt`, or a decision on an item that is no longer in
  review), `CONTENT_UNKNOWN` (500).

### 4.50 `GET /api/media/batches`

The ingestion-batch register — every batch, newest-created first, each with its derived
`assetCount`/`uploadedCount`. Requires the `admin` role (media ingestion writes to shared object
storage). See [media-ingestion-slice.md](media-ingestion-slice.md).

- **Success** `200`: `{ "batches": [ { "…MediaBatchSummary…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_UNKNOWN` (500).

### 4.51 `POST /api/media/batches`

Create a batch and return **one presigned `PUT` per file**; the bytes are uploaded straight to
object storage, never through the app (`ADR-003`). Requires the `admin` role.

- **Request:**

  ```json
  {
    "label": "Week 2 clips",
    "files": [
      { "filename": "clip.mp4", "contentType": "video/mp4", "sizeBytes": 4096 },
      { "filename": "scan.png", "contentType": "image/png", "sizeBytes": 2048 }
    ]
  }
  ```

  `label` is optional (defaults to `Ingestion · <n> files`); `files` is 1–200 entries of declared
  metadata only.

- **Success** `201`: `{ "batch": { "…MediaBatch…" }, "assets": [ { "…MediaAsset…" } ], "uploads":
  [ { "…MediaUploadTicket…" } ] }` — one ticket per asset, in input order.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 — an
  empty batch, more than 200 files, or a file over the size ceiling), `MEDIA_UNKNOWN` (500).

### 4.52 `GET /api/media/batches/[id]`

One batch with its assets — the workbench detail read. Requires the `admin` role.

- **Success** `200`: `{ "batch": { "…MediaBatch…" }, "assets": [ { "…MediaAsset…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_BATCH_NOT_FOUND` (404),
  `MEDIA_UNKNOWN` (500).

### 4.53 `PATCH /api/media/batches/[id]`

The batch lifecycle decision: `published` (accept the uploaded assets) or `discarded` (abandon the
batch). Requires the `admin` role.

- **Request:**

  ```json
  { "status": "published", "updatedAt": "2026-11-29T10:00:00.000Z" }
  ```

  `updatedAt` is the client's last-read value and is **required** — the optimistic-concurrency token.

- **Success** `200`: `{ "batch": { "…MediaBatch…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 — a
  missing `updatedAt`, or a status other than `published`/`discarded`), `MEDIA_BATCH_NOT_FOUND` (404),
  `MEDIA_UPLOAD_INCOMPLETE` (409 — a publish while an asset is unverified), `MEDIA_CONFLICT` (409 — a
  non-draft batch or a stale `updatedAt`), `MEDIA_UNKNOWN` (500).

### 4.54 `PATCH /api/media/assets/[id]`

Correct an asset's mapping — its kind and tags — while the batch is a draft. Requires the `admin`
role.

- **Request:** `{ "kind": "video", "tags": ["week-2", "intro"] }` — at least one field.
- **Success** `200`: `{ "asset": { "…MediaAsset…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 —
  neither field present, or an unknown kind), `MEDIA_ASSET_NOT_FOUND` (404), `MEDIA_CONFLICT` (409 —
  the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 4.55 `POST /api/media/assets/[id]/complete`

Verify a direct-to-storage upload: the object is read back via `head` and the asset is marked
`uploaded` (with the stored size) or `failed`. Requires the `admin` role.

- **Request:** no body.
- **Success** `200`: `{ "asset": { "…MediaAsset…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_ASSET_NOT_FOUND` (404),
  `MEDIA_OBJECT_MISSING` (404 — the object is absent; the asset is marked `failed` first),
  `MEDIA_CONFLICT` (409 — the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 4.56 `POST /api/media/assets/[id]/upload-url`

Re-issue a presigned `PUT` for an asset whose upload stalled or failed, so the browser can retry in
place. Requires the `admin` role.

- **Request:** no body.
- **Success** `200`: `{ "upload": { "…MediaUploadTicket…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_ASSET_NOT_FOUND` (404),
  `MEDIA_CONFLICT` (409 — the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 4.57 `GET /api/settings`

The caller's own account preferences. Requires an authenticated session (any role);
session-checked from `okkhor_access`. See [settings-slice.md](settings-slice.md) §6.1.

- **Request:** no body.
- **Success** `200`: `{ "preferences": { "…MemberPreferences…" } }` — the stored preferences, or the
  module defaults when the member has never saved any. The endpoint never returns `404` for a
  member with no record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `SETTINGS_UNKNOWN` (500).

### 4.58 `PATCH /api/settings`

The owner-only preferences edit. The body is a **partial** `MemberPreferences`; absent fields keep
their current value (or the default, on a first write). Requires an authenticated session (any
role); session-checked from `okkhor_access`. The endpoint edits only the session's own member.
See [settings-slice.md](settings-slice.md) §6.2.

- **Request:** `{ "theme": "light", "fontScale": 18, "emailDispatch": false }` — at least one field.
  `theme` is one of `dark`, `light`, `system`; `fontScale` is a whole number of pixels in `12`–`24`;
  `emailDispatch`/`systemPush`/`weeklyRoundups`/`screenReaderOptimized` are booleans. Unknown keys
  are stripped and an empty body is a `400`.
- **Success** `200`: `{ "preferences": { "…MemberPreferences…" } }` — the stored, complete
  preferences after the merge.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `SETTINGS_VALIDATION_FAILED` (400 —
  an empty body, an unknown theme, or a font size outside `12`–`24`), `SETTINGS_UNKNOWN` (500).

### 4.59 `POST /api/feedback`

Records the caller's feedback submission. Requires an authenticated session (any role);
session-checked from `okkhor_access`. The author is taken from the session, never from the body, so a
caller cannot attribute a submission to another member. See [feedback-slice.md](feedback-slice.md)
§6.1.

- **Request:** `{ "category": "bug", "message": "…", "email": "scholar@example.ok" }`. `category` is
  one of `bug`, `feature`, `general`, `accuracy` and defaults to `general` when omitted; `message` is
  required and non-empty (at most 5000 characters); `email` is optional and, when present, must be a
  valid address (an empty string is treated as absent). Unknown keys are stripped.
- **Success** `201`: `{ "submission": { "…FeedbackSubmission…" } }` — the stored, attributed record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `FEEDBACK_VALIDATION_FAILED` (400 —
  an empty message, an unknown category, or a malformed email), `FEEDBACK_UNKNOWN` (500).

### 4.60 `POST /api/curriculum`

Creates a curriculum unit as a **draft**. Requires an authenticated **administrator** session;
session-checked from `okkhor_access`. The curator is taken from the session, never from the body.
See [curriculum-slice.md](curriculum-slice.md) §6.1.

- **Request:** `{ "title": "Physics — Force and Motion", "level": "class-9", "subject": "Science", "summary": "…" }`.
  `title` is required and non-empty (at most 160 characters); `level` is one of `class-6`, `class-7`,
  `class-8`, `class-9`, `class-10`, `ssc`, `hsc`; `subject` is required and non-empty (at most 80
  characters); `summary` is optional (at most 1000 characters) and an empty string is treated as absent.
  Unknown keys are stripped.
- **Success** `201`: `{ "unit": { "…CurriculumUnit…" } }` — the stored record, always `status: "draft"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CURRICULUM_FORBIDDEN` (403 — not an
  administrator), `CURRICULUM_VALIDATION_FAILED` (400 — an empty title/subject, an unknown level, or an
  oversized field), `CURRICULUM_UNKNOWN` (500).

### 4.61 `PATCH /api/curriculum`

Sets a curriculum unit's status (`draft` \| `published`). Requires an authenticated **administrator**
session; session-checked from `okkhor_access`. See [curriculum-slice.md](curriculum-slice.md) §6.2.

- **Request:** `{ "id": "…", "status": "published" }`. `id` is required and non-empty; `status` is one
  of `draft`, `published`. Unknown keys are stripped.
- **Success** `200`: `{ "unit": { "…CurriculumUnit…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CURRICULUM_FORBIDDEN` (403 — not an
  administrator), `CURRICULUM_VALIDATION_FAILED` (400 — a missing id or an unknown status),
  `CURRICULUM_NOT_FOUND` (404 — an unknown id), `CURRICULUM_UNKNOWN` (500).

### 4.62 `POST /api/payments`

Records a revenue entry as **pending**. Requires an authenticated **administrator** session;
session-checked from `okkhor_access`. The recorder is taken from the session, never from the body.
See [payments-slice.md](payments-slice.md) §6.1.

- **Request:** `{ "label": "March subscriptions", "source": "subscription", "amount": 5000 }`. `label`
  is required and non-empty (at most 160 characters); `source` is one of `subscription`, `episode`,
  `sponsorship`, `licensing`; `amount` is a positive whole number of taka (at most 100000000). Unknown
  keys are stripped.
- **Success** `201`: `{ "entry": { "…RevenueEntry…" } }` — the stored record, always
  `status: "pending"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `PAYMENT_FORBIDDEN` (403 — not an
  administrator), `PAYMENT_VALIDATION_FAILED` (400 — an empty label, an unknown stream, a
  non-positive/fractional amount, or an oversized field), `PAYMENT_UNKNOWN` (500).

### 4.63 `PATCH /api/payments`

Sets a revenue entry's status (`pending` \| `settled`). Requires an authenticated **administrator**
session; session-checked from `okkhor_access`. See [payments-slice.md](payments-slice.md) §6.2.

- **Request:** `{ "id": "…", "status": "settled" }`. `id` is required and non-empty; `status` is one
  of `pending`, `settled`. Unknown keys are stripped.
- **Success** `200`: `{ "entry": { "…RevenueEntry…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `PAYMENT_FORBIDDEN` (403 — not an
  administrator), `PAYMENT_VALIDATION_FAILED` (400 — a missing id or an unknown status),
  `PAYMENT_NOT_FOUND` (404 — an unknown id), `PAYMENT_UNKNOWN` (500).

### 4.64 `POST /api/video`

Composes a video production as **queued**. Requires an authenticated **administrator** session;
session-checked from `okkhor_access`. The creator is taken from the session, never from the body.
See [video-studio-slice.md](video-studio-slice.md) §6.1.

- **Request:** `{ "title": "Quantum states, explained", "language": "bn", "format": "landscape" }`.
  `title` is required and non-empty (at most 160 characters); `language` is one of `bn`, `en`;
  `format` is one of `landscape`, `portrait`, `square`. Unknown keys are stripped.
- **Success** `201`: `{ "production": { "…VideoProduction…" } }` — the stored record, always
  `status: "queued"`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `VIDEO_FORBIDDEN` (403 — not an
  administrator), `VIDEO_VALIDATION_FAILED` (400 — an empty title, an unsupported language or format,
  or an oversized field), `VIDEO_UNKNOWN` (500).

### 4.65 `PATCH /api/video`

Sets a video production's status (`queued` \| `in_production` \| `published`). Requires an
authenticated **administrator** session; session-checked from `okkhor_access`. See
[video-studio-slice.md](video-studio-slice.md) §6.2.

- **Request:** `{ "id": "…", "status": "in_production" }`. `id` is required and non-empty; `status`
  is one of `queued`, `in_production`, `published`. Unknown keys are stripped.
- **Success** `200`: `{ "production": { "…VideoProduction…" } }` — the updated record.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `VIDEO_FORBIDDEN` (403 — not an
  administrator), `VIDEO_VALIDATION_FAILED` (400 — a missing id or an unknown status),
  `VIDEO_NOT_FOUND` (404 — an unknown id), `VIDEO_UNKNOWN` (500).

### 4.66 `POST /api/communications`

Composes an announcement as a **draft**. Requires an authenticated **administrator** session;
session-checked from `okkhor_access`. The creator is taken from the session, never from the body.
See [broadcast-center-slice.md](broadcast-center-slice.md) §6.1.

- **Request:** `{ "title": "December schedule", "body": "…", "segment": "all", "channel": "in_app" }`.
  `title` is required and non-empty (at most 160 characters); `body` is required and non-empty (at most
  2000 characters); `segment` is one of `all`, `scholars`; `channel` is one of `in_app`, `email`.
  Unknown keys are stripped.
- **Success** `201`: `{ "announcement": { "…Announcement…" } }` — the stored record, always
  `status: "draft"`. **No notification is delivered on create** — a draft reaches nobody.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `COMMUNICATIONS_FORBIDDEN` (403 — not an
  administrator), `COMMUNICATIONS_VALIDATION_FAILED` (400 — an empty title or body, an unsupported
  segment or channel, or an oversized field), `COMMUNICATIONS_UNKNOWN` (500).

### 4.67 `PATCH /api/communications`

Sets an announcement's status (`draft` \| `published`). Requires an authenticated **administrator**
session; session-checked from `okkhor_access`. See [broadcast-center-slice.md](broadcast-center-slice.md)
§6.2.

- **Request:** `{ "id": "…", "status": "published" }`. `id` is required and non-empty; `status` is one
  of `draft`, `published`. Unknown keys are stripped.
- **Success** `200`: `{ "announcement": { "…Announcement…" } }` — the updated record.
- **Behaviour:** when the result is `published`, the route **additionally delivers** the announcement
  after the write commits: one `announcement` notification per member in the target segment, created
  through the composition-root helper (`app/api/communications/broadcast-producers.ts`), best-effort.
  The response is **unchanged** by delivery, and a delivery failure is logged and swallowed — it can
  never fail the request (§7). The delivery is **idempotent per announcement**: the notification's
  `dedupeKey` is `announcement:<id>`, so reopening and republishing does **not** notify a member twice.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `COMMUNICATIONS_FORBIDDEN` (403 — not an
  administrator), `COMMUNICATIONS_VALIDATION_FAILED` (400 — a missing id or an unknown status),
  `COMMUNICATIONS_NOT_FOUND` (404 — an unknown id), `COMMUNICATIONS_UNKNOWN` (500).

### 4.68 `GET /api/auth/sessions`

Lists the caller's **own** active sessions, newest first. Requires an authenticated session;
session-checked from `okkhor_access`. See [security-settings-slice.md](security-settings-slice.md) §6.1.

- **Success** `200`: `{ "sessions": [ { "id", "createdAt", "expiresAt", "isCurrent" } ] }`. Only
  sessions that are neither revoked nor expired are listed; `isCurrent` marks the session the caller is
  using (from their access token). The response never carries the refresh-token hash or the user id, and
  another member's session can never appear.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `AUTH_UNKNOWN` (500).

### 4.69 `DELETE /api/auth/sessions/[id]`

Revokes one of the caller's **own** sessions. Requires an authenticated session; session-checked from
`okkhor_access`. See [security-settings-slice.md](security-settings-slice.md) §6.2.

- **Success** `200`: `{ "session": { "id", "revokedAt" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `AUTH_SESSION_NOT_FOUND` (404 — the id is
  unknown **or** owned by another member; the two are indistinguishable so the endpoint cannot be used
  to probe for foreign session ids), `AUTH_UNKNOWN` (500).

### 4.70 `PATCH /api/auth/password`

Changes the caller's own password. Requires an authenticated session; session-checked from
`okkhor_access`. See [security-settings-slice.md](security-settings-slice.md) §6.3.

- **Request:** `{ "currentPassword": "…", "newPassword": "…" }`. `currentPassword` is required and
  non-empty; `newPassword` must meet the same policy as registration (at least 8 characters, with a
  letter and a number). Unknown keys are stripped.
- **Success** `200`: `{ "changed": true }`. On success the route **revokes every session except the
  caller's current one**, so a password change signs other devices out without ejecting the person who
  just changed it.
- **Errors:** `AUTH_VALIDATION_FAILED` (400 — a missing current password or a new password that fails
  the policy), `AUTH_PASSWORD_MISMATCH` (400 — the current password is wrong; nothing is written),
  `AUTH_UNAUTHORIZED` (401 — no/invalid session), `AUTH_UNKNOWN` (500).

### 4.71 The `/learning` page (no HTTP endpoint)

The learning-path slice adds **no** HTTP endpoint. `/learning` is a public, server-rendered page that
reads the curriculum module's `listPublishedCurriculumUnits` use case in-process at the composition
root — only `published` units are returned, ordered by class level then title — and never round-trips
through the browser, so there is no new contract to version here. See
[learning-path-slice.md](learning-path-slice.md) and §7 for the public read.

### 4.72 `POST /api/community/threads/[id]/vote`

Records, changes, or clears the caller's vote on a thread. Requires an authenticated session (any
role). See [community-ranking-slice.md](community-ranking-slice.md).

- **Request:** `{ "value": 1 | -1 | 0 }`. `1` is an up-vote, `-1` a down-vote, and `0` clears the
  caller's vote. The write is **idempotent** — the body carries the member's intended final state,
  never a delta — so clicking the arrow a member already holds sends `0` and clears it. The voter
  is stamped from the session; the body never supplies an identity, and a member holds at most one
  vote per thread.
- **Success** `200`:

  ```json
  { "vote": { "threadId": "…", "score": 12, "myVote": 1 } }
  ```

  `score` is the thread's recomputed score after the write (the sum of its votes); `myVote` is the
  caller's resulting vote (`1`, `-1`, or `0`). Votes are **anonymous**: the score is public, but who
  voted is never returned.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400 — an unknown `value`),
  `COMMUNITY_THREAD_NOT_FOUND` (404 — unknown or hidden thread), `COMMUNITY_UNKNOWN` (500). No new
  error codes are introduced; the vote reuses the existing community codes.

### 4.73 `POST /api/community/threads/[id]/save`

Saves or unsaves the caller's bookmark on a thread. Requires an authenticated session (any role).
See [thread-saves-slice.md](thread-saves-slice.md).

- **Request:** `{ "saved": true | false }`. `true` saves, `false` clears the caller's save. The
  write is **idempotent** — the body carries the member's intended final state, never a toggle — so
  clicking "Save" on an already-saved thread sends `true` again and is a no-op, and the bookmark is
  stamped from the session (the body never supplies an identity). A member holds at most one save
  per thread.
- **Success** `200`:

  ```json
  { "save": { "threadId": "…", "saved": true } }
  ```

  `saved` is the caller's resulting state after the write.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `COMMUNITY_VALIDATION_FAILED` (400 — a missing or
  non-boolean `saved`), `COMMUNITY_THREAD_NOT_FOUND` (404 — unknown or hidden thread),
  `COMMUNITY_UNKNOWN` (500). No new error codes are introduced; the save reuses the existing
  community codes.

### 4.74 `GET` / `POST /api/operational-calendar/events`

Lists the operational-calendar events, or creates one. Both require an authenticated session holding
the `admin` role (the calendar is administrator-only internal operational data). See
[operational-calendar.md](operational-calendar.md).

- **`GET /api/operational-calendar/events`** returns every stored event, ordered by `windowStart`
  ascending. **Success** `200`:

  ```json
  { "events": [ { "id": "…", "name": "Eid-ul-Fitr 2027", "windowStart": "…", "windowEnd": "…", "timezone": "Asia/Dhaka", "region": "BD", "recurrence": "annual", "recurrenceRule": "per-year lunar date", "confidence": "high", "expectedImpact": "high", "criticalPaths": ["auth", "playback"], "expiresAt": "…", "owner": "Engineering Lead", "notes": "…" } ] }
  ```

- **`POST /api/operational-calendar/events`** creates one event. **Request** (the §3 fields beyond
  `id`, all camelCase):

  ```json
  {
    "name": "Eid-ul-Fitr 2027",
    "windowStart": "2027-03-19T00:00:00.000Z",
    "windowEnd": "2027-03-21T00:00:00.000Z",
    "timezone": "Asia/Dhaka",
    "region": "BD",
    "recurrence": "annual",
    "recurrenceRule": "per-year lunar date",
    "confidence": "high",
    "expectedImpact": "high",
    "criticalPaths": ["auth", "playback"],
    "expiresAt": "2027-03-25T00:00:00.000Z",
    "owner": "Engineering Lead",
    "notes": "prior-year observation"
  }
  ```

  `timezone` must be a valid IANA zone; `windowEnd` must be after `windowStart`; a recurring
  (`recurrence != "none"`) event must carry `recurrenceRule`; an ad-hoc (`recurrence: "none"`) event
  must carry `expiresAt`. `criticalPaths` defaults to `[]`. **Success** `201`:

  ```json
  { "event": { "id": "…", "name": "Eid-ul-Fitr 2027" } }
  ```

- **Errors:** `AUTH_UNAUTHORIZED` (401), `CALENDAR_FORBIDDEN` (403 — the caller does not hold the
  `admin` role), `CALENDAR_VALIDATION_FAILED` (400), `CALENDAR_UNKNOWN` (500).

### 4.75 `GET /api/operational-calendar/readiness`

Returns the readiness view: every event paired with its resolved readiness state and the fixed §5
checklist. Requires an authenticated session holding the `admin` role. See
[operational-calendar.md](operational-calendar.md) §4.

- **Success** `200`:

  ```json
  { "view": [ { "event": { "id": "…" }, "readiness": { "state": "open", "readinessStart": "…", "leadTimeHours": 72, "hoursUntilWindow": 24 }, "checklist": { "preWindow": ["…"], "twentyFourHour": ["…"], "duringWindow": ["…"], "exitCriteria": ["…"] }, "actions": [ { "kind": "warm_cache", "label": "…", "description": "…", "reversible": true, "rollback": "…" } ] } ] }
  ```

  `state` is one of `scheduled`, `watching`, `open`, `in_window`, `closed`, or `expired`. Events in
  `open`/`in_window` are ordered first, then by `windowStart` ascending.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `CALENDAR_FORBIDDEN` (403), `CALENDAR_UNKNOWN` (500).

### 4.76 `GET` / `POST /api/operational-calendar/actions`

Records a human-confirmed, reversible preparation action, or lists the actions recorded for one
event. Both require an authenticated session holding the `admin` role. See
[operational-calendar.md](operational-calendar.md) §6.

- **`GET /api/operational-calendar/actions?eventId=<id>`** lists the actions recorded for the event,
  ordered by `createdAt` ascending. **Success** `200`:

  ```json
  { "actions": [ { "id": "…", "eventId": "…", "kind": "warm_cache", "confirmedBy": "…", "note": "…", "createdAt": "…" } ] }
  ```

- **`POST /api/operational-calendar/actions`** records one action. **Request:**

  ```json
  { "eventId": "…", "kind": "warm_cache", "note": "operator confirmed" }
  ```

  `kind` is one of `warm_cache`, `warm_manifest`, or `reduce_background_jobs`; `note` is optional.
  The action is **recorded only** — the platform does not itself warm a cache or manifest, or reduce
  jobs — and `confirmedBy` is stamped from the session. **Success** `201`:

  ```json
  { "action": { "id": "…", "eventId": "…", "kind": "warm_cache", "confirmedBy": "…", "note": "…", "createdAt": "…" } }
  ```

- **Errors:** `AUTH_UNAUTHORIZED` (401), `CALENDAR_FORBIDDEN` (403), `CALENDAR_VALIDATION_FAILED`
  (400 — an unknown action `kind`), `CALENDAR_NOT_FOUND` (404 — the `eventId` is unknown),
  `CALENDAR_UNKNOWN` (500).

### 4.77 `PATCH /api/content/items/[id]/notes`

Correct the editorial notes and paper link on a **published** item without reopening review
(US-12.7 — the narrow post-publish correction the write path §4.12 deliberately refuses). Requires
an authenticated session whose principal holds the `content-review` scope — the same scope that
publishes through review (§4.49).

- **Request:** any subset of the correctable fields, plus `updatedAt` — the `updatedAt` the client
  last read, used as the optimistic-concurrency token.

  ```json
  { "notesEn": "…", "notesBn": "…", "paperDoi": "…", "sourceUrl": "…", "updatedAt": "…" }
  ```

  Only those four fields are accepted. The item **stays `published`** — only the corrected fields,
  `updatedBy`, and `updatedAt` change; no review state is reopened.
- **Success** `200`: `{ "item": { "…ResearchItem…" } }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `CONTENT_FORBIDDEN` (403 — a principal
  without `content-review`), `CONTENT_VALIDATION_FAILED` (400), `CONTENT_ITEM_NOT_FOUND` (404 —
  unknown id), `CONTENT_CONFLICT` (409 — the item is not `published`, or `updatedAt` did not match
  the stored version), `CONTENT_UNKNOWN` (500).

### 4.78 `POST /api/payments/checkout`

Starts a hosted checkout for the signed-in member and returns the gateway URL to redirect to.
Requires an authenticated session (any member — there is no role requirement); session-checked from
`okkhor_access`.

- **Request:** `{ "planCode": "standard-monthly", "next": "/watch/…", "provider": "bkash" }`.
  `planCode` is required and non-empty (at most 40 characters) and resolves against the membership
  plan catalogue (`mobile` \| `standard` \| `premium` × `monthly` \| `quarterly` \| `annual`); `next`
  is an optional same-origin path (at most 500 characters); `provider` is an optional payment-method
  id, one of `bkash`, `stripe`. Unknown keys are stripped.
- **Success** `201`:

  ```json
  { "checkout": { "paymentId": "…", "providerReference": "…", "redirectUrl": "https://…" } }
  ```

  The payment is recorded as `pending` **before** the gateway is contacted and the gateway's session
  id is persisted on the row, so an unknown plan is a `404` even when the provider is not configured.
  The client redirects the browser to `redirectUrl`.
- **Provider selection:** the requested `provider` is honored only when it is a method the plan page
  can start (`bkash` or `stripe`); otherwise the deployment default (`MEMBERSHIP_PAYMENT_PROVIDER`,
  itself defaulting to `bkash`) is used. The gateway is built from that provider's credentials.
- **Open-redirect guard:** `next` is honored only when it resolves to a same-origin path; an off-site
  or malformed value is ignored and the billing page is used as the return target.
- **Errors:** `AUTH_UNAUTHORIZED` (401 — no/invalid session), `MEMBERSHIP_VALIDATION_FAILED` (400 —
  the body failed schema validation, e.g. a `provider` outside the selectable set),
  `MEMBERSHIP_PLAN_NOT_FOUND` (404 — the `planCode` is unknown), `MEMBERSHIP_PROVIDER_INVALID`
  (500 — the selected provider's credentials are missing; 502 — the gateway rejected the call),
  `MEMBERSHIP_UNKNOWN` (500).

## 5. Rate Limiting

Applied to `register`, `login`, `password-reset/request`, and `password-reset/confirm`. The client
identifier is the first hop of `x-forwarded-for`, falling back to `x-real-ip`, falling back to the
constant `"unknown"`. Identifiers are SHA-256 hashed before being used as a key, so raw addresses
never enter the keyspace.

| Scope | Limit | Window |
| --- | --- | --- |
| `login` | 10 | 300 s |
| `register` | 5 | 3600 s |
| `passwordResetRequest` | 5 | 3600 s |
| `passwordResetConfirm` | 10 | 900 s (`PASSWORD_RESET_MAX_AGE_SECONDS`) |

The `passwordResetConfirm` window matches the reset code's lifetime, so a 6-digit code cannot be
brute-forced inside its validity ([password-reset-delivery-slice.md](password-reset-delivery-slice.md)
§7, §9).

Exceeding a budget returns `AUTH_RATE_LIMITED` (429). **Degradation rule:** if the ephemeral
store is unavailable, the request is allowed through (rate limiting must not fail the
request). See [data-models.md](data-models.md) §5.2 and `docs/configuration.md`.

## 6. Error Codes

| Code | Status | Meaning |
| --- | --- | --- |
| `AUTH_VALIDATION_FAILED` | 400 | Request body failed schema validation |
| `AUTH_USER_EXISTS` | 409 | Phone number already registered |
| `AUTH_INVALID_CREDENTIALS` | 401 | Unknown phone or wrong password |
| `AUTH_UNAUTHORIZED` | 401 | Missing/invalid session, user gone |
| `AUTH_TOKEN_INVALID` | 401 | Refresh token invalid |
| `AUTH_TOKEN_EXPIRED` | 401 | Token expired |
| `AUTH_RESET_INVALID` | 400 | Reset token unknown, used, or expired |
| `AUTH_PASSWORD_MISMATCH` | 400 | The supplied current password is incorrect (`PATCH /api/auth/password`) |
| `AUTH_FORBIDDEN` | 403 | Authenticated user lacks the required role (e.g. a non-admin role grant) |
| `AUTH_SESSION_NOT_FOUND` | 404 | The session id is unknown or not owned by the caller |
| `AUTH_RATE_LIMITED` | 429 | Rate-limit budget exceeded |
| `AUTH_UNKNOWN` | 500 | Unhandled failure (fallback) |

The executable source of truth for the codes is
`src/modules/identity/domain/auth-errors.ts`; this table must be kept in sync with it.

The content endpoints use a parallel set of codes, whose executable source of truth is
`src/modules/content/domain/content-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `CONTENT_INVALID_CURSOR` | 400 | `cursor` query parameter is malformed |
| `CONTENT_VALIDATION_FAILED` | 400 | Write request body failed schema validation |
| `CONTENT_FORBIDDEN` | 403 | Authenticated user does not hold an author role |
| `CONTENT_ITEM_NOT_FOUND` | 404 | Id is unknown or the item is not published |
| `CONTENT_CONFLICT` | 409 | `updatedAt` did not match the stored version (stale write) |
| `CONTENT_UNKNOWN` | 500 | Unhandled failure (fallback) |

The verification endpoints use a parallel set of codes, whose executable source of truth is
`src/modules/verification/domain/verification-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `VERIFICATION_VALIDATION_FAILED` | 400 | Request body failed schema validation, or an incomplete submission |
| `VERIFICATION_FORBIDDEN` | 403 | Authenticated user does not hold the `admin` role |
| `VERIFICATION_APPLICATION_NOT_FOUND` | 404 | The caller has no application, or the id is unknown |
| `VERIFICATION_CONFLICT` | 409 | Duplicate application, a non-editable/non-reviewable state, or a stale write |
| `VERIFICATION_UNKNOWN` | 500 | Unhandled failure (fallback) |

The community endpoints use a parallel set of codes, whose executable source of truth is
`src/modules/community/domain/community-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `COMMUNITY_VALIDATION_FAILED` | 400 | Request body failed schema validation |
| `COMMUNITY_INVALID_CURSOR` | 400 | `cursor` query parameter is malformed |
| `COMMUNITY_FORBIDDEN` | 403 | Authenticated user does not hold the `admin` role |
| `COMMUNITY_THREAD_NOT_FOUND` | 404 | Thread id is unknown (or, on a member read, moderated to `hidden`) |
| `COMMUNITY_REPLY_NOT_FOUND` | 404 | Reply id is unknown |
| `COMMUNITY_REPORT_TARGET_NOT_FOUND` | 404 | The report target is unknown **or** hidden (the same answer a member read gives) |
| `COMMUNITY_REPORT_NOT_FOUND` | 404 | Report id is unknown |
| `COMMUNITY_THREAD_LOCKED` | 409 | A reply was attempted on a locked thread |
| `COMMUNITY_UNKNOWN` | 500 | Unhandled failure (fallback) |

The search endpoint uses a parallel set of codes, whose executable source of truth is
`src/modules/search/domain/search-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SEARCH_VALIDATION_FAILED` | 400 | Query parameters failed schema validation (empty/over-long `q`, unknown `kind`/`sort`) |
| `SEARCH_UNKNOWN` | 500 | Unhandled failure (fallback) |

The AI summarization path (§4.24) uses a parallel set of codes, whose executable source of truth
is `src/modules/summarization/domain/summarization-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `AI_SUMMARY_FAILED` | 502 | The provider call failed or returned an empty/invalid summary |
| `AI_UNAVAILABLE` | 503 | Summarization is not configured (no provider credentials) |
| `AI_UNKNOWN` | 500 | Unhandled failure (fallback) |

The library endpoints (§4.25–§4.27) use a parallel set of codes, whose executable source of
truth is `src/modules/library/domain/library-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `LIBRARY_VALIDATION_FAILED` | 400 | Request body/query failed schema validation (missing `itemId`) |
| `LIBRARY_ITEM_NOT_FOUND` | 404 | The item to save does not exist or is not published |
| `LIBRARY_UNKNOWN` | 500 | Unhandled failure (fallback) |

The notifications endpoints (§4.37–§4.40) use a parallel set of codes, whose executable source of
truth is `src/modules/notifications/domain/notification-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `NOTIFICATION_NOT_FOUND` | 404 | The notification id is unknown **or** belongs to another member — the same response in both cases |
| `NOTIFICATION_UNKNOWN` | 500 | Unhandled failure (fallback) |

The sessions endpoints (§4.41–§4.46) use a parallel set of codes, whose executable source of truth
is `src/modules/sessions/domain/session-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SESSION_VALIDATION_FAILED` | 400 | Request body failed schema validation, a `scheduledAt` that is not in the future, an edit/RSVP of a `cancelled` session, or a `researchItemId` that does not resolve to a published item (the check runs in the composition root) |
| `SESSION_FORBIDDEN` | 403 | The caller does not hold a host role (schedule), or is neither the session's host nor an `admin` (edit/cancel) |
| `SESSION_NOT_FOUND` | 404 | The session id is unknown |
| `SESSION_UNKNOWN` | 500 | Unhandled failure (fallback) |

The media-ingestion endpoints (§4.50–§4.56) use a parallel set of codes, whose executable source of
truth is `src/modules/media/domain/media-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `MEDIA_VALIDATION_FAILED` | 400 | The request failed schema validation, exceeded the per-file size ceiling, or carried an invalid status |
| `MEDIA_FORBIDDEN` | 403 | The caller does not hold the `admin` role |
| `MEDIA_BATCH_NOT_FOUND` | 404 | The batch id is unknown |
| `MEDIA_ASSET_NOT_FOUND` | 404 | The asset id is unknown |
| `MEDIA_OBJECT_MISSING` | 404 | The uploaded object was not found in storage (the asset is marked `failed` first) |
| `MEDIA_CONFLICT` | 409 | A non-draft batch was changed, or the `updatedAt` was stale |
| `MEDIA_UPLOAD_INCOMPLETE` | 409 | A publish was attempted while an asset had not finished uploading |
| `MEDIA_UNKNOWN` | 500 | Unhandled failure (fallback) |

The settings endpoints (§4.57–§4.58) use a parallel set of codes, whose executable source of truth
is `src/modules/settings/domain/settings-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `SETTINGS_VALIDATION_FAILED` | 400 | The preferences body failed schema validation (empty, unknown theme, or a font size outside `12`–`24`) |
| `SETTINGS_UNKNOWN` | 500 | Unhandled failure (fallback) |

The feedback endpoint (§4.59) uses a parallel set of codes, whose executable source of truth is
`src/modules/feedback/domain/feedback-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `FEEDBACK_VALIDATION_FAILED` | 400 | The submission body failed schema validation (empty message, unknown category, or a malformed email) |
| `FEEDBACK_UNKNOWN` | 500 | Unhandled failure (fallback) |

The curriculum endpoints (§4.60–§4.61) use a parallel set of codes, whose executable source of truth is
`src/modules/curriculum/domain/curriculum-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `CURRICULUM_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty title/subject, unknown level, or unknown status) |
| `CURRICULUM_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `CURRICULUM_NOT_FOUND` | 404 | The referenced unit id is unknown |
| `CURRICULUM_UNKNOWN` | 500 | Unhandled failure (fallback) |

The payments endpoints (§4.62–§4.63) use a parallel set of codes, whose executable source of truth is
`src/modules/payments/domain/payment-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `PAYMENT_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty label, unknown stream, non-positive/fractional amount, or unknown status) |
| `PAYMENT_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `PAYMENT_NOT_FOUND` | 404 | The referenced entry id is unknown |
| `PAYMENT_UNKNOWN` | 500 | Unhandled failure (fallback) |

The video endpoints (§4.64–§4.65) use a parallel set of codes, whose executable source of truth is
`src/modules/video/domain/video-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `VIDEO_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty title, unsupported language or format, or unknown status) |
| `VIDEO_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `VIDEO_NOT_FOUND` | 404 | The referenced production id is unknown |
| `VIDEO_UNKNOWN` | 500 | Unhandled failure (fallback) |

The communications endpoints (§4.66–§4.67) use a parallel set of codes, whose executable source of truth
is `src/modules/communications/domain/announcement-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `COMMUNICATIONS_VALIDATION_FAILED` | 400 | The request body failed schema validation (empty title or body, unsupported segment or channel, or unknown status) |
| `COMMUNICATIONS_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `COMMUNICATIONS_NOT_FOUND` | 404 | The referenced announcement id is unknown |
| `COMMUNICATIONS_UNKNOWN` | 500 | Unhandled failure (fallback) |

The operational-calendar endpoints (§4.74–§4.76) use a parallel set of codes, whose executable source
of truth is `src/modules/operational-calendar/domain/calendar-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `CALENDAR_VALIDATION_FAILED` | 400 | The request body failed schema validation (bad IANA timezone, `windowEnd` not after `windowStart`, a recurring event without `recurrenceRule`, an ad-hoc event without `expiresAt`, or an unknown action `kind`) |
| `CALENDAR_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `CALENDAR_NOT_FOUND` | 404 | The referenced event id is unknown |
| `CALENDAR_UNKNOWN` | 500 | Unhandled failure (fallback) |

The membership endpoints (§4.78) use a parallel set of codes, whose executable source of truth is
`src/modules/membership/domain/membership-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `MEMBERSHIP_VALIDATION_FAILED` | 400 | The request body failed schema validation, a refund was attempted on a non-refundable payment, or a gateway callback could not be parsed |
| `MEMBERSHIP_PLAN_NOT_FOUND` | 404 | The `planCode` is unknown |
| `MEMBERSHIP_PROVIDER_INVALID` | 400 / 500 / 502 | An unknown provider name (400), a selectable provider whose credentials are missing (500), or a gateway that rejected the call (502) |
| `MEMBERSHIP_AMOUNT_MISMATCH` | 409 | A verified callback's amount did not match the recorded payment |
| `MEMBERSHIP_CURRENCY_MISMATCH` | 409 | A verified callback's currency did not match the recorded payment |
| `MEMBERSHIP_ALREADY_REFUNDED` | 409 | The payment is already `refunded` |
| `MEMBERSHIP_REFUND_IN_PROGRESS` | 409 | A refund for the payment is already in flight |
| `MEMBERSHIP_REFUND_DECLINED` | 502 | The gateway declined the refund |
| `MEMBERSHIP_NOT_FOUND` | 404 | The payment id is unknown (503 if the ledger row cannot be read) |
| `MEMBERSHIP_FORBIDDEN` | 403 | The authenticated caller does not hold the `admin` role |
| `MEMBERSHIP_UNKNOWN` | 500 | Unhandled failure (fallback) |
| `MEMBERSHIP_ALREADY_CONFIRMED` | — | Reserved; declared in the union but not currently raised |

## 7. Route Protection (non-API)

The edge middleware (`middleware.ts`) gates page routes, not API routes:

- matchers: `/search/:path*`, `/sessions/:path*`, `/studio/:path*`, `/admin/:path*`, `/library/:path*`, `/notifications/:path*`, `/profile/:path*`, `/settings/:path*`, `/feedback/:path*`
- view-open surfaces: `/community/:path*`, `/categories/:path*`, and `/scholar-verify/:path*` are
  **not** edge-gated, so an anonymous visitor can browse discussions and read the Scholar-access
  request page. Their write actions stay gated at the API edge — `resolveCommunityActor` and
  `resolveVerificationActor` each return `AUTH_UNAUTHORIZED` (401) without a session — so only
  posting, commenting, voting, saving, and submitting an application require a sign-in.
- behaviour: verify `okkhor_access` at the edge; on missing/invalid token redirect to
  `/auth?next=<original-path>`.

`/studio` is additionally gated server-side by role: the layout resolves the session and
renders the authoring UI only for `scholar`/`admin`, otherwise a restricted notice
(see [content-authoring-slice.md](content-authoring-slice.md) §7).

`/admin/verifications` is likewise gated server-side by role: the layout renders the review
queue only for `admin`, otherwise a restricted notice (see
[scholar-verification-slice.md](scholar-verification-slice.md)).

`/admin/community` is gated the same way: the layout renders the moderation queue only for
`admin`, otherwise a restricted notice, and every moderation use case asserts the rule again in
the application layer. The four moderation endpoints (§4.29–§4.32) on the `/admin/:path*`
matcher re-check the session defensively and return `COMMUNITY_FORBIDDEN` (403) to a
non-administrator (see [community-moderation-slice.md](community-moderation-slice.md)).

`/admin/content` (the content register) and `/admin/content/review` (the submission queue and its
`[id]` review console) are gated the same way: the layouts resolve the session and render only for
`admin`, otherwise a restricted notice, and the review endpoints (§4.47–§4.49) assert the rule
again in the application layer with `CONTENT_FORBIDDEN` (403) (see
[content-review-slice.md](content-review-slice.md)).

`/community`, `/community/new`, and `/community/[id]` are **view-open**: an anonymous visitor can
browse discussions, and the pages render their read views for a guest (the `ConsumerShell` header is
stateful, so save/vote affordances appear only once a session resolves). The write actions re-check
the session at the API edge — the community endpoints (§4.19–§4.22) return `AUTH_UNAUTHORIZED` (401)
without one — so posting, commenting, voting, and saving require a sign-in; there is no role
requirement (see [community-slice.md](community-slice.md)).

`/search` is covered by the `/search/:path*` matcher at the edge; the layout additionally
resolves the session and renders the pages inside the protected workspace chrome. The
`GET /api/search` endpoint (§4.23) re-checks the session defensively and returns
`AUTH_UNAUTHORIZED` (401) without one. Because discovery is members-only, the search index
must never surface member-only community threads to anonymous visitors (`ADR-006`).

`/library` is covered by the `/library/:path*` matcher at the edge; the layout additionally
resolves the session and renders the page inside the protected workspace chrome. The three
library endpoints (§4.25–§4.27) re-check the session defensively and return `AUTH_UNAUTHORIZED`
(401) without one — there is no role requirement (any authenticated member may keep a library;
see [library-slice.md](library-slice.md)).

The `/content` and `/content/[id]` pages are **not** gated: the read path is intentionally
public (see `content-comprehension-slice.md`). The item detail page renders the `SaveItemButton`
island: an authenticated viewer gets the Save/Saved toggle, and an anonymous visitor gets a
sign-in affordance that returns to the item (`/auth?next=/content/[id]`).

`/profile` is covered by the `/profile/:path*` matcher at the edge; the layout additionally
resolves the session and renders the page inside the protected workspace chrome, and the page
re-checks the session and redirects to `/auth?next=/profile` without one
(see [member-profile-slice.md](member-profile-slice.md)). The `PATCH /api/auth/profile` endpoint
(§4.33), which edits the owner's display name and account email, also re-checks the session from
`okkhor_access` and returns `AUTH_UNAUTHORIZED` (401) without one — it has no role requirement
([password-reset-delivery-slice.md](password-reset-delivery-slice.md) §7).

`/u/[id]` is intentionally **not** gated: a member's public footprint (display name, role
badge, member-since, and published items) is public, matching the public read path. The
members-only community-threads section is rendered only for a signed-in viewer; an anonymous
visitor gets a sign-in prompt (`/auth?next=/u/[id]`). An unknown id renders the route's
`not-found`. See [member-profile-slice.md](member-profile-slice.md) §7.

The browse surfaces split on audience. `/topics` (the browse index) and `/tags/[tag]`
(research by tag) are **not** gated: the research-tag reads are public, matching the public
read path, so the pages render for anonymous visitors too. Only the community-category
section of `/topics` is members-only: a signed-in viewer sees the category counts, an
anonymous visitor gets a sign-in prompt (`/auth?next=/topics`). `/categories/[category]`
(community threads by category) is **view-open** too: an anonymous visitor can browse the threads,
and every category read filters `moderation_state = 'visible'` in the repository so a hidden thread
cannot leak through a count or list. The write actions stay gated at the API edge. There is **no new
HTTP endpoint** for these surfaces — they reuse the existing content/community modules' reads at the
composition root (see [topic-browse-slice.md](topic-browse-slice.md) §6–§7).

`/sessions` and `/sessions/[id]` are covered by the `/sessions/:path*` matcher at the edge; the
layout additionally resolves the session and renders the pages inside the protected workspace chrome,
and the pages re-check the session so an anonymous visitor sees a restricted notice rather than a
list or an RSVP island. The six sessions endpoints (§4.41–§4.46) re-check the session defensively
and return `AUTH_UNAUTHORIZED` (401) without one; scheduling additionally asserts the host role and
editing/cancelling the host-or-admin rule in the application layer (see
[journal-club-sessions-slice.md](journal-club-sessions-slice.md) §7).

`/settings` is covered by the `/settings/:path*` matcher at the edge; the layout additionally
resolves the session and renders the page inside the protected workspace chrome, and the page
re-checks the session and redirects to `/auth?next=/settings` without one (see
[settings-slice.md](settings-slice.md) §6–§7). The two settings endpoints (§4.57–§4.58) re-check the
session defensively and return `AUTH_UNAUTHORIZED` (401) without one — there is no role
requirement, because a member edits only their own preferences. The Account section reuses
`PATCH /api/auth/profile` (§4.33) to edit the display name and email.

`/settings/security` is covered by the same `/settings/:path*` matcher at the edge; the page resolves
the viewer and redirects to `/auth?next=/settings/security` without one (see
[security-settings-slice.md](security-settings-slice.md) §6–§7). The three security endpoints
(§4.68–§4.70) re-check the session defensively and return `AUTH_UNAUTHORIZED` (401) without one — there
is **no role requirement**, because a member manages only their own sessions and password, and there is
no administrator path into another member's sessions. A foreign or unknown session id returns
`AUTH_SESSION_NOT_FOUND` (404). **No middleware change is needed** — the route is already inside the
`/settings/:path*` matcher.

`/feedback` is covered by the `/feedback/:path*` matcher at the edge; the layout additionally
resolves the session and renders the page inside the protected workspace chrome, and the page
re-checks the session and redirects to `/auth?next=/feedback` without one (see
[feedback-slice.md](feedback-slice.md) §6–§7). The feedback endpoint (§4.59) re-checks the session
defensively and returns `AUTH_UNAUTHORIZED` (401) without one — there is no role requirement, because
a member submits feedback attributed only to themselves.

`/admin/curriculum` is covered by the existing `/admin/:path*` matcher at the edge; the page (a leaf
route with its own `ProtectedWorkspaceShell`, like `/admin` and `/admin/scholars`) resolves the viewer
and renders the restricted notice unless the `admin` gate (`canCurate`) passes (see
[curriculum-slice.md](curriculum-slice.md) §6–§7). The two curriculum endpoints (§4.60–§4.61) re-check
the session defensively and return `AUTH_UNAUTHORIZED` (401) without one and `CURRICULUM_FORBIDDEN`
(403) to a non-administrator, because curation is administrator-only. **No middleware change is
needed** — the route is already inside the `/admin/:path*` matcher.

The learner-facing `/learning` page (the "Learning Path") is intentionally **not** gated: a published
curriculum unit is public content, matching the public read path, so the page renders for anonymous
visitors too (see [learning-path-slice.md](learning-path-slice.md) §6–§7). It reads the curriculum
module's published-only read at the composition root (§4.71), adds **no HTTP endpoint**, and adds
**no `middleware.ts` change** — the route is deliberately outside every matcher, so a draft unit can
never be exposed and no session is required.

`/admin/payments` is covered by the existing `/admin/:path*` matcher at the edge; the page (a leaf
route with its own `ProtectedWorkspaceShell`, like `/admin` and `/admin/curriculum`) resolves the viewer
and renders the restricted notice unless the `admin` gate (`canManagePayments`) passes (see
[payments-slice.md](payments-slice.md) §6–§7). The two payments endpoints (§4.62–§4.63) re-check the
session defensively and return `AUTH_UNAUTHORIZED` (401) without one and `PAYMENT_FORBIDDEN` (403) to a
non-administrator, because ledger administration is administrator-only. **No middleware change is
needed** — the route is already inside the `/admin/:path*` matcher.

`/admin/video` is covered by the existing `/admin/:path*` matcher at the edge; the page (a leaf
route with its own `ProtectedWorkspaceShell`, like `/admin` and `/admin/payments`) resolves the viewer
and renders the restricted notice unless the `admin` gate (`canManageVideo`) passes (see
[video-studio-slice.md](video-studio-slice.md) §6–§7). The two video endpoints (§4.64–§4.65) re-check
the session defensively and return `AUTH_UNAUTHORIZED` (401) without one and `VIDEO_FORBIDDEN` (403) to
a non-administrator, because production administration is administrator-only. **No middleware change
is needed** — the route is already inside the `/admin/:path*` matcher.

`/admin/communications` is covered by the existing `/admin/:path*` matcher at the edge; the page (a leaf
route with its own `ProtectedWorkspaceShell`, like `/admin` and `/admin/video`) resolves the viewer and
renders the restricted notice unless the `admin` gate (`canManageCommunications`) passes (see
[broadcast-center-slice.md](broadcast-center-slice.md) §6–§7). The two communications endpoints
(§4.66–§4.67) re-check the session defensively and return `AUTH_UNAUTHORIZED` (401) without one and
`COMMUNICATIONS_FORBIDDEN` (403) to a non-administrator, because broadcasting is administrator-only.
**No middleware change is needed** — the route is already inside the `/admin/:path*` matcher.

## 8. Client Usage

Browser helpers live in `src/modules/identity/client/session-client.ts`:

- `fetchSession()` → `GET /api/auth/session`
- `refreshSession()` → `POST /api/auth/refresh` (returns boolean)
- `ensureSession()` → `fetchSession()`, and on failure `refreshSession()` then retry
- `logoutSession()` → `POST /api/auth/logout`

All calls use `credentials: "include"` so the httpOnly cookies are sent.
