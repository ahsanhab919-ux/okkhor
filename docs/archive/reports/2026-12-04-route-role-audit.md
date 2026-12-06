# Route-by-Role E2E Audit (Free / Paid / Admin) — 2026-12-04

## Scope

Audit **every route** in both route trees by authenticated role, driven through Chrome DevTools MCP
against the local dev server.

- Environment: local dev (`next dev --turbopack`, `NODE_ENV=development`, Next.js 15.5.29)
- URL under test: `http://localhost:3000`
- Branch: `development`
- Harness: Chrome DevTools MCP, **one isolated browser context per tier** (clean cookie jars)
- Method: smoke every page route per tier (status + gate decision) → API gate matrix per tier →
  3 end-to-end flow walks (login, step-up, paid-gated playback)

### Test accounts (provisioned locally for this audit)

| Tier | Account | Roles | Membership | Password |
|------|---------|-------|-----------|----------|
| anonymous | — (no session) | — | — | — |
| free | `nadia.rahman@demo.okkhor.io` | `learner` | none | `OkkhorDemo2026` |
| paid | `elena.rostova@demo.okkhor.io` | `learner`, `scholar` | active → 2027-12-04 | `OkkhorDemo2026` |
| admin | `admin@demo.okkhor.io` | `learner`, `scholar`, `admin` | — | `OkkhorAdmin2026` |

- Admin created via `db:bootstrap-admin` (`scripts/bootstrap-admin.ts`); `.env.local` was populated
  with `BOOTSTRAP_ADMIN_*` for the run.
- Paid tier created by inserting an active `memberships` row (a real paid subscription is a
  Postgres membership row — `hasActiveAccess` = exists, not revoked, `accessEndsAt` in the future).
- Step-up codes were read from the dev server log by design (dev `NOTIFICATION_CHANNEL_DRIVER=auto`
  → `log` channel prints `[notification:log] <recipient> :: Your Okkhor sign-in code is NNNNNN`).

## 1. Page-route sweep (both trees)

Decision source: root `middleware.ts` — `PROTECTED_PATH_PREFIXES`, unauthenticated → `/auth?next=…`,
unverified email → `/auth/verify`, and **`/admin*` + `/admin-console*` additionally require
`claims.roles.includes("admin")`**.

| Tier | Consumer / settings / scholar / studio / scholar-os (`(okhor)` tree) | `/admin*` & `/admin-console*` (both trees) |
|------|---------------------------------------------------------------------|--------------------------------------------|
| anonymous | 200 @ `/auth?next=…` (redirect) | 200 @ `/auth?next=…` (redirect) |
| free | **200** | **200 @ `/auth?next=…`** (admin gate redirects — correct) |
| paid | **200** | **200 @ `/auth?next=…`** (admin gate redirects — correct) |
| admin | **200** | **200** (renders — correct) |

Result: **no page route rendered protected content to an under-privileged tier.** Every admin route is
reachable by admin and correctly bounced to `/auth` for free/paid. Both the primary `app/(okhor)/*`
tree and the legacy top-level `app/*` tree (`/admin`, `/studio`, `/profile`, …) are covered by the
same middleware prefixes.

## 2. API gate matrix

GET probes with `redirect: "follow"`. Status semantics: `200` served · `401` no session ·
`403` authenticated-but-forbidden · `404` route/id not found · `405` method not allowed on this verb.

### Anonymous (no cookie)

| Status | Routes |
|--------|--------|
| 200 | `/api/health`, `/api/health/ready`, `/api/episodes`, `/api/content/items`, `/api/archive/search?q=vellum` |
| 401 | `/api/auth/session`, `/api/membership`, `/api/library`, `/api/sessions`, `/api/community/threads`, `/api/notifications`, `/api/notifications/unread-count`, `/api/settings`, `/api/auth/sessions`, `/api/search`, `/api/verification/applications`, `/api/verification/application`, `/api/episodes/workspace`, `/api/admin/tasks`, `/api/community/moderation/threads`, `/api/community/moderation/reports` |
| 405 (GET) | `/api/curriculum`, `/api/feedback`, `/api/communications`, `/api/video`, `/api/payments` — POST-only |

