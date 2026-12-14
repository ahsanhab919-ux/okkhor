# Netflix-style Page Conversion — Wave 5 Plan (Console)

- **Date:** 2026-12-14
- **Wave:** 5 of 5 — **the final wave**
- **Source spec:** `docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md` (§4.3, §7, §8)
- **Predecessor:** `docs/plans/2026-12-14-netflix-style-page-conversion-wave-4.md` (green gate + browser walk complete)
- **Status:** Authored, awaiting review → execution
- **Outcome:** Presentation-layer restructure only. No route, data, service, gating, migration, or dependency change.

## Summary

Wave 5 adopts the already-proven **dense** treatment on every **console** surface — the staff-facing
Admin Console, Scholar OS, Studio and Owner areas. This is the last wave; after it the whole product
(member + staff) reads as one.

The wave does exactly two things per surface:

1. **Replaces the ad-hoc page header with the shared `HeroFrame` (dense).** Every console screen
   currently renders its own header block — `<div className="mb-6"><span>eyebrow</span><h1>…</h1><p>lead</p></div>`
   or a flex row with a trailing action. `HeroFrame` renders the spec's **compressed hero band**:
   a `<section className="border-b border-outline-variant/25">` holding an 11px uppercase
   `text-primary` eyebrow, **exactly one `h1`**, an optional lead line, and an optional actions row.
2. **Leaves the shells alone.** `AdminConsoleShell`, `ScholarOsShell`, the consumer shell used by
   `/studio`, and the `owner` layout keep their fixed sidebars, top bars and toast chrome. Only the
   inner presentation changes.

Both `HeroFrame` and the action primitives already shipped in **Wave 1**; this wave consumes them. No
new primitive, no new token family, no new runtime dependency.

### The canonical transformation (applies to every task below)

The shared primitive lives at `src/modules/experience/ui/consumer/primitives` and exports
`HeroFrame`. Import it from the barrel and swap the header block for the band:

```tsx
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
```

```tsx
// BEFORE — ad-hoc header (a <div>, an <h1>, a lead <p>, sometimes a right-aligned action)
<div className="mb-6">
  <span className="text-[11px] font-bold uppercase tracking-widest text-primary">Identity Roster</span>
  <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
    User Management
  </h1>
  <p className="text-sm text-on-surface-variant mt-1">
    Inspect registered accounts (projected without phone/email PII) and grant scholar privileges.
  </p>
</div>

// AFTER — compressed hero band
<HeroFrame
  eyebrow="Identity Roster"
  title="User Management"
  lead="Inspect registered accounts (projected without phone/email PII) and grant scholar privileges."
/>
```

Rules for the swap, applied uniformly:

- **One `h1` per surface.** The header's `<h1>` is the band's `title`; delete the old `<h1>`. No
  surface gains or loses a headline.
- **Flex-row heroes keep their action.** A header that right-aligns an action (a "New episode draft"
  button, Export buttons, a status filter, a range toggle) moves that node into the band's
  `actions` prop. `HeroFrame` renders `actions` as a wrapping row under the lead; the band is
  intentionally stacked, not split.
- **Eyebrow colour unifies to `text-primary`.** Two console screens (Overview, Permissions) used a
  `text-tertiary` eyebrow; the band's eyebrow is always `text-primary`. This is the dense contract
  and is intentional.
- **Spacing.** Where the old header carried `mb-6`, pass it through: `<HeroFrame className="mb-6" … />`.
- **Hardcoded English stays hardcoded.** All 22 Admin Console surfaces already use English string
  literals; the wave moves those literals into the band as-is. No i18n is introduced on those
  surfaces.
- **i18n surfaces keep their label props.** Scholar OS, Studio, Owner and the staff auth funnels
  already resolve copy from i18n; the band consumes the same `labels.*` / `t(locale, …)` values.

### Two new i18n keys (parity in the same change)

`HeroFrame` requires an `eyebrow`. Two surfaces have no eyebrow key today, so the wave adds one each —
to **both** `en` and `bn` in the same change (the `tests/unit/i18n.test.ts` parity gate):

