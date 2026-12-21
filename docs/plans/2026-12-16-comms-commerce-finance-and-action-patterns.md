# Plan: Communication, Commerce, Finance & action patterns

**Source:** The Mobbin references saved to the collection **okkhor · Netflix comms, commerce, finance
& action leverage** (<https://mobbin.com/collections/ee00071d-3e8c-41af-bd15-9df6d29f0fb8>, 15
screens), gathered with `mcp_mobbin_search_screens` (`task_intent`: *"Netflix notification
preferences, billing details, and confirm-dialog patterns"*; `output_destination`: `"doc"`). This plan
follows [the Account Overview & status banners plan](./2026-12-16-account-overview-and-banners.md),
which ships the `AccountBanner` primitive this plan adopts — that plan lands first.
**Created:** 2026-12-16
**Status:** draft

## Summary

Netflix's account surface has four idioms Okkhor has not yet lifted: a **confirmation modal** before
a destructive action ("Are you sure you want to unsubscribe from all?"), a **grouped
notification-preferences list** (Email / Push / Your Account) with an **Unsubscribe From All**
escape hatch, a **Billing Details** ledger, and a **pinned success banner** that confirms every save.
This plan adapts them across the four areas the request named — **Communication**, **Commerce**,
**Finance**, and the **Action patterns** that bind them.

**What is already at parity (no work — stated so scope does not drift).** The `/account/membership`
screen ([`account-membership-screen.tsx`][accmem]) already composes Netflix's *Membership* and
*Billing Details* screens: a **Plan details** card with entitlements, a **Payment info** card
(next charge + method + a "Manage payment method" link), a **payment-history ledger** with
per-row status, and an expandable **receipt** (transaction, reference, paid-on, term, refund lines)
with keyset "Load more". `/account/plan` already carries the three-term comparison grid and the
payment-method `role="dialog"`. So the Commerce and Finance tasks below are **refinements** of
shipped surfaces, not net-new screens.

**The four tasks, by leverage.**

- **Action patterns (Tasks 1–2)** — the connective tissue. Task 1 adds the **`ConfirmDialog`**
  primitive (Netflix's modal confirm builder); Task 2 adopts the `AccountBanner` primitive from the
  account plan on the two consumer surfaces that still paint inline `role="alert"` text — the inbox
  and the community composer.
- **Commerce (Task 3)** — the Membership screen's inline cancellation panel becomes the
  `ConfirmDialog`, so "Cancel Membership" confirms the way Netflix's destructive actions do.
- **Communication (Task 4)** — the flat notification list in `SettingsWorkbench` is grouped into
  **Email / Push / Your Account** `<fieldset>`s and gains an **Unsubscribe from all** action behind a
  `ConfirmDialog`.
- **Finance (Task 5)** — each ledger receipt gains Netflix's **Service period** column, resolved from
  the payment's own `confirmedAt` + `accessDays`.

**Guardrail.** No migration, no new table, no new column, no new API route, and no new runtime
dependency. Every write goes through an existing route (`POST/DELETE /api/membership/cancel`,
`PATCH /api/settings`); every read is an existing service call. Identity stays server-derived: no
route trusts a caller-supplied id. Copy is added to **both** `en` and `bn` in the same change — the
`Record<XxxKey, string>` contract makes a missing Bangla key a build error (`ADR-002`).

**The one frozen contract.** [`tests/integration/settings-pages.test.tsx`][settest] freezes the
notification-settings role+name+payload surface (Security locked on; the six category switches
present and enabled; the save body carries `notifySecurity…notifySessions`). Task 4 is therefore
**additive only** — it wraps the existing `ToggleRow`s in labelled groups and adds an escape-hatch
action; it renames nothing and changes no key in the save payload.

**Ordering.** Task 1 (the primitive) is the only shared edit; Tasks 3 and 4 both depend on it and
touch disjoint files, so they can run as a two-branch wave. Task 2 depends on the account plan
having landed (`AccountBanner`). Task 5 is independent of Tasks 1–4 except for the `account` i18n
area it shares with Task 3.

[accmem]: ../../src/modules/experience/ui/consumer/account/account-membership-screen.tsx
[settest]: ../../tests/integration/settings-pages.test.tsx

## Mobbin collection

Saved references that drive this plan (collection
`ee00071d-3e8c-41af-bd15-9df6d29f0fb8`):

| Reference | Mobbin id | What it drives |
| --- | --- | --- |
| Notification settings (email · sms · push) | `498045df-6fb4-426d-8424-46376f975445` | Task 4 — grouped preference list |
| "Are you sure you want to unsubscribe from all?" | `fc2b1bc0-a159-44cb-b05a-788e379d20fa` | Tasks 1 & 4 — the confirm modal |
| Billing Details (ledger) | `c7b8ffe0-b2a9-48df-9a73-6f6b0acb468e` | Task 5 — Service period column |
| Manage payment method | `c12c66cd-8fa0-43f6-b123-2c354517ef2f` | Commerce parity (already shipped) |
| Membership | `4141826f-9bd9-4a1c-a21f-dc2f1362cb16` | Task 3 — cancel flow |
| Membership (green success banner) | `6d1f691e-dbda-4c55-800d-062562ed0d93` | Task 2 — pinned banner idiom |
| Membership (Restart) | `68e1622b-edcc-4f0a-b730-f65cc33a6115` | Task 3 — cancel/resume copy |
| Account (subtitle banner) | `360fc267-426a-4ee8-9fb6-c13399a229a0` | Task 2 |
| Game "Are you sure you want to exit?" | `284520c9-91e9-4d07-b5cf-7df4d74a964c` | Task 1 — danger confirm |

## Files (whole-plan)

- Create:
  - `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/primitives/index.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/ui/consumer/notification-center-screen.tsx`
  - `src/modules/experience/ui/consumer/community/community-composer-screen.tsx`
  - `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
  - `src/modules/experience/ui/consumer/account/account-labels.ts`
  - `src/modules/experience/localize.ts`
  - `src/modules/settings/ui/settings-workbench.tsx`
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/i18n/messages/en/settings.ts`
  - `src/modules/experience/i18n/messages/bn/settings.ts`
  - `app/(site)/[locale]/account/preferences/page.tsx`
- Test:
  - `tests/unit/experience/confirm-dialog.test.tsx` (create)
  - `tests/unit/experience/consumer-banner-adoption.test.tsx` (create)
  - `tests/unit/experience/account-membership-cancel-dialog.test.tsx` (create)
  - `tests/integration/notification-settings-groups.test.tsx` (create)
  - `tests/unit/experience/account-membership-service-period.test.ts` (create)

---

## Task 1: The `ConfirmDialog` primitive (Action patterns)

Owner: frontend-implementer
Estimated: ~6 min
Depends on: none

### Files

- Create:
  - `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/primitives/index.ts`
  - `src/modules/experience/ui/consumer/index.ts`
- Test: `tests/unit/experience/confirm-dialog.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/confirm-dialog.test.tsx`

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfirmDialog } from "@/src/modules/experience/ui/consumer/primitives/confirm-dialog";

describe("confirm dialog", () => {
  it("renders nothing while closed", () => {
    const { container } = render(
      <ConfirmDialog
        cancelLabel="Keep it"
        confirmLabel="Do it"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        open={false}
        title="Are you sure?"
      />,
    );

    expect(container.firstElementChild).toBeNull();
  });

  it("confirms and cancels through the named buttons", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        body="You can change this later."
        cancelLabel="Keep it"
        confirmLabel="Do it"
        onCancel={onCancel}
        onConfirm={onConfirm}
        open
        title="Are you sure?"
      />,
    );

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("You can change this later.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Do it" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape and paints a danger confirm in the error tone", () => {
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        cancelLabel="Keep it"
        confirmLabel="Cancel membership"
        onCancel={onCancel}
        onConfirm={vi.fn()}
        open
        title="Cancel membership?"
        tone="danger"
      />,
    );

    expect(screen.getByRole("button", { name: "Cancel membership" }).className).toContain("bg-error");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/confirm-dialog.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../primitives/confirm-dialog"
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx` (create)

```tsx
"use client";

import { useEffect, useRef, type ReactNode } from "react";

export type ConfirmDialogTone = "danger" | "default";

export type ConfirmDialogProps = {
  /** Whether the dialog is mounted. `false` renders nothing. */
  open: boolean;
  title: string;
  /** Optional supporting line (Netflix's "You can update your settings at any time."). */
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** `danger` paints the confirm in the error tone; `default` in the primary tone. */
  tone?: ConfirmDialogTone;
  /** Disables both buttons while the caller's request is in flight. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * The confirmation modal — Netflix's "Are you sure you want to unsubscribe from all?" / "Are you
 * sure you want to exit?" builder, lifted into the primitive set so a destructive action confirms
 * the same way everywhere. It is presentational and controlled: the caller owns `open`, the copy,
 * and the outcome. The confirm button takes focus on open and Escape cancels, so the modal is
 * dismissible without a pointer.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = "default",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    confirmRef.current?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancel();
      }
    }

    document.addEventListener("keydown", onKey);

    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/60 p-4"
      onClick={onCancel}
    >
      <div
        aria-label={title}
        aria-modal="true"
        className="w-full max-w-sm rounded-2xl border border-outline-variant/30 bg-surface-container p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <h2 className="font-headline text-base font-bold text-on-surface">{title}</h2>
        {body ? <div className="mt-2 text-sm text-on-surface-variant">{body}</div> : null}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            className="rounded-xl border border-outline-variant/30 px-4 py-2 text-xs font-bold text-on-surface-variant transition-colors hover:text-on-surface disabled:opacity-60"
            disabled={busy}
            onClick={onCancel}
            type="button"
          >
            {cancelLabel}
          </button>
          <button
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
              tone === "danger"
                ? "bg-error text-on-error hover:bg-error/90"
                : "bg-primary text-on-primary hover:bg-primary/90"
            }`}
            disabled={busy}
            onClick={onConfirm}
            ref={confirmRef}
            type="button"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
```

File: `src/modules/experience/ui/consumer/primitives/index.ts` (modify)

Append:

```ts
export { ConfirmDialog } from "./confirm-dialog";
export type { ConfirmDialogProps, ConfirmDialogTone } from "./confirm-dialog";
```

File: `src/modules/experience/ui/consumer/index.ts` (modify)

Add beside the other primitive re-exports:

```ts
export { ConfirmDialog } from "./primitives/confirm-dialog";
export type { ConfirmDialogProps, ConfirmDialogTone } from "./primitives/confirm-dialog";
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/confirm-dialog.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/confirm-dialog.test.tsx (3 tests)
Test Files  1 passed (1)
```

### Step 5 — Commit

Message:

```
feat(experience): add the ConfirmDialog primitive
```

Files staged: `src/modules/experience/ui/consumer/primitives/confirm-dialog.tsx`,
`src/modules/experience/ui/consumer/primitives/index.ts`,
`src/modules/experience/ui/consumer/index.ts`, `tests/unit/experience/confirm-dialog.test.tsx`

---

## Task 2: Pinned `AccountBanner` on the inbox and the community composer (Action patterns)

Owner: frontend-implementer
Estimated: ~6 min
Depends on: the account plan (`AccountBanner` primitive); Task 1 (shares the primitives barrel)

### Files

- Modify:
  - `src/modules/experience/ui/consumer/notification-center-screen.tsx`
  - `src/modules/experience/ui/consumer/community/community-composer-screen.tsx`
- Test: `tests/unit/experience/consumer-banner-adoption.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/consumer-banner-adoption.test.tsx`

```tsx
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CommunityComposerScreen } from "@/src/modules/experience/ui/consumer/community/community-composer-screen";
import { NotificationCenterScreen } from "@/src/modules/experience/ui/consumer/notification-center-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const composerLabels = {
  title: "Title",
  titlePlaceholder: "Give it a title",
  category: "Category",
  categoryAria: "Category name",
  suggestedAria: "Suggested categories",
  categoryPlaceholder: "Name a category",
  body: "Body",
  bodyPlaceholder: "Say more",
  cancel: "Cancel",
  posting: "Posting…",
  post: "Post thread",
  error: "Could not post your thread.",
};

const inboxLabels = {
  title: "Notifications",
  status: "1 unread",
  markAllRead: "Mark all read",
  marking: "Marking…",
  error: "Something went wrong.",
  unreadDot: "Unread",
  groupToday: "Today",
  groupEarlierThisWeek: "Earlier this week",
  groupArchiveUpdates: "Archive updates",
  emptyTitle: "Nothing yet",
  emptyLead: "You're all caught up.",
  filterAll: "All",
  filterUnread: "Unread",
  filterEmpty: "Nothing matches this filter.",
  loadMore: "Load more",
  loadingMore: "Loading…",
  dismiss: "Dismiss",
  categoryLabels: {
    security: "Security",
    membership: "Membership",
    content: "Content",
    community: "Community",
    sessions: "Sessions",
    announcement: "Announcements",
  },
};

describe("consumer banner adoption", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("paints the shared alert banner when a thread fails to post", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));

    render(
      <CommunityComposerScreen
        backLabel="Back"
        heroEyebrow="Community"
        heroLead="Share something with the archive."
        heroTitle="Start a thread"
        labels={composerLabels}
        suggestedCategories={[]}
      />,
    );

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Hello" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "World" } });
    fireEvent.click(screen.getByRole("button", { name: "Post thread" }));

    const alert = await screen.findByRole("alert");
    expect(alert.className).toContain("border-error/30");
    // The shared banner carries a status icon; the old inline block did not.
    expect(within(alert).getByText("error")).toBeTruthy();
  });

  it("paints the shared alert banner when the inbox write fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));

    render(
      <NotificationCenterScreen
        cursor={null}
        items={[
          {
            accent: "primary",
            body: "A new reply landed.",
            category: "community",
            group: "today",
            href: "/community",
            icon: "forum",
            id: "n1",
            read: false,
            timestamp: "now",
            title: "New reply",
          },
        ]}
        labels={inboxLabels}
        locale="en"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Something went wrong.");
    expect(within(alert).getByText("error")).toBeTruthy();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/consumer-banner-adoption.test.tsx`

Expected output:

```
TestingLibraryElementError: Unable to find an element with the text: error
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/notification-center-screen.tsx` (modify)

Widen the primitives import to carry the banner:

```tsx
import { AccountBanner, HeroFrame } from "./primitives";
```

Replace the inline error block (currently L310–314):

```tsx
      {errorMessage ? <AccountBanner tone="error">{errorMessage}</AccountBanner> : null}
```

File: `src/modules/experience/ui/consumer/community/community-composer-screen.tsx` (modify)

```tsx
import { AccountBanner, HeroFrame } from "../primitives";
```

Replace the inline error block (currently L114–118):

```tsx
        {errorMessage ? <AccountBanner tone="error">{errorMessage}</AccountBanner> : null}
```

> The banner renders a `<div>`/`<span>` pair, so neither screen gains an anchor: the inbox keeps
> zero `a[class*="bg-primary"]` and the composer keeps its one submit `<button>`. The composer's
> submit stays a `<button>` (a form cannot submit through a `Link`), so `PrimaryAction` is not used
> here.

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/consumer-banner-adoption.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/consumer-banner-adoption.test.tsx (2 tests)
Test Files  1 passed (1)
```

### Step 5 — Commit

Message:

```
feat(experience): adopt the pinned AccountBanner on the inbox and composer
```

Files staged: `src/modules/experience/ui/consumer/notification-center-screen.tsx`,
`src/modules/experience/ui/consumer/community/community-composer-screen.tsx`,
`tests/unit/experience/consumer-banner-adoption.test.tsx`

---

## Task 3: Membership cancellation confirms through the dialog (Commerce)

Owner: frontend-implementer
Estimated: ~5 min
Depends on: Task 1

### Files

- Modify:
  - `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- Test: `tests/unit/experience/account-membership-cancel-dialog.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-membership-cancel-dialog.test.tsx`

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountMembershipLabels } from "@/src/modules/experience/localize";
import { AccountMembershipScreen } from "@/src/modules/experience/ui/consumer/account/account-membership-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

function renderScreen() {
  const labels = buildAccountMembershipLabels("en");

  render(
    <AccountMembershipScreen
      historyCursor={null}
      labels={labels}
      lead="Your plan, payment method, and billing history."
      locale="en"
      title="Membership"
      view={{
        cancelAtPeriodEnd: false,
        entitlementRows: [],
        expiresOn: "2026-06-02",
        hasPlan: true,
        history: [],
        methodName: "bKash",
        nextPayment: "৳939 on 2026-06-02",
        planName: "Standard · Quarterly",
      }}
    />,
  );

  return labels;
}

describe("membership cancel confirmation", () => {
  it("answers Cancel Membership with a modal, not an inline panel", () => {
    const labels = renderScreen();

    // No dialog until the member asks to cancel.
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: labels.cancel }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: labels.cancelKeep }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/account-membership-cancel-dialog.test.tsx`

Expected output:

```
AssertionError: expected null not to be null
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx` (modify)

Add the dialog to the primitives import:

```tsx
import { ConfirmDialog, HeroFrame, ImmersiveSurface, PrimaryAction, SecondaryAction } from "../primitives";
```

Replace the inline confirmation branch (the `confirmingCancel ? (…) : (…)` block, currently
L191–213) with the trigger alone:

```tsx
        ) : view.expiresOn ? (
          <button
            type="button"
            onClick={() => setConfirmingCancel(true)}
            className="mt-4 rounded-xl border border-error/40 px-4 py-2 text-xs font-bold text-error hover:bg-error/10 transition-colors"
          >
            {labels.cancel}
          </button>
        ) : null}
```

Then render the dialog once, just before the container's closing `</div>` (after the history
`</section>`, still inside the `max-w-[1188px]` column):

```tsx
      <ConfirmDialog
        busy={busy !== null}
        body={labels.cancelHint.replace("{date}", view.expiresOn ?? "")}
        cancelLabel={labels.cancelKeep}
        confirmLabel={labels.cancelConfirm}
        onCancel={() => setConfirmingCancel(false)}
        onConfirm={() => void setCancellation(true)}
        open={confirmingCancel}
        title={labels.cancel}
        tone="danger"
      />
```

> The dialog reuses the Membership tab's own strings — `labels.cancel` is the title, `labels.cancelHint`
> (with `{date}` filled) is the body, `labels.cancelConfirm` / `labels.cancelKeep` are the buttons — so
> no copy is added and the resumption note still reads the same. `setCancellation(true)` already clears
> `confirmingCancel` on success and sets the new `AccountBanner` status on failure.

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/account-membership-cancel-dialog.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/account-membership-cancel-dialog.test.tsx (1 test)
Test Files  1 passed (1)
```

Also confirm the frozen immersive contract still holds:

Command: `npm test -- tests/unit/experience/account-membership-immersive.test.tsx`

Expected output: `Test Files  1 passed (1)`

### Step 5 — Commit

Message:

```
refactor(experience): confirm membership cancellation in a dialog
```

Files staged: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`,
`tests/unit/experience/account-membership-cancel-dialog.test.tsx`

---

## Task 4: Grouped notification preferences + "Unsubscribe from all" (Communication)

Owner: frontend-implementer
Estimated: ~10 min
Depends on: Task 1 (the `ConfirmDialog`)

### Files

- Modify:
  - `src/modules/settings/ui/settings-workbench.tsx`
  - `src/modules/experience/i18n/messages/en/settings.ts`
  - `src/modules/experience/i18n/messages/bn/settings.ts`
  - `app/(site)/[locale]/account/preferences/page.tsx`
- Test: `tests/integration/notification-settings-groups.test.tsx`

### Step 1 — Write the failing test

File: `tests/integration/notification-settings-groups.test.tsx`

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { createDefaultPreferences } from "@/src/modules/settings/domain/settings-config";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

function renderWorkbench() {
  return render(
    <SettingsWorkbench
      initialDisplayName="Ahsan Habib"
      initialEmail="member@example.com"
      initialPreferences={createDefaultPreferences("u-1", "2026-01-01T00:00:00.000Z")}
    />,
  );
}

describe("notification preference groups", () => {
  it("groups the toggles under Email, Push notifications and Your Account", () => {
    renderWorkbench();

    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("Push notifications")).toBeInTheDocument();
    expect(screen.getByText("Your Account")).toBeInTheDocument();

    // The frozen per-category contract is untouched by the grouping.
    expect(screen.getByRole("switch", { name: "Security alerts" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Membership" })).toBeEnabled();
  });

  it("turns every muting-eligible channel off from one Unsubscribe-from-all confirm", () => {
    renderWorkbench();

    fireEvent.click(screen.getByRole("button", { name: "Unsubscribe from all" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("You can update your settings at any time.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Turn everything off" }));

    for (const name of [
      "Email dispatch",
      "Weekly roundups",
      "System push",
      "Membership",
      "Content & review",
      "Community",
      "Journal club",
    ]) {
      expect(screen.getByRole("switch", { name })).toHaveAttribute("aria-checked", "false");
    }

    // Security is transactional (D9) and survives the sweep, still locked on.
    const security = screen.getByRole("switch", { name: "Security alerts" });
    expect(security).toHaveAttribute("aria-checked", "true");
    expect(security).toBeDisabled();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/integration/notification-settings-groups.test.tsx`

Expected output:

```
TestingLibraryElementError: Unable to find an element with the text: Push notifications
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/i18n/messages/en/settings.ts` (modify)

Insert after `"settings.workbench.notificationsTitle"`:

```ts
  "settings.workbench.notificationsEmailTitle": "Email",
  "settings.workbench.notificationsPushTitle": "Push notifications",
  "settings.workbench.notificationsAccountTitle": "Your Account",
  "settings.workbench.unsubscribeAll": "Unsubscribe from all",
  "settings.workbench.unsubscribeAllTitle": "Unsubscribe from all?",
  "settings.workbench.unsubscribeAllBody": "You can update your settings at any time.",
  "settings.workbench.unsubscribeAllConfirm": "Turn everything off",
  "settings.workbench.unsubscribeAllCancel": "Keep my settings",
```

File: `src/modules/experience/i18n/messages/bn/settings.ts` (modify)

Mirror the same keys in the same position:

```ts
  "settings.workbench.notificationsEmailTitle": "ইমেইল",
  "settings.workbench.notificationsPushTitle": "পুশ নোটিফিকেশন",
  "settings.workbench.notificationsAccountTitle": "আপনার অ্যাকাউন্ট",
  "settings.workbench.unsubscribeAll": "সব থেকে আনসাবস্ক্রাইব করুন",
  "settings.workbench.unsubscribeAllTitle": "সব থেকে আনসাবস্ক্রাইব করবেন?",
  "settings.workbench.unsubscribeAllBody": "আপনি যেকোনো সময় আপনার সেটিংস বদলাতে পারবেন।",
  "settings.workbench.unsubscribeAllConfirm": "সব বন্ধ করুন",
  "settings.workbench.unsubscribeAllCancel": "আমার সেটিংস রাখুন",
```

File: `src/modules/settings/ui/settings-workbench.tsx` (modify)

Add the eight keys to `SettingsWorkbenchLabels` and to `DEFAULT_LABELS`:

```ts
  notificationsTitle: string;
  notificationsEmailTitle: string;
  notificationsPushTitle: string;
  notificationsAccountTitle: string;
  unsubscribeAll: string;
  unsubscribeAllTitle: string;
  unsubscribeAllBody: string;
  unsubscribeAllConfirm: string;
  unsubscribeAllCancel: string;
```

```ts
  notificationsEmailTitle: "Email",
  notificationsPushTitle: "Push notifications",
  notificationsAccountTitle: "Your Account",
  unsubscribeAll: "Unsubscribe from all",
  unsubscribeAllTitle: "Unsubscribe from all?",
  unsubscribeAllBody: "You can update your settings at any time.",
  unsubscribeAllConfirm: "Turn everything off",
  unsubscribeAllCancel: "Keep my settings",
```

Add the import and the confirmation state:

```tsx
import { ConfirmDialog } from "@/src/modules/experience/ui/consumer/primitives";
```

```tsx
  const [confirmingUnsubscribe, setConfirmingUnsubscribe] = useState(false);
```

Add the sweep, beside `handleDiscard`:

```tsx
  /** The escape hatch: quiet every muting-eligible channel at once, leaving security on (D9). */
  function unsubscribeAll() {
    setEmailDispatch(false);
    setSystemPush(false);
    setWeeklyRoundups(false);
    setNotifyMembership(false);
    setNotifyContent(false);
    setNotifyCommunity(false);
    setNotifySessions(false);
    setConfirmingUnsubscribe(false);
  }
```

Replace the notifications `<section>` body — wrap the existing `ToggleRow`s in three `<fieldset>`s
and add the escape-hatch button. No `ToggleRow` is renamed and no `checked`/`onChange` wiring changes:

```tsx
        <section className="settings-section">
          <h3 className="settings-section__title">{labels.notificationsTitle}</h3>
          <div className="settings-card">
            <fieldset className="settings-toggle-group">
              <legend className="settings-toggle-group__title">{labels.notificationsEmailTitle}</legend>
              <ToggleRow
                checked={emailDispatch}
                description={labels.emailDispatchDescription}
                label={labels.emailDispatchLabel}
                onChange={setEmailDispatch}
              />
              <ToggleRow
                checked={weeklyRoundups}
                description={labels.weeklyRoundupsDescription}
                label={labels.weeklyRoundupsLabel}
                onChange={setWeeklyRoundups}
              />
            </fieldset>

            <fieldset className="settings-toggle-group">
              <legend className="settings-toggle-group__title">{labels.notificationsPushTitle}</legend>
              <ToggleRow
                checked={systemPush}
                description={labels.systemPushDescription}
                label={labels.systemPushLabel}
                onChange={setSystemPush}
              />
              <ToggleRow
                checked={notifyMembership}
                description={labels.notifyMembershipDescription}
                label={labels.notifyMembershipLabel}
                onChange={setNotifyMembership}
              />
              <ToggleRow
                checked={notifyContent}
                description={labels.notifyContentDescription}
                label={labels.notifyContentLabel}
                onChange={setNotifyContent}
              />
              <ToggleRow
                checked={notifyCommunity}
                description={labels.notifyCommunityDescription}
                label={labels.notifyCommunityLabel}
                onChange={setNotifyCommunity}
              />
              <ToggleRow
                checked={notifySessions}
                description={labels.notifySessionsDescription}
                label={labels.notifySessionsLabel}
                onChange={setNotifySessions}
              />
            </fieldset>

            <fieldset className="settings-toggle-group">
              <legend className="settings-toggle-group__title">{labels.notificationsAccountTitle}</legend>
              <ToggleRow
                checked={notifySecurity}
                description={labels.notifySecurityDescription}
                disabled
                hint={labels.notifySecurityHint}
                label={labels.notifySecurityLabel}
                onChange={setNotifySecurity}
              />
            </fieldset>

            <button
              className="button button--ghost"
              onClick={() => setConfirmingUnsubscribe(true)}
              type="button"
            >
              {labels.unsubscribeAll}
            </button>
          </div>
        </section>
```

Then render the dialog beside the final status paragraph:

```tsx
      <ConfirmDialog
        body={labels.unsubscribeAllBody}
        cancelLabel={labels.unsubscribeAllCancel}
        confirmLabel={labels.unsubscribeAllConfirm}
        onCancel={() => setConfirmingUnsubscribe(false)}
        onConfirm={unsubscribeAll}
        open={confirmingUnsubscribe}
        title={labels.unsubscribeAllTitle}
        tone="danger"
      />
```

> `settings-workbench.tsx` already imports from the experience module
> (`applyViewerPreferences`), so pulling the primitive in adds no new module edge. `PATCH /api/settings`
> still receives the same twelve keys, so the frozen payload assertion in `settings-pages.test.tsx`
> is unaffected.

File: `app/(site)/[locale]/account/preferences/page.tsx` (modify)

Add the eight `t(locale, …)` entries to the `SettingsWorkbenchLabels` object the page threads:

```tsx
    notificationsEmailTitle: t(locale, "settings.workbench.notificationsEmailTitle"),
    notificationsPushTitle: t(locale, "settings.workbench.notificationsPushTitle"),
    notificationsAccountTitle: t(locale, "settings.workbench.notificationsAccountTitle"),
    unsubscribeAll: t(locale, "settings.workbench.unsubscribeAll"),
    unsubscribeAllTitle: t(locale, "settings.workbench.unsubscribeAllTitle"),
    unsubscribeAllBody: t(locale, "settings.workbench.unsubscribeAllBody"),
    unsubscribeAllConfirm: t(locale, "settings.workbench.unsubscribeAllConfirm"),
    unsubscribeAllCancel: t(locale, "settings.workbench.unsubscribeAllCancel"),
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/integration/notification-settings-groups.test.tsx`

Expected output:

```
 ✓ tests/integration/notification-settings-groups.test.tsx (2 tests)
Test Files  1 passed (1)
```

Then prove the frozen contract and the locale parity still hold:

Command: `npm test -- tests/integration/settings-pages.test.tsx tests/unit/i18n.test.ts`

Expected output: `Test Files  2 passed (2)`

### Step 5 — Commit

Message:

```
feat(experience): group notification preferences and add unsubscribe-from-all
```

Files staged: `src/modules/settings/ui/settings-workbench.tsx`,
`src/modules/experience/i18n/messages/en/settings.ts`,
`src/modules/experience/i18n/messages/bn/settings.ts`,
`app/(site)/[locale]/account/preferences/page.tsx`,
`tests/integration/notification-settings-groups.test.tsx`

---

## Task 5: Netflix's Service period on every ledger receipt (Finance)

Owner: frontend-implementer
Estimated: ~6 min
Depends on: none (shares only the `account` i18n area with Task 3)

### Files

- Modify:
  - `src/modules/experience/ui/consumer/account/account-labels.ts`
  - `src/modules/experience/localize.ts`
  - `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
- Test: `tests/unit/experience/account-membership-service-period.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-membership-service-period.test.ts`

```ts
import { describe, expect, it } from "vitest";

import { buildAccountMembershipHistoryRows } from "@/src/modules/experience/localize";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

const payment = {
  accessDays: 90,
  amountMinor: 93900,
  confirmedAt: "2026-03-04T10:05:00.000Z",
  createdAt: "2026-03-04T10:00:00.000Z",
  gatewayTrxId: "TRX-1",
  id: "p1",
  planCode: "standard_quarterly",
  provider: "bkash",
  providerReference: "REF-1",
  refundReference: null,
  refundedAt: null,
  status: "confirmed",
} as unknown as MembershipPayment;

describe("membership receipt service period", () => {
  it("resolves the covered window from the paid date and the access days", () => {
    const [row] = buildAccountMembershipHistoryRows("en", [payment]);

    expect(row.detail.servicePeriod).toBe("2026-03-04 → 2026-06-02");
  });

  it("leaves the period empty when the payment covers no window", () => {
    const [row] = buildAccountMembershipHistoryRows("en", [
      { ...payment, accessDays: 0 } as unknown as MembershipPayment,
    ]);

    expect(row.detail.servicePeriod).toBeNull();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/account-membership-service-period.test.ts`

Expected output:

```
AssertionError: expected undefined to be '2026-03-04 → 2026-06-02'
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/i18n/messages/en/account.ts` (modify)

Insert after `"account.membership.detail.term"`:

```ts
  "account.membership.detail.servicePeriod": "Service period",
```

File: `src/modules/experience/i18n/messages/bn/account.ts` (modify)

```ts
  "account.membership.detail.servicePeriod": "সেবার সময়কাল",
```

File: `src/modules/experience/ui/consumer/account/account-labels.ts` (modify)

Add the copy key to `AccountMembershipLabels` (beside `detailTerm`) and the field to
`AccountMembershipHistoryDetail`:

```ts
  detailTerm: string;
  /** The label above a receipt's covered window — Netflix's Billing Details column. */
  detailServicePeriod: string;
```

```ts
  /** e.g. `"90 days"`. */
  term: string | null;
  /** e.g. `"2026-03-04 → 2026-06-02"` — the window the payment covers, or `null` when none. */
  servicePeriod: string | null;
```

File: `src/modules/experience/localize.ts` (modify)

Add `detailServicePeriod: t(locale, "account.membership.detail.servicePeriod"),` to
`buildAccountMembershipLabels` (after `detailTerm`).

Add the date helper above `buildAccountMembershipHistoryRows`:

```ts
/** `"2026-03-04"` + 90 → `"2026-06-02"`, in UTC so the window never shifts by timezone. */
function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);

  return date.toISOString().slice(0, 10);
}
```

Extend the row's `detail` in `buildAccountMembershipHistoryRows`:

```ts
      term: payment.accessDays
        ? labels.detailDays.replace("{days}", String(payment.accessDays))
        : null,
      servicePeriod:
        payment.confirmedAt && payment.accessDays
          ? `${payment.confirmedAt.slice(0, 10)} → ${addDays(payment.confirmedAt.slice(0, 10), payment.accessDays)}`
          : null,
```

File: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx` (modify)

Render the new line in the expanded receipt, after the term line:

```tsx
                      <ReceiptLine
                        label={labels.detailTerm}
                        value={row.detail.term ?? labels.detailEmpty}
                      />
                      <ReceiptLine
                        label={labels.detailServicePeriod}
                        value={row.detail.servicePeriod ?? labels.detailEmpty}
                      />
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/account-membership-service-period.test.ts`

Expected output:

```
 ✓ tests/unit/experience/account-membership-service-period.test.ts (2 tests)
Test Files  1 passed (1)
```

Then confirm the account area still typechecks against the widened row shape:

Command: `npm test -- tests/integration/membership-payments-route.test.ts tests/unit/account-membership.test.ts`

Expected output: `Test Files  2 passed (2)`

### Step 5 — Commit

Message:

```
feat(experience): show each payment's service period in the ledger receipt
```

Files staged: `src/modules/experience/ui/consumer/account/account-labels.ts`,
`src/modules/experience/localize.ts`,
`src/modules/experience/ui/consumer/account/account-membership-screen.tsx`,
`src/modules/experience/i18n/messages/en/account.ts`,
`src/modules/experience/i18n/messages/bn/account.ts`,
`tests/unit/experience/account-membership-service-period.test.ts`

---

## Green gate

After all five tasks, the whole-tree gate must pass — a change that leaves the tree red is not
finished:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

No migration is authored. No new runtime dependency, no new API route, no new API contract, and no
new token family are added. `POST`/`DELETE /api/membership/cancel` and `PATCH /api/settings` are the
only writes; the membership service and `buildAccountMembershipHistoryRows` are the only reads. The
changed shared surfaces are the primitives barrel (one added component), the consumer barrel (added
re-exports), and the `account` / `settings` i18n areas (additive keys in both locales in the same
change).

## Acceptance

- Cancelling a membership opens a `role="dialog" aria-modal="true"` confirmation whose confirm is
  painted in the error tone; Escape and the cancel button both dismiss it; confirming calls
  `POST /api/membership/cancel` and the resulting success/failure renders through `AccountBanner`.
- A failed thread post on the community composer and a failed inbox write each render the shared
  `AccountBanner` (an icon plus a `border-error/30` alert block), not inline coloured text.
- `/en/account/preferences` shows the notification toggles grouped under **Email**,
  **Push notifications**, and **Your Account**; **Security alerts** stays checked and non-interactive
  in both locales; the same twelve-key `PATCH /api/settings` body is sent.
- **Unsubscribe from all** opens a confirmation; confirming turns off Email dispatch, Weekly
  roundups, System push, Membership, Content & review, Community, and Journal club while leaving
  Security alerts on.
- Each payment-history receipt shows a **Service period** (`"2026-03-04 → 2026-06-02"`) resolved from
  the payment's own dates, in both locales.
- Every affected screen renders exactly one `h1` and at most one `a.bg-primary` on the black
  `okhor-shell` canvas.
- The four gate commands pass.

## Non-goals (restated so scope does not drift)

- **No migration** and no schema change of any kind. Nothing here adds a table, a column, or a flag.
- **No new comms surface.** The inbox, `/inbox`, and the notification routes are untouched beyond
  swapping the inline error block for `AccountBanner`.
- **No toast system promotion.** `ScholarOsToastContainer` stays Scholar-OS-scoped; this plan does
  not introduce a consumer-wide toast provider — the pinned `AccountBanner` covers success/failure on
  the surfaces in scope.
- **No stored payment-method list.** Netflix's saved-card rows with Update/overflow and "Add payment
  method" need a card vault Okkhor deliberately does not keep; the provider is still chosen at
  checkout on `/account/plan`. This is a kept divergence (`subscription-payment-flow.md`).
- **No gift/promo redemption.** Netflix's "Redeem gift or promo code" stays out of scope, as the
  Membership screen's own comment records.
- **No separate `/account/billing` route.** Netflix splits *Billing Details* onto its own page; Okkhor
  keeps the ledger inside the Membership tab (the account plan adds the Overview front door).
- **No relabel of existing copy.** `historyTitle`, `paymentTitle`, and the cancel/resume strings keep
  their current wording; this plan reuses them and only adds new keys.
- **No email-address change flow, SMS number, or unsubscribe-by-reason survey** — the Netflix
  "Add Mobile Number" and reason-capture screens are out of scope.
