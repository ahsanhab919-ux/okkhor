# Admin console slice — one surviving console

Okkhor shipped **two parallel admin consoles**: the legacy tree `app/admin/**` (≈21 pages) and the
okhor-new tree `app/(staff)/admin-console/**`. Both were gated, both rendered overlapping consoles,
and both were reachable at once. This slice consolidates them onto **one survivor — `/admin-console`**
— without breaking a single existing `/admin` URL or losing an admin capability.

This document records the four contracts that keep that promise: the **survivor and its gate**, the
**redirect mapping** for every retired leaf, the **console nav extension**, and the **residual-link
repoint**.

Status: `Implemented` (workstream WP-E; audit item A8).

---

## 1. Surfaces — one surviving console

| Surface | Before | After |
| --- | --- | --- |
| `/admin-console/**` | the okhor-new admin console (13 pages) | **the survivor** — every admin capability lives here |
| `/admin/**` | a second, parallel admin console (≈21 leaves) | every leaf is **`permanentRedirect`** into its console counterpart |
| `app/admin/**` layouts | five per-area admin gates + a root gate | **deleted** — the console layout is the single gate |

The survivor sits under the `(staff)` route group, so it renders inside `OkkhorConsumerShell`'s admin
chrome. It is gated **twice**, deliberately:

- `middleware.ts` `isAdminArea` matches `/admin`, `/admin/`, `/admin-console`, `/admin-console/`
  (the edge gate — **not weakened by this slice**), and
- `app/(staff)/admin-console/layout.tsx` re-asserts the `admin` role server-side (defense-in-depth).

Retiring the legacy tree does **not** touch that gate: `/admin/:path*` stays in the middleware matcher
(`isAdminArea` already covers `/admin`), so a signed-out visitor to a retired leaf is still stopped at
the edge, and a signed-in non-admin is still stopped by the console layout after the redirect lands.

## 2. The redirect mapping

Every retired leaf is a thin server component that calls `redirectToConsole(target, searchParams)`.
The mapping is authoritative — the twenty-one leaves and their console targets:

| Retired route | Redirects to |
| --- | --- |
| `/admin` | `/admin-console` |
| `/admin/analytics` | `/admin-console/analytics` |
| `/admin/ai` | `/admin-console/ai` |
| `/admin/communications` | `/admin-console/communications` |
| `/admin/content` | `/admin-console/content` |
| `/admin/content/review` | `/admin-console/content` |
| `/admin/content/review/[id]` | `/admin-console/content/[id]` |
| `/admin/curriculum` | `/admin-console/curriculum` |
| `/admin/community` | `/admin-console/community` |
| `/admin/community/[id]` | `/admin-console/community/[id]` |
| `/admin/community/reports` | `/admin-console/community/reports` |
| `/admin/membership-payments` | `/admin-console/membership-payments` |
| `/admin/payments` | `/admin-console/payments` |
| `/admin/scholars` | `/admin-console/scholars` |
| `/admin/settings` | `/admin-console/settings` |
| `/admin/upload` | `/admin-console/upload` |
| `/admin/upload/[id]` | `/admin-console/upload/[id]` |
| `/admin/users` | `/admin-console/users` |
| `/admin/video` | `/admin-console/video` |
| `/admin/verifications` | `/admin-console/scholars` |
| `/admin/verifications/[id]` | `/admin-console/scholars/[id]` |

Notes:

- **The URL survives.** A leaf does not `notFound()` or render a tombstone — it issues a
  `permanentRedirect` (HTTP `308`), so bookmarks, indexed URLs, and in-app links keep working and the
  browser lands on the console route.
- **Two legacy families fold into one console screen.** `/admin/verifications*` folds into the
  scholars console (`/admin-console/scholars*`), and `/admin/content/review*` folds into the content
  register (`/admin-console/content*`) — the review queue and the register are the same console
  screen, filtered.
- **The query string is forwarded.** Filters such as `?status=`, `?role=`, and cursors survive the
  hop (see §3), so a deep link still opens the console in the same filtered state.

## 3. The shared redirect helper

`app/admin/_redirect-to-console.ts` holds the one helper every retired leaf imports:

```ts
export async function redirectToConsole(
  target: string,
  searchParams?: Promise<ConsoleRedirectSearchParams>,
): Promise<never>
```

- It awaits the incoming `searchParams` promise (Next 15 async search params), rebuilds a
  `URLSearchParams` (string values via `set`, array values appended), and calls
  `permanentRedirect(query ? \`${target}?${query}\` : target)`.
