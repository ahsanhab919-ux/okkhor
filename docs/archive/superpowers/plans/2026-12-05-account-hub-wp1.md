# Account & Identity Hub — WP1 (Hub shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `/account/*` Account & Identity Hub — one shell entry point, one sub-nav, and the seven Hub routes inside the `(okhor)` consumer shell — with legacy `/settings*` and `/profile` redirected to it.

**Architecture:** A new `app/(okhor)/account/` route group whose `layout.tsx` renders the existing `ConsumerShellServer` plus a new `AccountNav`. Each Hub page is a server component that resolves plain data (`ADR-002`) and renders an island. During WP1 the routes mount the **existing** surfaces (settings workbench, security workbench, billing screen, notification center, profile composition) so the Hub is functional on day one; WP2–WP4 replace those bodies (plan/devices, notifications, profile). The shell avatar `<Link>` becomes an account menu; the bell links to `/account/notifications` with an unread count.

**Tech Stack:** Next.js 15 App Router (server components + client islands), React 19, Tailwind 4 scoped to `(okhor)` (`app/(okhor)/theme.css`), Material Symbols icons, the `src/modules/experience/i18n` catalog (en/bn), vitest 4 for unit tests.

**Spec:** docs/superpowers/specs/2026-12-05-account-identity-hub-design.md (commit e10ec06)

## Global Constraints

- **Design system:** every Hub surface renders inside the `(okhor)` group so it inherits `theme.css` (Tailwind 4 + Material 3 tokens). Do not add Tailwind utilities outside `(okhor)`, and do not extend the legacy "Stitch" CSS (`app/globals.css`).
- **ADR-002:** server components resolve plain data; call `t()` only server-side; pass plain strings to client islands as props. The i18n catalog must never enter the client bundle.
- **Bilingual parity:** every key added to `src/modules/experience/i18n/messages/en/account.ts` must exist in `.../bn/account.ts`. `tests/unit/i18n.test.ts` (exhaustiveness + identical key sets) must stay green.
- **Existing API contracts are unchanged:** `PATCH /api/auth/profile`, `PATCH /api/settings`, `PATCH /api/auth/password`, `GET /api/auth/sessions`, `DELETE /api/auth/sessions/[id]`, `POST /api/auth/logout` (method **POST**). Do not rename or reshape them.
- **Additive only:** do not edit the legacy pages (`app/settings/**`, `app/profile/page.tsx`) — they are redirected in Task 11 and deleted in Phase 5.
- **Every `/account` page sets** `export const dynamic = "force-dynamic";` (they read cookies).
- **Branch** `development`; commit per task with Conventional Commits; shell is **PowerShell 5** (use `Select-Object -Last N`, not `tail`).
- Test gates: pure-logic tasks run `npm run test`; every task ends with `npm run typecheck`. Run `npm run lint` on the touched paths and `npm run build` where a task adds a route.

---

## File Structure

- `src/modules/experience/i18n/messages/en/account.ts` — new `account` message area (en).
- `src/modules/experience/i18n/messages/bn/account.ts` — new `account` message area (bn).
- `src/modules/experience/i18n/messages/{en,bn}/index.ts` — register the new area (modify).
- `src/modules/experience/ui/consumer/account/account-sections.ts` — pure section catalog (`AccountSectionKey`, `ACCOUNT_SECTIONS`).
- `src/modules/experience/ui/consumer/account/account-labels.ts` — pure prop types (`AccountNavLabels`, `AccountMenuLabels`, `AccountDevicesLabels`).
- `src/modules/experience/ui/consumer/account/account-nav.tsx` — `AccountNav` client island (modify-free; new).
- `src/modules/experience/ui/consumer/account/account-menu.tsx` — `AccountMenu` client island (new).
- `src/modules/experience/ui/consumer/account/account-devices-screen.tsx` — interim devices list island (new).
- `src/modules/experience/ui/consumer/index.ts` — export the new islands (modify).
- `src/modules/experience/localize.ts` — `buildAccountNavLabels`, `buildAccountMenuLabels` (modify).
- `src/modules/experience/ui/consumer/consumer-shell.tsx` — shell entry: menu + bell (modify).
- `app/(okhor)/consumer-shell-server.tsx` — resolve plan label + menu labels (modify).
- `app/(okhor)/account/layout.tsx` — shell + `AccountNav` (new).
- `app/(okhor)/account/page.tsx` — redirect to `/account/profile` (new).
- `app/(okhor)/account/{profile,plan,devices,security,notifications,preferences}/page.tsx` — the six Hub pages (new).
- `next.config.ts` — legacy redirects (modify).
- `tests/unit/account-sections.test.ts` — pure-logic test (new).

---

### Task 1: `account` message area + section catalog

**Files:**
- Create: `src/modules/experience/i18n/messages/en/account.ts`
- Create: `src/modules/experience/i18n/messages/bn/account.ts`
- Modify: `src/modules/experience/i18n/messages/en/index.ts`
- Modify: `src/modules/experience/i18n/messages/bn/index.ts`
- Create: `src/modules/experience/ui/consumer/account/account-sections.ts`
- Create: `src/modules/experience/ui/consumer/account/account-labels.ts`
- Modify: `src/modules/experience/localize.ts`
- Test: `tests/unit/account-sections.test.ts`

**Interfaces:**
- Consumes: `t(locale, key)` and `Locale` from `@/src/modules/experience/i18n`.
- Produces: `AccountSectionKey`, `AccountSection`, `ACCOUNT_SECTIONS: readonly AccountSection[]`; `AccountNavLabels` `{ ariaLabel; profile; plan; devices; security; notifications; preferences }`; `AccountMenuLabels` `{ ariaLabel; profile; plan; devices; security; notifications; preferences; signOut; signingOut }`; `buildAccountNavLabels(locale: Locale): AccountNavLabels`; `buildAccountMenuLabels(locale: Locale): AccountMenuLabels`.

- [ ] **Step 1: Write the failing test**

```ts
// tests/unit/account-sections.test.ts
import { ACCOUNT_SECTIONS } from "@/src/modules/experience/ui/consumer/account/account-sections";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

describe("account hub sections", () => {
  it("lists the six Hub routes in order", () => {
    expect(ACCOUNT_SECTIONS.map((section) => section.href)).toEqual([
      "/account/profile",
      "/account/plan",
      "/account/devices",
      "/account/security",
      "/account/notifications",
      "/account/preferences",
    ]);
  });

  it("resolves every nav label in both locales", () => {
    const en = buildAccountNavLabels("en");
    const bn = buildAccountNavLabels("bn");

    for (const key of ["ariaLabel", "profile", "plan", "devices", "security", "notifications", "preferences"] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(bn[key].length).toBeGreaterThan(0);
    }

    expect(bn.profile).not.toBe(en.profile);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- tests/unit/account-sections.test.ts`
