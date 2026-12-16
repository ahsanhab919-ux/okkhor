# Consumer Inbox Slice

- Status: `Implemented` (`ADR-010` rollout step 5 — an okhor-new screen ported into the consumer shell)
- Related ADRs: `ADR-010` (Tailwind 4 Scoped Design Foundation), `ADR-002` (Server-First Rendering), `ADR-001` (Modular Monolith)
- Related slice notes: `scholar-os-shell-slice.md` (the shell-port pattern this follows), `notifications-slice.md` (the inbox data model and `notifications-slice.md` §7 writes), `bangla-localization-slice.md` (the catalog + `t()` every label resolves through), `server-vs-client-components.md` (the client-island inventory this slice joins)
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)

## 1. Purpose

The `Consumer Archive` port (`home`, `archive`, `archive/[id]`, `scholars`) gave the consumer shell
its first four real routes but left the shell's notification bell pointing at the **legacy**
`/notifications` page. `ADR-010` rollout step 5 says the okhor-new screens migrate "one by one" into
the shell.

This slice ports the okhor-new `NotificationCenterScreen` to a **new** `/inbox` route inside the
existing `OkkhorConsumerShell`. Every remaining okhor-new screen collides with an already-shipped
legacy route, so the rule adopted with the consumer port holds here: **port only where a free URL
exists; leave the legacy route untouched.** `/notifications` keeps rendering exactly as before; the
consumer shell's bell now links to `/inbox`.

The goal is **visual parity** with okhor-new: the class strings, the three recency groups, the
unread left-edge highlight, and the icon accents are carried over. What changes is the plumbing,
because okhor-new is a client-state SPA:

- **Data.** The prototype reads a mock `notifications` array from `AppContext`; here the page reads
  the real inbox with `listNotifications(actor, { limit })` and resolves each row's copy with the
  existing `resolveNotificationCopy(locale, notification)`. No mock rows are invented.
- **Copy.** The prototype's in-file literals become plain-string props resolved server-side, so the
  message catalog never crosses the boundary (`ADR-002`).
- **Navigation.** okhor-new's `AppContext.navigate(screen, …)` becomes a `next/navigation`
  `router.push(item.href)` onto the notification's stored in-app `href`.
- **Chrome.** okhor-new's screen renders its own header, "Archive Channels" sidebar, and mobile nav;
  the consumer shell already supplies all three, so the port renders **only** the status line, the
  grouped feed, its server-driven filter controls and "Load more", and its writes.