Anonymous **POST** probes: 401 on `/api/curriculum`, `/api/feedback`, `/api/communications`,
`/api/video`, `/api/payments`, `/api/payments/checkout`, `/api/admin/users/{id}/roles`,
`/api/sessions`; 405 on `/api/community/moderation/threads`, `/api/episodes/reviews`,
`/api/content/reviews`.

### Free (learner, no membership)

| Status | Routes |
|--------|--------|
| 200 | `/api/health`, `/api/health/ready`, `/api/episodes`, `/api/content/items`, `/api/search`, `/api/auth/session`, `/api/membership`, `/api/library`, `/api/sessions`, `/api/community/threads`, `/api/notifications`, `/api/notifications/unread-count`, `/api/settings`, `/api/auth/sessions` |
| 403 | `/api/verification/applications`, `/api/episodes/workspace`, `/api/admin/tasks`, `/api/community/moderation/threads`, `/api/community/moderation/reports` |

### Paid (learner + scholar, membership active)

| Status | Routes |
|--------|--------|
| 200 | all free-tier 200s **plus `/api/episodes/workspace`** (scholar ∈ `PREPARE_ROLES`) |
| 403 | `/api/verification/applications` (admin-only review queue), `/api/admin/tasks`, `/api/community/moderation/*` |
| 404 | `/api/admin/users` (no GET route) |

`/api/membership` differential — the paid signal is real at the API:

```
free → {"state":{"status":"none"}}
paid → {"state":{"status":"active","accessStartsAt":"2026-12-04T14:58:03.005Z","accessEndsAt":"2027-12-04T14:58:03.005Z"}}
```

### Admin

| Status | Routes |
|--------|--------|
| 200 | every consumer route **plus** `/api/admin/tasks`, `/api/community/moderation/threads`, `/api/community/moderation/reports`, `/api/verification/applications`, `/api/verification/application`, `/api/operational-calendar/events`, `/api/operational-calendar/readiness`, `/api/media/batches` |
| 405 (GET) | `/api/community/reports`, `/api/episodes/publishers` — POST-only |

Authorization is enforced in the **application services**, not just the middleware (defense in depth).
Spot-verified against source:

- `/api/verification/applications` → `listApplicationsForReview` → `assertCanReview` →
  `canReview(roles)` where `REVIEW_ROLES = ["admin"]` — **admin only** (`verification-authorization.ts`).
- `/api/episodes/workspace` → `listEpisodes` allows `canPrepareEpisodes(roles)` where
  `PREPARE_ROLES = ["scholar","admin"]` — hence paid(scholar)=200, free=403 (`episode-authorization.ts`).

Both 403s for the paid tier are **intended**, not defects.

## 3. Flow walks (3/3 PASS)

### Flow 1 — Login (fresh isolated context `flow-walk`)

| # | Step | Result |
|---|------|--------|
| 1 | `GET /auth` renders the credential panel | 200 |
| 2 | Submit `arnab.chatterjee@demo.okkhor.io` + password | `POST /api/auth/login` → **200 `step_up_required`** |
| 3 | UI redirects with the masked destination | `GET /auth/step-up?next=%2Fhome&to=a•••@demo.okkhor.io` → 200 |

Destination masking confirmed (`a•••@demo.okkhor.io` — no raw contact point in the URL, per D-8).

### Flow 2 — Step-up + session

| # | Step | Result |
|---|------|--------|
| 4 | 6-digit code from dev log submitted (`269596`) | `POST /api/auth/login/step-up` → **200** |
| 5 | Post-login redirect | `GET /home` → **200** |
| 6 | Session recognised | `GET /api/auth/session` → **200** `{email: arnab.chatterjee…, roles:[learner, scholar]}` |

### Flow 3 — Paid-gated playback (membership gate)

No `members_only` episode exists in the seed (both published episodes are `free` + `videoProvider:url`),
so the paid content-lock path was exercised against a temporary `members_only` + `hls` fixture
(created in the dev DB, **deleted after the run**). The HLS broker checks access **before** fetching
bytes (`app/api/media/hls/[episodeId]/master.m3u8/route.ts`), so the gate's decision is observable as
`403` (blocked) vs `404` (allowed, no object):