| Key | Where added | en | bn |
|---|---|---|---|
| `identity.ownerConsole.eyebrow` | `src/modules/experience/i18n/messages/{en,bn}/identity.ts` | `"OWNER CONSOLE"` | `"ওনার কনসোল"` |
| `shell.scholarOs.creatorStudio.eyebrow` | `src/modules/experience/i18n/messages/{en,bn}/core.ts` | `"CREATOR STUDIO"` | `"ক্রিয়েটর স্টুডিও"` |

Every other eyebrow already exists in `en` and `bn` (Wave 3/4 verified the consumer keys; the
`shell.scholarOs.*` and `identity.ownerConsole.*` keys below are pre-existing).

### Out of scope (stated explicitly)

- **Staff `/auth/*` (`admin`, `owner`, `verify`, `step-up`, `bounce`, `page`) — unchanged.** Spec
  §3.1: *"`/auth*` is already at this bar and is the reference. Nothing about it changes."* The wave
  verifies this in the acceptance walk and touches no auth file.
- **`/admin/*` 308 redirect shims — unchanged.** They render no UI (spec §4.3).
- **Shells — unchanged.** No shell file appears in any `### Files` list below.

## Files

Every file the wave adds or edits, grouped by task. Each task's `### Files` list is its exact diff
boundary.

**Task 1 — Admin Console: overview, users, communications**
- `src/modules/experience/ui/admin-console/admin-overview-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-users-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-communications-screen.tsx`
- `tests/integration/admin-console-screens.test.tsx`

**Task 2 — Admin Console: content, episodes, scholars**
- `src/modules/experience/ui/admin-console/admin-content-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-episodes-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-scholars-screen.tsx`
- `tests/integration/admin-console-screens.test.tsx`
- `tests/integration/admin-episodes-page.test.tsx`

**Task 3 — Admin Console: community queue, reports, thread, tasks, payments**
- `src/modules/experience/ui/admin-console/admin-community-screens.tsx`
- `src/modules/experience/ui/admin-console/admin-tasks-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-payments-screen.tsx`
- `tests/integration/admin-console-community.test.tsx`
- `tests/integration/admin-console-screens.test.tsx`

**Task 4 — Admin Console: ops screens (upload, analytics, settings, permissions)**
- `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`
- `tests/integration/admin-console-screens.test.tsx`
- `tests/integration/admin-settings-page.test.tsx`

**Task 5 — Admin Console: inline server-page heroes**
- `app/(staff)/admin-console/content/[id]/page.tsx`
- `app/(staff)/admin-console/scholars/[id]/page.tsx`
- `app/(staff)/admin-console/upload/[id]/page.tsx`
- `app/(staff)/admin-console/membership-payments/page.tsx`
- `app/(staff)/admin-console/video/page.tsx`
- `app/(staff)/admin-console/curriculum/page.tsx`
- `app/(staff)/admin-console/ai/page.tsx`
- `tests/integration/admin-console-content-review.test.tsx`
- `tests/integration/admin-console-scholars-review.test.tsx`
- `tests/integration/media-pages.test.tsx`
- `tests/integration/video-pages.test.tsx`
- `tests/integration/curriculum-pages.test.tsx`

**Task 6 — Scholar OS screens**
- `src/modules/experience/ui/scholar-os/analytics-screen.tsx`
- `src/modules/experience/ui/scholar-os/creator-studio-screen.tsx`
- `src/modules/experience/ui/scholar-os/repository-screen.tsx`
- `src/modules/experience/ui/scholar-os/wallet-screen.tsx`
- `src/modules/experience/ui/scholar-os/revenue-screen.tsx`
- `src/modules/experience/ui/scholar-os/permissions-screen.tsx`
- `app/(staff)/scholar-os/scholar-os-copy.ts`
- `src/modules/experience/i18n/messages/en/core.ts`
- `src/modules/experience/i18n/messages/bn/core.ts`
- `tests/integration/scholar-os-workspace-screens.test.tsx`
- `tests/integration/scholar-os-analytics.test.tsx`

