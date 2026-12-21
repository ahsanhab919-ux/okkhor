# Plan: Account Overview & status banners

**Source:** The Mobbin-driven audit
[../analyses/netflix-account-ux-audit.md](../analyses/netflix-account-ux-audit.md) (2026-12-16),
which ranks the four highest-leverage gaps between Okkhor's Account & Identity Hub and Netflix's
account surface: **A1** (no account *landing*), **A3** (no pinned success banner), **A4** (the
cancellation notice is trapped inside the Membership tab). This plan implements exactly those three
P1 adaptations and nothing else.
**Created:** 2026-12-16
**Status:** draft

## Summary

The Hub today is seven sibling tabs with no front door: `/account` merely **redirects** to
`/account/profile` (see `app/(site)/[locale]/account/page.tsx`), so a member who lands on
`/account` can never see "what do I have and what can I do" in one glance. The audit's A1 gap is the
fix: a real **Overview** tab — Netflix's account landing — carrying a **Membership Details** card and
a **Quick Links** list, wired into the shared `AccountNav` / `AccountMenu` so it appears everywhere.

Two smaller gaps ride along because they share one new primitive:

- **A3** — Netflix pins a green confirmation banner ("Profile Lock saved.") at the top of the page.
  Okkhor only paints inline `<p role="status">` text. This plan adds a shared, presentational
  `AccountBanner` and adopts it on the Membership screen (the P1 site named in the audit). The
  profile-editor adoption is deferred (see non-goals).
- **A4** — a pending cancellation is only visible inside the Membership tab
  ([`account-membership-screen.tsx`][accmem] L176–189). This plan surfaces it **hub-wide** from
  `app/(site)/[locale]/account/layout.tsx` when `MembershipState.cancelAtPeriodEnd` is
  set, so the member is reminded on every account page. The island hides itself on the Membership
  route, where the richer inline control already lives — no duplicate control, no duplicate message.

**Guardrail.** No migration, no new table, no new column, no new API route, and no new runtime
dependency. Every read is an existing service call (`getMembershipState`, `getLatestConfirmedPayment`)
and every write is the existing `DELETE /api/membership/cancel` route. Identity stays server-derived:
the Overview route resolves its own actor via `getSettingsViewer()` and redirects an anonymous
visitor to sign-in; the banner reads the member's own state in the layout. Copy is added to **both**
`en` and `bn` in the same change — the `Record<AccountKey, string>` contract makes a missing Bangla
key a build error (`bangla-localization-slice.md`, `ADR-002`).

**The one section-contract change.** `AccountSectionKey` / `ACCOUNT_SECTIONS` gain an `"overview"`
member, and both `buildAccountNavLabels` / `buildAccountMenuLabels` enumerate every key explicitly, so
the tab appears in the private nav, the shell dropdown, and the account menu at once. The existing
[`tests/unit/account-sections.test.ts`][acctest] asserts the exact href list and a closed label-key
loop, so it is updated in the same task — the tree stays green.

**Ordering.** Task 1 (the copy + section contract) is the only shared edit; Task 2 and Task 3 both
depend on Task 1's `AccountSectionKey`/labels, and Task 3 → Task 4 (the hub banner reuses
`AccountBanner`). Tasks 2 and 3 touch disjoint files and can run as a two-branch wave once Task 1
lands.

[accmem]: ../../src/modules/experience/ui/consumer/account/account-membership-screen.tsx
[acctest]: ../../tests/unit/account-sections.test.ts

## Files (whole-plan)

- Create:
  - `src/modules/experience/ui/consumer/primitives/account-banner.tsx`
  - `src/modules/experience/ui/consumer/account/account-overview-screen.tsx`
  - `src/modules/experience/ui/consumer/account/account-cancel-banner.tsx`
  - `app/(site)/[locale]/account/overview/page.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/account/account-sections.ts`
  - `src/modules/experience/ui/consumer/account/account-labels.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/ui/consumer/primitives/index.ts`
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/localize.ts`
  - `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
  - `app/(site)/[locale]/account/page.tsx`
  - `app/(site)/[locale]/account/layout.tsx`
- Test:
  - `tests/unit/account-sections.test.ts` (modify)
  - `tests/unit/experience/account-overview-immersive.test.tsx` (create)
  - `tests/unit/experience/account-banner.test.tsx` (create)
  - `tests/unit/experience/account-cancel-banner.test.tsx` (create)

---

## Task 1: Overview section key + copy contract (en/bn)

Owner: backend-implementer
Estimated: ~5 min
Depends on: none

### Files

- Modify:
  - `src/modules/experience/ui/consumer/account/account-sections.ts`
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/localize.ts`
- Test: `tests/unit/account-sections.test.ts`

### Step 1 — Write the failing test

File: `tests/unit/account-sections.test.ts` (modify — the current file asserts seven hrefs and a
closed eight-key loop)

```ts
import { ACCOUNT_SECTIONS } from "@/src/modules/experience/ui/consumer/account/account-sections";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

