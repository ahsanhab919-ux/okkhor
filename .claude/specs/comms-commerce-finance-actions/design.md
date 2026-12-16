# Design: Communication, Commerce, Finance & Action patterns

**Spec:** `comms-commerce-finance-actions`
**Created:** 2026-12-16
**Status:** draft — awaiting approval
**Requirements:** `./requirements.md`

---

## 1. Architecture Overview

No new module, route, or service boundary is introduced. The change is confined to the
**experience** module (the consumer island set and its primitives) plus one additive edit inside the
**settings** module's island and the two **i18n** catalogs it reads. The one new component is a
primitive, so it is reused rather than duplicated.

```
src/modules/experience/ui/consumer/
├── primitives/
│   ├── account-banner.tsx        (upstream plan — already lands)
│   ├── confirm-dialog.tsx        ← NEW this spec
│   ├── action.tsx  hero.tsx  index.ts   (barrel gains ConfirmDialog)
├── notification-center-screen.tsx        (adopt AccountBanner)
├── community/community-composer-screen.tsx  (adopt AccountBanner)
└── account/
    ├── account-membership-screen.tsx     (cancel → ConfirmDialog)
    ├── account-labels.ts                 (add detailServicePeriod, servicePeriod)
    └── (fills via) src/modules/experience/localize.ts
src/modules/settings/ui/settings-workbench.tsx   (group + Unsubscribe-from-all → ConfirmDialog)
src/modules/experience/i18n/messages/{en,bn}/{account,settings}.ts  (additive keys)
app/(site)/[locale]/account/preferences/page.tsx (thread the 8 new labels)
```

**Boundaries respected.** `ADR-002` requires that every client island receives strings as plain
props and that the i18n catalog never crosses the client boundary. `ConfirmDialog` is therefore
**presentational**: it takes `title`, `body`, `confirmLabel`, `cancelLabel` as strings supplied by
its caller. The `settings` island already imports from the experience module
(`applyViewerPreferences`), so pulling in the primitive adds no new module edge.

## 2. Data Flow

### 2.1 Unsubscribe-from-all (client-only, no network until save)

```mermaid
sequenceDiagram
    participant M as Member
    participant W as SettingsWorkbench (island)
    participant D as ConfirmDialog
    M->>W: click "Unsubscribe from all"
    W->>D: open = true
    M->>D: confirm ("Turn everything off")
    D->>W: onConfirm → unsubscribeAll()
    W->>W: set 7 prefs false, leave notifySecurity
    W->>D: open = false
    Note over W: nothing persists until the member presses Save
    M->>W: click "Save archive settings"
    W->>W: PATCH /api/settings (same 12 keys as today)
```

The sweep is **local state only** — consistent with how every other toggle already behaves — so the
existing optimistic/Discard semantics are preserved and no new route is needed.

### 2.2 Cancel membership

```mermaid
sequenceDiagram
    participant M as Member
    participant S as AccountMembershipScreen (island)
    participant D as ConfirmDialog
    participant A as POST /api/membership/cancel
    M->>S: click "Cancel Membership"
    S->>D: open = true (body states access-end date)
    M->>D: confirm
    D->>S: onConfirm → setCancellation(true)
    S->>A: POST (no body)
    alt success
        A-->>S: 200 { cancelAtPeriodEnd: true }
        S->>S: flip to restart state, realign route
        S->>S: AccountBanner tone="success"
    else failure
        A-->>S: non-2xx
        S->>S: AccountBanner tone="error" + retry affordance
    end
```

### 2.3 Service period (pure, server-side)

```
MembershipPayment { confirmedAt, accessDays }
        │
        ▼
buildAccountMembershipHistoryRows(locale, payments)
        │  servicePeriod = confirmedAt + accessDays  (UTC calendar days)
        ▼
AccountMembershipHistoryRow.detail.servicePeriod : string | null
        │
        ▼
receipt renders <ReceiptLine label={labels.detailServicePeriod} value={… ?? labels.detailEmpty} />
```

## 3. Component Specifications

### 3.1 `ConfirmDialog` (new primitive)

- **Purpose** — the one confirmation modal, matching Netflix's "Are you sure…?" builders.
- **File** — `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx` (`"use client"`).
- **Interface**

```ts
export type ConfirmDialogTone = "danger" | "default";

export type ConfirmDialogProps = {
  open: boolean;                 // false → renders null
  title: string;                 // the accessible name (aria-label) and the heading
  body?: ReactNode;              // the consequence line, e.g. "…ends {date}."
  confirmLabel: string;
  cancelLabel: string;
  tone?: ConfirmDialogTone;      // danger → bg-error confirm
  busy?: boolean;                // disables both buttons while a request is in flight
  onConfirm: () => void;
  onCancel: () => void;
};
```

- **Responsibilities** — mount/unmount on `open`; move focus to the confirm button on open; cancel on
  Escape and on scrim click; stop propagation on the panel so a panel click never cancels.
- **Non-responsibilities** — it does **not** fetch, does not own `open`, does not know the domain. It
  cannot be a `PrimaryAction` (that primitive renders a `Link`; a confirm must be a `<button>`).

### 3.2 `AccountBanner` adoption