Expected: FAIL — cannot resolve `account-sections`.

- [ ] **Step 3: Create the section catalog and label types**

```ts
// src/modules/experience/ui/consumer/account/account-sections.ts
export type AccountSectionKey =
  | "profile"
  | "plan"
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
  { key: "profile", href: "/account/profile", icon: "person", labelKey: "account.nav.profile" },
  { key: "plan", href: "/account/plan", icon: "workspace_premium", labelKey: "account.nav.plan" },
  { key: "devices", href: "/account/devices", icon: "devices", labelKey: "account.nav.devices" },
  { key: "security", href: "/account/security", icon: "lock", labelKey: "account.nav.security" },
  { key: "notifications", href: "/account/notifications", icon: "notifications", labelKey: "account.nav.notifications" },
  { key: "preferences", href: "/account/preferences", icon: "tune", labelKey: "account.nav.preferences" },
];
```

```ts
// src/modules/experience/ui/consumer/account/account-labels.ts
import type { AccountSectionKey } from "./account-sections";

/** The Hub sub-nav copy, resolved server-side (`ADR-002`) and passed in as plain strings. */
export type AccountNavLabels = {
  ariaLabel: string;
} & Record<AccountSectionKey, string>;

/** The shell account-menu copy, resolved server-side. */
export type AccountMenuLabels = {
  ariaLabel: string;
  signOut: string;
  signingOut: string;
} & Record<AccountSectionKey, string>;

/** The interim `/account/devices` list copy, resolved server-side. */
export type AccountDevicesLabels = {
  activeSessions: string;
  started: string;
  expires: string;
  lastSeen: string;
  thisDevice: string;
  signOut: string;
  signedOut: string;
  signOutFailed: string;
  empty: string;
};
```

- [ ] **Step 4: Add the `account` message area (en + bn)**

```ts
// src/modules/experience/i18n/messages/en/account.ts
/**
 * The `account` message area: the Account & Identity Hub shell — its sub-nav, the shell account
 * menu, the Hub page headings, and the interim device list. Filled by the Account Hub wave (WP1).
 */
export const accountMessages = {
  "account.nav.ariaLabel": "Account sections",
  "account.nav.profile": "Profile",
  "account.nav.plan": "Plan & billing",
  "account.nav.devices": "Devices",
  "account.nav.security": "Security",
  "account.nav.notifications": "Notifications",
  "account.nav.preferences": "Preferences",

  "account.menu.ariaLabel": "Account menu",
  "account.menu.profile": "Profile",
  "account.menu.plan": "Plan & billing",
  "account.menu.devices": "Devices",
  "account.menu.security": "Security",
  "account.menu.notifications": "Notifications",
  "account.menu.preferences": "Preferences",
  "account.menu.signOut": "Sign out",
  "account.menu.signingOut": "Signing out…",
  "account.menu.planFree": "Free",
  "account.menu.planMember": "Member",

  "account.page.profile.title": "Your profile",
  "account.page.profile.lead": "How you appear across the archive and community.",
  "account.page.plan.title": "Plan & billing",
  "account.page.plan.lead": "Your membership, limits, and upgrade options.",
  "account.page.devices.title": "Manage access & devices",
  "account.page.devices.lead": "Devices signed in to your account, and where you are active.",
  "account.page.security.title": "Security",
  "account.page.security.lead": "Change your password and review your signed-in devices.",
  "account.page.notifications.title": "Notifications",
  "account.page.notifications.lead": "Outcomes from moderation, publishing, and sessions.",
  "account.page.preferences.title": "Preferences",
  "account.page.preferences.lead": "Appearance, accessibility, and language.",

  "account.devices.activeSessions": "Active sessions",
  "account.devices.started": "Started {date}",
  "account.devices.expires": "Expires {date}",
  "account.devices.lastSeen": "Last seen {date}",
  "account.devices.thisDevice": "This device",
  "account.devices.signOut": "Sign out",
  "account.devices.signedOut": "That session has been signed out.",
  "account.devices.signOutFailed": "Could not sign that session out.",
  "account.devices.empty": "No other devices are signed in.",
} as const;
```

```ts
// src/modules/experience/i18n/messages/bn/account.ts
import type { accountMessages } from "../en/account";

type AccountKey = keyof typeof accountMessages;

/** Bangla translations for the `account` area. Exhaustive over the English keys. */
export const accountMessagesBn: Record<AccountKey, string> = {
  "account.nav.ariaLabel": "অ্যাকাউন্ট বিভাগসমূহ",
  "account.nav.profile": "প্রোফাইল",
  "account.nav.plan": "প্ল্যান ও বিলিং",
  "account.nav.devices": "ডিভাইস",
  "account.nav.security": "নিরাপত্তা",
  "account.nav.notifications": "বিজ্ঞপ্তি",
  "account.nav.preferences": "পছন্দ",

  "account.menu.ariaLabel": "অ্যাকাউন্ট মেনু",
  "account.menu.profile": "প্রোফাইল",
  "account.menu.plan": "প্ল্যান ও বিলিং",
  "account.menu.devices": "ডিভাইস",
  "account.menu.security": "নিরাপত্তা",
  "account.menu.notifications": "বিজ্ঞপ্তি",
  "account.menu.preferences": "পছন্দ",
  "account.menu.signOut": "সাইন আউট",
  "account.menu.signingOut": "সাইন আউট হচ্ছে…",
  "account.menu.planFree": "ফ্রি",
  "account.menu.planMember": "সদস্য",

  "account.page.profile.title": "আপনার প্রোফাইল",
  "account.page.profile.lead": "আর্কাইভ ও কমিউনিটিতে আপনি যেভাবে দেখা যান।",
  "account.page.plan.title": "প্ল্যান ও বিলিং",
  "account.page.plan.lead": "আপনার সদস্যপদ, সীমা এবং আপগ্রেডের সুযোগ।",
  "account.page.devices.title": "অ্যাক্সেস ও ডিভাইস পরিচালনা",
  "account.page.devices.lead": "আপনার অ্যাকাউন্টে সাইন ইন করা ডিভাইস এবং আপনি কোথায় সক্রিয়।",
  "account.page.security.title": "নিরাপত্তা",
  "account.page.security.lead": "পাসওয়ার্ড পরিবর্তন করুন এবং সাইন ইন করা ডিভাইস পর্যালোচনা করুন।",
  "account.page.notifications.title": "বিজ্ঞপ্তি",
  "account.page.notifications.lead": "মডারেশন, প্রকাশনা ও সেশনের ফলাফল।",
  "account.page.preferences.title": "পছন্দ",
  "account.page.preferences.lead": "চেহারা, অভিগম্যতা ও ভাষা।",

  "account.devices.activeSessions": "সক্রিয় সেশন",
  "account.devices.started": "শুরু {date}",
  "account.devices.expires": "মেয়াদ শেষ {date}",
  "account.devices.lastSeen": "সর্বশেষ দেখা {date}",
  "account.devices.thisDevice": "এই ডিভাইস",
  "account.devices.signOut": "সাইন আউট",
  "account.devices.signedOut": "সেই সেশন সাইন আউট করা হয়েছে।",
  "account.devices.signOutFailed": "সেই সেশন সাইন আউট করা যায়নি।",
  "account.devices.empty": "অন্য কোনো ডিভাইস সাইন ইন করা নেই।",
};
```