**Task 7 — Studio pages + Owner screen**
- `app/(staff)/studio/page.tsx`
- `app/(staff)/studio/[id]/page.tsx`
- `app/(staff)/studio/new/page.tsx`
- `src/modules/experience/ui/owner/owner-staff-screen.tsx`
- `app/(staff)/owner/page.tsx`
- `src/modules/experience/i18n/messages/en/identity.ts`
- `src/modules/experience/i18n/messages/bn/identity.ts`
- `tests/integration/studio-pages.test.tsx`

---

## Task 1 — Admin Console: overview, users, communications

### Files
- `src/modules/experience/ui/admin-console/admin-overview-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-users-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-communications-screen.tsx`
- `tests/integration/admin-console-screens.test.tsx`

### Context
Three screens whose headers sit above card grids. Each header is the simple `mb-6` div form (no
right-aligned action). `AdminOverviewConsoleScreen`'s eyebrow is `text-tertiary` today; the band
unifies it to `text-primary`.

### Changes

**`admin-overview-screen.tsx`** — add the primitives import; replace the `mb-6` header block
(lines 38–49) with:

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Platform Command Center"
  title="Admin Overview"
  lead="Live operational snapshot across Okkhor identity, editorial review, R2 media, community moderation, BDT revenue ledger, and operational readiness."
/>
```

**`admin-users-screen.tsx`** — same swap (lines 73–84):

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Identity Roster"
  title="User Management"
  lead="Inspect registered accounts (projected without phone/email PII) and grant scholar privileges."
/>
```

**`admin-communications-screen.tsx`** — same swap (lines 106–117):

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Broadcast Center"
  title="Platform Communications"
  lead="Compose platform-wide announcements and broadcasts to the Okkhor membership."
/>
```

> Confirm the communications lead text against the current literal before replacing; keep the
> existing sentence verbatim.

### Test
Extend the existing "renders all 11 Admin Console screens…" case in
`tests/integration/admin-console-screens.test.tsx`: inside the `for (const entry of screens)` loop,
after the existing heading assertion, add the dense-band assertion:

```tsx
expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
expect(
  screen.getByRole("heading", { level: 1 }).closest("section")?.className,
).toContain("border-b");
```

This proves every console surface carries exactly one `h1` inside the bordered band. Confirm red
first (the current headers are `<div>`s with no `border-b`), then green after the swap.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/integration/admin-console-screens.test.tsx
```

---

## Task 2 — Admin Console: content, episodes, scholars

### Files
- `src/modules/experience/ui/admin-console/admin-content-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-episodes-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-scholars-screen.tsx`
- `tests/integration/admin-console-screens.test.tsx`
- `tests/integration/admin-episodes-page.test.tsx`

### Context
`admin-content-screen.tsx` (lines 148–176) and `admin-episodes-screen.tsx` (lines 417–441) are
**flex-row** heroes — eyebrow + `h1` + lead on the left, a control on the right (a status filter
`select`; a "New episode draft" button). Their control moves into the band's `actions`.
`admin-scholars-screen.tsx` (lines 71–81) is the simple `mb-6` form.

### Changes

**`admin-content-screen.tsx`** — replace the flex-row header with:

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Editorial Pipeline"
  title="Content Review & Publishing"
  lead="Review submitted research summaries, approve or request changes, and schedule publication to the public archive."
  actions={/* the existing status-filter <select> node, moved here unchanged */}
/>
```

**`admin-episodes-screen.tsx`** — replace the flex-row header with:

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Episode Studio"
  title="Paper-backed episodes"
  lead="Draft, review, and publish paper-backed video episodes." // keep the current literal verbatim
  actions={/* the existing "New episode draft" button node, moved here unchanged */}
/>
```

**`admin-scholars-screen.tsx`** — the simple swap (lines 71–81):

```tsx
<HeroFrame
  className="mb-6"
  eyebrow="Credentials Verification"
  title="Scholar Verification Queue"
  lead="Review scholar credential submissions and approve, reject, or request more evidence."
/>
```