- **Purpose** — one pinned feedback region for the two consumer surfaces that still hand-roll it.
- **Sites** — `notification-center-screen.tsx` (inbox) and `community-composer-screen.tsx`.
- **Change** — replace the inline `<p className="… text-error" role="alert">` block with
  `<AccountBanner tone="error">{message}</AccountBanner>`, imported from the primitives barrel.
- **Invariant** — neither surface gains an anchor or a second primary action.

### 3.3 `SettingsWorkbench` (Communication)

- **Grouping** — wrap the existing `ToggleRow`s in three `<fieldset>`s with `<legend>`s:
  **Email** (emailDispatch, weeklyRoundups), **Push notifications** (systemPush, notifyMembership,
  notifyContent, notifyCommunity, notifySessions), **Your Account** (notifySecurity, locked).
- **Escape hatch** — an **Unsubscribe from all** button opens `ConfirmDialog`; `unsubscribeAll()` sets
  the seven muting-eligible flags false and closes. `notifySecurity` is never written off.
- **Additivity guarantee** — no `ToggleRow` is renamed, no `checked`/`onChange` wiring changes, and the
  `PATCH /api/settings` body keeps its twelve keys. This is what keeps the frozen integration test
  green.
- **New labels** (added to `SettingsWorkbenchLabels`, `DEFAULT_LABELS`, the catalog, and the page
  mapping): `notificationsEmailTitle`, `notificationsPushTitle`, `notificationsAccountTitle`,
  `unsubscribeAll`, `unsubscribeAllTitle`, `unsubscribeAllBody`, `unsubscribeAllConfirm`,
  `unsubscribeAllCancel`.

### 3.4 `AccountMembershipScreen` (Commerce)

- **Change** — the inline `confirmingCancel` panel is deleted; the trigger `<button>` opens
  `ConfirmDialog`. The dialog reuses the tab's own strings: `labels.cancel` (title),
  `labels.cancelHint` with `{date}` filled (body), `labels.cancelConfirm` / `labels.cancelKeep`
  (buttons), `tone="danger"`, `busy={busy !== null}`.
- **Invariant** — the success/failure path is unchanged: `setCancellation(true)` → `POST
  /api/membership/cancel` → `AccountBanner` status → the route realign. Only the confirmation beat
  changes shape.

### 3.5 Receipt service period (Finance)

- **Change** — `AccountMembershipHistoryDetail` gains `servicePeriod: string | null`;
  `AccountMembershipLabels` gains `detailServicePeriod`; the builder computes it; the screen renders
  one more receipt line. `addDays(isoDate, days)` is a small UTC helper placed next to the builder.

## 4. Data Models

```ts
// account-labels.ts — widened, additive
type AccountMembershipHistoryDetail = {
  term: string | null;              // e.g. "90 days"
  servicePeriod: string | null;     // NEW — e.g. "2026-03-04 → 2026-06-02"
  // …existing detail fields
};

type AccountMembershipLabels = {
  detailTerm: string;
  detailServicePeriod: string;      // NEW — "Service period" / "সেবার সময়কাল"
  // …existing labels
};
```

No storage model changes. `MembershipPayment` (already present) supplies `confirmedAt` and
`accessDays`.

## 5. API Design

**No new endpoints, no changed contracts.** The spec writes through routes that already exist:

| Route | Method | Used by | Body |
| --- | --- | --- | --- |
| `/api/settings` | PATCH | Preferences save | unchanged twelve keys |
| `/api/membership/cancel` | POST | confirm-cancel | unchanged |

Reads are server-side and existing: the membership service for the history page, and the pure
`buildAccountMembershipHistoryRows` for the period.

## 6. Accessibility Design

| Concern | Decision |
| --- | --- |
| Role | `role="dialog"` + `aria-modal="true"` + `aria-label={title}` |
| Focus on open | confirm button receives focus (ref + `useEffect`) |
| Escape | `document` keydown listener, active only while open |
| Scrim | click cancels; panel click `stopPropagation`s |
| Closed state | returns `null` — no hidden focusable nodes |
| Busy | both buttons `disabled` while `busy` |
| Toggles | unchanged `role="switch"` + `aria-checked`; security stays `disabled` |
| Banner | `role="alert"` with an explicit `error`/`check_circle` glyph |
| Reduced motion | no transform transition on the panel |

## 7. Alternatives Considered

| Alternative | Why rejected |
| --- | --- |
| Keep the inline cancel panel; add colour | Netflix's pattern is a modal that names the consequence; an inline panel is easy to miss and shifts layout. |
| A consumer-wide toast provider | Larger surface (provider + shell wiring) than the brief needs; the pinned banner already covers success/failure on the in-scope surfaces. Deferred, not denied. |
| Rename the notification toggles into Email/Push switches | Would break the frozen role+name+payload integration test and confuse "one channel, one switch". Grouping is additive instead. |
| Compute the service period in the client island | Would leak `accessDays`/date math across the client boundary and duplicate formatting; it belongs in the locale-aware builder. |
| Add a `/account/billing` route | Duplicates the Membership ledger; the upstream plan already adds the Overview front door. |
| A new aggregate "total paid" figure | Wrong across paginated history without a new read; out of scope for a legibility fix. |
