# Notification Preferences Slice

- Status: `Implemented` (twenty-ninth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001` (Modular Monolith), `ADR-002` (Next.js App Router), `ADR-004` (Persistence Driver Selection), `ADR-009` (NB-UX)
- Related slice notes: `settings-slice.md`, `notifications-slice.md`, `reply-notifications-slice.md`, `verification-notifications-slice.md`, `broadcast-center-slice.md`, `journal-club-sessions-slice.md`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessor: [community-ranking-slice.md](community-ranking-slice.md) (the twenty-eighth slice)

## 1. Purpose

The settings slice ([settings-slice.md](settings-slice.md)) shipped a real `/settings` page that
**persists** a member's notification and accessibility choices — `emailDispatch`, `systemPush`,
`weeklyRoundups`, and `screenReaderOptimized` — in the `settings` module's `MemberPreferences` record
(one row per member in `member_preferences`). It then recorded the gap explicitly:

> "- **preference-driven notification suppression** — the notification toggles persist a member's
> intent, but the `notifications` producers **do not yet** read them (muting a type is a follow-up
> that must join `notifications`, deferred per [notifications-slice.md](notifications-slice.md) §4)."
> (settings-slice.md §4)

Every notification producer since has repeated that deferral:

> "- **preferences, muting, or per-type opt-out** — every member receives every notification this
> slice produces; a preference model (and its storage) is a follow-up"
> ([notifications-slice.md](notifications-slice.md) §4, echoed by
> [reply-notifications-slice.md](reply-notifications-slice.md) §4,
> [verification-notifications-slice.md](verification-notifications-slice.md) §4, and
> [journal-club-sessions-slice.md](journal-club-sessions-slice.md) §4)

So the toggles are **inert**: a member can switch `emailDispatch` off on `/settings`, and the platform
still emails them about every outcome, because nothing reads the persisted value. This document is the
design/architecture note and Definition of Ready for the **twenty-ninth product slice — notification
preferences enforcement (workstream W1)** — which makes the persisted preferences actually govern
delivery:

- a **read seam** at the composition root that resolves a recipient's `MemberPreferences` through the
  settings module's existing `getPreferences`;
- an **enforcement step** in each of the five `app/api/**` producer helpers: a recipient with
  `emailDispatch = false` is not emailed, and a recipient with `systemPush = false` gets no in-app
  `notifications` row;
- **no new module, no new table, no migration, no new endpoint** — the slice only reads what the
  settings slice already stores and gates what the notification producers already do.

It is a **composition-root slice**: it touches the five producer helpers under `app/api/**` (the only
sanctioned place to join modules, [module-boundaries.md](module-boundaries.md) §6 rule 4) and nothing
else. It deliberately **does not** create a `notifications → settings` module edge (which `ADR-001`
forbids) and does **not** put domain policy in the domain-free `platform` module.

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | A member's saved `emailDispatch`/`systemPush` choices actually govern whether they receive a given notification — email can be muted while the in-app inbox still records the outcome, or the row itself can be muted — across every producer surface (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | The `settings` module's `getPreferences` + `MemberPreferences` (already built, reused unchanged); the five composition-root producer helpers (already built, each gaining one step); the `platform` notification port and the email channel's skip-without-`email` rule (already built, reused unchanged); the `notifications` persist-then-deliver seam (already built, reused unchanged) |
| Risk level understood | **Low–Medium** — the slice is a small id-scoped read plus a gate per recipient, but an over-eager mute could hide a member's notification, a preferences read failure must never fail the action it reports on, and the two channel mappings must not drift (§12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** A member who is emailed too much opens `/settings`, switches **Email dispatch** off, and
saves. From then on, the platform still records every outcome in their `/notifications` inbox, but
sends no email — for a moderation hide, a report outcome, a reply, a verification decision, a session
notice, or an announcement. A member who switches **System push** off stops receiving the in-app row
entirely. A member who never touched the screen, or has no stored row, is treated exactly as today.
Nothing about the action the notification reports on changes: the moderation write, the reply, the
decision, the session change, and the announcement publish all still succeed whether or not a
notification is delivered.

Acceptance criteria:

- [ ] When a recipient's `emailDispatch` is `false`, the producer does not email that recipient — the
      `NotificationDestination` it passes to `createNotification` carries no `email` — while the
      in-app row and any other configured channel are unaffected.
- [ ] When a recipient's `systemPush` is `false`, the producer creates **no** `notifications` row for
      that recipient.
- [ ] When both flags are `true` (or the member has never saved), delivery and the in-app row are
      **unchanged** from today.
- [ ] A member with **no** `member_preferences` row is treated as the module **defaults**
      (`emailDispatch = true`, `systemPush = true`), so every notification is delivered exactly as
      today.
- [ ] A failure to read the recipient's preferences is **logged and swallowed**: the producer returns,
      the owning action still succeeds, and no error propagates to the response.
- [ ] All **five** composition-root producer helpers enforce the preferences —
      `app/api/community/notify-producers.ts`, `app/api/content/notify-producers.ts`,
      `app/api/verification/notify-producers.ts`, `app/api/sessions/session-notify.ts`, and
      `app/api/communications/broadcast-producers.ts`.
- [ ] Self-notification suppression (`actorId === recipientId`) and the existing `dedupeKey`
      behaviour are **unchanged**.
- [ ] No new module, table, migration, or endpoint is added; the `notifications` module and the
      `platform` port are untouched.
- [ ] Unit tests cover the mapping (each flag, the defaults, both flags on, a missing row) and the
      swallowed read failure; integration tests cover at least one producer per surface enforcing a
      mute while the owning action's response is unchanged.
- [ ] `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` all pass.

## 4. Scope

**In scope:**

- a **read seam** at the composition root that resolves a recipient's `MemberPreferences` through the
  settings module's existing `getPreferences` (`app/api/**`);
- an **enforcement step** in each of the five producer helpers: `systemPush = false` skips the in-app
  row for that recipient; `emailDispatch = false` strips `email` from the resolved
  `NotificationDestination`;
- **best-effort isolation** — the preferences read runs inside each producer's existing `try`/`catch`
  so a read failure is logged and swallowed and can never fail the action it reports on.

**Explicitly out of scope (honest omissions, `ADR-001`):**

- **`weeklyRoundups` — deferred to a later slice (W1.1).** A weekly digest needs a **scheduler**, which
  does not exist yet (`ADR-008` territory, exactly as the journal-club slice deferred its timed
  reminders); there is no digest to gate, so implementing it here would be faking a feature. The
  preference **already persists**; only its enforcement is deferred (§13 decision 4).
- **`screenReaderOptimized` is deliberately not a notification gate.** It is a rendering
  **accessibility presentation** preference (the Stitch screen-reader optimization), **not** a delivery
  muting preference: it maps onto no `NotificationChannel` kind and onto no in-app row, so suppressing
  a notification for it would be wrong policy. Its consumer is the rendering layer, not this one — the
  consumer shell applies it to `<html>` and `app/theme.css` carries the accessibility primitives
  (amended after [settings-slice.md](settings-slice.md) §4) — and the notification producers correctly
  ignore it (§13 decision 3).
- **per-type / per-notification-type opt-out** — the persisted model is **channel-level only**
  (`emailDispatch`, `systemPush`); there is no type-level mute to honour, and adding one is a new
  preference-model decision, not this slice.
- **SMS mute** — no persisted preference governs the `sms` channel, so SMS is not gated here.
- **the live `theme`/`fontScale` application** — not this slice's concern; it is owned by the settings
  slice's rendering pass ([settings-slice.md](settings-slice.md) §4), and this slice does not change it.
- **any change to the `/settings` page or its endpoints** — the page already persists the toggles; the
  slice adds no control and no route.

Keeping the slice to a read seam plus a per-recipient gate keeps it on `ADR-001` and `ADR-004` and
triggers none of the deferred infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

**No new domain type, repository method, store, schema, or table.** The slice reads an **existing**
entity — `MemberPreferences` ([settings-types.ts](../../src/modules/settings/domain/settings-types.ts))
— through the **existing** settings service function:

| Function | Contract (already built) |
| --- | --- |
| `getPreferences(actor)` | `({ id, roles }) => Promise<MemberPreferences>` — the member's stored row, or `createDefaultPreferences` when they have never saved; reads by `actor.id` only (roles are not consulted) |

The producer passes a **minimal** `SettingsActor` for the recipient — `{ id: recipientId, roles: [] }`
— because the read is id-scoped and `roles` is unused (flagged as an open question in §13).

The two flags map onto the existing delivery machinery as follows:

| Preference | When `false` | Maps onto |
| --- | --- | --- |
| `emailDispatch` | suppress the **email** channel for that recipient | drop `email` from the `NotificationDestination`; the `email` channel (`NotificationChannel.kind = "email"`) skips silently when `destination.email` is absent ([notifications-slice.md](notifications-slice.md) §9.2) |
| `systemPush` | suppress the **in-app** record | do not call `createNotification` for that recipient — no `notifications` row. Because `createNotification` persists first and delivers **only on first insert**, a skipped row also skips the channel fan-out for that recipient (§13, open question 2) |
| `weeklyRoundups` | — | deferred (§4) |
| `screenReaderOptimized` | — | not a delivery mute — its consumer is the **rendering** layer, not this slice (§4) |

Notes:

- **Defaults are read from one place.** A missing row yields `createDefaultPreferences` inside
  `getPreferences` — `emailDispatch = true`, `systemPush = true` (plus `weeklyRoundups = false`,
  `screenReaderOptimized = false`) — so an unsaved member behaves exactly as today and no producer
  needs a default of its own.
- **The email channel is already absence-tolerant.** Removing `email` needs no change to `platform`:
  the email channel skips silently without an address, and the `sms`/`log` kinds are untouched, so
  `emailDispatch` mutes only email.
- **No domain policy moves into `platform`.** `platform` stays the domain-free leaf
  ([module-boundaries.md](module-boundaries.md) §5.2); the preference semantics live only in the
  composition-root gate, never in the port or the channel.

## 6. API Contracts

**No new endpoint, no request or response change.** This slice adds **no** HTTP surface and changes
**no** existing request or response shape. The notification-lookup work runs entirely **server-side**
inside the existing producer helpers, **after** the owning route's write has committed, and swallows
its own failures — so every producer route keeps its documented status and body
([api-contracts.md](api-contracts.md)):

| Method | Path | Change |
| --- | --- | --- |
| — | (all producer routes) | **None** — request and response shapes unchanged; only whether a notification is emitted may differ, per the recipient's own preferences |

No new error code is introduced: a preferences read failure is logged and swallowed, never surfaced
(§7).

## 7. Authorization Model

- **The producers inherit their existing gates.** Each notify step runs *after* the already-authorized
  use case (a moderation action, a reply, an application decision, a session edit/cancel, an
  announcement publish). A caller who cannot perform the action never reaches the gate, so it opens no
  new write path.
- **The preferences read is id-scoped and read-only.** The producer reads **only** the recipient's own
  row by `userId`; there is no member id from a request body and no write, so the gate cannot be driven
  by the caller and cannot address another member's preferences.
- **A gate failure never fails the action.** The read runs inside each producer's existing
  `try`/`catch`: a failure to resolve preferences is logged and swallowed, so the moderation write, the
  reply, the decision, the session change, or the publish still succeeds. Reversing this — letting a
  preferences read fail the action it reports on — is forbidden (§3, §12).
- **The two surfaces are joined only at the composition root.** The settings module never imports
  `notifications` and vice versa; the `app/**` producer helpers already depend on both, so the gate
  adds no module-to-module edge ([module-boundaries.md](module-boundaries.md) §6).
- **Self-suppression is unchanged.** The existing `actorId === recipientId` guard and the existing
  `dedupeKey` idempotency are untouched; the gate only ever *reduces* delivery, never adds a recipient.
- **Password reset is not gated.** The password-reset flow delivers through `identity`'s own
  `platform` port, not through the `notifications` producers, so `MemberPreferences` cannot suppress a
  security-relevant reset message (§12).

## 8. Module Placement and Dependencies

```
app/
  api/notification-preferences.ts            (new: the composition-root read seam + channel mapping)   [proposed name]
  api/community/notify-producers.ts          (change: gate delivery on the recipient's preferences)
  api/content/notify-producers.ts            (change: same)
  api/verification/notify-producers.ts       (change: same)
  api/sessions/session-notify.ts             (change: same)
  api/communications/broadcast-producers.ts  (change: same)
src/modules/settings/application/settings-service.ts   (unchanged public surface: getPreferences)
src/modules/notifications/**                            (unchanged)
src/modules/platform/**                                 (unchanged)
```

- **No new module and no new edge.** The read resolves through the settings module's existing
  **public surface** (`getPreferences`) and the gate only calls the already-imported
  `createNotification`; `notifications` gains no settings import and `settings` gains no notifications
  import. The `app/**` layer already depends on **both** modules
  ([module-boundaries.md](module-boundaries.md) §6), so nothing new is joined.
- **The producer seam is the correct home.** Module boundaries forbid a `notifications → settings`
  edge (`ADR-001`) and forbid domain policy in the domain-free `platform`; the only sanctioned place to
  combine the two modules' behaviour is the composition root —
  "**The app layer is the only composition root.** Wiring modules together for a route or page happens
  in `app/**`, not inside a module." ([module-boundaries.md](module-boundaries.md) §6 rule 4). The five
  producer helpers already **are** that seam: they run after the owning write commits and already
  swallow their own errors, so the gate slots in beside the existing `createNotification` call.
- **One rule, one place.** The read + the two mappings are factored into one composition-root
  function (the proposed `app/api/notification-preferences.ts`) so the five producers call the same
  gate rather than re-implementing it; the exact file name and signature are flagged as an open
  question (§13, open question 1).

The five producer helpers that gain the step, and the producer functions each exports (verified in
code):

| File | Exported producer functions |
| --- | --- |
| `app/api/community/notify-producers.ts` | `notifyThreadModeration(actorId, action, thread)`, `notifyReplyModeration(actorId, action, reply)`, `notifyReportOutcome(actorId, action, report)`, `notifyNewReply(actorId, threadId, replyId)` |
| `app/api/content/notify-producers.ts` | `notifyContentReviewDecision(actorId, item)` |
| `app/api/verification/notify-producers.ts` | `notifyVerificationDecision(actorId, application)` |
| `app/api/sessions/session-notify.ts` | `notifySessionConfirmed(memberId, sessionId)`, `notifySessionUpdated(actorId, session)`, `notifySessionCancelled(actorId, session)` |
| `app/api/communications/broadcast-producers.ts` | `broadcastAnnouncement(actor, announcement)` |

Each of these funnels its work through a small internal delivery helper (`notify`/`deliver`, or an
inline `try` for content/verification/announcements); the gate is added there so every producer path —
including the per-recipient fan-outs of `notifyNewReply`, `notifySessionUpdated`,
`notifySessionCancelled`, and `broadcastAnnouncement` — is covered by one change per file.

- **No client island, no nav change, no middleware change.** The slice is entirely server-side; the
  `/notifications` inbox, its islands, the nav, and `middleware.ts` are untouched.

## 9. Persistence and Migration

**None.** This slice adds no table, column, index, or migration:

- it **reads** the existing `member_preferences` row (primary key `user_id`) through the settings
  module — `select … from member_preferences where user_id = $1`, or the in-memory map — exactly as
  the settings module already does;
- it **writes** nothing new; the `notifications` table and its `notifications_recipient_dedupe_uidx`
  unique key are untouched and still enforce one row per `(recipient_id, dedupe_key)`;
- `SETTINGS_STORAGE_DRIVER` and `NOTIFICATIONS_STORAGE_DRIVER` are unchanged — the gate reads whatever
  repository the settings module is already configured with.

## 10. What This Does Not Trigger

- **`ADR-003` (R2)** — no media; the gate passes text (or suppresses it).
- **`ADR-005` (Redis)** — no new caching or rate limiting; the preference read is the settings module's
  durable lookup, and delivery reuses the existing channels.
- **`ADR-006` (Qdrant)** — no semantic search.
- **`ADR-007` (offline)** — the producers and the settings read are online-only.
- **`ADR-008`** — **deliberately not triggered.** No scheduler and no timed job is added; the deferred
  `weeklyRoundups` digest is the one thing that would need `ADR-008`'s scheduler, and it is explicitly
  deferred (§4, §13 decision 4).

Uses only `ADR-001` (module boundaries — one composition-root read, no new edge), `ADR-002` (the
server-side producer seams the gate runs in), `ADR-004` (the existing `member_preferences` read), and
`ADR-009` (the accessibility preference documented as an honest omission).

## 11. Testing Plan (`§7.3`)

- **Unit (mapping):** the gate suppresses the row when `systemPush = false`; strips `email` (leaves
  `phoneNumber`) when `emailDispatch = false`; leaves the destination intact when both are `true`; and
  treats a member with **no** stored row as the defaults (both `true`), so nothing is suppressed.
- **Unit (best-effort):** a rejection from the preferences read is logged and swallowed, and the gate
  yields "deliver as normal" or skips without throwing — the producer still resolves.
- **Integration (per producer):** a muted recipient receives **no** email (the `log`/email channel
  double records nothing addressed to them) and/or **no** inbox row, while an unmuted recipient still
  does; the producer route's **response is unchanged** and still succeeds when the channel `send`
  rejects or the preferences read throws. Cover at least one muted path for each of the five producer
  surfaces.
- **Integration (defaults):** a member who never opened `/settings` receives every notification
  exactly as before (no regression to the shipped producers).
- **Integration (unchanged invariants):** self-suppression (`actorId === recipientId`) and the
  `dedupeKey` idempotency still hold with the gate in place.
- **Manual:** run with `NOTIFICATION_CHANNEL_DRIVER=log` and `SETTINGS_STORAGE_DRIVER=memory`; register
  a member and an admin; as the admin hide the member's reply (the member is notified); switch the
  member's **Email dispatch** off on `/settings`; trigger another outcome and confirm the inbox row
  still appears but the server log shows no email for that member; switch **System push** off and
  confirm no new row appears.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| An **over-eager mute hides a security-relevant notification** | Medium | The gate honours only the member's own explicit channel-level toggles for the fixed 12 notification outcomes; **password reset does not pass through the `notifications` producers** — it delivers via `identity`'s own `platform` port — so it can never be suppressed by `MemberPreferences` (§7) |
| A **preferences read failure** fails the action it reports on | **High** | The read runs inside each producer's existing `try`/`catch` and is fully best-effort: a failure is logged and swallowed; a test throws in the read and asserts the producer's route response is unchanged (§3, §7) |
| A **double-read per fan-out** (a destination read **and** a preferences read per recipient) | Low | The gate reads the recipient's preferences once per recipient within a fan-out, and it may reuse the already-resolved recipient; the settings lookup is a single primary-key row read, so the added cost is one indexed `select` per notified member (§8) |
| **Drift between the two channel mappings** (`emailDispatch`→email channel, `systemPush`→the row) | Medium | Both mappings live in **one** composition-root gate with one unit test; the mapping table is recorded once in §5 and once in §13 decision 2, so a change to one channel's behaviour is caught by the shared test |
| The gate **silently suppresses an entire fan-out** (e.g. every recipient muted) | Low | The gate is per-recipient and only ever acts on each member's own stored choice; defaults deliver, so an unsaved member is never silently dropped (§3, §5) |
| The composition-root read **couples** two modules | Low | `app/**` already depends on both `settings` and `notifications`, so no module-to-module edge is added; neither module imports the other (§7, §8) |
| `systemPush = false` also suppresses the **external** send (because the row is the delivery gate) | Low | This is an intended, honest consequence of the shipped persist-then-deliver seam and is documented in §5; it is raised as an open question for confirmation (§13, open question 2) |

## 13. Resolved Decisions

> The product decisions below were settled before this note was written; this is the resolved form of
> the Definition of Ready.

1. **Enforcement lives at the composition root.** The gate runs in the five `app/api/**` producer
   helpers — the app layer, the only sanctioned composition root — **never** inside
   `src/modules/notifications/**` (which would add a forbidden `notifications → settings` edge that
   `ADR-001` forbids) and **never** inside `platform` (which is domain-free). The producers already
   depend on both modules and already swallow their own errors, so the gate slots in beside the
   existing `createNotification` call (§7, §8).
2. **The two flags map to the two delivery surfaces.** `emailDispatch` mutes the member's **email**
   delivery channel — implemented by dropping `email` from the `NotificationDestination`, which the
   `email` channel ([`NotificationChannel.kind = "email"`](../../src/modules/platform/domain/notification-types.ts))
   skips silently without; `systemPush` mutes the **in-app** notification row — implemented by
   skipping `createNotification` for that recipient, so no row is written. The other channel kinds
   (`sms`, `log`) and the in-app row are otherwise untouched (§5).
3. **`screenReaderOptimized` is out of scope for notifications — an honest omission (`ADR-001`).** It
   is an **accessibility presentation** preference, **not** a delivery muting preference: it maps onto
   no `NotificationChannel` kind and onto no row, so this slice deliberately does not gate on it.
   Suppressing a notification over it would be wrong policy; its consumer is the **rendering** layer,
   not the delivery layer (§4).
4. **`weeklyRoundups` is deferred to a later slice (W1.1).** A weekly digest needs a **scheduler**
   that does not exist yet (`ADR-008` territory, exactly as the journal-club slice deferred its timed
   reminders); there is nothing to gate this slice, and a digest would be faked. The preference
   persists; only its enforcement is deferred (§4).
5. **Scope — a read seam plus enforcement only.** **No new module, no new table, no migration, no new
   endpoint.** Notifications are best-effort: a preferences read failure must never fail (or block)
   the action the notification reports on — failures are logged and swallowed, exactly as the existing
   producers already do (§4, §7, §9).
6. **Self-suppression and `dedupeKey` are unchanged.** The existing `actorId === recipientId` guard
   and the existing `dedupeKey` idempotency behave exactly as shipped; the gate only ever reduces
   delivery for a recipient, never adds one (§7).

**Open questions (recorded rather than asserted):**

1. **The exact factoring and name of the read seam.** This note proposes one shared composition-root
   function (proposed path `app/api/notification-preferences.ts`) that the five producers call, rather
   than inlining the read + mapping into each of the five files. The path and signature above are
   **proposed**, not verified; the alternative is to inline the step into each producer's delivery
   helper. Which shape to adopt is open.
2. **Does `systemPush = false` suppress only the in-app row, or all delivery?** Because
   `createNotification` persists first and delivers **only on first insert**, skipping the row also
   skips the channel fan-out for that recipient, so a member who mutes system push but leaves email
   dispatch on would receive **neither** the row nor the email. This note records the mapping as
   "no row ⇒ no send" (the honest consequence of the shipped seam) and flags the semantics for
   confirmation.
3. **The actor shape for the read.** `getPreferences` takes a `SettingsActor` (`{ id, roles }`) but
   consults only `id`; the producer would pass `{ id: recipientId, roles: [] }`. Whether to pass a
   minimal actor or to add a dedicated id-only read to the settings module's public surface is open.
4. **Does the gate apply to a recipient's own self-confirmation?** `notifySessionConfirmed` is
   delivered to the **acting member** by design (an RSVP confirmation, deliberately not
   self-suppressed). Whether `systemPush`/`emailDispatch` should gate a member's own confirmation is
   open.
5. **Should SMS be preference-governed?** No persisted preference mutes the `sms` channel today; if
   the product wants an SMS toggle, it is a new preference-model decision, not this slice.

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR; unit and
integration tests are added; **[api-contracts.md](api-contracts.md) — no change** (no endpoint, no
request/response shape); **[data-models.md](data-models.md) — no change** (no type, table, or
repository change); **[module-boundaries.md](module-boundaries.md)** records the new composition-root
**settings read seam** (with no new module and no new edge);
**[system-overview.md](system-overview.md)** gains the **enforcement bullet** (the producers now gate
delivery on the recipient's `MemberPreferences`); **[server-vs-client-components.md](server-vs-client-components.md)
— no change** (no client island); and the **[index](README.md)** entry is added; and the slice status
plus the index entry are flipped to `Implemented`. No migration, no [configuration.md](../configuration.md)
change, and no [.env.example](../../.env.example) change are required.

## 15. Recommended Implementation Order

On acceptance: the composition-root read seam (the gate that resolves `getPreferences` and maps the two
flags, with the best-effort isolation) → wire it into `app/api/community/notify-producers.ts` (its
`notify` helper) → `app/api/content/notify-producers.ts` (its inline `try`) →
`app/api/verification/notify-producers.ts` (its inline `try`) → `app/api/sessions/session-notify.ts`
(its `deliver`/`notify` helpers) → `app/api/communications/broadcast-producers.ts` (its per-recipient
fan-out) → tests (the mapping, the defaults, the swallowed failure, and one muted path per surface) →
docs update. Follow the order used by the notifications and settings slices
([notifications-slice.md](notifications-slice.md) §15, [settings-slice.md](settings-slice.md) §15).