> The two `actions` nodes carry interactive state/handlers; move the **exact** existing elements
> (with their `onClick`/`value`/`onChange`) into the prop — do not re-author them.

### Test
- `tests/integration/admin-console-screens.test.tsx`: the Task-1 single-`h1`/`border-b` loop
  assertion now also covers `/content`, `/scholars` (and `/upload`, `/payments`, `/analytics`,
  `/tasks`, `/permissions`, `/settings` once Tasks 3–4 land — the same loop serves all of them).
- `tests/integration/admin-episodes-page.test.tsx`: add the same three-line band assertion after its
  heading check.
- For the `actions` move, the existing "New episode draft" / status-filter assertions in
  `admin-episodes-page.test.tsx` must still pass unchanged — that is the guard that the control moved
  without losing behaviour.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/integration/admin-console-screens.test.tsx tests/integration/admin-episodes-page.test.tsx
```

---

## Task 3 — Admin Console: community queue, reports, thread, tasks, payments

### Files
- `src/modules/experience/ui/admin-console/admin-community-screens.tsx`
- `src/modules/experience/ui/admin-console/admin-tasks-screen.tsx`
- `src/modules/experience/ui/admin-console/admin-payments-screen.tsx`
- `tests/integration/admin-console-community.test.tsx`
- `tests/integration/admin-console-screens.test.tsx`

### Context
`admin-community-screens.tsx` holds **three** screens in one file — `AdminCommunityConsoleScreen`
("Community Queue"), `AdminCommunityReportsConsoleScreen` ("Report Queue"), and
`AdminCommunityThreadConsoleScreen` (thread title) — each a flex-row hero with a "View reports" /
"Back to queue" link on the right. `admin-tasks-screen.tsx` (lines 172–183) is the simple form.
`admin-payments-screen.tsx` (lines 124–165) is a flex row with Export CSV / Export Statement buttons.

### Changes
Apply the canonical swap to all five headers:

```tsx
// AdminCommunityConsoleScreen
<HeroFrame className="mb-6" eyebrow="Moderation" title="Community Queue"
  lead="Review flagged threads and replies and take moderation action."
  actions={/* existing "View reports" link */} />

// AdminCommunityReportsConsoleScreen
<HeroFrame className="mb-6" eyebrow="Moderation" title="Report Queue"
  lead="Triage member-submitted reports against community guidelines."
  actions={/* existing "Back to queue" link */} />

// AdminCommunityThreadConsoleScreen
<HeroFrame className="mb-6" eyebrow="Moderation" title={thread.title}
  lead={/* existing "by author · timestamp" literal, unchanged */}
  actions={/* existing "Back to queue" link */} />

// AdminTasksConsoleScreen
<HeroFrame className="mb-6" eyebrow="Editorial & Operations Workflow" title="Task Delegation"
  lead="Assign and track operational tasks across the governance team." />

// AdminPaymentsConsoleScreen
<HeroFrame className="mb-6" eyebrow="Financial Operations" title="Payments & Revenue Ledger"
  lead="Inspect settled and pending BDT revenue and reconcile the ledger."
  actions={/* the existing Export CSV + Export Statement buttons, unchanged */} />
```

> Replace each `lead` with the surface's **current** literal verbatim; the strings above are the
> intended copy, not a licence to reword.

### Test
- `tests/integration/admin-console-community.test.tsx`: add the single-`h1`/`border-b` assertion for
  each of the three community screens it renders.
- `tests/integration/admin-console-screens.test.tsx`: the shared loop already covers `/tasks` and
  `/payments`; its assertion now holds for them too.
- The `actions` move is guarded by the existing "View reports" / "Back to queue" / Export assertions
  still resolving.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/integration/admin-console-community.test.tsx tests/integration/admin-console-screens.test.tsx
```

---

## Task 4 — Admin Console: ops screens (upload, analytics, settings, permissions)

### Files
- `src/modules/experience/ui/admin-console/admin-ops-screens.tsx`
- `tests/integration/admin-console-screens.test.tsx`
- `tests/integration/admin-settings-page.test.tsx`