describe("account hub sections", () => {
  it("lists the eight Hub routes in order", () => {
    expect(ACCOUNT_SECTIONS.map((section) => section.href)).toEqual([
      "/account/overview",
      "/account/profile",
      "/account/plan",
      "/account/membership",
      "/account/devices",
      "/account/security",
      "/account/notifications",
      "/account/preferences",
    ]);
  });

  it("resolves every nav label in both locales", () => {
    const en = buildAccountNavLabels("en");
    const bn = buildAccountNavLabels("bn");

    for (const key of [
      "ariaLabel",
      "overview",
      "profile",
      "plan",
      "membership",
      "devices",
      "security",
      "notifications",
      "preferences",
    ] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(bn[key].length).toBeGreaterThan(0);
    }

    expect(bn.profile).not.toBe(en.profile);
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/account-sections.test.ts`

Expected output:

```
AssertionError: expected [ '/account/profile', … ] to deeply equal [ '/account/overview', … ]
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/account/account-sections.ts` (modify)

Add `"overview"` to the union and a first row to the array:

```ts
export type AccountSectionKey =
  | "overview"
  | "profile"
  | "plan"
  | "membership"
  | "devices"
  | "security"
  | "notifications"
  | "preferences";

export type AccountSection = {
  key: AccountSectionKey;
  href: string;
  icon: string;
  labelKey: `account.nav.${AccountSectionKey}`;
};

/** The Hub sub-nav, in display order. Consumed by `AccountNav` and the shell account menu. */
export const ACCOUNT_SECTIONS: readonly AccountSection[] = [
  { key: "overview", href: "/account/overview", icon: "home", labelKey: "account.nav.overview" },
  { key: "profile", href: "/account/profile", icon: "person", labelKey: "account.nav.profile" },
  { key: "plan", href: "/account/plan", icon: "workspace_premium", labelKey: "account.nav.plan" },
  { key: "membership", href: "/account/membership", icon: "card_membership", labelKey: "account.nav.membership" },
  { key: "devices", href: "/account/devices", icon: "devices", labelKey: "account.nav.devices" },
  { key: "security", href: "/account/security", icon: "lock", labelKey: "account.nav.security" },
  { key: "notifications", href: "/account/notifications", icon: "notifications", labelKey: "account.nav.notifications" },
  { key: "preferences", href: "/account/preferences", icon: "tune", labelKey: "account.nav.preferences" },
];
```

> **Why the href is `/account/overview`, not `/account`.** `AccountNav` marks a tab active with
> `pathname === section.href || pathname.startsWith(`${section.href}/`)`. An href of `/account` would
> match **every** `/account/*` path and pin the Overview tab on permanently. The dedicated
> `/account/overview` route keeps the active-state rule correct; `/account` redirects to it (Task 2).

File: `src/modules/experience/i18n/messages/en/account.ts` (modify)

Insert after `"account.nav.ariaLabel"`:

```ts
  "account.nav.overview": "Overview",
```

and after `"account.menu.ariaLabel"`:

```ts
  "account.menu.overview": "Overview",
```

File: `src/modules/experience/i18n/messages/bn/account.ts` (modify)

Insert after `"account.nav.ariaLabel"`:

```ts
  "account.nav.overview": "সারসংক্ষেপ",
```

and after `"account.menu.ariaLabel"`:

```ts
  "account.menu.overview": "সারসংক্ষেপ",
```

File: `src/modules/experience/localize.ts` (modify)

Add the `overview` line to `buildAccountNavLabels` (first key) and to `buildAccountMenuLabels` (first
key):

```ts
export function buildAccountNavLabels(locale: Locale): AccountNavLabels {
  return {
    ariaLabel: t(locale, "account.nav.ariaLabel"),
    overview: t(locale, "account.nav.overview"),
    profile: t(locale, "account.nav.profile"),
    plan: t(locale, "account.nav.plan"),
    membership: t(locale, "account.nav.membership"),
    devices: t(locale, "account.nav.devices"),
    security: t(locale, "account.nav.security"),
    notifications: t(locale, "account.nav.notifications"),
    preferences: t(locale, "account.nav.preferences"),
  };
}
```

```ts
export function buildAccountMenuLabels(locale: Locale): AccountMenuLabels {
  return {
    ariaLabel: t(locale, "account.menu.ariaLabel"),
    overview: t(locale, "account.menu.overview"),
    profile: t(locale, "account.menu.profile"),
    plan: t(locale, "account.menu.plan"),
    membership: t(locale, "account.menu.membership"),
    devices: t(locale, "account.menu.devices"),
    security: t(locale, "account.menu.security"),
    notifications: t(locale, "account.menu.notifications"),
    preferences: t(locale, "account.menu.preferences"),
    signOut: t(locale, "account.menu.signOut"),
    signingOut: t(locale, "account.menu.signingOut"),
    signOutFailed: t(locale, "account.menu.signOutFailed"),
    retrySignOut: t(locale, "account.menu.retrySignOut"),
  };
}
```

(`AccountNavLabels` and `AccountMenuLabels` both carry `& Record<AccountSectionKey, string>`
([`account-labels.ts`][acclabels] L7–18), so the widened union forces these two additions — the
compiler will not let one be missed.)

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/account-sections.test.ts`

Expected output:

```
 ✓ tests/unit/account-sections.test.ts (2 tests)
Test Files  1 passed (1)
```

Also confirm the i18n parity contract is satisfied (a missing bn key would fail here):

Command: `npm test -- tests/unit/i18n.test.ts`

Expected output: `Test Files  1 passed (1)`

### Step 5 — Commit

Message:

```
feat(experience): add the Overview section to the account hub nav
```

Files staged: `src/modules/experience/ui/consumer/account/account-sections.ts`,
`src/modules/experience/i18n/messages/en/account.ts`,
`src/modules/experience/i18n/messages/bn/account.ts`, `src/modules/experience/localize.ts`,
`tests/unit/account-sections.test.ts`

---

## Task 2: Overview landing — the screen, the route, and the front door

Owner: backend-implementer
Estimated: ~10 min
Depends on: Task 1

### Files

- Create:
  - `src/modules/experience/ui/consumer/account/account-overview-screen.tsx`
  - `app/(site)/[locale]/account/overview/page.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/account/account-labels.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/i18n/messages/en/account.ts`
  - `src/modules/experience/i18n/messages/bn/account.ts`
  - `src/modules/experience/localize.ts`
  - `app/(site)/[locale]/account/page.tsx`
- Test: `tests/unit/experience/account-overview-immersive.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-overview-immersive.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountOverviewLabels } from "@/src/modules/experience/localize";
import { AccountOverviewScreen } from "@/src/modules/experience/ui/consumer/account/account-overview-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const VIEW = {
  planName: "Standard · Quarterly",
  membershipLine: "৳939 on 2026-06-02",
  quickLinks: [
    { label: "Change plan", href: "/account/plan" },
    { label: "Manage access and devices", href: "/account/devices" },
    { label: "Update password", href: "/account/security" },
    { label: "Edit profile", href: "/account/profile" },
  ],
};

describe("account overview immersive head", () => {
  it("paints the black canvas with one h1, one blue primary, and the quick links", () => {
    const { container } = render(
      <AccountOverviewScreen
        title="Account"
        lead="Your membership at a glance, and shortcuts to manage your account."
        view={VIEW}
        labels={buildAccountOverviewLabels("en")}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("okhor-shell");
    expect(screen.getByRole("heading", { level: 1, name: "Account" })).toBeTruthy();
    expect(container.querySelectorAll('a[class*="bg-primary"]').length).toBe(1);
    expect(screen.getByText("Standard · Quarterly")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage access and devices" })).toBeTruthy();
  });

  it("renders the no-plan line when the member has no active plan", () => {
    render(
      <AccountOverviewScreen
        title="Account"
        lead="Your membership at a glance, and shortcuts to manage your account."
        view={{ ...VIEW, planName: null, membershipLine: "You're on the free plan." }}
        labels={buildAccountOverviewLabels("en")}
      />,
    );

    expect(screen.getByText("You're on the free plan.")).toBeTruthy();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/account-overview-immersive.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../account-overview-screen"
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/i18n/messages/en/account.ts` (modify)

Insert after the `"account.page.profile.*"` pair, in the page-title block:

```ts
  "account.page.overview.title": "Account",
  "account.page.overview.lead": "Your membership at a glance, and shortcuts to manage your account.",
```

and, in the membership area (near `"account.membership.planTitle"`), the Overview card copy:

```ts
  "account.overview.membershipTitle": "Membership details",
  "account.overview.quickLinksTitle": "Quick links",
  "account.overview.changePlan": "Change plan",
  "account.overview.managePayment": "Manage payment method",
  "account.overview.manageDevices": "Manage access and devices",
  "account.overview.updatePassword": "Update password",
  "account.overview.editProfile": "Edit profile",
  "account.overview.noPlan": "You're on the free plan.",
```

File: `src/modules/experience/i18n/messages/bn/account.ts` (modify)

Mirror both blocks with the Bangla strings in the same positions:

```ts
  "account.page.overview.title": "অ্যাকাউন্ট",
  "account.page.overview.lead": "এক নজরে আপনার সদস্যপদ, আর অ্যাকাউন্ট চালানোর শর্টকাট।",
```

```ts
  "account.overview.membershipTitle": "সদস্যপদের বিবরণ",
  "account.overview.quickLinksTitle": "দ্রুত লিংক",
  "account.overview.changePlan": "প্ল্যান পরিবর্তন করুন",
  "account.overview.managePayment": "পেমেন্ট পদ্ধতি পরিচালনা করুন",
  "account.overview.manageDevices": "অ্যাক্সেস ও ডিভাইস পরিচালনা করুন",
  "account.overview.updatePassword": "পাসওয়ার্ড আপডেট করুন",
  "account.overview.editProfile": "প্রোফাইল সম্পাদনা করুন",
  "account.overview.noPlan": "আপনি ফ্রি প্ল্যানে আছেন।",
```

File: `src/modules/experience/ui/consumer/account/account-labels.ts` (modify)

Append the two Overview types (after `AccountMembershipView`):

```ts
/** The pre-resolved copy for the `/account/overview` screen. */
export type AccountOverviewLabels = {
  /** "Membership details" — the heading of the plan card. */
  membershipTitle: string;
  /** "Quick links" — the heading of the shortcut list. */
  quickLinksTitle: string;
};

/** One quick-link row: its localized label and its destination. */
export type AccountOverviewLink = {
  label: string;
  href: string;
};

/**
 * The `/account/overview` view (Netflix's Account landing, adapted): the member's plan name, the
 * one-line membership standing, and the shortcut list — all as client-safe strings.
 */
export type AccountOverviewView = {
  /** The current plan's display name, or `null` when the member has no plan. */
  planName: string | null;
  /** `"{amount} on {date}"` when a charge is due, else the no-charge line. */
  membershipLine: string;
  quickLinks: AccountOverviewLink[];
};
```

File: `src/modules/experience/localize.ts` (modify)

Add the Overview builder next to `buildAccountMembershipView` (it reuses `buildAccountMembershipLabels`
so the two screens never disagree on the no-charge copy):

```ts
/** The `/account/overview` copy for a locale. Called by the overview page at the composition root. */
export function buildAccountOverviewLabels(locale: Locale): AccountOverviewLabels {
  return {
    membershipTitle: t(locale, "account.overview.membershipTitle"),
    quickLinksTitle: t(locale, "account.overview.quickLinksTitle"),
  };
}

/**
 * The `/account/overview` view (Netflix's Account landing, adapted): the plan card and the Quick
 * Links list. The membership line is written by `buildAccountMembershipView` so the two screens
 * share one source for the "next charge" phrasing (`ADR-002` — every string pre-resolved).
 */
export function buildAccountOverviewView(
  locale: Locale,
  state: MembershipState,
  latestPayment: MembershipPayment | undefined,
): AccountOverviewView {
  const planLabels = buildAccountPlanLabels(locale);
  const membership = buildAccountMembershipView(locale, state, latestPayment, []);

  return {
    planName: membership.planName,
    membershipLine: membership.hasPlan ? membership.nextPayment : t(locale, "account.overview.noPlan"),
    quickLinks: [
      { label: t(locale, "account.overview.changePlan"), href: "/account/plan" },
      { label: t(locale, "account.overview.manageDevices"), href: "/account/devices" },
      { label: t(locale, "account.overview.updatePassword"), href: "/account/security" },
      { label: t(locale, "account.overview.editProfile"), href: "/account/profile" },
    ],
  };
}
```

Add `import type { AccountOverviewLabels, AccountOverviewView } from ".../account-labels"` to the
type-import block at the top of `localize.ts` (it already imports the other `Account*` types from the
same module). `planLabels` is unused above — declare the function **without** it:

```ts
export function buildAccountOverviewView(
  locale: Locale,
  state: MembershipState,
  latestPayment: MembershipPayment | undefined,
): AccountOverviewView {
  const membership = buildAccountMembershipView(locale, state, latestPayment, []);
  // …
}
```

> `buildAccountMembershipView` returns `nextPayment` as `labels.noUpcomingCharge` when there is no
> active window; the Overview card shows `membershipLine` only when `hasPlan`, else the free-plan
> line — so a plan-less member never sees a "no upcoming charge" sentence.

File: `src/modules/experience/ui/consumer/account/account-overview-screen.tsx` (create)

```tsx
import Link from "next/link";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

import { HeroFrame, ImmersiveSurface, PrimaryAction } from "../primitives";
import type { AccountOverviewLabels, AccountOverviewView } from "./account-labels";

export type AccountOverviewScreenProps = {
  /** The pre-resolved page headline (the wrapper's `account.page.overview.title`). */
  title: string;
  /** The pre-resolved page lede. */
  lead: string;
  view: AccountOverviewView;
  labels: AccountOverviewLabels;
  /** Where the plan card's primary CTA lands — the plan & billing surface. */
  planHref?: string;
};

/**
 * The Account Overview (`/account/overview`) — Netflix's account landing, adapted: a Membership
 * Details card and a Quick Links list. It is the Hub's front door; every row is a link into an
 * existing tab, so the screen owns no data and makes no request. Every string arrives pre-resolved
 * (`ADR-002`), so no catalog enters the bundle.
 */
export function AccountOverviewScreen({
  title,
  lead,
  view,
  labels,
  planHref = "/account/plan",
}: AccountOverviewScreenProps) {
  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
      <HeroFrame variant="immersive" title={title} lead={lead} />
      <div className="mx-auto flex w-full max-w-[1188px] flex-col gap-6 px-6 pb-16 lg:px-12">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-headline text-sm font-bold text-on-surface">{labels.membershipTitle}</h2>
              <p className="mt-1 font-headline text-lg font-bold text-on-surface">
                {view.planName ?? view.membershipLine}
              </p>
              {view.planName && (
                <p className="mt-1 text-sm text-on-surface-variant">{view.membershipLine}</p>
              )}
            </div>
            <PrimaryAction href={planHref} className="mt-4">
              {labels.changePlan}
            </PrimaryAction>
          </div>
        </section>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
          <h2 className="font-headline text-sm font-bold text-on-surface">{labels.quickLinksTitle}</h2>
          <ul className="mt-3 divide-y divide-outline-variant/20">
            {view.quickLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="flex items-center justify-between gap-3 py-3 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
                >
                  <span>{link.label}</span>
                  <span aria-hidden className="material-symbols-outlined text-lg">
                    chevron_right
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ImmersiveSurface>
  );
}
```

> The card's CTA is the screen's **one** `PrimaryAction`; the Quick Links are plain `<Link>`s (not
> `a.bg-primary`), so the screen keeps exactly one blue filled action — the contract the immersive
> test asserts. `labels.changePlan` is added to `AccountOverviewLabels`:

Re-open `account-labels.ts` and add `changePlan` to `AccountOverviewLabels` and populate it in the
builder:

```ts
export type AccountOverviewLabels = {
  membershipTitle: string;
  quickLinksTitle: string;
  /** The plan card's CTA. */
  changePlan: string;
};
```

```ts
  return {
    membershipTitle: t(locale, "account.overview.membershipTitle"),
    quickLinksTitle: t(locale, "account.overview.quickLinksTitle"),
    changePlan: t(locale, "account.overview.changePlan"),
  };
```

File: `src/modules/experience/ui/consumer/index.ts` (modify)

Add to the account export block (next to `AccountMembershipScreen`):

```ts
export { AccountOverviewScreen } from "./account/account-overview-screen";
export type { AccountOverviewScreenProps } from "./account/account-overview-screen";
```

and add `AccountOverviewLabels`, `AccountOverviewLink`, `AccountOverviewView` to the
`./account/account-labels` type re-export list.

File: `app/(site)/[locale]/account/overview/page.tsx` (create)

```tsx
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import {
  buildAccountOverviewLabels,
  buildAccountOverviewView,
} from "@/src/modules/experience/localize";
import { AccountOverviewScreen } from "@/src/modules/experience/ui/consumer";
import {
  getLatestConfirmedPayment,
  getMembershipState,
} from "@/src/modules/membership/application/membership-service";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { getLocaleFromParams } from "../../../../i18n";
import { getSettingsViewer } from "../../../../settings-session";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await getLocaleFromParams(params);

  return { title: `${t(locale, "account.page.overview.title")} · Okkhor` };
}

/**
 * The Hub Overview tab (`/account/overview`) — Netflix's account landing, adapted: the member's
 * membership details and a Quick Links list. Both reads are scoped to the signed-in member's
 * `user_id`, so the page can never surface another member's data.
 */
export default async function AccountOverviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  if (!viewer) {
    // Carry the *locale-prefixed* path into `next` so signing in returns the member to the same
    // language they left (the edge would otherwise default the un-prefixed path to `en`).
    redirect(`/auth?next=${encodeURIComponent(localizePath(locale, "/account/overview"))}`);
  }

  const [state, latestPayment] = await Promise.all([
    getMembershipState(viewer.user.id),
    getLatestConfirmedPayment(viewer.user.id),
  ]);

  return (
    <AccountOverviewScreen
      title={t(locale, "account.page.overview.title")}
      lead={t(locale, "account.page.overview.lead")}
      view={buildAccountOverviewView(locale, state, latestPayment)}
      labels={buildAccountOverviewLabels(locale)}
    />
  );
}
```

File: `app/(site)/[locale]/account/page.tsx` (modify)

Change the redirect target — `/account` is still an entry point, but it now opens on the Overview:

```tsx
/** `/account` is an entry point only; the Hub now opens on the Overview tab. */
export default async function AccountIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  redirect(localizePath(locale, "/account/overview"));
}
```

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/account-overview-immersive.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/account-overview-immersive.test.tsx (2 tests)
Test Files  1 passed (1)
```

Then re-run the whole account i18n + sections pair, since Task 1's contract must still hold:

Command: `npm test -- tests/unit/account-sections.test.ts tests/unit/i18n.test.ts`

Expected output: `Test Files  2 passed (2)`

### Step 5 — Commit

Message:

```
feat(experience): add the account Overview landing (A1)

The Hub front door: a Membership Details card and a Quick Links list, wired into
the shared account nav. /account now opens on it instead of the profile tab.
```

Files staged: all create/modify paths listed in `### Files` for this task.

---

## Task 3: The `AccountBanner` primitive + membership adoption (A3)

Owner: frontend-implementer
Estimated: ~6 min
Depends on: Task 1 (for the shared-file edits to stay ordered; the component itself is independent)

### Files

- Create:
  - `src/modules/experience/ui/consumer/primitives/account-banner.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/primitives/index.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/ui/consumer/account/account-membership-screen.tsx`
- Test: `tests/unit/experience/account-banner.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-banner.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AccountBanner } from "@/src/modules/experience/ui/consumer/primitives/account-banner";

describe("account banner", () => {
  it("announces a success politely", () => {
    render(<AccountBanner tone="success">Membership resumed.</AccountBanner>);

    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("Membership resumed.");
    expect(banner.className).toContain("text-primary");
  });

  it("announces a failure assertively", () => {
    render(<AccountBanner tone="error">Could not cancel.</AccountBanner>);

    const banner = screen.getByRole("alert");
    expect(banner.textContent).toContain("Could not cancel.");
    expect(banner.className).toContain("text-error");
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/account-banner.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../primitives/account-banner"
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/primitives/account-banner.tsx` (create)

```tsx
import type { ReactNode } from "react";

export type AccountBannerTone = "success" | "error";

/**
 * The pinned status banner — Netflix's green "saved" strip, lifted into the primitive set so every
 * account surface confirms an action the same way instead of painting inline coloured text. It is
 * presentational only: the caller owns the message, the tone, and the lifetime. `role` is `alert`
 * for a failure and `status` for a success, so assistive tech announces each correctly.
 */
export function AccountBanner({ tone, children }: { tone: AccountBannerTone; children: ReactNode }) {
  const isError = tone === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
        isError ? "border-error/30 bg-error/5 text-error" : "border-primary/30 bg-primary/5 text-primary"
      }`}
    >
      <span aria-hidden className="material-symbols-outlined text-lg">
        {isError ? "error" : "check_circle"}
      </span>
      <span>{children}</span>
    </div>
  );
}
```

File: `src/modules/experience/ui/consumer/primitives/index.ts` (modify)

Append:

```ts
export { AccountBanner } from "./account-banner";
export type { AccountBannerTone } from "./account-banner";
```

File: `src/modules/experience/ui/consumer/index.ts` (modify)

Extend the existing `./primitives/action` re-export line's neighbourhood:

```ts
export { AccountBanner } from "./primitives/account-banner";
export type { AccountBannerTone } from "./primitives/account-banner";
```

File: `src/modules/experience/ui/consumer/account/account-membership-screen.tsx` (modify)

Add the import beside the primitives import:

```tsx
import { AccountBanner } from "../primitives/account-banner";
```

Replace the inline status block (currently L132–139):

```tsx
      {status && <AccountBanner tone={status.tone}>{status.message}</AccountBanner>}