- [ ] **Step 5: Register the area in both catalog indexes**

In `src/modules/experience/i18n/messages/en/index.ts`, add the import and spread so it reads:

```ts
import { accountMessages } from "./account";
// …existing imports unchanged…
export const enMessages = {
  ...coreMessages,
  ...marketingMessages,
  ...contentMessages,
  ...communityMessages,
  ...identityMessages,
  ...libraryMessages,
  ...notificationMessages,
  ...settingsMessages,
  ...studioMessages,
  ...accountMessages,
} as const;
```

In `src/modules/experience/i18n/messages/bn/index.ts`, add the import and spread so it reads:

```ts
import { accountMessagesBn } from "./account";
// …existing imports unchanged…
export const bnMessages: Record<MessageKey, string> = {
  ...coreMessagesBn,
  ...marketingMessagesBn,
  ...contentMessagesBn,
  ...communityMessagesBn,
  ...identityMessagesBn,
  ...libraryMessagesBn,
  ...notificationMessagesBn,
  ...settingsMessagesBn,
  ...studioMessagesBn,
  ...accountMessagesBn,
};
```

- [ ] **Step 6: Add the server-side label builders**

Append to `src/modules/experience/localize.ts` (it already imports `t` and `Locale`):

```ts
import type {
  AccountMenuLabels,
  AccountNavLabels,
} from "@/src/modules/experience/ui/consumer/account/account-labels";

/** The Hub sub-nav copy for a locale. Called by the account layout at the composition root. */
export function buildAccountNavLabels(locale: Locale): AccountNavLabels {
  return {
    ariaLabel: t(locale, "account.nav.ariaLabel"),
    profile: t(locale, "account.nav.profile"),
    plan: t(locale, "account.nav.plan"),
    devices: t(locale, "account.nav.devices"),
    security: t(locale, "account.nav.security"),
    notifications: t(locale, "account.nav.notifications"),
    preferences: t(locale, "account.nav.preferences"),
  };
}

/** The shell account-menu copy for a locale. Called by the shell server wrapper. */
export function buildAccountMenuLabels(locale: Locale): AccountMenuLabels {
  return {
    ariaLabel: t(locale, "account.menu.ariaLabel"),
    profile: t(locale, "account.menu.profile"),
    plan: t(locale, "account.menu.plan"),
    devices: t(locale, "account.menu.devices"),
    security: t(locale, "account.menu.security"),
    notifications: t(locale, "account.menu.notifications"),
    preferences: t(locale, "account.menu.preferences"),
    signOut: t(locale, "account.menu.signOut"),
    signingOut: t(locale, "account.menu.signingOut"),
  };
}
```

- [ ] **Step 7: Run the tests and the i18n parity gate**

Run: `npm run test -- tests/unit/account-sections.test.ts tests/unit/i18n.test.ts`
Expected: PASS (both). The i18n test proves the bn catalog is exhaustive over the new keys.

- [ ] **Step 8: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```bash
git add src/modules/experience/i18n/messages/en/account.ts src/modules/experience/i18n/messages/bn/account.ts src/modules/experience/i18n/messages/en/index.ts src/modules/experience/i18n/messages/bn/index.ts src/modules/experience/ui/consumer/account/account-sections.ts src/modules/experience/ui/consumer/account/account-labels.ts src/modules/experience/localize.ts tests/unit/account-sections.test.ts
git commit -m "feat(account): add account hub section catalog and bilingual labels"
```

---

### Task 2: `AccountNav` sub-nav island

**Files:**
- Create: `src/modules/experience/ui/consumer/account/account-nav.tsx`
- Modify: `src/modules/experience/ui/consumer/index.ts`

**Interfaces:**
- Consumes: `ACCOUNT_SECTIONS` from `./account-sections`; `AccountNavLabels` from `./account-labels`.
- Produces: `AccountNav({ labels }: { labels: AccountNavLabels })` — a client component that marks the active tab from `usePathname()`.

- [ ] **Step 1: Write the component**

```tsx
// src/modules/experience/ui/consumer/account/account-nav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ACCOUNT_SECTIONS } from "./account-sections";
import type { AccountNavLabels } from "./account-labels";

/**
 * The Account Hub sub-nav, shared by every `/account/*` page. It marks the active tab from the
 * pathname (the layout cannot know the child route) and renders the Material Symbols icon per
 * section. Copy is resolved server-side and passed in (`ADR-002`).
 */