Everything in this document is `Implemented` as of the merge that carries it.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Problem is stated | The consumer shell's bell still points at the legacy `/notifications`; `ADR-010` step 5 requires the okhor-new screens to migrate into the shell. |
| Outcome is measurable | `/inbox` renders the okhor-new Notification Center inside the consumer shell (status line, mark-all, three recency groups, unread highlight); the bell targets it; a row click marks read then follows the `href`; the gate is green. |
| Design is decided | `ADR-002` (server page + label-prop island) and the consumer-port rule (free URLs only) are `Accepted`; the visual source is the in-repo okhor-new reference. |
| Dependencies exist | The consumer shell (`consumer-shell-server.tsx`), the `notifications` module (`listNotifications` + `/api/notifications/**`), `resolveNotificationCopy`, and the catalog + `t()`. |
| Rollback is understood | The change adds one route + one island and repoints one link; reverting the branch restores the legacy bell target with no effect elsewhere. |

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A signed-in member clicking the shell's bell lands on `/inbox` and sees their real
notification inbox in the okhor-new Notification Center layout: an unread-count (or "all caught
up") status line, a "Mark all as read" action, and the notifications grouped Today / Earlier This
Week / Archive Updates with unread rows highlighted. Clicking a row marks it read and follows its
stored destination.

Acceptance criteria:

1. `/inbox` renders the ported Notification Center inside `OkkhorConsumerShell`; an anonymous
   visitor is redirected to `/auth?next=%2Finbox`.
2. Rows are grouped Today / Earlier This Week / Archive Updates, derived from the real `createdAt`,
   with empty groups dropped; unread rows carry the primary left edge and an unread dot.
3. The status line shows `{count} Unread Alerts` (or "All Caught Up" at zero), resolved
   server-side.
4. "Mark all as read" is disabled at zero unread; otherwise it `POST`s
   `/api/notifications/read-all` and then `router.refresh()`es.
5. Clicking a row marks it read (`POST /api/notifications/[id]/read`, best-effort) and then pushes
   its stored `href`.
6. The screen's copy renders in the active locale (English default, Bangla via the locale cookie),
   resolved server-side and passed to the island as plain strings.
7. The legacy `/notifications` route is unchanged.

## 4. Scope

**In scope**

- The ported island: `src/modules/experience/ui/consumer/notification-center-screen.tsx`.
- The composition-root helpers: `app/(site)/[locale]/inbox/inbox-copy.ts` (`toInboxItems` +
  `inboxLabels`).
- The real server page: `app/(site)/[locale]/inbox/page.tsx`.
- The shell change: the consumer shell's bell `href` moves from `/notifications` to `/inbox`.
- The `library.inbox.*` copy (24 keys) in both catalogs (`messages/en/library.ts`,
  `messages/bn/library.ts`).
- The client-inventory documentation row + paragraph, the architecture-index bullet, and this note.
- The integration test `tests/integration/consumer-inbox.test.tsx`.

### 4.1 Non-goals and deferred items

- **The legacy `/notifications` page is not migrated or removed.** It renders the same data and
  keeps working; the new route is additive.
- **No new domain, table, module, or migration.** The inbox, its writes, and the notification types
  are all pre-existing; the deeper surface adds one `DELETE` route and two query params on the existing
  `GET` (`notifications-slice.md` §6), never a new table.
- **The recency buckets are the okhor-new three** (Today / Earlier This Week / Archive Updates),
  not the legacy page's Today / Yesterday / Earlier. This is intentional visual parity with
  okhor-new: "Earlier This Week" is the last seven days (excluding today), and "Archive Updates" is
  everything older.
- **A live light theme is still deferred**, as the shell and settings slices record.
- **The seed/inline-English gap from the Consumer Archive port is not addressed here.** This screen
  *does* resolve its copy through `messages/**` + `t()`; bringing the earlier consumer/admin-console
  screens onto the same convention remains a separate, non-blocking follow-up.

## 5. Core Entities and Domain Changes

No domain, persistence, or migration change; the deeper surface adds **UI vocabulary** in
`notification-center-screen.tsx` plus two query params and one `DELETE` route on the pre-existing
notifications endpoints (`notifications-slice.md` §6):

- `ConsumerInboxGroup` — the three recency buckets (`today`, `earlierThisWeek`, `archiveUpdates`).
- `ConsumerInboxItem` — one already-reduced row (id, localized title/body, `href`, `read`, a
  pre-formatted `timestamp`, an `icon`, an `accent`, its `group`, and its derived `category`).
- `ConsumerInboxCursor` — the keyset position (`{ createdAt; id }`) of the last row a page returned;
  the "Load more" control resumes strictly after it (`null` when the page held the whole inbox).
- `ConsumerInboxLabels` — the serializable copy the composition root hands the island (title, status,
  mark-all, marking, error, unread-dot, the three group headings, the empty state, the All/Unread
  filter and category-chip copy, the "Load more"/"loading more" labels, and the per-row `dismiss`
  action).

`app/(site)/[locale]/inbox/inbox-copy.ts` maps a stored `Notification` to a `ConsumerInboxItem`: it derives
the `group` from `createdAt`, the `icon`/`accent` from the notification `type` (`TYPE_ART`), and a
locale-formatted `timestamp` (`Intl.DateTimeFormat` over `en-US`/`bn-BD`).

## 6. API Contracts

The page reads the **first** inbox page through the module (`listNotifications`), not through HTTP.
The island then talks to the pre-existing notifications endpoints, extended for the deeper surface
(`notifications-slice.md` §6):

- `GET /api/notifications` — a fresh page of resolved `items` in `locale`, used by the All/Unread
  toggle, the category chips (each selection narrows `category`/`unread` **server-side**), and
  "Load more" (paged by the `beforeCreatedAt`/`beforeId` keyset cursor); returns
  `{ notifications, items, nextCursor }`.
- `POST /api/notifications/read-all` — mark the whole inbox read.
- `POST /api/notifications/[id]/read` — mark one row read (best-effort, before navigating).
- `DELETE /api/notifications/[id]` — dismiss one row (member-scoped hard delete; `{ removed: true }`).

All are sent with `credentials: "include"` and are owner-scoped, so a foreign id reads the same as an
unknown one (`notifications-slice.md` §7).

## 7. Authorization Model

Unchanged from the consumer port: `app/(site)/[locale]/inbox/page.tsx` resolves the viewer with
`getSettingsViewer()` server-side and redirects an anonymous visitor to `/auth?next=%2Finbox`. The
inbox read (first page and every filtered/paged `GET`) is owner-scoped (`listNotifications(actor)`),
and every write — mark-one, mark-all, and dismiss — is owner-scoped in the `notifications` module: a
row belonging to another member is a `NOTIFICATION_NOT_FOUND` (404), so the endpoints are not an
existence oracle (`notifications-slice.md` §6, §7).

## 8. Module Placement and Dependencies

- **The island** lives in `src/modules/experience/ui/consumer/**` — a `ui` slice of the existing
  `experience` module, respecting `ADR-001`. It imports nothing server-only (no `node:*`, no
  repository, no catalog).
- **The composition root** stays in `app/(site)/[locale]/inbox/**`: the page resolves the viewer, the inbox,
  and the locale, and hands the island plain strings (`ADR-002`).
- It reuses the pre-existing `resolveNotificationCopy` (`app/notification-copy.ts`, relocated from
  the retired `/notifications` route dir in the legacy-Stitch consolidation), so the
  locale-resolution rule for stored notification copy is declared once.

## 9. Persistence and Migration

None. No table, no column, and no migration.

## 10. What This Does Not Trigger

- No new module, table, or background job. (The deeper surface adds one `DELETE` route and two query
  params on the existing notifications `GET`, `notifications-slice.md` §6 — no new resource.)
- No change to the legacy `/notifications` page, its islands, or any other legacy route.
- No change to the i18n mechanism; the only data-fetching change is the island's use of the
  pre-existing notifications endpoints' new pagination/filter params and `DELETE`.

## 11. Testing Plan (`§7.3`)

A new integration test, `tests/integration/consumer-inbox.test.tsx`, renders the real page (which
composes the real consumer shell) and covers:

1. the screen renders its copy, the real stored notification, the "Today" group, the unread status
   line, and the shell bell now targeting `/inbox`;
2. the empty state renders "All Caught Up" and disables mark-all;
3. "Mark all as read" `POST`s `/api/notifications/read-all` and calls `router.refresh()`;
4. a row click `POST`s `/api/notifications/[id]/read` and then pushes the stored `href`;
5. `toInboxItems` buckets by recency and maps each type's glyph/accent (pure);
6. `inboxLabels` resolves the status line from the unread count (pure);
7. the All/Unread toggle and a category chip each `fetch` `GET /api/notifications` with the matching
   `unread`/`category` query (filtering is server-side) and the empty-filter copy renders;
8. a row's dismiss control optimistically removes the row and `DELETE`s `/api/notifications/[id]`;
9. "Load more" `fetch`es the next page with `beforeId` and appends it to the feed.

The full gate (the Definition of Done):

- `npm run typecheck` — exit 0.
- `npm run lint` — 0 errors (the pre-existing migration `camelcase` warnings are unchanged).
- `npm test` — all files pass, including the 9 inbox tests.
- `npm run build` — exit 0; `/inbox` renders the ported screen.

## 12. Risks and Mitigations

- **A route collision would regress a shipped page.** Mitigation: the port uses a free URL
  (`/inbox`) and leaves `/notifications` untouched; the only legacy-adjacent change is the consumer
  shell's bell `href`, which is inside the new shell group.
- **`resolveNotificationCopy` throws on an unknown key.** It does not: it guards on the `en`
  catalog and falls back to the stored copy for `announcement`/legacy rows.
- **Recency grouping is timezone-sensitive.** `toInboxItems` takes `now` as a parameter, so the
  grouping test is deterministic; the boundaries are computed from local start-of-day.
- **Copy drift from the prototype.** The English values reproduce okhor-new's wording verbatim.
- **i18n exhaustiveness.** `MessageKey` is derived from the English catalog and the Bangla catalog
  is a `Record<MessageKey, string>`, so a missing key on either side is a compile error. Mitigation:
  all 24 `library.inbox.*` keys were added to both catalogs in the same change.

## 13. Definition of Done (`§7.3`)

- [x] Code is merged (feature branch → `development` → `main`).
- [x] Tests are updated (`tests/integration/consumer-inbox.test.tsx`, 9 tests; the full suite passes).
- [x] Required docs are updated (this note; the `server-vs-client-components.md` inventory; the
      architecture index).
- [x] Observability is adequate (no new runtime path; the writes are the pre-existing endpoints).
- [x] Rollout and rollback are understood (additive route; revert restores the legacy bell target).
- [x] No critical open review concerns remain.

## 14. Recommended Implementation Order

1. Add the 24 `library.inbox.*` keys to both catalogs (the English catalog derives `MessageKey`).
2. Port the island (`notification-center-screen.tsx`) and export it from the consumer barrel.
3. Add `toInboxItems` + `inboxLabels` in `app/(site)/[locale]/inbox/inbox-copy.ts`.
4. Add the real server page `app/(site)/[locale]/inbox/page.tsx`.
5. Repoint the consumer shell's bell to `/inbox`.
6. Add the integration test.
7. Update the client-inventory doc and the architecture index.
8. Run the gate, then ship `feature → development → main`.

**Next:** the remaining colliding okhor-new screens, one at a time, under the consumer shell with new
URLs (legacy untouched) — `ProfileScreen`, `SettingsScreen`, `AppearanceSettingsScreen`,
`SignInScreen`, `CreateAccountScreen`, `CommunityHubScreen`, `CreateThreadScreen`,
`SavedLibraryScreen` (needs an offline/bookmarks decision), `LandingScreen`, and `ExploreScreen`
(needs a course-catalog decision).
