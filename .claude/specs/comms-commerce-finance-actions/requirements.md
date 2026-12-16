# Requirements: Communication, Commerce, Finance & Action patterns

**Spec:** `comms-commerce-finance-actions`
**Created:** 2026-12-16
**Status:** draft — awaiting approval
**Companion plan:** `docs/plans/2026-12-16-comms-commerce-finance-and-action-patterns.md`
**Upstream plan this builds on:** `docs/plans/2026-12-16-account-overview-and-banners.md` (ships `AccountBanner`)
**Mobbin source:** `okkhor · Netflix comms, commerce, finance & action leverage` — <https://mobbin.com/collections/ee00071d-3e8c-41af-bd15-9df6d29f0fb8> (15 screens)

---

## 1. Overview

Okkhor's account surface already reaches Netflix parity on the surfaces that matter most: the
Membership tab composes Netflix's *Membership* and *Billing Details* screens, `/account/plan` carries
the three-term comparison grid and the payment-method dialog, and the notification inbox exists.
What is missing is the **experience layer that binds those screens together** — the idioms that make
a Netflix screen feel safe and legible:

1. **A confirmation beat before a destructive action.** Okkhor confirms cancellation with an inline
   panel wedged under the card; Netflix raises a modal ("Are you sure you want to unsubscribe from
   all?", "Are you sure you want to exit?") that states the consequence and offers a clear escape.
2. **One consistent place results appear.** Netflix pins a green banner ("Viewing Restrictions
   saved.") after every save and flashes a transient toast ("Your profile is updated"). Okkhor's
   consumer screens each paint their own ad-hoc inline coloured text.
3. **Preference structure.** Netflix groups notification preferences (Email / Push / Your Account)
   and offers a single "Unsubscribe From All" escape hatch guarded by a confirm. Okkhor ships a flat
   list of eight toggles with no grouping and no bulk action.
4. **Money legibility.** Netflix's Billing Details tells the member, per row, the **date**,
   **description**, **service period**, **payment method**, and **total**. Okkhor's receipt shows the
   term ("90 days") but never the window that term actually covers.

This spec formalises the experience requirements for closing those four gaps across the four areas
the request named — **Communication**, **Commerce**, **Finance**, and the **Action patterns** that
connect them — with the explicit goal of a *great* experience: safe, legible, keyboard-complete,
bilingual, and calm.

## 2. Goals

- **G-1** Every destructive consumer action asks first, in a modal that names the consequence.
- **G-2** Success and failure feedback on the affected surfaces is rendered the same way everywhere.
- **G-3** Notification preferences are scannable by intent (Email / Push / Your Account), with a
  guarded one-tap escape hatch.
- **G-4** A member can tell, for any past payment, exactly what window it bought.
- **G-5** Every new string exists in **both** `en` and `bn`, in the same change.
- **G-6** The tree stays green: `typecheck`, `lint`, `test`, `docs:check`.

## 3. Personas

- **Member (primary)** — a signed-in reader managing their plan and notifications on a phone-first
  layout; may be on a slow connection and may read Bangla.
- **Keyboard / assistive-tech member** — navigates without a pointer and expects focus to move
  predictably into and out of any dialog.
- **Scholar / staff (secondary)** — unaffected consumers of the shared primitives, who must not
  regress when the primitives are widened.

## 4. User Stories

### US-1: Confirm before a destructive action

**As a** member
**I want** a confirmation whose wording tells me what will actually happen
**So that** I never cancel or quiet something by accident.

#### Acceptance Criteria (EARS)

1. WHEN a member activates a destructive consumer action (cancel membership, unsubscribe from all)
   THE SYSTEM SHALL present a modal `role="dialog"` with `aria-modal="true"` naming the action as a
   question.
2. WHEN the modal opens
   THE SYSTEM SHALL move focus to the confirming button.
3. WHEN the member presses Escape or activates the cancel button
   THE SYSTEM SHALL dismiss the modal and change nothing.
4. WHEN the member activates the confirming button
   THE SYSTEM SHALL perform the action once and expose a busy state on both buttons until it settles.
5. WHEN the action is a cancellation
   THE SYSTEM SHALL render the confirm button in the error tone and state the access-end date in the body.

### US-2: Consistent, pinned feedback

**As a** member
**I want** the result of a save or a failed action to appear the same way every time
**So that** I always know where to look.

#### Acceptance Criteria (EARS)

1. WHEN a consumer surface must report an error inline
   THE SYSTEM SHALL render the shared banner (an icon plus an alert block), not bespoke coloured text.
2. WHEN a write fails on the inbox or the community composer
   THE SYSTEM SHALL render exactly one alert region carrying the error copy.
3. WHEN a banner is present
   THE SYSTEM SHALL keep it within the page flow (pinned), so it never covers the primary action.

### US-3: Notification preferences grouped by intent

**As a** member
**I want** to switch notification channels by intent
**So that** I can quiet email without hunting through a flat list of eight switches.

#### Acceptance Criteria (EARS)

1. WHEN the member opens Preferences
   THE SYSTEM SHALL group the notification toggles under three labelled groups: **Email**,
   **Push notifications**, and **Your Account**.
2. WHEN the notification groups render
   THE SYSTEM SHALL keep every existing switch's accessible name and enabled/disabled state
   unchanged, including **Security alerts** locked on and non-interactive with its explanatory hint.
3. WHEN the member saves Preferences
   THE SYSTEM SHALL send the same settings payload keys it sends today.

### US-4: A guarded "Unsubscribe from all"

**As a** member
**I want** one action that quiets every optional channel
**So that** I can stop everything quickly and then re-enable only what I want.

#### Acceptance Criteria (EARS)

1. WHEN the member activates **Unsubscribe from all**
   THE SYSTEM SHALL open the confirmation modal (US-1) before changing anything.
2. WHEN the member confirms
   THE SYSTEM SHALL turn off every muting-eligible channel — Email dispatch, Weekly roundups,
   System push, Membership, Content & review, Community, Journal club.
3. WHEN the sweep completes
   THE SYSTEM SHALL leave **Security alerts** checked and non-interactive.
4. WHEN the member cancels the confirmation
   THE SYSTEM SHALL leave every switch untouched.

### US-5: Cancelling membership states the consequence

**As a** member
**I want** the cancellation step to tell me when my access ends
**So that** I can decide with the facts in front of me.

#### Acceptance Criteria (EARS)

1. WHEN the member activates **Cancel Membership**
   THE SYSTEM SHALL open the confirmation modal with the access-end date filled into the body.
2. WHEN the member confirms and the request succeeds
   THE SYSTEM SHALL flip the screen to its cancelled/restart state and surface a pinned status,
   without a full page reload.
3. WHEN the request fails
   THE SYSTEM SHALL surface a pinned error and leave the member on the cancelled=false state.
4. WHEN the confirmation is dismissed
   THE SYSTEM SHALL make no request.

### US-6: Every payment says what it covered

**As a** member reviewing my billing history
**I want** each receipt to show the service period it bought
**So that** I can match a charge to the access it funded.

#### Acceptance Criteria (EARS)

1. WHEN a receipt is expanded and the payment records a paid date and a positive access duration
   THE SYSTEM SHALL show a **Service period** line as `start → end`, both resolved in UTC.
2. WHEN the payment records no positive duration
   THE SYSTEM SHALL show the empty placeholder rather than a misleading window.
3. WHEN the ledger renders in either locale
   THE SYSTEM SHALL label the line in that locale.

### US-7: Keyboard and assistive-tech parity

**As a** keyboard or screen-reader member
**I want** the modal to behave like a real dialog
**So that** I am never trapped and never surprised.

#### Acceptance Criteria (EARS)

1. WHEN the modal is open
   THE SYSTEM SHALL expose its title as the dialog's accessible name.
2. WHEN the modal is closed
   THE SYSTEM SHALL render nothing (no hidden focusable nodes).
3. WHEN the modal opens and closes
   THE SYSTEM SHALL not leave focus on a removed node.
4. WHEN the member's environment requests reduced motion
   THE SYSTEM SHALL present the modal without a scale/slide transition.

### US-8: Bangla parity

**As a** Bangla-reading member
**I want** the new controls in my language
**So that** the experience is not second-class.

#### Acceptance Criteria (EARS)

1. WHEN any new string is added to an English catalog
   THE SYSTEM SHALL add the same key to the Bangla catalog in the same change.
2. WHEN the i18n parity test runs
   THE SYSTEM SHALL pass with identical key sets per locale.

## 5. Non-Functional Requirements

- **NFR-1 Performance & footprint** — No new runtime dependency, no new API route, no new token
  family. Client islands must not grow a data-fetch they did not already have.
- **NFR-2 Accessibility** — Dialog: `role="dialog"`, `aria-modal="true"`, accessible name, focus on
  open, Escape to cancel, no focus left on a removed node. Toggles keep `role="switch"` +
  `aria-checked`. Alerts use `role="alert"`. Contrast meets the existing immersive palette.
- **NFR-3 Localization** — Every new key lands in `en` and `bn` together; the Bangla files are typed
  `Record<XxxKey, string>`, so a missing key must remain a build error.
- **NFR-4 Security** — Identity stays server-derived: no route trusts a caller-supplied id. Reads and
  writes go through existing routes only.
- **NFR-5 Motion & stability** — Respect `prefers-reduced-motion`; no layout shift from feedback.
- **NFR-6 Data** — **No migration.** No table, column, or flag is added.
- **NFR-7 Visual system** — At most one `h1` per screen and at most one filled primary action; the
  dark immersive canvas and the `okhor-shell` frame are preserved.

## 6. Out of Scope

- A consumer-wide toast provider (Scholar OS's toast stays Scholar-scoped).
- A stored payment-method list / card vault (provider is chosen at checkout).
- Gift or promo code redemption.
- A separate `/account/billing` route (the ledger stays on the Membership tab).
- Renaming any existing string (`historyTitle`, `paymentTitle`, cancel/resume copy).
- SMS number entry, unsubscribe-reason capture, email-address change.

## 7. Open Questions

1. **Companion audit?** The earlier account pass paired a `docs/analyses/` audit with its plan. Add
   one for this pass, or keep the plan self-contained?
2. **Commit boundary** — one commit per task (plan default), or a single spec commit?
3. **Toast** — should the pinned banner be enough, or does the member expect transient confirmation
   on the preferences save? (Assumed: banner is enough; toast deferred.)