### Context
`admin-ops-screens.tsx` holds four screens. `AdminUploadConsoleScreen` (flex row + upload button) and
`AdminPermissionsConsoleScreen` (flex row + "Manage Member Roles" button, `text-tertiary` eyebrow) are
flex heroes; `AdminAnalyticsConsoleScreen` and `AdminSettingsConsoleScreen` are the simple form.

### Changes

```tsx
// AdminUploadConsoleScreen
<HeroFrame className="mb-6" eyebrow="Cloudflare R2 Ingestion (ADR-003)" title="Bulk Media Upload"
  lead="Ingest and track R2 media batches for editorial publishing."
  actions={/* existing upload button */} />

// AdminAnalyticsConsoleScreen
<HeroFrame className="mb-6" eyebrow="Cross-Domain Telemetry" title="Platform Analytics"
  lead="Cross-domain telemetry across identity, content, media and revenue." />

// AdminSettingsConsoleScreen
<HeroFrame className="mb-6" eyebrow="Runtime & Predictive Operations (ADR-008)"
  title="System Settings & Operational Readiness"
  lead="Runtime configuration, predictive operations and operational readiness." />

// AdminPermissionsConsoleScreen
<HeroFrame className="mb-6" eyebrow="Access Control & Governance" title="Permissions & RBAC Policy"
  lead="Review role assignments and the staff scope matrix."
  actions={/* existing "Manage Member Roles" button */} />
```

> Replace each `lead` with the current literal verbatim.

### Test
- `tests/integration/admin-console-screens.test.tsx`: the shared loop's band assertion now also
  covers `/upload`, `/analytics`, `/settings`, `/permissions`. With Tasks 1–4 landed, **all 11**
  console screens in that loop assert one `h1` inside a `border-b` section.
- `tests/integration/admin-settings-page.test.tsx`: add the same band assertion after its heading
  check.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/integration/admin-console-screens.test.tsx tests/integration/admin-settings-page.test.tsx
```

---

## Task 5 — Admin Console: inline server-page heroes

### Files
- `app/(staff)/admin-console/content/[id]/page.tsx`
- `app/(staff)/admin-console/scholars/[id]/page.tsx`
- `app/(staff)/admin-console/upload/[id]/page.tsx`
- `app/(staff)/admin-console/membership-payments/page.tsx`
- `app/(staff)/admin-console/video/page.tsx`
- `app/(staff)/admin-console/curriculum/page.tsx`
- `app/(staff)/admin-console/ai/page.tsx`
- `tests/integration/admin-console-content-review.test.tsx`
- `tests/integration/admin-console-scholars-review.test.tsx`
- `tests/integration/media-pages.test.tsx`
- `tests/integration/video-pages.test.tsx`
- `tests/integration/curriculum-pages.test.tsx`

### Context
Seven **server-component** pages render their hero inline (no separate screen file). Detail pages
(`content/[id]`, `scholars/[id]`, `upload/[id]`) are flex rows with a status badge in the eyebrow slot,
a dynamic `h1` (item / applicant / batch title) and a "Back to …" link. `membership-payments`,
`video`, `curriculum` and `ai` are `mb-6` divs; `video` and `curriculum` carry status-count badges on
the right.

Because these are server components, `HeroFrame` (a plain component with no `"use client"`) is
imported the same way.

### Changes

**`content/[id]/page.tsx`** (lines 86–112):

```tsx
<HeroFrame
  className="mb-6"
  eyebrow={/* existing "Content Review" / status literal */}
  title={/* the item title currently in <h1> */}
  lead={/* the existing submitted-date / status lead literal */}
  actions={<SecondaryAction href="/admin-console/content">Back to the queue</SecondaryAction>}
