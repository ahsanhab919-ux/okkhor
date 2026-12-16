# Tasks: Communication, Commerce, Finance & Action patterns

**Spec:** `comms-commerce-finance-actions`
**Created:** 2026-12-16
**Status:** draft — awaiting approval
**Requirements:** `./requirements.md` · **Design:** `./design.md`

**Conventions.** `Status`: `pending | in_progress | completed`. `Wired`: `no | yes | n/a` (is the
task's output actually reachable from a screen?). `Verified`: `no | yes` (does its acceptance command
pass?). A task is only `completed` when it is both **wired** and **verified** and the tree is green.

---

## Phase 1 — Foundations

### T-1: `ConfirmDialog` primitive

- **Status**: pending
- **Wired**: no
- **Verified**: no
- **Requirements**: US-1, US-7, NFR-1, NFR-2, NFR-5
- **Description**: Create
  `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx` (presentational, `"use client"`):
  `role="dialog"` + `aria-modal` + `aria-label={title}`, focus the confirm button on open, Escape and
  scrim-click cancel, scrim `stopPropagation`s on the panel, `open=false` → `null`, `tone="danger"`
  paints the confirm in `bg-error`, `busy` disables both buttons, no transform transition
  (reduced-motion safe). Export from `primitives/index.ts` and `consumer/index.ts`.
- **Acceptance**: `npm test -- tests/unit/experience/confirm-dialog.test.tsx` → 3 passing.
- **Dependencies**: none

## Phase 2 — Core implementation

### T-2: Adopt `AccountBanner` on the inbox and the community composer

- **Status**: pending
- **Wired**: no
- **Verified**: no
- **Requirements**: US-2, NFR-1
- **Description**: Replace the inline `<p … role="alert">` error blocks in
  `notification-center-screen.tsx` and `community/community-composer-screen.tsx` with
  `<AccountBanner tone="error">` imported from the primitives barrel. Adding a link is **not** part of
  this task.
- **Acceptance**: `npm test -- tests/unit/experience/consumer-banner-adoption.test.tsx` → 2 passing.
- **Dependencies**: upstream `AccountBanner` (account-overview plan), T-1

### T-3: Group the notification preferences

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-3, NFR-2, NFR-3
- **Description**: In `settings-workbench.tsx`, wrap the existing `ToggleRow`s in three `<fieldset>`s
  with `<legend>`s — **Email** (emailDispatch, weeklyRoundups), **Push notifications** (systemPush,
  notifyMembership/Content/Community/Sessions), **Your Account** (notifySecurity, locked + hint).
  Add three keys to `SettingsWorkbenchLabels` + `DEFAULT_LABELS` and the catalogs. Rename nothing;
  change no wiring.
- **Acceptance**: `npm test -- tests/integration/settings-pages.test.tsx` stays green (frozen
  role+name+payload), and `npm test -- tests/integration/notification-settings-groups.test.tsx`
  asserts the three legends.
- **Dependencies**: none

### T-4: "Unsubscribe from all" behind the confirm

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-4, US-1, NFR-2
- **Description**: Add the **Unsubscribe from all** button + `ConfirmDialog` to
  `settings-workbench.tsx`; `unsubscribeAll()` sets the seven muting-eligible flags false and closes,
  never touching `notifySecurity`. Add `unsubscribeAll*` copy to `SettingsWorkbenchLabels`,
  `DEFAULT_LABELS`, and both catalogs.
- **Acceptance**: `npm test -- tests/integration/notification-settings-groups.test.tsx` → 2 passing;
  security switch still `aria-checked="true"` and disabled after the sweep.
- **Dependencies**: T-1, T-3

### T-5: Membership cancellation goes through the dialog

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-5, US-1, NFR-2
- **Description**: In `account-membership-screen.tsx`, delete the inline `confirmingCancel` panel;
  the trigger button opens `ConfirmDialog` reusing `labels.cancel` / `cancelHint` (`{date}` filled) /
  `cancelConfirm` / `cancelKeep`, `tone="danger"`, `busy={busy !== null}`. The success/failure path
  and the `AccountBanner` status are unchanged.
- **Acceptance**: `npm test -- tests/unit/experience/account-membership-cancel-dialog.test.tsx`
  (1 passing) and `npm test -- tests/unit/experience/account-membership-immersive.test.tsx` (still
  green).
- **Dependencies**: T-1

### T-6: Service period on each receipt

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-6, NFR-3, NFR-6
- **Description**: Add `servicePeriod: string | null` to `AccountMembershipHistoryDetail` and
  `detailServicePeriod` to `AccountMembershipLabels`; add `addDays()` (UTC) and the string in
  `buildAccountMembershipHistoryRows`; render one more `<ReceiptLine>` in the Membership screen. Add
  `account.membership.detail.servicePeriod` to `en` and `bn`.
- **Acceptance**: `npm test -- tests/unit/experience/account-membership-service-period.test.ts`
  (2 passing) and `npm test -- tests/unit/account-membership.test.ts` still green.
- **Dependencies**: none

## Phase 3 — Integration & wiring

### T-7: Wire the new preferences copy end to end

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-3, US-4, US-8, NFR-3
- **Description**: Thread the eight `settings.workbench.*` keys through the `t(locale, …)` object in
  `app/(site)/[locale]/account/preferences/page.tsx`, and ensure every new `en` key has its `bn`
  counterpart in `messages/bn/settings.ts` and `messages/bn/account.ts`.