- Non-dynamic leaves pass their `searchParams` and forward the filter state; dynamic leaves
  (`[id]`) await `params` and substitute the id into the target path.
- Because the helper returns `never`, TypeScript proves each leaf cannot fall through to a render.

## 4. Console nav extension

`ADMIN_CONSOLE_NAV` in
[admin-console-shell.tsx](../../src/modules/experience/ui/admin-console/admin-console-shell.tsx) grew
from **12 to 17 entries** (still `as const`) so every retired surface is reachable from the survivor's
sidebar. The five added entries are the console-only screens that had no nav entry before:

| Added nav entry | `href` | Icon |
| --- | --- | --- |
| Community | `/admin-console/community` | `forum` |
| Video Studio | `/admin-console/video` | `movie` |
| Curriculum | `/admin-console/curriculum` | `menu_book` |
| Membership Payments | `/admin-console/membership-payments` | `credit_card` |
| AI Summaries | `/admin-console/ai` | `auto_awesome` |

The shell also dropped its **"Legacy Admin" link** (the one entry that pointed back at `/admin`), so
the console no longer advertises the retired tree.

## 5. Upload workbench port

The legacy `/admin/upload` list was retired, but its **Bulk Upload workbench** is a reused island, not
a console to rebuild. It was ported into the survivor:

- `app/(staff)/admin-console/upload/page.tsx` now renders the batches console **plus** the
  `BulkUploadWorkbench` island (`locale="en"`), so the ingest-from-here flow is available from the
  console list.
- `app/(staff)/admin-console/upload/[id]/page.tsx` is the new detail route: it resolves the admin
  viewer, calls `getBatchDetail(actor, id)` (mapping `MEDIA_BATCH_NOT_FOUND` to `notFound()`), and
  renders `<BulkUploadWorkbench assets={detail.assets} batch={detail.batch} locale="en" />`.

The retired `/admin/upload/[id]` leaf redirects here (§2), so no bookmark breaks.

## 6. Residual-link repoint

Five in-app files still pointed at the legacy tree; all were repointed at the survivor (no
`middleware.ts` change, no prose doc-comment change):

- `app/scholar-verify/page.tsx` — "Open the review queue" → `/admin-console/scholars`.
- `src/modules/experience/ui/scholar-os/repository-screen.tsx` — the upload entry and batch links →
  `/admin-console/upload*`.
- `src/modules/experience/ui/admin-console/admin-ops-screens.tsx` — the same upload/batch links →
  `/admin-console/upload*`.
- `src/modules/experience/ui/admin-console/admin-overview-screen.tsx` — the report queue →
  `/admin-console/community/reports`.
- `src/modules/experience/ui/admin-console/admin-console-shell.tsx` — the "Legacy Admin" link removed
  (§4).

## 7. Tests and gates

- **Redirect tests.** The fifteen legacy-only test files were rewired to assert the redirect
  contract: each mocks `next/navigation` so `permanentRedirect` throws `NEXT_REDIRECT:<url>`, then
  asserts the leaf rejects with the console target (and the forwarded query string where a filter is
  exercised — e.g. `/admin-console/content?status=published`).
- **Surgical edit.** `tests/integration/scholar-verify-page.test.tsx` now expects the
  `/admin-console/scholars` href. `tests/integration/post-merge-stabilization.test.tsx` needs no
  change: it references only `/admin` REST **API** routes (`/api/admin/...`), not the retired pages.
- **Deleted with the tree.** `tests/integration/admin-gate.test.tsx` was removed with the legacy root
  layout it tested; the console layout's own gate remains the covered path.
- **Exit gates.** `npm run typecheck` (exit 0), `npm run lint` (0 errors), `npm test` (green),
  `npm run build` (exit 0).

## 8. What this does not touch

- **`middleware.ts`** — `isAdminArea` already covers both `/admin` and `/admin-console`; it is **not**
  weakened, and no matcher change is needed.
- **Reused islands** — `BulkUploadWorkbench`, `ContentReviewDecisionForm`, `VerificationDecisionForm`,
  `ModerationControls`, `ReportTriageControls`, `CurriculumConsole`, `VideoStudioConsole`,
  `MembershipPaymentsConsole`, `PaymentsConsole`, `ThreadList`, and `app/workspace-shell.tsx` are
  reused by the console, not rebuilt.
- **API routes** — the `/api/admin/**` REST surface is untouched; only pages and layouts moved.
- **No new module, table, migration, driver, or env var.** This is a routing/IA consolidation only.