```

> The frozen immersive contract still holds: the banner renders a `<div>`/`<span>`, so the screen
> still has exactly one `a[class*="bg-primary"]` (the plan CTA). The existing
> [`account-membership-immersive.test.tsx`][accmemtest] is unaffected — it renders with no status
> set.

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/account-banner.test.tsx tests/unit/experience/account-membership-immersive.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/account-banner.test.tsx (2 tests)
 ✓ tests/unit/experience/account-membership-immersive.test.tsx (3 tests)
Test Files  2 passed (2)
```

### Step 5 — Commit

Message:

```
feat(experience): add the AccountBanner primitive and adopt it on Membership (A3)
```

Files staged: `src/modules/experience/ui/consumer/primitives/account-banner.tsx`,
`src/modules/experience/ui/consumer/primitives/index.ts`,
`src/modules/experience/ui/consumer/index.ts`,
`src/modules/experience/ui/consumer/account/account-membership-screen.tsx`,
`tests/unit/experience/account-banner.test.tsx`

[accmemtest]: ../../tests/unit/experience/account-membership-immersive.test.tsx

---

## Task 4: Hub-wide cancellation banner (A4)

Owner: frontend-implementer
Estimated: ~10 min
Depends on: Task 3

### Files

- Create:
  - `src/modules/experience/ui/consumer/account/account-cancel-banner.tsx`