/>
```

**`scholars/[id]/page.tsx`** (lines 78–99): same shape — `eyebrow` = the existing status text,
`title` = applicant name, `lead` = the existing submitted line, `actions` = the existing "Back to the
queue" link.

**`upload/[id]/page.tsx`** (lines 79–102): `eyebrow` = the existing status/created text, `title` =
batch label, `lead` = the existing line, `actions` = the existing "Back to ingestion" link.

**`membership-payments/page.tsx`** (lines 39–50):

```tsx
<HeroFrame className="mb-6" eyebrow="Administration" title="Membership Payments"
  lead={/* existing lead literal */} />
```

**`video/page.tsx`** (lines 42–63): `eyebrow="Administration"`, `title="Video Studio"`, lead as-is,
and the existing Published / Drafts / In Review badges moved into `actions`.

**`curriculum/page.tsx`** (lines 42–63): `eyebrow="Administration"`, `title="Curriculum Control"`,
lead as-is, and the existing Published / Drafts badges moved into `actions`.

**`ai/page.tsx`** (lines 93–104):

```tsx
<HeroFrame className="mb-6" eyebrow="Administration" title="AI Summarization"
  lead={/* existing lead literal */} />
```

Import for each page:

```tsx
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
```

> `SecondaryAction` is only needed on the three detail pages for the "Back to …" link; the list pages
> need `HeroFrame` only. Keep each existing "Back to …" as a `<SecondaryAction href=…>` so the band
> stays on the one-primary contract (a back link is never the blue primary).

### Test
Add the three-line single-`h1`/`border-b` assertion to the existing render tests that already exercise
these pages:
- `admin-console-content-review.test.tsx` and `admin-console-scholars-review.test.tsx` — the detail
  review pages.
- `media-pages.test.tsx` — the `upload/[id]` and `membership-payments` surfaces.
- `video-pages.test.tsx`, `curriculum-pages.test.tsx` — the studio pages.

Each test already asserts the surface's heading; append:

```tsx
expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
expect(screen.getByRole("heading", { level: 1 }).closest("section")?.className).toContain("border-b");
```

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/integration/admin-console-content-review.test.tsx tests/integration/admin-console-scholars-review.test.tsx tests/integration/media-pages.test.tsx tests/integration/video-pages.test.tsx tests/integration/curriculum-pages.test.tsx
```

---

## Task 6 — Scholar OS screens

### Files
- `src/modules/experience/ui/scholar-os/analytics-screen.tsx`
- `src/modules/experience/ui/scholar-os/creator-studio-screen.tsx`
- `src/modules/experience/ui/scholar-os/repository-screen.tsx`
- `src/modules/experience/ui/scholar-os/wallet-screen.tsx`
- `src/modules/experience/ui/scholar-os/revenue-screen.tsx`
- `src/modules/experience/ui/scholar-os/permissions-screen.tsx`
- `app/(staff)/scholar-os/scholar-os-copy.ts`
- `src/modules/experience/i18n/messages/en/core.ts`
- `src/modules/experience/i18n/messages/bn/core.ts`
- `tests/integration/scholar-os-workspace-screens.test.tsx`
- `tests/integration/scholar-os-analytics.test.tsx`

### Context
Six client screens, each rendering a flex-row hero from its `labels` prop. Five already carry
`labels.eyebrow`; **creator-studio has none** (it renders "Secure Vault" / "End-to-end encrypted"
badges in the eyebrow slot). The band consumes `labels.eyebrow`, so creator-studio gains one.

### Changes

**`app/(staff)/scholar-os/scholar-os-copy.ts`** — add `eyebrow` to `creatorStudioLabels`:

```ts
export function creatorStudioLabels(locale: Locale): ScholarOsCreatorStudioLabels {
  return {
    eyebrow: t(locale, "shell.scholarOs.creatorStudio.eyebrow"),
    secureVault: t(locale, "shell.scholarOs.creatorStudio.secureVault"),
    // …rest unchanged
  };
}
```

**`src/modules/experience/i18n/messages/en/core.ts`** and **`…/bn/core.ts`** — add the twin key beside
the other `shell.scholarOs.creatorStudio.*` keys:

```ts
"shell.scholarOs.creatorStudio.eyebrow": "CREATOR STUDIO",   // en
"shell.scholarOs.creatorStudio.eyebrow": "ক্রিয়েটর স্টুডিও",   // bn
```