| Tier | `GET /api/media/hls/{fixture}/master.m3u8` | Decision |
|------|--------------------------------------------|----------|
| anonymous | **403** "An active membership is required…" | blocked |
| free | **403** "An active membership is required…" | blocked |
| paid | **404** "HLS playlist not found." | **gate passed** (no R2 object) |

Same differential on the Watch title page (`app/(okhor)/archive/[id]/page.tsx` →
`resolvePlaybackAccess` → `canWatch` → `WatchTitleScreen`):

| Tier | `/archive/33333333-3333-4333-8333-333333330101` |
|------|-------------------------------------------------|
| free | `lock` → **"This video is for members"**, no `<video>` |
| paid | lock gone → player state (**"This video is not available yet."** — no media asset in fixture) |

The membership gate is correct at both layers: **free is locked, paid is unlocked.**

## 4. Findings

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| F1 | Low | Seed has **no `members_only` episode**, so the paid content-lock path cannot be exercised in dev without a fixture. | Open — recommend a `members_only` fixture in `scripts/seed-demo.ts`. |
| F2 | Info | `/api/episodes/workspace` is `scholar\|admin`; `/api/verification/applications` is `admin`-only. Paid(scholar) therefore 200/403 respectively. | By design — matches `episode-authorization.ts` / `verification-authorization.ts`. |
| F3 | Info | Two page trees (`app/(okhor)/*` + legacy `app/*`) both covered by the same middleware prefixes; no gap found. | By design. |
| F4 | Info | Repository singletons are memoised on `globalThis` and survive Turbopack HMR — DB/fixture reads are live, but repository-code changes need a dev-server restart. | Known dev behavior. |

**No authorization bypass, no privilege escalation, and no 500s were observed on any route or tier.**

## 5. Recommended layered test plan (from the `testing-data-visualizations` skill)

The manual audit above is the E2E layer. To keep it durable without brittleness, layer it:

1. **Unit — authorization decisions (cheapest, highest value).** Pure predicates are already the
   gate source of truth: `canReview` (`admin`), `canPrepareEpisodes` (`scholar|admin`),
   `canApproveEpisodes`, `resolvePlaybackAccess` (`free` vs `members_only` × `hasActiveAccess`),
   `hasActiveAccess`. Assert the full truth table directly — no HTTP, no DB.
2. **Component / integration — route handlers with the boundary mocked.** Mock the identity module's
   `getSessionFromAccessToken` and the membership/episode repositories, then assert status codes per
   role (401 / 403 / 200). Existing precedents: `tests/integration/hls-playlist-route.test.ts`,
   `tests/integration/episode-detail-gating.test.ts`,
   `tests/integration/watch-title-page.test.tsx`, `tests/unit/playback-access.test.ts`.
3. **Postgres integration — real gate against a disposable DB.** `tests/postgres/*` (gated on
   `DATABASE_URL`, `--no-file-parallelism`) to prove role/membership reads compose correctly. Run
   against a throwaway database, never the shared dev DB (its teardown truncates seed tables).
4. **E2E smoke — this audit, automated.** One test per tier that sweeps the route inventory and
   asserts the gate decision (redirect target / 401 / 403 / 200), not pixels. Keep assertions on
   status + redirect location + a single sentinel string per route; avoid full-page snapshots.

**Non-goals:** every API mutation (this audit only gates), pixel/visual-regression of these routes,
and exercising real R2/CDN byte delivery (F1 fixture covers the gate decision only).

## 6. Outcome

- **Page routes:** correct role gate on every route across all tiers; admin routes unreachable to
  free/paid, reachable to admin.
- **API routes:** 401 / 403 / 200 / 405 matrix is internally consistent and matches the application
  services' authorization rules.
- **Membership gate:** verified end-to-end (free locked, paid unlocked) at both the HLS broker and
  the Watch title page.
- **Login + step-up:** PASS, with correct masked destination.
- **No Cloudflare / Resend changes** were required — no failure was reproduced on those systems.