- **Acceptance**: `npm test -- tests/unit/i18n.test.ts` passes (identical key sets per locale), and a
  manual `/bn/account/preferences` render shows the grouped legends in Bangla.
- **Dependencies**: T-3, T-4, T-6

## Phase 4 — Testing

### T-8: Regression + frozen-contract bundle

- **Status**: completed
- **Wired**: n/a
- **Verified**: yes
- **Requirements**: US-3, NFR-1
- **Description**: Run the touched suites together and confirm none of the pre-existing contracts
  moved: `settings-pages`, `settings-routes`, `member-profile-pages`, `notifications-pages`,
  `consumer-inbox`, `community-page`, `membership-cancel-route`, `membership-payments-route`,
  `account-membership`, `account-welcome`.
- **Acceptance**: `npm test -- tests/integration/settings-pages.test.tsx tests/integration/consumer-inbox.test.tsx tests/integration/community-page.test.tsx tests/unit/account-membership.test.ts tests/unit/account-welcome.test.ts` → all passing.
- **Dependencies**: T-2, T-4, T-5, T-6

### T-9: Keyboard, focus and reduced-motion QA

- **Status**: completed
- **Wired**: n/a
- **Verified**: no
- **Requirements**: US-1, US-7, NFR-2, NFR-5
- **Description**: Walk the two dialogs (unsubscribe-all, cancel-membership) with the keyboard only:
  focus lands on confirm, Escape closes, Tab does not escape the visible UI, no focus is lost on
  close; repeat with `prefers-reduced-motion: reduce` and confirm no transform transition.
- **Acceptance**: documented pass/fail per check on a local build; any failure becomes a follow-up
  task rather than a silent fix.
- **Dependencies**: T-1, T-4, T-5
- **Results** (code-level walk of `confirm-dialog.tsx`, its two call sites, and the three passing
  dialog tests — no browser session; the two FAILs below are structural, not timing-dependent):

  | Check | Result | Basis |
  | --- | --- | --- |
  | Focus lands on confirm | PASS | the open effect calls `confirmRef.current?.focus()` |
  | Escape closes | PASS | document-level `keydown` listener; asserted by `confirm-dialog.test.tsx` |
  | Tab does not escape the visible UI | **FAIL** | panel is a plain `div[role=dialog]` — no focus trap, no `inert`/`aria-hidden` on the page behind the scrim, so Tab walks out of the dialog |
  | No focus lost on close | **FAIL** | the dialog unmounts with nothing restoring focus to the trigger, so focus falls to `document.body` |
  | Reduced-motion safe | PASS | the panel carries no transform/transition; only the buttons carry `transition-colors` |

- **Follow-ups raised**: T-11 (focus containment + restoration).

## Phase 5 — Polish & gate

### T-11: Contain and restore focus in ConfirmDialog

- **Status**: completed
- **Wired**: yes
- **Verified**: yes
- **Requirements**: US-7, NFR-2
- **Description**: Raised by T-9. Make the dialog contain focus (`Tab`/`Shift+Tab` cycle only the
  panel's own controls) and restore focus to the element that was focused before it opened, on close.
  Presentational only: no prop, label, or call-site change; no new dependency.
- **Acceptance**: `npm test -- tests/unit/experience/confirm-dialog.test.tsx` gains two passing cases —
  Tab from the last control returns to the first, and closing returns focus to the previously focused
  element.
- **Dependencies**: T-1, T-9

### T-10: Whole-tree green gate

- **Status**: completed
- **Wired**: n/a
- **Verified**: yes
- **Requirements**: G-6, NFR-1, NFR-6
- **Description**: Run the four gates and confirm no migration was authored and no new dependency,
  route, or contract appeared.
- **Acceptance**: `npm run typecheck && npm run lint && npm test && npm run docs:check` all pass.
- **Dependencies**: T-7, T-8, T-9, T-11

---

## Traceability matrix

| Requirement | Tasks |
| --- | --- |
| US-1 (confirm before destructive) | T-1, T-4, T-5, T-9 |
| US-2 (pinned feedback) | T-2 |
| US-3 (grouped preferences) | T-3, T-7, T-8 |
| US-4 (unsubscribe from all) | T-4, T-7 |
| US-5 (cancel states consequence) | T-5, T-9 |
| US-6 (service period) | T-6, T-7 |
| US-7 (keyboard / AT parity) | T-1, T-9 |
| US-8 (Bangla parity) | T-7 |
| NFR-1 (footprint) | T-1, T-8, T-10 |
| NFR-2 (accessibility) | T-1, T-3, T-4, T-9 |
| NFR-3 (localization) | T-3, T-6, T-7 |
| NFR-4 (security) | T-5, T-10 |
| NFR-5 (motion) | T-1, T-9 |
| NFR-6 (no migration) | T-6, T-10 |
| NFR-7 (visual system) | T-2, T-5 |

## Execution

Do not start until this spec is approved. Per-task commits are the default boundary. No migration is
authored at any point.

- Single iteration: `${CLAUDE_PLUGIN_ROOT}/scripts/spec-exec.sh --spec-name comms-commerce-finance-actions`
- Loop to completion: `${CLAUDE_PLUGIN_ROOT}/scripts/spec-loop.sh --spec-name comms-commerce-finance-actions --max-iterations 50`