**Each screen** — add `import { HeroFrame } from "../primitives";` (Scholar OS screens sit beside the
consumer primitives under `experience/ui/`; confirm the correct relative path — the consumer barrel is
`../consumer/primitives` if a sibling `../primitives` barrel does not exist) and swap:

```tsx
// analytics-screen.tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead}
  actions={/* existing range toggle + Export report button */} />

// creator-studio-screen.tsx — badges fold away; the band carries the eyebrow
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead}
  actions={/* existing Discard + Publish buttons */} />

// repository-screen.tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead}
  actions={/* existing "New Research" button */} />

// wallet-screen.tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead}
  actions={/* existing Export CSV + Export Statement buttons */} />

// revenue-screen.tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead} />

// permissions-screen.tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.title} lead={labels.lead}
  actions={/* existing "Manage Security" button */} />
```

> For creator-studio, the "Secure Vault" / "End-to-end encrypted" badges are **not** moved into the
> band; they belong in the form body. Leave them where the form renders them, minus the eyebrow slot.

### Test
- `tests/integration/scholar-os-workspace-screens.test.tsx`: it renders the workspace screens; add the
  single-`h1`/`border-b` assertion per screen.
- `tests/integration/scholar-os-analytics.test.tsx`: add the same for analytics.
- The i18n parity gate `tests/unit/i18n.test.ts` must stay green — it fails if `en` gains the
  creator-studio eyebrow without the `bn` twin.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/unit/i18n.test.ts tests/integration/scholar-os-workspace-screens.test.tsx tests/integration/scholar-os-analytics.test.tsx
```

---

## Task 7 — Studio pages + Owner screen

### Files
- `app/(staff)/studio/page.tsx`
- `app/(staff)/studio/[id]/page.tsx`
- `app/(staff)/studio/new/page.tsx`
- `src/modules/experience/ui/owner/owner-staff-screen.tsx`
- `app/(staff)/owner/page.tsx`
- `src/modules/experience/i18n/messages/en/identity.ts`
- `src/modules/experience/i18n/messages/bn/identity.ts`
- `tests/integration/studio-pages.test.tsx`

### Context
The three Studio pages are server components with an inline `<header>` hero (eyebrow `t(locale,
"studio.eyebrow")` + `t(locale, "studio.*.title")` + `t(locale, "studio.*.lead")`), each with a
right-aligned link ("New item" / "Back to studio"). The Owner screen is a client component whose
header is just an `h1` + lead (no eyebrow) — it gains `eyebrow` from a new key.

### Changes

**`app/(staff)/studio/page.tsx`** (lines 22–40):

```tsx
<HeroFrame
  className="mb-6"
  eyebrow={t(locale, "studio.eyebrow")}
  title={t(locale, "studio.index.title")}
  lead={t(locale, "studio.index.lead")}
  actions={<SecondaryAction href="/studio/new">{t(locale, "studio.index.newItem")}</SecondaryAction>}