export function AccountNav({ labels }: { labels: AccountNavLabels }) {
  const pathname = usePathname();

  return (
    <nav aria-label={labels.ariaLabel} className="flex flex-wrap gap-1 border-b border-outline-variant/25 mb-6">
      {ACCOUNT_SECTIONS.map((section) => {
        const active = pathname === section.href || pathname.startsWith(`${section.href}/`);

        return (
          <Link
            key={section.key}
            href={section.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 px-3 py-2.5 -mb-px border-b-2 font-headline text-xs font-semibold transition-colors ${
              active
                ? "border-primary text-primary"
                : "border-transparent text-on-surface-variant hover:text-on-surface hover:border-outline-variant"
            }`}
          >
            <span className="material-symbols-outlined text-lg">{section.icon}</span>
            <span>{labels[section.key]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 2: Export it from the consumer barrel**

In `src/modules/experience/ui/consumer/index.ts`, add:

```ts
export { AccountNav } from "./account/account-nav";
export type { AccountNavLabels } from "./account/account-labels";
```

- [ ] **Step 3: Typecheck and commit**

Run: `npm run typecheck`
Expected: no errors.

```bash
git add src/modules/experience/ui/consumer/account/account-nav.tsx src/modules/experience/ui/consumer/index.ts
git commit -m "feat(account): add AccountNav sub-nav island"
```

---

### Task 3: `/account` route group — layout + redirect

**Files:**
- Create: `app/(okhor)/account/layout.tsx`
- Create: `app/(okhor)/account/page.tsx`

**Interfaces:**
- Consumes: `ConsumerShellServer` (`app/(okhor)/consumer-shell-server.tsx`), `AccountNav` (barrel), `buildAccountNavLabels` (`localize`), `getLocale` (`app/i18n.ts`).
- Produces: the `/account` segment; the layout renders the shell + sub-nav once for all Hub pages.

- [ ] **Step 1: Write the layout**

```tsx
// app/(okhor)/account/layout.tsx
import type { ReactNode } from "react";

import { AccountNav } from "@/src/modules/experience/ui/consumer";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

import { getLocale } from "../../i18n";

import { ConsumerShellServer } from "../consumer-shell-server";

/**
 * The Account & Identity Hub shell: every `/account/*` page renders inside the consumer shell with
 * the shared `AccountNav`. Copy is resolved server-side so the catalog never crosses the boundary.
 */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  return (
    <ConsumerShellServer>
      <AccountNav labels={buildAccountNavLabels(locale)} />
      {children}
    </ConsumerShellServer>
  );
}
```

- [ ] **Step 2: Write the `/account` redirect page**

```tsx
// app/(okhor)/account/page.tsx
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** `/account` is an entry point only; the Hub opens on the profile tab. */
export default function AccountIndexPage() {
  redirect("/account/profile");
}
```

- [ ] **Step 3: Verify the layout loads (typecheck + dev smoke)**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev` (port 3001), sign in, visit `http://localhost:3001/account`.
Expected: the URL settles on `/account/profile` and the Hub sub-nav renders inside the consumer shell. (The profile page itself is added in Task 8; a 404 body here is expected until then — the shell + nav must render.)

- [ ] **Step 4: Commit**

```bash
git add "app/(okhor)/account/layout.tsx" "app/(okhor)/account/page.tsx"
git commit -m "feat(account): add /account route group with shared shell and nav"
```

---

### Task 4: Shell entry — account menu + notification bell

**Files:**
- Create: `src/modules/experience/ui/consumer/account/account-menu.tsx`
- Modify: `src/modules/experience/ui/consumer/index.ts`
- Modify: `src/modules/experience/ui/consumer/consumer-shell.tsx`
- Modify: `app/(okhor)/consumer-shell-server.tsx`

**Interfaces:**
- Consumes: `ACCOUNT_SECTIONS`, `AccountMenuLabels`, `ScholarAvatar`, `buildAccountMenuLabels`, `getMembershipState(userId)`, `getLocale()`.
- Produces: `AccountMenu({ name, initials, planLabel, labels })`; `OkkhorConsumerShell` gains optional props `planLabel?: string` and `accountMenuLabels?: AccountMenuLabels`.

- [ ] **Step 1: Write the account menu island**

```tsx
// src/modules/experience/ui/consumer/account/account-menu.tsx
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ScholarAvatar } from "../../scholar-os/scholar-avatar";

import { ACCOUNT_SECTIONS } from "./account-sections";
import type { AccountMenuLabels } from "./account-labels";

/**
 * The shell account menu, replacing the bare avatar link. Shows the current plan badge, the Hub
 * destinations, and Sign out (`POST /api/auth/logout`). Copy and the plan label are resolved
 * server-side and passed in (`ADR-002`).
 */
export function AccountMenu({
  name,
  initials,
  planLabel,
  labels,
}: {
  name: string;
  initials: string;
  planLabel: string;
  labels: AccountMenuLabels;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointer(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointer);
    return () => document.removeEventListener("mousedown", handlePointer);
  }, [open]);

  async function signOut() {
    setBusy(true);

    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      window.location.assign("/");
    } catch {
      setBusy(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={labels.ariaLabel}
        className="flex items-center gap-2 pl-2 border-l border-outline-variant/25"
      >
        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
          {planLabel}
        </span>
        <ScholarAvatar name={name} initials={initials} size="sm" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 rounded-2xl bg-surface-container-lowest border border-outline-variant/25 shadow-lg p-2 flex flex-col"
        >
          <div className="px-3 py-2">
            <strong className="block text-sm text-on-surface">{name}</strong>
            <span className="text-xs text-on-surface-variant">{planLabel}</span>
          </div>

          {ACCOUNT_SECTIONS.map((section) => (
            <Link
              key={section.key}
              href={section.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-lg">{section.icon}</span>
              <span>{labels[section.key]}</span>
            </Link>
          ))}

          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut()}
            disabled={busy}
            className="flex items-center gap-3 px-3 py-2 mt-1 rounded-xl text-sm font-semibold text-tertiary hover:bg-tertiary/10 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-lg">logout</span>
            <span>{busy ? labels.signingOut : labels.signOut}</span>
          </button>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Export it from the consumer barrel**

In `src/modules/experience/ui/consumer/index.ts`, add:

```ts
export { AccountMenu } from "./account/account-menu";
export type { AccountMenuLabels } from "./account/account-labels";
```

- [ ] **Step 3: Wire the menu and the bell into the shell**

In `src/modules/experience/ui/consumer/consumer-shell.tsx`:

1. Add imports at the top:

```tsx
import { AccountMenu } from "./account/account-menu";
import type { AccountMenuLabels } from "./account/account-labels";
```

2. Extend the props of `OkkhorConsumerShell` (keep `viewer`, `unreadCount`, `theme`, `labels`, `children`):

```tsx
export function OkkhorConsumerShell({
  viewer,
  unreadCount,
  theme: initialTheme,
  labels: labelOverrides,
  planLabel,
  accountMenuLabels,
  children,
}: {
  viewer?: ConsumerShellViewer;
  unreadCount: number;
  theme: "dark" | "light";
  labels?: Partial<ConsumerShellLabels>;
  planLabel?: string;
  accountMenuLabels?: AccountMenuLabels;
  children: ReactNode;
}) {
```

3. Replace the bell's `href="/inbox"` with `/account/notifications` and render the count in the badge:

```tsx
              <Link
                href="/account/notifications"
                aria-label="Notifications"
                className="relative p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-xl">notifications</span>
                {unread > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-tertiary text-on-tertiary text-[10px] font-bold flex items-center justify-center">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </Link>
```

4. Replace the avatar link block (currently `<Link href="/profile" …>…</Link>`) with the menu, falling back to the avatar link when labels are absent:

```tsx
              {accountMenuLabels && viewer ? (
                <AccountMenu
                  name={viewer.name}
                  initials={viewer.initials}
                  planLabel={planLabel ?? ""}
                  labels={accountMenuLabels}
                />
              ) : (
                <Link href="/profile" className="flex items-center gap-2 pl-2 border-l border-outline-variant/25">
                  <ScholarAvatar name={viewer.name} initials={viewer.initials} size="sm" />
                </Link>
              )}
```

- [ ] **Step 4: Resolve the plan label and menu labels in the shell server**

Replace the body of `src/modules/experience/ui/consumer/../../../../app/(okhor)/consumer-shell-server.tsx` (file `app/(okhor)/consumer-shell-server.tsx`) with:

```tsx
import type { ReactNode } from "react";

import { OkkhorConsumerShell, type ConsumerShellViewer } from "@/src/modules/experience/ui/consumer";
import { buildAccountMenuLabels } from "@/src/modules/experience/localize";
import { t } from "@/src/modules/experience/i18n";
import { countUnreadNotifications } from "@/src/modules/notifications/application/notification-service";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { getPreferences } from "@/src/modules/settings/application/settings-service";

import { getLocale } from "../i18n";
import { getSettingsViewer } from "../settings-session";

function initialsOf(displayName: string): string {
  const letters = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "");

  return letters.join("") || "?";
}

/** Server composition wrapper for the `okhor-new` Consumer Archive routes. */
export async function ConsumerShellServer({ children }: { children: ReactNode }) {
  const viewer = await getSettingsViewer();
  const locale = await getLocale();

  let unreadCount = 0;
  let theme: "dark" | "light" = "dark";
  let shellViewer: ConsumerShellViewer | undefined;
  let planLabel: string | undefined;

  if (viewer) {
    const [preferences, unread, membership] = await Promise.all([
      getPreferences(viewer.actor),
      countUnreadNotifications({ id: viewer.user.id }),
      getMembershipState(viewer.user.id),
    ]);

    unreadCount = unread;
    theme = preferences.theme === "light" ? "light" : "dark";
    planLabel =
      membership.status === "active"
        ? t(locale, "account.menu.planMember")
        : t(locale, "account.menu.planFree");
    shellViewer = {
      id: viewer.user.id,
      name: viewer.user.displayName,
      initials: initialsOf(viewer.user.displayName),
      roles: viewer.user.roles,
    };
  }

  return (
    <OkkhorConsumerShell
      theme={theme}
      unreadCount={unreadCount}
      viewer={shellViewer}
      planLabel={planLabel}
      accountMenuLabels={buildAccountMenuLabels(locale)}
    >
      {children}
    </OkkhorConsumerShell>
  );
}
```

- [ ] **Step 5: Typecheck, lint, dev smoke**

Run: `npm run typecheck`
Expected: no errors.

Run: `npx eslint "src/modules/experience/ui/consumer/account/account-menu.tsx" "src/modules/experience/ui/consumer/consumer-shell.tsx" "app/(okhor)/consumer-shell-server.tsx"`
Expected: no errors.

Run: `npm run dev`, sign in at `http://localhost:3001/home`, click the avatar.
Expected: the menu opens with the plan badge ("Member"/"Free"), the six Hub links, and Sign out; the bell shows the unread count and links to `/account/notifications`.

- [ ] **Step 6: Commit**

```bash
git add src/modules/experience/ui/consumer/account/account-menu.tsx src/modules/experience/ui/consumer/index.ts src/modules/experience/ui/consumer/consumer-shell.tsx "app/(okhor)/consumer-shell-server.tsx"
git commit -m "feat(account): add shell account menu and notification count badge"
```

---

### Task 5: `/account/preferences`

**Files:**
- Create: `app/(okhor)/account/preferences/page.tsx`

**Interfaces:**
- Consumes: `getSettingsViewer`, `getLocale`, `t`, `getPreferences`, `SettingsWorkbench` (+ its `labels`), `SettingsNav` is **not** used (the Hub nav replaces it).
- Produces: the functional Preferences tab (appearance / accessibility / language), reusing the existing `PATCH /api/settings` contract.

- [ ] **Step 1: Write the page**

Port the label mapping from `app/settings/page.tsx` verbatim (same keys), dropping `SettingsNav` and the Stitch markup:

```tsx
// app/(okhor)/account/preferences/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { getPreferences } from "@/src/modules/settings/application/settings-service";
import { SettingsWorkbench } from "@/src/modules/settings/ui/settings-workbench";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Preferences · Okkhor" };

/** The Hub Preferences tab: appearance, accessibility, notifications, and language. */
export default async function AccountPreferencesPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fpreferences");
  }

  const locale = await getLocale();
  const preferences = await getPreferences(viewer.actor);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">{t(locale, "account.page.preferences.title")}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{t(locale, "account.page.preferences.lead")}</p>
      </header>

      <SettingsWorkbench
        initialDisplayName={viewer.user.displayName}
        initialEmail={viewer.user.email}
        initialPreferences={preferences}
        labels={{
          statusDefault: t(locale, "settings.workbench.statusDefault"),
          statusDiscarded: t(locale, "settings.workbench.statusDiscarded"),
          errorProfile: t(locale, "settings.workbench.errorProfile"),
          errorPreferences: t(locale, "settings.workbench.errorPreferences"),
          statusSaved: t(locale, "settings.workbench.statusSaved"),
          errorSave: t(locale, "settings.workbench.errorSave"),
          fullName: t(locale, "settings.workbench.fullName"),
          fullNamePlaceholder: t(locale, "settings.workbench.fullNamePlaceholder"),
          emailAddress: t(locale, "settings.workbench.emailAddress"),
          emailPlaceholder: t(locale, "settings.workbench.emailPlaceholder"),
          emailHint: t(locale, "settings.workbench.emailHint"),
          appearanceTitle: t(locale, "settings.workbench.appearanceTitle"),
          themeLabel: t(locale, "settings.workbench.themeLabel"),
          themeDark: t(locale, "settings.workbench.themeDark"),
          themeLight: t(locale, "settings.workbench.themeLight"),
          themeSystem: t(locale, "settings.workbench.themeSystem"),
          fontScaleLabel: t(locale, "settings.workbench.fontScaleLabel"),
          fontScaleCompact: t(locale, "settings.workbench.fontScaleCompact"),
          fontScaleSpacious: t(locale, "settings.workbench.fontScaleSpacious"),
          notificationsTitle: t(locale, "settings.workbench.notificationsTitle"),
          emailDispatchLabel: t(locale, "settings.workbench.emailDispatchLabel"),
          emailDispatchDescription: t(locale, "settings.workbench.emailDispatchDescription"),
          systemPushLabel: t(locale, "settings.workbench.systemPushLabel"),
          systemPushDescription: t(locale, "settings.workbench.systemPushDescription"),
          weeklyRoundupsLabel: t(locale, "settings.workbench.weeklyRoundupsLabel"),
          weeklyRoundupsDescription: t(locale, "settings.workbench.weeklyRoundupsDescription"),
          accessibilityTitle: t(locale, "settings.workbench.accessibilityTitle"),
          screenReaderLabel: t(locale, "settings.workbench.screenReaderLabel"),
          screenReaderDescription: t(locale, "settings.workbench.screenReaderDescription"),
          discard: t(locale, "settings.workbench.discard"),
          saving: t(locale, "settings.workbench.saving"),
          save: t(locale, "settings.workbench.save"),
        }}
      />
    </section>
  );
}
```

- [ ] **Step 2: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, visit `http://localhost:3001/account/preferences`, change the theme, Save.
Expected: "Archive settings saved." and the shell theme updates.

```bash
git add "app/(okhor)/account/preferences/page.tsx"
git commit -m "feat(account): add /account/preferences backed by existing settings API"
```

---

### Task 6: `/account/security`

**Files:**
- Create: `app/(okhor)/account/security/page.tsx`

**Interfaces:**
- Consumes: `getSettingsViewer`, `getLocale`, `t`, `listActiveSessions({ id }, sessionId)`, `SecurityWorkbench` (`sessions` prop; default English labels match today's `/settings/security`).
- Produces: the Security tab (password change + active sessions). WP2 adds device names/types, revoke-all, and login history here.

- [ ] **Step 1: Write the page**

```tsx
// app/(okhor)/account/security/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";
import { SecurityWorkbench } from "@/src/modules/identity/ui/security-workbench";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Security · Okkhor" };

/** The Hub Security tab: password change and the signed-in session list. */
export default async function AccountSecurityPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fsecurity");
  }

  const locale = await getLocale();
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">{t(locale, "account.page.security.title")}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{t(locale, "account.page.security.lead")}</p>
      </header>

      <SecurityWorkbench sessions={sessions} />
    </section>
  );
}
```

- [ ] **Step 2: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, visit `http://localhost:3001/account/security`, sign out a non-current session.
Expected: "That session has been signed out." and the list refreshes.

```bash
git add "app/(okhor)/account/security/page.tsx"
git commit -m "feat(account): add /account/security backed by existing password and session APIs"
```

---

### Task 7: `/account/devices` (interim list)

**Files:**
- Create: `src/modules/experience/ui/consumer/account/account-devices-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/index.ts`
- Create: `app/(okhor)/account/devices/page.tsx`

**Interfaces:**
- Consumes: `ActiveSessionSummary`, `AccountDevicesLabels`, `DELETE /api/auth/sessions/[id]`.
- Produces: `AccountDevicesScreen({ sessions, labels })`. This is the **interim** devices tab; WP2 replaces it with device names/types, revoke-all, and login history.

- [ ] **Step 1: Write the island**

```tsx
// src/modules/experience/ui/consumer/account/account-devices-screen.tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ActiveSessionSummary } from "@/src/modules/identity/domain/auth-types";

import type { AccountDevicesLabels } from "./account-labels";

function formatDay(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * The interim `/account/devices` list: the member's active sessions with per-session sign-out.
 * WP2 replaces this with device types, names, "sign out of all devices", and login history.
 */
export function AccountDevicesScreen({
  sessions,
  labels,
}: {
  sessions: ActiveSessionSummary[];
  labels: AccountDevicesLabels;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  async function revoke(sessionId: string) {
    setBusyId(sessionId);

    try {
      const response = await fetch(`/api/auth/sessions/${sessionId}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.signOutFailed);
      }

      setStatus({ tone: "success", message: labels.signedOut });
      router.refresh();
    } catch (error) {
      setStatus({ tone: "error", message: error instanceof Error ? error.message : labels.signOutFailed });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {status && (
        <p role="status" className={`text-sm ${status.tone === "success" ? "text-primary" : "text-tertiary"}`}>
          {status.message}
        </p>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">{labels.activeSessions}</h2>

        {sessions.length === 0 ? (
          <p className="text-sm text-on-surface-variant">{labels.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant/20">
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <strong className="block text-sm text-on-surface">
                    {labels.started.replace("{date}", formatDay(session.createdAt))}
                    {session.isCurrent ? ` · ${labels.thisDevice}` : ""}
                  </strong>
                  <span className="text-xs text-on-surface-variant">
                    {labels.expires.replace("{date}", formatDay(session.expiresAt))}
                    {session.lastSeenAt ? ` · ${labels.lastSeen.replace("{date}", formatDay(session.lastSeenAt))}` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void revoke(session.id)}
                  disabled={busyId !== null}
                  className="shrink-0 px-3 py-1.5 rounded-xl border border-outline-variant/30 text-xs font-bold text-on-surface-variant hover:text-on-surface disabled:opacity-60"
                >
                  {labels.signOut}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
```

- [ ] **Step 2: Export it**

In `src/modules/experience/ui/consumer/index.ts`, add:

```ts
export { AccountDevicesScreen } from "./account/account-devices-screen";
export type { AccountDevicesLabels } from "./account/account-labels";
```

- [ ] **Step 3: Write the page**

```tsx
// app/(okhor)/account/devices/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { AccountDevicesScreen, type AccountDevicesLabels } from "@/src/modules/experience/ui/consumer";
import { listActiveSessions } from "@/src/modules/identity/application/auth-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Devices · Okkhor" };

/** The interim Hub Devices tab. WP2 extends this with device types, revoke-all, and history. */
export default async function AccountDevicesPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fdevices");
  }

  const locale = await getLocale();
  const sessions = await listActiveSessions({ id: viewer.user.id }, viewer.sessionId);

  const labels: AccountDevicesLabels = {
    activeSessions: t(locale, "account.devices.activeSessions"),
    started: t(locale, "account.devices.started"),
    expires: t(locale, "account.devices.expires"),
    lastSeen: t(locale, "account.devices.lastSeen"),
    thisDevice: t(locale, "account.devices.thisDevice"),
    signOut: t(locale, "account.devices.signOut"),
    signedOut: t(locale, "account.devices.signedOut"),
    signOutFailed: t(locale, "account.devices.signOutFailed"),
    empty: t(locale, "account.devices.empty"),
  };

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">{t(locale, "account.page.devices.title")}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{t(locale, "account.page.devices.lead")}</p>
      </header>

      <AccountDevicesScreen sessions={sessions} labels={labels} />
    </section>
  );
}
```

- [ ] **Step 4: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, visit `http://localhost:3001/account/devices` in both locales.
Expected: sessions render with "This device" marked; labels switch with the locale.

```bash
git add src/modules/experience/ui/consumer/account/account-devices-screen.tsx src/modules/experience/ui/consumer/index.ts "app/(okhor)/account/devices/page.tsx"
git commit -m "feat(account): add /account/devices with interim session list"
```

---

### Task 8: `/account/profile`

**Files:**
- Create: `app/(okhor)/account/profile/page.tsx`

**Interfaces:**
- Consumes: `getSettingsViewer`, `getLocale`, `t`, `getPublicProfile`, `listContentItems`, `listThreadsByAuthor`, `countSavedItems`, `ProfileCard`, `EmailSettingsForm`, `PhoneEnrollmentForm`, `ContentItemList`, `ThreadList`.
- Produces: the functional Profile tab (relocated from `/profile`). WP4 redesigns it.

- [ ] **Step 1: Write the page**

Relocate the composition of `app/profile/page.tsx` under the Hub, using `getSettingsViewer` (equivalent viewer) and `t(locale, "account.page.profile.title")` as the heading:

```tsx
// app/(okhor)/account/profile/page.tsx
import Link from "next/link";
import { redirect } from "next/navigation";

import { listThreadsByAuthor } from "@/src/modules/community/application/community-service";
import { ThreadList } from "@/src/modules/community/ui/thread-list";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { ContentItemList, type ContentItemListLabels } from "@/src/modules/content/ui/content-views";
import { t } from "@/src/modules/experience/i18n";
import { getPublicProfile } from "@/src/modules/identity/application/auth-service";
import { EmailSettingsForm } from "@/src/modules/identity/ui/email-settings-form";
import { PhoneEnrollmentForm } from "@/src/modules/identity/ui/phone-enrollment-form";
import { ProfileCard } from "@/src/modules/identity/ui/profile-card";
import { countSavedItems } from "@/src/modules/library/application/library-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Profile · Okkhor" };

/** The Hub Profile tab (relocated from `/profile`). WP4 restyles it. */
export default async function AccountProfilePage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const memberId = viewer.user.id;
  const locale = await getLocale();
  const [profile, items, threads, savedCount] = await Promise.all([
    getPublicProfile(memberId),
    listContentItems({ id: memberId, roles: viewer.user.roles }),
    listThreadsByAuthor(memberId, { limit: 20 }),
    countSavedItems({ id: memberId, roles: viewer.user.roles }),
  ]);

  if (!profile) {
    redirect("/auth?next=%2Faccount%2Fprofile");
  }

  const contentListLabels: ContentItemListLabels = {
    empty: t(locale, "content.empty"),
    readSummary: t(locale, "content.readSummary"),
    openInStudio: t(locale, "content.openInStudio"),
  };

  return (
    <section className="max-w-4xl flex flex-col gap-6">
      <header>
        <h1 className="font-headline text-2xl font-bold text-on-surface">{t(locale, "account.page.profile.title")}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{t(locale, "account.page.profile.lead")}</p>
      </header>

      <ProfileCard labels={{ memberSince: t(locale, "identity.profileCard.memberSince") }} profile={profile} />

      <div>
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">
          {t(locale, "identity.profile.accountTitle")}
        </h2>
        <div className="flex flex-col gap-4">
          <EmailSettingsForm
            initialEmail={viewer.user.email}
            labels={{
              statusSet: t(locale, "identity.emailForm.statusSet"),
              statusUnset: t(locale, "identity.emailForm.statusUnset"),
              errorUpdate: t(locale, "identity.emailForm.errorUpdate"),
              saved: t(locale, "identity.emailForm.saved"),
              cleared: t(locale, "identity.emailForm.cleared"),
              fieldEmail: t(locale, "identity.emailForm.fieldEmail"),
              saving: t(locale, "identity.emailForm.saving"),
              save: t(locale, "identity.emailForm.save"),
            }}
          />
          <PhoneEnrollmentForm
            initialPhoneNumber={viewer.user.phoneNumber}
            initialVerified={Boolean(viewer.user.phoneVerifiedAt)}
            labels={{
              fieldPhone: t(locale, "identity.phoneForm.fieldPhone"),
              statusNone: t(locale, "identity.phoneForm.statusNone"),
              statusUnverified: t(locale, "identity.phoneForm.statusUnverified"),
              statusVerified: t(locale, "identity.phoneForm.statusVerified"),
              send: t(locale, "identity.phoneForm.send"),
              sending: t(locale, "identity.phoneForm.sending"),
              fieldCode: t(locale, "identity.phoneForm.fieldCode"),
              confirm: t(locale, "identity.phoneForm.confirm"),
              confirming: t(locale, "identity.phoneForm.confirming"),
              resend: t(locale, "identity.phoneForm.resend"),
              resendIn: t(locale, "identity.phoneForm.resendIn"),
              resent: t(locale, "identity.phoneForm.resent"),
              change: t(locale, "identity.phoneForm.change"),
              remove: t(locale, "identity.phoneForm.remove"),
              removing: t(locale, "identity.phoneForm.removing"),
              invalid: t(locale, "identity.phoneForm.invalid"),
              requestFailed: t(locale, "identity.phoneForm.requestFailed"),
              saved: t(locale, "identity.phoneForm.saved"),
              savedVerified: t(locale, "identity.phoneForm.savedVerified"),
            }}
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-headline text-sm font-bold text-on-surface">
            {t(locale, "identity.profile.libraryTitle")}
          </h2>
          <Link className="text-xs font-bold text-primary" href="/library">
            {savedCount === 1
              ? t(locale, "identity.profile.savedOne", { count: savedCount })
              : t(locale, "identity.profile.savedOther", { count: savedCount })}
          </Link>
        </div>
      </div>

      <div>
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">
          {t(locale, "identity.profile.researchItemsTitle")}
        </h2>
        <ContentItemList
          emptyMessage={t(locale, "identity.profile.emptyResearch")}
          items={items}
          labels={contentListLabels}
          locale={locale}
          showStatus
        />
      </div>

      <div>
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">
          {t(locale, "identity.profile.threadsTitle")}
        </h2>
        <ThreadList emptyMessage={t(locale, "identity.profile.emptyThreads")} threads={threads} />
      </div>
    </section>
  );
}
```

- [ ] **Step 2: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, visit `http://localhost:3001/account/profile`.
Expected: profile card, email + phone forms, library count, authored items, and threads render.

```bash
git add "app/(okhor)/account/profile/page.tsx"
git commit -m "feat(account): add /account/profile relocated from legacy profile"
```

---

### Task 9: `/account/plan`

**Files:**
- Create: `app/(okhor)/account/plan/page.tsx`

**Interfaces:**
- Consumes: `getSettingsViewer`, `getLocale`, `t`, `getMembershipState(viewer.user.id)`, `MEMBERSHIP_PLANS`, `BillingScreen`.
- Produces: the Plan & billing tab. WP2 replaces the term list with the tier × term catalog and adds the usage matrix.

- [ ] **Step 1: Write the page**

```tsx
// app/(okhor)/account/plan/page.tsx
import { redirect } from "next/navigation";

import { t } from "@/src/modules/experience/i18n";
import { getMembershipState } from "@/src/modules/membership/application/membership-service";
import { MEMBERSHIP_PLANS } from "@/src/modules/membership/domain/membership-plans";
import { BillingScreen } from "@/src/modules/membership/ui/billing-screen";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

export const dynamic = "force-dynamic";

export const metadata = { title: "Plan & billing · Okkhor" };

/** The Hub Plan tab. WP2 swaps the term list for the tier catalog and adds the usage matrix. */
export default async function AccountPlanPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fplan");
  }

  const locale = await getLocale();
  const state = await getMembershipState(viewer.user.id);

  return (
    <section className="max-w-3xl">
      <header className="mb-6">
        <h1 className="font-headline text-2xl font-bold text-on-surface">{t(locale, "account.page.plan.title")}</h1>
        <p className="text-sm text-on-surface-variant mt-1">{t(locale, "account.page.plan.lead")}</p>
      </header>

      <BillingScreen initialState={state} plans={MEMBERSHIP_PLANS} />
    </section>
  );
}
```

- [ ] **Step 2: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, visit `http://localhost:3001/account/plan`.
Expected: the membership status line and the plan list render.

```bash
git add "app/(okhor)/account/plan/page.tsx"
git commit -m "feat(account): add /account/plan backed by existing billing screen"
```

---

### Task 10: `/account/notifications`

**Files:**
- Create: `app/(okhor)/account/notifications/page.tsx`

**Interfaces:**
- Consumes: `getSettingsViewer`, `getLocale`, `listNotifications`, `NotificationCenterScreen`, `toInboxItems` + `inboxLabels` from `app/(okhor)/inbox/inbox-copy.ts`.
- Produces: the Notifications tab (the inbox relocated). WP3 adds category filters and preferences here.

- [ ] **Step 1: Write the page**

```tsx
// app/(okhor)/account/notifications/page.tsx
import { redirect } from "next/navigation";

import { NotificationCenterScreen } from "@/src/modules/experience/ui/consumer";
import { listNotifications } from "@/src/modules/notifications/application/notification-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";
import { inboxLabels, toInboxItems } from "../../inbox/inbox-copy";

export const dynamic = "force-dynamic";

export const metadata = { title: "Notifications · Okkhor" };

/** The Hub Notifications tab (the inbox, relocated). WP3 adds categories and preferences here. */
export default async function AccountNotificationsPage() {
  const viewer = await getSettingsViewer();

  if (!viewer) {
    redirect("/auth?next=%2Faccount%2Fnotifications");
  }

  const [locale, stored] = await Promise.all([
    getLocale(),
    listNotifications({ id: viewer.user.id }, { limit: 20 }),
  ]);

  const items = toInboxItems(stored, locale);
  const unreadCount = items.filter((item) => !item.read).length;

  return <NotificationCenterScreen items={items} labels={inboxLabels(locale, unreadCount)} />;
}
```

- [ ] **Step 2: Typecheck + dev smoke + commit**

Run: `npm run typecheck`
Expected: no errors.

Run: `npm run dev`, click the shell bell.
Expected: `/account/notifications` renders the grouped feed; "Mark all as read" clears the shell badge after a refresh.

```bash
git add "app/(okhor)/account/notifications/page.tsx"
git commit -m "feat(account): add /account/notifications relocating the inbox"
```

---

### Task 11: Redirect legacy `/settings*` and `/profile`

**Files:**
- Modify: `next.config.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: 308 redirects so the legacy routes land on the Hub. Legacy pages stay in the tree until Phase 5 deletes them.

- [ ] **Step 1: Add the `redirects()` block**

In `next.config.ts`, add a `redirects()` method immediately after `async headers()`:

```ts
  async redirects() {
    return [
      { source: "/settings/security", destination: "/account/security", permanent: true },
      { source: "/settings/billing", destination: "/account/plan", permanent: true },
      { source: "/settings", destination: "/account/preferences", permanent: true },
      { source: "/profile", destination: "/account/profile", permanent: true },
    ];
  },
```

- [ ] **Step 2: Build and verify the redirects**

Run: `npm run build`
Expected: build succeeds (the new routes compile).

Run: `npm run dev` and request each legacy path with redirects disabled:

```powershell
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3001/settings
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3001/settings/security
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3001/settings/billing
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3001/profile
```

Expected: each returns `308` with the matching `/account/*` `redirect_url`.

- [ ] **Step 3: Commit**

```bash
git add next.config.ts
git commit -m "feat(account): redirect legacy settings and profile routes to the hub"
```

---

## Self-Review

**1. Spec coverage (WP1 §3):**

- §3.1 routes — `app/(okhor)/account/` segment (Task 3), `/account` → `/account/profile` (Task 3), and the seven pages: `profile` (Task 8), `plan` (Task 9), `devices` (Task 7), `security` (Task 6), `notifications` (Task 10), `preferences` (Task 5). Layout + `AccountNav` (Tasks 2–3). ✅
- §3.2 shell entry — avatar menu with plan badge, Hub links and Sign out (Task 4); bell gains an unread count and links to `/account/notifications` (Task 4). ✅
- §3.3 design-system consolidation — Hub is additive under `(okhor)`, existing API contracts unchanged, `/settings*` and `/profile` redirected 308 (Task 11); copy localized via the label-prop pattern (Tasks 1, 5–10). ✅
- Deferred to their owning plans, as the spec assigns: the tier catalog and usage matrix (WP2), device types/revoke-all/history (WP2), notification categories and preferences (WP3), profile redesign (WP4). WP1 mounts the current surfaces for these so the Hub is functional now. ✅

**2. Placeholder scan:** every step contains real code, exact paths, and a concrete verification command. No "TBD"/"TODO"/"similar to Task N". The one duplicated surface (device list) is a deliberate, documented interim replacement owned by WP2, not a placeholder.

**3. Type consistency:** `AccountSectionKey` / `ACCOUNT_SECTIONS` defined in Task 1 are consumed unchanged by `AccountNav` (Task 2) and `AccountMenu` (Task 4). `AccountNavLabels`, `AccountMenuLabels`, `AccountDevicesLabels` are defined once in `account-labels.ts` and used by the builders in Task 1, the islands in Tasks 2/4/7, and the pages in Tasks 5–10. `buildAccountNavLabels` (Task 1) is consumed by the layout (Task 3); `buildAccountMenuLabels` (Task 1) by the shell server (Task 4). All endpoint verbs match the live contracts (`POST /api/auth/logout`, `DELETE /api/auth/sessions/[id]`).

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-12-05-account-hub-wp1.md`. Two execution options:

1. **Subagent-Driven (recommended)** — dispatch a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute the tasks in this session with checkpoints for review.

WP2 (Devices & Plans), WP3 (Notifications), and WP4 (Profile) follow the same template as separate plans, per the spec's decomposition.
