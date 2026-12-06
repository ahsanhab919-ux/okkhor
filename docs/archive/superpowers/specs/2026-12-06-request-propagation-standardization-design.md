# Design: Request-propagation standardization across all API modules

- **Date:** 2026-12-06
- **Status:** Approved (standing autonomy granted by the user)
- **Scope:** `app/api/**` route handlers and `src/modules/*/api/*-http.ts` helpers
- **Related:** ADR-001 (framework-free application/domain layers), ADR-011 (application-layer authorization is authoritative)

## 1. Problem

Every module exposes an HTTP failure helper (`<module>ErrorResponse(error)`) that turns a thrown
value into a JSON error body. The `identity` module was the first to carry the per-request
correlation id (`x-request-id`) through that path: it mints/resolves the id, stamps it on the
envelope `{ error: { code, message, details?, requestId } }`, and echoes it on the response header.

The other 22 modules still emit the legacy two-field envelope `{ error: { code, message } }` and
never receive the request, so:

- Their error responses carry no `requestId`, breaking correlation with logs for anything outside
  identity.
- The request object is not propagated to the failure path at all, so `resolveRequestId` cannot see
  the middleware-minted id.
- The 22 helpers duplicate the same three branches (module error → `SyntaxError` → unknown) with no
  shared implementation, so any fix has to be applied 23 times.

## 2. Goal

Propagate the `request` object into every module's HTTP failure path and emit the uniform envelope
everywhere, with a single shared implementation, without changing any other observable behavior
(status codes, codes, messages) and without leaking `NextRequest` below the HTTP boundary
(ADR-001).

## 3. Design

### 3.1 Shared infrastructure — `src/shared/http/`

**`request-id.ts`** — owns the correlation-id contract, moved out of `identity` so it is not
identity-scoped:

- `export const REQUEST_ID_HEADER = "x-request-id"`
- `export function resolveRequestId(request?: NextRequest): string` — reads the forwarded header;
  falls back to `crypto.randomUUID()` when absent (tests, direct calls).

**`api-error.ts`** — one failure choke point for every module-backed endpoint:

```ts
export interface DomainErrorLike {
  code: string;
  message: string;
  status: number;
  details?: unknown;
}

export interface ApiErrorSpec<TDomainError extends DomainErrorLike> {
  label: string;                                   // console label, e.g. "media"
  isDomainError: (error: unknown) => error is TDomainError;
  validationCode?: string;                         // omit to keep the no-SyntaxError-branch modules
  unknownCode: string;
  unknownMessage: string;
}

export function apiErrorResponse<TDomainError extends DomainErrorLike>(
  error: unknown,
  request: NextRequest | undefined,
  spec: ApiErrorSpec<TDomainError>,
): NextResponse;
```

Behavior, unchanged from the identity reference implementation:

1. `isDomainError(error)` → `{ error: { code, message, details?, requestId } }` at `error.status`.
2. `error instanceof SyntaxError` **and** `validationCode` present → 400 with
   `<validationCode>` / `"Request body must be valid JSON."`.
3. otherwise → `console.error("[<label>] <unknownMessage>", error)` and a 500 with `<unknownCode>` /
   `<unknownMessage>`.

Every branch: `details` is omitted entirely when `undefined`; the resolved `requestId` is echoed on
the response via the `x-request-id` header.

### 3.2 Thin per-module delegates

Each `src/modules/<m>/api/<m>-http.ts` keeps its public `xxxJson` and `xxxErrorResponse` names
(161 call sites depend on them) but `xxxErrorResponse` becomes a delegate:

```ts
export function mediaErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "media",
    isDomainError: (e): e is MediaError => e instanceof MediaError,
    validationCode: "MEDIA_VALIDATION_FAILED",
    unknownCode: "MEDIA_UNKNOWN",
    unknownMessage: "Unexpected media service failure.",
  });
}
```

`identity`'s `authErrorResponse` becomes the same kind of delegate (`label: "auth"`), removing its
private `resolveRequestId` / `errorEnvelope` / `withRequestId` copies.

`middleware.ts` and `auth-http.ts` import `REQUEST_ID_HEADER` from `src/shared/http/request-id`;
`auth-config.ts` no longer exports it.

### 3.3 Call-site propagation

Every `<module>ErrorResponse(error)` call in `app/api/**` becomes
`<module>ErrorResponse(error, request)`. Each route handler already declares `request: NextRequest`;
the single exception is `app/api/content/items/[id]/route.ts` GET, whose `_request` parameter is
renamed to `request` (it is now used). Two `authErrorResponse(new AuthError(...))` sites in
`app/api/admin/users/[id]/roles/route.ts` are updated by hand (the argument is a constructor call,
not an identifier).

### 3.4 Module spec table