- Modify:
  - `src/modules/experience/ui/consumer/account/account-labels.ts`
  - `src/modules/experience/ui/consumer/index.ts`
  - `src/modules/experience/localize.ts`
  - `app/(site)/[locale]/account/layout.tsx`
- Test: `tests/unit/experience/account-cancel-banner.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-cancel-banner.test.tsx`

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { buildAccountCancelBannerLabels } from "@/src/modules/experience/localize";
import { AccountCancelBanner } from "@/src/modules/experience/ui/consumer/account/account-cancel-banner";

const refresh = vi.fn();
let pathname = "/en/account/devices";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

describe("hub-wide cancellation banner", () => {
  it("names the end date and offers Resume off the Membership tab", async () => {
    pathname = "/en/account/devices";

    render(
      <AccountCancelBanner
        locale="en"
        expiresOn="2026-06-02"
        labels={buildAccountCancelBannerLabels("en")}
      />,
    );

    expect(screen.getByText("Your membership ends on 2026-06-02.")).toBeTruthy();

    const resume = screen.getByRole("button", { name: "Resume membership" });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    fireEvent.click(resume);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/membership/cancel", {
        method: "DELETE",
        credentials: "include",
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("stays out of the way on the Membership tab, where the inline control lives", () => {
    pathname = "/en/account/membership";

    const { container } = render(
      <AccountCancelBanner
        locale="en"
        expiresOn="2026-06-02"
        labels={buildAccountCancelBannerLabels("en")}
      />,
    );

    expect(container.firstElementChild).toBeNull();
  });
});
```

### Step 2 — Run to confirm failure

Command: `npm test -- tests/unit/experience/account-cancel-banner.test.tsx`

Expected output:

```
Error: Failed to resolve import ".../account-cancel-banner"
Test Files  1 failed (1)
```

### Step 3 — Implement

File: `src/modules/experience/ui/consumer/account/account-labels.ts` (modify)

Append:

```ts
/** The pre-resolved copy for the hub-wide cancellation banner. */
export type AccountCancelBannerLabels = {
  /** The notice body; carries the `{date}` access ends (`account.membership.cancelledUntil`). */
  message: string;
  /** The button that clears the pending cancellation. */
  resume: string;
  /** The notice shown when the resume request fails. */
  resumeFailed: string;
};
```

File: `src/modules/experience/localize.ts` (modify)

Add the builder next to `buildAccountNavLabels` (it reuses the Membership copy, so the two surfaces
always word the cancellation identically):

```ts
/**
 * The hub-wide cancellation banner copy for a locale. Reuses the Membership tab's own strings, so a
 * member reads the same sentence wherever the pending cancellation is surfaced (`ADR-002`).
 */
export function buildAccountCancelBannerLabels(locale: Locale): AccountCancelBannerLabels {
  return {
    message: t(locale, "account.membership.cancelledUntil"),
    resume: t(locale, "account.membership.resume"),
    resumeFailed: t(locale, "account.membership.cancelFailed"),
  };
}
```

Add `AccountCancelBannerLabels` to the `account-labels` type-import block at the top of `localize.ts`.

File: `src/modules/experience/ui/consumer/account/account-cancel-banner.tsx` (create)

```tsx
"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { AccountBanner } from "../primitives/account-banner";
import type { AccountCancelBannerLabels } from "./account-labels";

export type AccountCancelBannerProps = {
  /** The locale, so the Membership-tab guard can match the locale-prefixed path. */
  locale: string;
  /** The date access ends, e.g. `"2026-06-02"`. */
  expiresOn: string;
  labels: AccountCancelBannerLabels;
};

/**
 * The hub-wide cancellation notice (Netflix's pink "your membership will end" strip, adapted). The
 * account layout renders it on every `/account/*` page while `MembershipState.cancelAtPeriodEnd` is
 * set, so a member who cancelled is reminded wherever they are. It clears a pending cancellation
 * through the same `DELETE /api/membership/cancel` route the Membership tab uses, then refreshes so
 * the layout re-reads the new state and the banner disappears.
 *
 * It renders nothing on the Membership tab itself: that screen already carries the richer inline
 * control ("Your membership ends on …" + Resume), and two Resume buttons on one page would be a
 * duplicate — not a reinforcement.
 */
export function AccountCancelBanner({
  locale,
  expiresOn,
  labels,
}: AccountCancelBannerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  if (pathname === `/${locale}/account/membership`) {
    return null;
  }

  async function resume() {
    setBusy(true);
    setFailed(false);

    try {
      const response = await fetch("/api/membership/cancel", {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.resumeFailed);
      }

      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1188px] px-6 pt-4 lg:px-12">
      <AccountBanner tone={failed ? "error" : "success"}>
        <span className="flex flex-wrap items-center gap-3">
          <span>{failed ? labels.resumeFailed : labels.message.replace("{date}", expiresOn)}</span>
          <button
            type="button"
            onClick={() => void resume()}
            disabled={busy}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary disabled:opacity-60"
          >
            {labels.resume}
          </button>
        </span>
      </AccountBanner>
    </div>
  );
}
```

File: `src/modules/experience/ui/consumer/index.ts` (modify)

Add to the account export block:

```ts
export { AccountCancelBanner } from "./account/account-cancel-banner";
export type { AccountCancelBannerProps } from "./account/account-cancel-banner";
```

and add `AccountCancelBannerLabels` to the `./account/account-labels` type re-export list.

File: `app/(site)/[locale]/account/layout.tsx` (modify)

```tsx
import type { ReactNode } from "react";

import { AccountCancelBanner, AccountNav } from "@/src/modules/experience/ui/consumer";
import {
  buildAccountCancelBannerLabels,
  buildAccountNavLabels,
} from "@/src/modules/experience/localize";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";

import { getLocaleFromParams } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";
import { ConsumerShellServer } from "../../../consumer-shell-server";

/**
 * The Account & Identity Hub shell: every `/account/*` page renders inside the consumer shell with
 * the shared `AccountNav` and, while a cancellation is pending, the hub-wide cancellation banner.
 * Copy is resolved server-side so the catalog never crosses the boundary.
 */
export default async function AccountLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);
  const viewer = await getSettingsViewer();

  // Surface a pending cancellation on every Hub page. The island hides itself on the Membership tab,
  // which already carries the inline control, so this never doubles a Resume button.
  let cancelBanner: ReactNode = null;

  if (viewer) {
    const state = await getMembershipState(viewer.user.id);

    if (state.cancelAtPeriodEnd && state.status === "active" && state.accessEndsAt) {
      cancelBanner = (
        <AccountCancelBanner
          locale={locale}
          expiresOn={state.accessEndsAt.slice(0, 10)}
          labels={buildAccountCancelBannerLabels(locale)}
        />
      );
    }
  }

  return (
    <ConsumerShellServer locale={locale}>
      <AccountNav labels={buildAccountNavLabels(locale)} />
      {cancelBanner}
      {children}
    </ConsumerShellServer>
  );
}
```

> Reading cookies via `getSettingsViewer()` makes the layout dynamic; every `/account/*` page is
> already `force-dynamic`, so this adds no new rendering mode. An anonymous visitor gets
> `viewer === null`, no banner, and the page's own `redirect` to sign-in — unchanged.

### Step 4 — Run to verify pass

Command: `npm test -- tests/unit/experience/account-cancel-banner.test.tsx`

Expected output:

```
 ✓ tests/unit/experience/account-cancel-banner.test.tsx (2 tests)
Test Files  1 passed (1)
```

### Step 5 — Commit

Message:

```
feat(experience): surface a pending cancellation hub-wide (A4)
```

Files staged: `src/modules/experience/ui/consumer/account/account-cancel-banner.tsx`,
`src/modules/experience/ui/consumer/account/account-labels.ts`,
`src/modules/experience/ui/consumer/index.ts`, `src/modules/experience/localize.ts`,
`app/(site)/[locale]/account/layout.tsx`,
`tests/unit/experience/account-cancel-banner.test.tsx`

---

## Green gate

After all four tasks, the whole-tree gate must pass — a change that leaves the tree red is not
finished:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

No migration is authored. No new runtime dependency, no new API route, no new API contract, and no
new token family are added. Every write goes through the existing `DELETE /api/membership/cancel`
route and every read through the existing membership service. The only changed shared surfaces are
`src/modules/experience/ui/consumer/index.ts` (added re-exports), the primitives barrel (one added
component), and the `account` i18n area (additive keys in both locales in the same change).

## Acceptance

- `GET /en/account` (member) redirects to `/en/account/overview`.
- `GET /en/account/overview` (anonymous) redirects to `/auth?next=%2Fen%2Faccount%2Foverview`.
- `GET /en/account/overview` (member) renders the **Membership Details** card (plan name + the
  next-charge line, or the free-plan line) and the **Quick Links** list; each quick link navigates to
  its tab.
- The `Overview` tab appears first in the Hub sub-nav and in the shell account menu, in both locales.
- A save/cancel success on the Membership screen renders the pinned `AccountBanner` (role `status`)
  rather than inline coloured text; a failure renders it with role `alert`.
- While `MembershipState.cancelAtPeriodEnd` is set on an active window, an active hub page other than
  `/account/membership` shows the hub-wide cancellation banner naming the end date, with a Resume
  button that clears the cancellation via `DELETE /api/membership/cancel`; the Membership tab shows
  its own inline control and **no** hub banner.
- Every affected screen renders exactly one `h1` and at most one `a.bg-primary` on the black
  `okhor-shell` canvas.
- The four gate commands pass.

## Non-goals (restated so scope does not drift)

- **No migration** and no schema change of any kind. Nothing here adds a table, a column, or a flag.
- **No account deletion.** Netflix's "Delete Account" (audit **A6**) needs a scope decision and a
  migration; it is out of this plan.
- **No profile-editor banner adoption.** The audit's A3 P1 is the primitive plus the Membership
  adoption; adopting `AccountBanner` inside `ProfileDetailsForm`
  ([`src/modules/identity/ui/profile-details-form.tsx`][pdf]) would couple the identity module to the
  experience primitives and is deferred.
- **No left-rail nav (A2).** The horizontal `AccountNav` stays; the rail is a later visual change.
- **No email-first signup (N1) or dedicated verify step (N2).** The auth flow is untouched.
- **No recovery-phone nudge (A5)** and **no gift/promo redemption (A7).**
- **No change to `AccountMembershipScreen`'s inline cancel/resume flow** other than swapping the
  status `<p>` for `AccountBanner` — the richer inline control on that tab is deliberately preserved.

[pdf]: ../../src/modules/identity/ui/profile-details-form.tsx