/>
```

**`app/(staff)/studio/[id]/page.tsx`** (lines 89–108) and **`studio/new/page.tsx`** (lines 50–69):
same shape, with `studio.edit.*` / `studio.new.*` keys and the existing "Back to studio" link moved
into `actions`.

Import for each Studio page:

```tsx
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
```

**`src/modules/experience/ui/owner/owner-staff-screen.tsx`** — add `eyebrow` to the labels type and
swap the header (lines 121–126):

```tsx
<HeroFrame className="mb-6" eyebrow={labels.eyebrow} title={labels.heading} lead={labels.lead} />
```

**`src/modules/experience/i18n/messages/en/identity.ts`** and **`…/bn/identity.ts`** — add the twin key
beside the other `identity.ownerConsole.*` keys:

```ts
"identity.ownerConsole.eyebrow": "OWNER CONSOLE",   // en
"identity.ownerConsole.eyebrow": "ওনার কনসোল",        // bn
```

Add `eyebrow: string` to `OwnerStaffScreenLabels` (declared in
`src/modules/experience/ui/owner/owner-staff-screen.tsx`) and populate it in the `labels` object built
inline in `app/(staff)/owner/page.tsx` (around line 45):

```ts
const labels: OwnerStaffScreenLabels = {
  eyebrow: t(locale, "identity.ownerConsole.eyebrow"),
  heading: t(locale, "identity.ownerConsole.heading"),
  lead: t(locale, "identity.ownerConsole.lead"),
  // …rest unchanged
};
```

### Test
- `tests/integration/studio-pages.test.tsx`: it renders the three Studio pages; add the
  single-`h1`/`border-b` assertion for each.
- Owner: if a test renders `OwnerStaffScreen`, extend it the same way; otherwise the acceptance walk
  covers it. The i18n parity gate must stay green for the new `identity.ownerConsole.eyebrow` twin.

### Verify
```
npm run typecheck
npm run lint
npx vitest run tests/unit/i18n.test.ts tests/integration/studio-pages.test.tsx
```

---

## Wave acceptance

Run the full gate once every task above has landed:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

Then walk the console with an authenticated **staff** session against the local dev server and
confirm, per the spec's acceptance rule, that every surface renders on the Okkhor token treatment
with the compressed hero band, carries **exactly one `h1`** and **at most one blue primary**, and
composes only the shared primitives:

- **Admin Console:** `/admin-console`, `/admin-console/users`, `/admin-console/scholars`,
  `/admin-console/scholars/[id]`, `/admin-console/content`, `/admin-console/content/[id]`,
  `/admin-console/episodes`, `/admin-console/upload`, `/admin-console/upload/[id]`,
  `/admin-console/payments`, `/admin-console/membership-payments`, `/admin-console/analytics`,
  `/admin-console/communications`, `/admin-console/tasks`, `/admin-console/permissions`,
  `/admin-console/settings`, `/admin-console/video`, `/admin-console/curriculum`, `/admin-console/ai`,
  `/admin-console/community`, `/admin-console/community/reports`, `/admin-console/community/[id]`.
- **Scholar OS:** `/scholar-os/analytics`, `/scholar-os/creator-studio`, `/scholar-os/repository`,
  `/scholar-os/wallet`, `/scholar-os/revenue`, `/scholar-os/permissions`.
- **Studio:** `/studio`, `/studio/new`, `/studio/[id]`.
- **Owner:** `/owner`.
- **Staff auth (verify unchanged, per spec §3.1):** `/auth/admin`, `/auth/owner`, `/auth/verify`,
  `/auth/step-up` still render the immersive canvas exactly as before.

The staff surfaces require a **staff** sign-in (`docs/qa/credentials.md` — `admin@okkhor.io`
`totp_required`, or a scoped staff fixture). The console also redirects to `/auth?next=…` for
anonymous and to `/home` for members; confirm both.

## Wave roadmap (Wave 6 — none)

Wave 5 is the final wave of the five in the spec's rollout (§8). After its green gate and browser
walk:

1. Confirm no surface remains on an ad-hoc header — the console was the last family.
2. Confirm the design workstream's outcome line (§7 header of the spec): *presentation-layer
   restructure only* — no route, data, gating, migration or dependency change was introduced across
   all five waves.
3. Close the workstream and record the five-wave rollout as delivered.

<!--
Source spec: docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
Guardrails: green gate after every wave; no new runtime dependency; no new token family; no
migrations; i18n parity en/bn in the same change; each task's ### Files list is the diff boundary.
Staff /auth/* is the reference and is unchanged (spec §3.1).
-->

<!--
Wave-executor hand-off: run the 7 tasks above as one wave. All seven are file-disjoint and can run in
parallel; no task depends on another, because the primitive they consume (`HeroFrame`) shipped in
Wave 1. Only two new i18n keys are added (identity.ownerConsole.eyebrow, shell.scholarOs.creatorStudio.eyebrow),
each with its en+bn twin in the same change, so the i18n parity test stays green. Every other eyebrow
key already exists in both locales.
-->