| Module | Helper | Domain error | validationCode | unknownCode | unknownMessage |
|---|---|---|---|---|---|
| analytics | `analyticsErrorResponse` | `AnalyticsError` | `ANALYTICS_VALIDATION_FAILED` | `ANALYTICS_UNKNOWN` | Unexpected analytics service failure. |
| communications | `communicationsErrorResponse` | `CommunicationsError` | `COMMUNICATIONS_VALIDATION_FAILED` | `COMMUNICATIONS_UNKNOWN` | Unexpected communications service failure. |
| community | `communityErrorResponse` | `CommunityError` | `COMMUNITY_VALIDATION_FAILED` | `COMMUNITY_UNKNOWN` | Unexpected community service failure. |
| content | `contentErrorResponse` | `ContentError` | `CONTENT_VALIDATION_FAILED` | `CONTENT_UNKNOWN` | Unexpected content service failure. |
| curriculum | `curriculumErrorResponse` | `CurriculumError` | `CURRICULUM_VALIDATION_FAILED` | `CURRICULUM_UNKNOWN` | Unexpected curriculum service failure. |
| episodes | `episodeErrorResponse` | `EpisodeError` | `EPISODE_VALIDATION_FAILED` | `EPISODE_UNKNOWN` | Unexpected episode service failure. |
| feedback | `feedbackErrorResponse` | `FeedbackError` | `FEEDBACK_VALIDATION_FAILED` | `FEEDBACK_UNKNOWN` | Unexpected feedback service failure. |
| identity | `authErrorResponse` | `AuthError` | `AUTH_VALIDATION_FAILED` | `AUTH_UNKNOWN` | Unexpected authentication failure. |
| institutional-inquiry | `institutionalInquiryErrorResponse` | `InstitutionalInquiryError` | `INSTITUTIONAL_INQUIRY_VALIDATION_FAILED` | `INSTITUTIONAL_INQUIRY_UNKNOWN` | Unexpected institutional inquiry failure. |
| library | `libraryErrorResponse` | `LibraryError` | `LIBRARY_VALIDATION_FAILED` | `LIBRARY_UNKNOWN` | Unexpected library service failure. |
| media | `mediaErrorResponse` | `MediaError` | `MEDIA_VALIDATION_FAILED` | `MEDIA_UNKNOWN` | Unexpected media service failure. |
| membership | `membershipErrorResponse` | `MembershipError` | `MEMBERSHIP_VALIDATION_FAILED` | `MEMBERSHIP_UNKNOWN` | Unexpected membership service failure. |
| notifications | `notificationErrorResponse` | `NotificationError` | _(none)_ | `NOTIFICATION_UNKNOWN` | Unexpected notification service failure. |
| operational-calendar | `calendarErrorResponse` | `OperationalCalendarError` | `CALENDAR_VALIDATION_FAILED` | `CALENDAR_UNKNOWN` | Unexpected operational calendar service failure. |
| payments | `paymentErrorResponse` | `PaymentError` | `PAYMENT_VALIDATION_FAILED` | `PAYMENT_UNKNOWN` | Unexpected payments service failure. |
| playback-streams | `playbackStreamErrorResponse` | `PlaybackStreamError` | `PLAYBACK_STREAM_VALIDATION_FAILED` | `PLAYBACK_STREAM_UNKNOWN` | Unexpected playback service failure. |
| search | `searchErrorResponse` | `SearchError` | `SEARCH_VALIDATION_FAILED` | `SEARCH_UNKNOWN` | Unexpected search service failure. |
| sessions | `sessionErrorResponse` | `SessionError` | `SESSION_VALIDATION_FAILED` | `SESSION_UNKNOWN` | Unexpected sessions service failure. |
| settings | `settingsErrorResponse` | `SettingsError` | `SETTINGS_VALIDATION_FAILED` | `SETTINGS_UNKNOWN` | Unexpected settings service failure. |
| summarization | `summarizationErrorResponse` | `SummarizationError` | _(none)_ | `AI_UNKNOWN` | Unexpected summarization service failure. |
| verification | `verificationErrorResponse` | `VerificationError` | `VERIFICATION_VALIDATION_FAILED` | `VERIFICATION_UNKNOWN` | Unexpected verification service failure. |
| video | `videoErrorResponse` | `VideoError` | `VIDEO_VALIDATION_FAILED` | `VIDEO_UNKNOWN` | Unexpected video service failure. |
| watch-progress | `watchProgressErrorResponse` | `WatchProgressError` | `WATCH_PROGRESS_VALIDATION_FAILED` | `WATCH_PROGRESS_UNKNOWN` | Unexpected watch progress service failure. |

`notifications` and `summarization` historically have no `SyntaxError` branch; they keep that
behavior by omitting `validationCode`.

## 4. Non-goals

- No change to application/domain layers; `request` stops at the HTTP boundary (ADR-001).
- No change to status codes, error codes, or messages.
- No CORS, logging-pipeline, or observability changes beyond the uniform `console.error` on the
  unexpected branch (already the identity behavior).

## 5. Verification

Four gates, all required green:

- `npm run typecheck`
- `npm run lint` (must not add unused-parameter warnings)
- `npm test`
- `npm run build`

Plus: the identity integration tests (`requestId` echo assertion) continue to pass, and the
module integration tests that assert `body.error.code` keep passing under the wider envelope.
