# Server vs Client Components

- Status: `Active`
- Related ADRs: `ADR-002` (Next.js App Router), `ADR-009` (phone-first NB-UX)
- Owner: `Engineering Lead`

## 1. Purpose

`ADR-002` selects the Next.js App Router with **server components as the default** and
targeted client components only where interactivity requires them. That default is easy to
erode: one stray `"use client"` high in the tree can pull an entire surface into the browser
bundle, which directly harms the low-end-device, low-bandwidth users this product targets.

This document defines the rule, the sanctioned exceptions, and the review checks that keep
the client bundle small.

## 2. The Default: Server

In the App Router everything is a **server component** unless a file opts out with
`"use client"` at the top. Server components:

- run only on the server during render (Node.js runtime here),
- can read the database / cookies / environment directly,
- ship **no** JavaScript to the browser,
- cannot use hooks (`useState`, `useEffect`, …), browser APIs, or event handlers.

Everything in `app/**` that has no `"use client"` directive is a server component —
including `app/page.tsx`, `app/auth/page.tsx`, `app/community/page.tsx`, and
`app/scholar-verify/page.tsx`.

## 3. When to Use a Client Component

Add `"use client"` only when the component genuinely needs the browser:

- local UI state (`useState` / `useReducer`)
- effects and subscriptions (`useEffect`)
- DOM event handlers (`onClick`, `onChange`, …)
- browser-only APIs (`window`, `localStorage`, `IntersectionObserver`)
- navigation hooks that require the client (`useRouter`, `usePathname`, `useSearchParams`)

If none of those apply, the component stays a server component.

## 4. Placement Rule: Push the Boundary Down

Put `"use client"` at the **smallest leaf** that needs interactivity, never on a page or
layout wrapper.

- Bad: marking a whole page `"use client"` to add one button handler — it drags the entire
  page (and its data dependencies) into the browser bundle.
- Good: keep the page a server component and render a small `"use client"` child for the
  interactive part.

The current code follows this: pages are server components that render one client shell,
and the shell localizes interactivity.

## 5. Current Client Inventory

Exactly these files carry `"use client"` (the interactive islands):

| File | Why it is client | Notes |
| --- | --- | --- |
| `src/modules/identity/ui/auth-page-shell.tsx` | thin card wrapper that mounts the credential island | no state of its own; the former OTP prefill bridge was removed (M4) |
| `src/modules/identity/ui/credential-auth-panel.tsx` | login/register form state and submit handlers | |
| `src/modules/identity/ui/protected-workspace-shell.tsx` | session restore effect, `useRouter`/`usePathname`, logout handler | gates protected pages from the client side |
| `src/modules/verification/ui/verification-form.tsx` | applicant form `useState`, draft/submit handlers, `useRouter` | drives `POST`/`PATCH /api/verification/application` |
| `src/modules/verification/ui/verification-review.tsx` | admin decision `useState`, approve/reject handlers, `useRouter` | drives `PATCH /api/verification/applications/[id]` |
| `src/modules/community/ui/thread-form.tsx` | create-thread form `useState`, submit handler, `useRouter` | drives `POST /api/community/threads` |
| `src/modules/community/ui/reply-form.tsx` | reply form `useState`, submit handler, `router.refresh()` | drives `POST /api/community/threads/[id]/replies` |
| `src/modules/community/ui/report-controls.tsx` | member report form `useState` (reason/detail), submit handler | drives `POST /api/community/reports`; shows a confirmation, no navigation |
| `src/modules/community/ui/report-triage-controls.tsx` | admin triage `useState` (note), resolve/dismiss handlers, `router.refresh()` | drives `POST /api/community/moderation/reports/[id]` |
| `src/modules/search/ui/search-form.tsx` | search form `useState`, submit handler, `useRouter` | pushes query params to `/search` (server reads them) |
| `src/modules/content/ui/item-editor-form.tsx` | authoring form `useState`, submit handler, `useRouter` | drives `POST`/`PATCH /api/content/items`; the status choices are `Draft` / `Submit for review`, and it shows the transient AI English preview on submit |
| `src/modules/content/ui/content-review.tsx` | reviewer decision `useState` (note), three decision handlers, `router.refresh()` | drives `PATCH /api/content/reviews/[id]`; exports `ContentReviewDecisionForm`, rendered on `/admin/content/review/[id]` |
| `src/modules/library/ui/save-item-button.tsx` | Save/Saved toggle `useState`, handlers, `useRouter` | drives `POST`/`DELETE /api/library/items`; also exports the `RemoveSavedItemButton` used on `/library` |
| `src/modules/identity/ui/email-settings-form.tsx` | owner-only email edit `useState` + one PATCH handler | drives `PATCH /api/auth/profile`; rendered on `/profile` |
| `src/modules/notifications/ui/notification-actions.tsx` | mark-one-read / mark-all-read handlers, `useRouter` | drives `POST /api/notifications/[id]/read` and `/api/notifications/read-all`; exports `MarkReadButton` and `MarkAllReadButton` on `/notifications` |
| `src/modules/sessions/ui/session-actions.tsx` | going/not-going RSVP `useState`, submit handler, `router.refresh()` | drives `POST /api/sessions/[id]/rsvp`; rendered on `/sessions/[id]` |
| `src/modules/media/ui/bulk-upload-workbench.tsx` | file-selection state, the direct-to-storage `PUT` loop, mapping edits, and the publish/discard decision, all with `useState` and `useRouter` | drives `POST /api/media/batches`, `PATCH /api/media/assets/[id]`, `POST /api/media/assets/[id]/complete`, `POST /api/media/assets/[id]/upload-url`, and `PATCH /api/media/batches/[id]`; rendered on `/admin/upload` and `/admin/upload/[id]` |
| `src/modules/settings/ui/settings-workbench.tsx` | the account/appearance/notifications/accessibility form `useState` and one combined Save handler (two `PATCH` feeds) | drives `PATCH /api/auth/profile` (display name + email) and `PATCH /api/settings` (preferences) in one `Promise.all`; rendered on `/settings` |
| `src/modules/feedback/ui/feedback-form.tsx` | the category/message/email form `useState` and one submit handler | drives `POST /api/feedback`; shows a delivery confirmation and clears the message, no navigation; rendered on `/feedback` |
| `src/modules/curriculum/ui/curriculum-console.tsx` | the create-unit form `useState` (title/level/subject/summary) and one publish/status toggle handler | drives `POST`/`PATCH /api/curriculum` and calls `router.refresh()`; exports `levelLabel`; rendered on `/admin/curriculum` |
| `src/modules/payments/ui/payments-console.tsx` | the record-entry form `useState` (label/source/amount) and one settle/reopen handler | drives `POST`/`PATCH /api/payments` and calls `router.refresh()`; renders on `/admin/payments` |
| `src/modules/video/ui/video-studio-console.tsx` | the compose-production form `useState` (title/language/format) and one advance handler | drives `POST`/`PATCH /api/video` and calls `router.refresh()`; renders on `/admin/video` |
| `src/modules/communications/ui/broadcast-center-console.tsx` | the compose-announcement form `useState` (title/message/segment/channel) and one publish/reopen handler | drives `POST`/`PATCH /api/communications` and calls `router.refresh()`; renders on `/admin/communications` |
| `src/modules/identity/ui/security-workbench.tsx` | the change-password form `useState` (current/new/confirm) and one sign-out handler per session row | drives `DELETE /api/auth/sessions/[id]` and `PATCH /api/auth/password`, then `router.refresh()`; renders on `/settings/security` |
| `src/modules/community/ui/thread-vote-controls.tsx` | the up/down vote `useState` (score + the member's own vote) and a busy flag | drives `POST /api/community/threads/[id]/vote`; applies the server's recomputed score in place, no navigation; rendered per card by `thread-list.tsx` |
| `src/modules/community/ui/thread-save-controls.tsx` | one save `useState` (boolean) and a busy flag | drives `POST /api/community/threads/[id]/save`; applies the server's returned `saved` in place, and refreshes the list only on the `?saved=1` view; rendered per card by `thread-list.tsx` |
| `src/modules/experience/ui/scholar-os/scholar-os-shell.tsx` | the Scholar OS chrome: `usePathname` plus local state for the mobile drawer, the archive theme, and the toast queue | the okhor-new `ScholarOsShell` ported to `next/link` routes; receives the nav/tabs/labels/viewer/unread/theme as serializable props from `app/(okhor)/scholar-os/layout.tsx`, and publishes its `showToast` as `ScholarOsChromeProvider` |
| `src/modules/experience/ui/scholar-os/toast-container.tsx` | renders the shell's toast queue and its dismiss button | a dumb leaf that owns no state — it takes `toasts` + `onDismiss` as props (the okhor-new `ToastContainer`) |
| `src/modules/experience/ui/scholar-os/scholar-os-chrome.tsx` | provides the shell's imperative affordances to the screen islands it wraps | a tiny context (`ScholarOsChromeProvider` + `useScholarOsChrome`) so a screen can raise a toast without the layout threading callbacks through the server tree; the provider itself lives inside the pre-existing shell island, so no new server boundary appears |
| `src/modules/experience/ui/scholar-os/analytics-screen.tsx` | the Analytics dashboard body: range `useState`, the selected-topic `useState`, `useRouter`, and the export handler | receives `ScholarOsAnalyticsLabels` as plain-string props from `app/(okhor)/scholar-os/analytics/page.tsx`; reads the shell's toast affordance via `useScholarOsChrome()` |
| `src/modules/experience/ui/scholar-os/creator-studio-screen.tsx` | the Creator Studio publish form: `useState` for the media source, both titles, the abstract, the tags, the attachments, the pricing, and the visibility, plus `useRouter` | receives `ScholarOsCreatorStudioLabels` + the viewer's display name as plain-string props from `app/(okhor)/scholar-os/creator-studio/page.tsx`; reads the shell's toast affordance via `useScholarOsChrome()` |
| `src/modules/experience/ui/consumer/notification-center-screen.tsx` | the ported okhor-new Notification Center feed: one `useState` busy flag, the mark-all-read handler, and the per-row open handler, plus `useRouter` | receives `ConsumerInboxItem[]` + `ConsumerInboxLabels` as plain-string props from `app/(okhor)/inbox/page.tsx`; drives `POST /api/notifications/read-all` (then `router.refresh()`) and, per row, `POST /api/notifications/[id]/read` (then `router.push(href)`) |

`src/modules/identity/client/session-client.ts` is also `"use client"` but is a **helper
module**, not a component: it wraps `fetch` against the auth API with
`credentials: "include"`.

Everything else — `src/modules/experience/ui.tsx`, `src/modules/experience/site-content.ts`,
`src/modules/content/ui/content-views.tsx`, all pages, all route handlers, all module
`domain`/`application`/`infrastructure` code — is server-side.

The `content` **read** path adds no client island: its list and detail pages are server
components that render the server-safe `ContentItemList` / `ContentItemDetail` views directly,
so reading needs no JavaScript at all. (Its authoring form is a client island — see below.)

The `verification` module adds **two** islands — the applicant form and the admin decision
form. Both pages are server components that resolve the session and application state and
pass it down as props; the islands own only local form state and post to the verification API.

The `community` module adds **two** islands — the create-thread form (`thread-form.tsx`) and the
reply form (`reply-form.tsx`). The list, thread, and new pages are server components that load
their data server-side; each island owns only its local form state and posts to the community
API, then navigates (`thread-form`) or refreshes (`reply-form`) on success.

The `search` module adds **one** island — the query form (`search-form.tsx`) — alongside the
server-safe `search-results.tsx` view. `app/search/page.tsx` is a server component: it reads
`searchParams`, runs the discovery query server-side, and renders the results. The island owns
only the filter inputs and, on submit, pushes the normalized query string to `/search` (then
`router.refresh()`); it never calls the search API directly.

The `content` authoring form (`item-editor-form.tsx`) is the write-path island for
`/studio`. It owns the field state and, on submit, posts to the content API. The Bangla summary
is optional to save; on a successful publish the response carries a transient English summary
(§4.24 of [api-contracts.md](api-contracts.md)) which the island shows as a read-only preview
(before navigating), holding navigation until the author continues. The read path
(`content-views.tsx` and the `/content` pages) still ships no client island.

The `library` module adds **one** island — `save-item-button.tsx`, which exports both the
`SaveItemButton` (the Save/Saved toggle on `/content/[id]`) and the `RemoveSavedItemButton`
(the Remove action on `/library`). Both are tiny leaves that own only a boolean and one fetch:
they receive a serializable `itemId` (plus `initialSaved` and `authenticated`) as props, then
post/delete against the library API and call `router.refresh()`. The item detail page stays a
server component: it resolves an *optional* viewer and the saved state server-side and renders
the island, so an anonymous visitor gets a sign-in link and no toggle state is shipped to the
client until a member arrives.

The member-profile slice adds **no** client island. `/profile` and `/u/[id]` are server
components that resolve the viewer (and, on `/u/[id]`, an optional viewer) and render the
server-safe `ProfileCard` (`src/modules/identity/ui/profile-card.tsx`), `ContentItemList`
(`content-views.tsx`, now with an optional `showStatus` pill for the owner's drafts), and
`ThreadList` (`src/modules/community/ui/thread-list.tsx`) directly. Reading a profile therefore
ships no JavaScript beyond the shared chrome; the extracted `ThreadList` is server-safe and is
reused unchanged by the community hub.

The topic-browse slice adds **no** client island and **three** server-component pages.
`app/topics/page.tsx` resolves both browse reads server-side and renders the research-tag
section for everyone (with a sign-in prompt for the category section when no viewer is
present); `app/tags/[tag]/page.tsx` and `app/categories/[category]/page.tsx` render the
server-safe `ContentItemList` (`content-views.tsx`) and `ThreadList`
(`src/modules/community/ui/thread-list.tsx`) directly. The `/content/[id]` and
`/community/[id]` detail pages gained tag/category links but remain server components (the
only island on the detail pages is the pre-existing `SaveItemButton` on `/content/[id]`), so
browse ships no JavaScript beyond the shared chrome.

The member-reporting slice adds **two** islands. `report-controls.tsx` is the member-side
island on `/community/[id]`: it owns the reason select, the optional detail, and a reported
flag, and posts one `POST /api/community/reports`, then shows an inline confirmation rather
than navigating. `report-triage-controls.tsx` is the admin-side island on
`/admin/community/reports`: it owns the note plus a busy flag and posts one
`POST /api/community/moderation/reports/[id]`, then calls `router.refresh()`. Both thread and
admin pages stay server components — they resolve the viewer and the report queue server-side
and pass down only serializable props (the target id, the report id); the queue reuses the
pre-existing `ModerationControls` island for the inline hide/restore action, so no new
visibility boundary is introduced.

The password-reset-delivery slice adds **one** island — `email-settings-form.tsx`, the owner-only
account-email editor on `/profile`. It is a tiny `"use client"` leaf that owns only the email
string plus a saving flag and posts one `PATCH /api/auth/profile`. `/profile` stays a server
component: it resolves the viewer server-side (the page redirects without a session) and passes
the current `email` down as a serializable prop, alongside the server-safe `ProfileCard`. The
`auth` panel (`credential-auth-panel.tsx`) gained the optional registration email and the
"code sent" reset guidance but remains the same single island, so no new boundary is introduced
there. Delivery itself is server-side only — the code never becomes client state outside the
dev-only preview.

The notifications slice adds **one** island — `notification-actions.tsx`, which exports the
`MarkReadButton` and `MarkAllReadButton` controls on `/notifications`. It owns only transient
request state plus `useRouter`; the inbox list itself is the server-safe
`notification-list.tsx` view, and `app/notifications/page.tsx` stays a server component that
resolves the viewer and loads their inbox server-side. Delivery and persistence are entirely
server-side — a delivered `NotificationMessage` never becomes client state.

The journal-club-sessions slice adds **one** island — `session-actions.tsx`, the going/not-going
RSVP control on `/sessions/[id]`. It owns only the optimistic selection plus a busy flag and posts
one `POST /api/sessions/[id]/rsvp`, then calls `router.refresh()`. `app/sessions/page.tsx` and
`app/sessions/[id]/page.tsx` stay server components: the list renders the server-safe
`session-list.tsx` view, and the detail page resolves the viewer, the session, its `callerRsvp`, and
the research-item title server-side and passes them down as serializable props. An anonymous visitor
gets a sign-in notice and no RSVP state; a `cancelled` session renders a status banner instead of the
island. Sessions and RSVPs are read server-side only — no registrant identity is ever shipped to the
client (only a count).

The media-ingestion slice adds **one** island — `bulk-upload-workbench.tsx`, the bulk upload and
ingestion workbench rendered on both `/admin/upload` (the batch list plus the create-batch form) and
`/admin/upload/[id]` (the batch detail). It is inherently client-driven: it reads the local
`FileList`, obtains a presigned ticket per file, `PUT`s the bytes directly to object storage (never
through the app), reconciles each upload, edits an asset's kind/tags, and makes the publish/discard
decision — all local state and browser `fetch`, posting to the media API and calling
`router.refresh()`. Both pages stay server components: they resolve the admin viewer server-side
(the layout gates the surface) and pass the batch summary/detail down as serializable props. The
island never holds storage credentials — it receives only short-lived, single-purpose presigned URLs,
so object storage is signed server-side and no secret reaches the browser.

The settings slice adds **one** island — `settings-workbench.tsx`, the Account / Appearance /
Notifications / Accessibility form on `/settings`. It owns the display name, email, theme, font
slider, and toggle state, and on Save fires **two** `PATCH`es in one `Promise.all` — the profile
route (display name + email) and the settings route (preferences) — then reports the outcome; Discard
resets the fields to the server-rendered props. `app/settings/layout.tsx` and
`app/settings/page.tsx` stay server components: the page resolves the viewer (redirecting to
`/auth?next=/settings` without one) and the preferences server-side and passes them down as
serializable props. The preference **store** is read and written server-side only; no other member's
data and no credential ever becomes client state.

The feedback slice adds **one** island — `feedback-form.tsx`, the category / message / optional-email
form on `/feedback`. It owns the select, textarea, and email `useState` and, on submit, posts once to
`/api/feedback`, shows a delivery confirmation, and clears the message (no navigation). The member's
own email is prefilled from a server-resolved prop. `app/feedback/layout.tsx` and
`app/feedback/page.tsx` stay server components: the page resolves the viewer (redirecting to
`/auth?next=/feedback` without one) server-side. The submission **store** is written server-side only;
no other member's submission and no credential ever becomes client state.

The curriculum slice adds **one** island — `curriculum-console.tsx`, the create-unit form over a roster
of unit cards on `/admin/curriculum`. It owns the title/level/subject/summary `useState` and, on submit,
posts once to `/api/curriculum` (the roster card's Publish / Move-to-draft control `PATCH`es the same
route), then calls `router.refresh()` so the server page re-reads and the hero counts update.
`app/admin/curriculum/page.tsx` stays a server component: it resolves the viewer, asserts the `admin`
gate (`canCurate`), reads the roster server-side, and passes the units down as serializable props. The
unit **store** is read and written server-side only; no credential ever becomes client state.

The payments slice adds **one** island — `payments-console.tsx`, the record-entry form over a ledger of
entries on `/admin/payments`. It owns the label/source/amount `useState` and, on submit, posts once to
`/api/payments` (the ledger row's Settle / Reopen control `PATCH`es the same route), then calls
`router.refresh()` so the server page re-reads and the hero totals update. The shared money/stream
formatting lives in the server-safe `payment-format.ts` (`formatTaka`, `revenueSourceLabel`), so the
page's hero totals and the island's rows render identically. `app/admin/payments/page.tsx` stays a
server component: it resolves the viewer, asserts the `admin` gate (`canManagePayments`), reads the
ledger server-side, and passes the entries down as serializable props. The revenue **store** is read and
written server-side only; no credential ever becomes client state.

The video slice adds **one** island — `video-studio-console.tsx`, the compose-production form over the
production roster on `/admin/video`. It owns the title/language/format `useState` and, on submit, posts
once to `/api/video` (each row's advance control `PATCH`es the same route), then calls
`router.refresh()` so the server page re-reads and the hero counts update. The shared status/language/
format labels live in the server-safe `video-format.ts` (`videoStatusLabel`, `videoLanguageLabel`,
`videoFormatLabel`), so the page's hero counts and the island's rows render identically.
`app/admin/video/page.tsx` stays a server component: it resolves the viewer, asserts the `admin` gate
(`canManageVideo`), reads the productions server-side, and passes them down as serializable props. The
video **store** is read and written server-side only; no credential ever becomes client state.

The broadcast-center slice adds **one** island — `broadcast-center-console.tsx`, the
compose-announcement form over a delivery history on `/admin/communications`. It owns the
title/message/segment/channel `useState` and, on submit, posts once to `/api/communications` (each
history row's Publish / Reopen control `PATCH`es the same route), then calls `router.refresh()` so the
server page re-reads and the hero counts update. The shared segment/channel/status labels live in the
server-safe `announcement-format.ts` (`segmentLabel`, `channelLabel`, `announcementStatusLabel`), so the
page's hero counts and the island's rows render identically. `app/admin/communications/page.tsx` stays a
server component: it resolves the viewer, asserts the `admin` gate (`canManageCommunications`), reads
the announcements and the per-segment reach server-side, and passes them down as serializable props. The
announcement **store** is read and written server-side only, and the fan-out that delivers one
notification per recipient happens at the composition root — a delivered `NotificationMessage` never
becomes client state.

The security-settings slice adds **one** island — `security-workbench.tsx`, the active-sessions list
and change-password form on `/settings/security`. It owns the current/new/confirm password `useState`
and, per non-current session row, a sign-out handler that `DELETE`s `/api/auth/sessions/[id]`; the form
`PATCH`es `/api/auth/password`. Both then call `router.refresh()`, so the server page re-reads the
sessions and drops the revoked row. `app/settings/security/page.tsx` stays a server component: it
resolves the viewer, reads the owner's active sessions through `listActiveSessions` server-side, and
passes them down as serializable props — the session store is read and written server-side only, and
the refresh-token hash never becomes client state.

The learning-path slice adds **no** client island. `/learning` is a server component: it reads
`listPublishedCurriculumUnits` server-side (published-only, ordered by class level then title), groups
the units Class 6 → HSC, and renders the class-level filter as plain server-rendered `Link`s against
`?level=`. An anonymous visitor gets the same published syllabus as a signed-in one — there is nothing
learner-specific to back a progress ring — so no form state and no interactive island ship, and the
**client inventory is unchanged**. The class-level label map moved to `curriculum-labels.ts` (a plain
domain module with no `"use client"`), so the admin console island and this server page now import one
source instead of two copies.

The community-ranking slice adds **one** island — `thread-vote-controls.tsx`, the up/down vote pair
mounted per card by the server-safe `thread-list.tsx`. It owns the thread's score and the member's own
vote as `useState`, `POST`s the intended final state to `/api/community/threads/[id]/vote`, and applies
the server's recomputed score in place (no navigation, no `router.refresh()`), so the number on screen
always reflects what was persisted. `app/community/page.tsx` stays a **server component**: it reads the
sorted threads, the recent replies, and the viewer's votes server-side and passes them down as
serializable props, and the Trending / Newest / Top control is server-rendered `Link`s against
`?sort=`. The client inventory therefore grows by exactly one island.

The thread-saves slice adds **one** island — `thread-save-controls.tsx`, the Save/Saved toggle
mounted per card by the server-safe `thread-list.tsx` alongside the vote pair. It owns one boolean
and one fetch: it `POST`s the intended final state to `/api/community/threads/[id]/save` and applies
the server's returned `saved` in place (no navigation), disabling while the request is in flight.
Only on the `?saved=1` view does it also call `router.refresh()`, so a card drops out of the filtered
list on unsave. `app/community/page.tsx` stays a **server component**: it reads the threads (or, on
`?saved=1`, the viewer's saved threads), seeds the viewer-scoped `savedByViewer` map in one query, and
passes it down as serializable props. The client inventory therefore grows by exactly one island.

The bangla-localization slice adds **exactly one** island — `locale-switch.tsx`
(`src/modules/experience/ui/locale-switch.tsx`), the `en`/`bn` language switch in the shared
chrome. It owns no server data: on pick it calls the server action `setLocaleAction(locale)`
and then `router.refresh()`, so the server re-renders under the new locale. The message
catalog (`src/modules/experience/i18n`) and the `t()` helper that reads it stay **server-side**:
each server page resolves the locale, builds its components' labels with `t(locale, key)`, and
passes them down as **plain-string props** — the same way every other label already crosses the
boundary — so the catalog never enters the client bundle and the First Load JS does not grow by
the copy. The switch itself receives its three labels as plain-string props like every other island.

The Tailwind 4 design-foundation slice adds **two** islands under
`src/modules/experience/ui/scholar-os/` — `scholar-os-shell.tsx` (the okhor-new `ScholarOsShell`,
the chrome for the whole `/scholar-os` subtree) and its `toast-container.tsx` leaf. The shell owns
the mobile drawer's open flag, the member's archive theme, and the toast queue, and it reads
`usePathname()` to mark the active nav item; the prototype's `AppContext.navigate()` hash router
becomes `next/link` over real `/scholar-os/*` routes, its `AppContext` member/unread/theme reads
become plain props, and its global `showToast` becomes local state (this shell was its only
consumer). `app/(okhor)/scholar-os/layout.tsx` is the composition root: it resolves the viewer
(redirecting to `/auth?next=%2Fscholar-os` without one), the unread count, and the archive theme
server-side and passes them down as serializable props, so the `theme.css` catalog and the session
object never reach the client. `scholar-avatar.tsx` carries **no** `"use client"` — it is a
server-safe presentational leaf (initials-only, since `UserProfile` has no portrait) that compiles
into the client bundle only through the shell's import (§6). Each `/scholar-os/<screen>` page is a
server component rendering the shared `ScholarOsScreenPlaceholder`, which resolves the screen title
and copy server-side; the ported screens replace these placeholders one slice at a time, and until
then the shell's notifications/settings/profile affordances still point at the existing legacy
routes.

The Scholar OS Analytics slice adds **two** islands (or rather, one island plus the seam that serves
it) under `src/modules/experience/ui/scholar-os/`. `analytics-screen.tsx` is the ported
`ScholarAnalyticsDashboardScreen` body: it owns the range and selected-topic `useState` and reads the
shell's toast affordance through `useScholarOsChrome()`. `scholar-os-chrome.tsx` is the seam itself —
a small context (`ScholarOsChromeProvider` + `useScholarOsChrome`) that the **shell** provides around
its page-content slot, so a screen island can raise a toast without the layout threading a callback
through the server tree; the provider lives inside the pre-existing shell island, so no server
component gains a client boundary. `app/(okhor)/scholar-os/analytics/page.tsx` stays a server
component: it resolves the locale, builds `ScholarOsAnalyticsLabels` via `analyticsLabels(locale)`,
and passes plain strings down. The CSV builder (`analytics-report.ts`) is a **client-safe helper
module** with no React dependency and no `"use client"` (like `session-client.ts` above); it uses only
browser APIs (`Blob`, `URL`, `document`). The figures are still the prototype's constants — wiring
them to real telemetry is a later slice.

The Scholar OS Creator Studio slice adds **one** island, `creator-studio-screen.tsx` — the ported
`ContentCreatorStudioScreen` body. It owns the whole publish form's `useState` (the media source, the
bilingual titles, the abstract, the tag list, the attachment list, the pricing, and the visibility),
raises its toasts through the same `useScholarOsChrome()` seam the Analytics island uses (no new seam
is added), and drives the two repository navigations with `useRouter()`. `app/(okhor)/scholar-os/creator-studio/page.tsx`
stays a server component: it resolves the locale **and** the member's display name via the
composition-root helper `getSettingsViewer()`, builds `ScholarOsCreatorStudioLabels` via
`creatorStudioLabels(locale)`, and passes plain strings down. The prototype's `publishCreatorResearch`
action has no backend here, so publishing validates the title and routes to the repository without
persisting — a documented deferral, not a silent one.

The consumer-inbox slice adds **one** island, `notification-center-screen.tsx` — the ported
okhor-new `NotificationCenterScreen` feed. It receives the already-reduced inbox
(`ConsumerInboxItem[]` — localized title/body, `href`, `read`, a locale-formatted timestamp, an
icon, an accent, and its recency `group`) plus its copy (`ConsumerInboxLabels`) as plain-string
props from `app/(okhor)/inbox/page.tsx`, and owns only a `useState` busy flag. It drives two
pre-existing endpoints: `POST /api/notifications/read-all` (then `router.refresh()`) and, per row,
a best-effort `POST /api/notifications/[id]/read` before `router.push(href)`. The page stays a
server component: it resolves the viewer (redirecting to `/auth?next=%2Finbox` without one), reads
the inbox with `listNotifications`, and resolves each stored row's copy with the shared
`resolveNotificationCopy` — so the message catalog and the notification store never reach the
browser. The consumer shell's bell was repointed from the legacy `/notifications` to `/inbox`; the
legacy route and its own island are untouched. (The consumer shell itself, and the sibling consumer
islands that arrived with the Consumer Archive port, are `"use client"` too — see
`consumer-inbox-slice.md` for the port rule that keeps each new screen on a free URL.)

The locale-in-URL / two-lane-cache Phase 3–4 slice (`cacheable-public-surface.md` §7.2–§7.3, ADR-012 2c)
splits the consumer chrome so a Lane B page is cacheable and moves every remaining per-visitor byte
off the page — either into a client island or behind the page-edge Worker's routing decision.
`src/modules/experience/ui/consumer/viewer-chrome.tsx` is the
viewer island: `ViewerChromeProvider` fetches `/api/viewer` **once** on mount and holds the identity,
the unread badge count, and the membership fact as state (plus the live-events subscription that
keeps the badge fresh), while `ViewerChrome` renders the header-right cluster — the Scholar OS / Admin
affordances, the notifications bell (now pointing at the consumer `/inbox`), and the account menu, or
the Sign In link for a guest — from that shared context via `useViewerChrome()`. The shell
(`consumer-shell.tsx`) is now **viewer-free**: it takes no `viewer`/`unreadCount`/`theme` props and
reads the island's context only for the client-side theme toggle, so its rendered bytes are a pure
function of `(locale, children)`. One sibling island still isolates a per-page hole:
`threads-island.tsx` (`/u/[id]`'s members-only thread list — it fetches
`/api/community/threads?author=` and renders the server-safe `ThreadList`). The two holes that were
islands in Phase 3 — `/`'s signed-in redirect and `/topics`' members-only category half — are now the
page-edge Worker's job instead: the Worker reads only the *presence* of the session cookie and routes
a cookie-bearing request to `/home` or `/topics/community` **before** the cache
(`cacheable-public-surface.md` §7.2), so `/` and `/topics` stay pure cacheable artifacts with no
cookie read, no island, and no per-visitor byte at all. The library save island
(`save-item-button.tsx`) became **self-fetching**: instead of receiving `initialSaved`/`authenticated`
props from the server page, it asks `GET /api/library/items/[id]` on mount and shows the sign-in
affordance on a 401, so `/content/[id]` resolves no viewer at its own level. The theme is applied
before first paint by the **static** pre-paint script `theme-script.tsx` (a server component — a
constant `<script>`, no `"use client"`) reading the cookie through the shared non-component helper
`theme.ts` (`THEME_COOKIE`/`GUEST_THEME_KEY`, `readThemeCookie`/`writeThemeCookie`/`themeClass`) — a
client-safe helper module like `session-client.ts` above, not a component.

## 6. Import Graph Nuance

`src/modules/experience/ui.tsx` has **no** `"use client"` directive and is therefore
server-safe presentational code. However, when a client component imports it (for example
`protected-workspace-shell.tsx` importing `AppSidebar` and `AppTopBar`), those components are
compiled **into the client bundle** for that usage.

Rules that follow:

1. A component without `"use client"` can be used in both environments, but only if it uses
   no server-only APIs. Keep shared presentational components free of `node:*` imports,
   direct data access, and secrets.
2. Anything a client component imports must itself be client-safe. Importing a repository,
   `postgres-config`, or `node:crypto` from a client island will fail the build or leak
   server assumptions.

## 7. Data and Props Across the Boundary

- Data is fetched in the **server component** and passed down as props where possible.
- Props crossing into a client component must be **serializable** (plain objects, arrays,
  strings, numbers, booleans). Functions, class instances, and `Map`/`Set` are not.
- Client islands fetch their own data only when the data is inherently client-driven — as
  the protected shell does, calling `ensureSession()` from `session-client.ts` on mount.
- Server-only values (secrets, `passwordHash`, raw tokens) must never be passed as props to
  a client component.

## 8. Security Boundary

The `"use client"` directive is **not** a security boundary and must never be treated as
one. Client code can be read and modified by users. Therefore:

- authorization is enforced in middleware and in the application layer, never by hiding a
  client component (see [module-boundaries.md](module-boundaries.md) §3 and
  [api-contracts.md](api-contracts.md) §7),
- the protected shell's client-side session check is a **UX redirect**, not the access
  control — the middleware redirect is the gate.

## 9. Review Checklist

Before approving a change that adds or moves a client boundary, place it in a **lane**. A lane is not
a label applied after the fact — it is the answer to *what may this placement read?*, and it is
machine-checked: `src/modules/platform/domain/lane-manifest.json` is the declaration,
`npm run render:check` enforces it, and the design read the same file (§10 of
[cacheable-public-surface.md](cacheable-public-surface.md)).

| Placement | Lane it implies | What the placement may read |
| --- | --- | --- |
| A server page, no per-visitor value, any facet in the path | **A** — static/ISR | no request-time primitive: no `cookies()`, `headers()`, `searchParams`, `noStore`, `connection()` |
| A server shell plus a per-visitor hole | **B** — static shell + hole | the shell reads none of the above; the per-visitor value lives in a client island **or** behind the page-edge Worker's routing decision (`cacheable-public-surface.md` §7.2) — never in the shell |
| A page that keeps a query facet at request time | **C** — normalized cache key | the facet must be allowlisted in the edge cache key; the page is not path-prerendered |
| A page that reads a viewer or an entitlement at its own level | **D** — dynamic | anything; the lane is explicitly excluded from the cache rules and the gate exempts it |

- [ ] The component actually needs browser-only capability (§3).
- [ ] `"use client"` is on the smallest leaf, not a page or layout (§4).
- [ ] Nothing server-only (`node:*`, repositories, secrets) is imported into the client island (§6).
- [ ] Props passed across the boundary are serializable (§7).
- [ ] No authorization decision relies on the client side (§8).
- [ ] A Lane B page's per-visitor value sits behind the hole: the shell imports no request-time
      primitive, and the personalized bytes live in a client island (`cacheable-public-surface.md` §10,
      enforced by `npm run render:check`).
- [ ] The client island is justified by a bundle-size sanity check (does pulling it in
      noticeably grow the surface?).

## 10. Worked Example

A "bookmark this thread" button on the community page should:

1. stay a **server component** page (`app/community/page.tsx`), unchanged;
2. render a small `"use client"` `BookmarkButton` island that owns a `useState` and posts to
   an API route;
3. receive only a serializable `threadId` as a prop;
4. let the server enforce whether the user is allowed to bookmark.

It should **not** turn `app/community/page.tsx` into a client component, and should not
fetch the whole thread list on the client to decide what to render.
