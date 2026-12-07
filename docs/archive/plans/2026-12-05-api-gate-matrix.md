# API Route Gate Matrix — Implementation Plan

- **Date:** 2026-12-05
- **Design spec:** `docs/superpowers/specs/2026-12-04-api-gate-matrix-design.md` (approved 2026-12-05, DB target = local Supabase CLI stack)
- **Source report:** `docs/reports/2026-12-04-route-role-audit.md`
- **Branch:** `development`
- **Scope:** a curated, DB-backed per-role API gate matrix (`tests/postgres/api-gate-matrix.test.ts`) plus the local Supabase CLI stack that backs it (`supabase/config.toml`, `package.json`, `.gitignore`).
- **Out of scope:** audit F1 (`members_only` seed fixture); an in-memory matrix; DOM/pixel snapshots; live-HTTP E2E; POST mutation-*success* paths; RLS (connects as the owner role); Cloudflare R2 / `wrangler` / QStash.

## Global constraints

1. **Authorization stays application-layer authoritative.** The matrix pins the *decision* per route per tier; it does not touch RLS (spec D4, §11).
2. **The suite is `DATABASE_URL`-agnostic.** It runs against the local Supabase stack or plain Docker Postgres with no test change (spec D4).
3. **Serial, shared DB.** `test:postgres` keeps `--no-file-parallelism`; cleanup is scoped to the ids this suite creates (spec §6).
4. **Assert the gate, not payloads.** Status always; `error.code` on 401/403; the membership payload only in its dedicated differential test (spec D6).
5. **No backward-compatibility shims.** Test-only additions; no production code changes.
6. **Commit after every task.** Conventional commit.

## Decomposition (draft)

| # | Title | Owner | Files (created/modified) | Depends on |
|---|-------|-------|--------------------------|-----------|
| 1 | Local Supabase stack scaffold | code-implementer | `supabase/config.toml` (new), `package.json` (edit), `.gitignore` (edit) | — |
| 2 | The API gate matrix suite | code-implementer | `tests/postgres/api-gate-matrix.test.ts` (new) | 1 |
| 3 | Final verification gate | code-implementer | — | 1, 2 |

No file appears in two tasks.

---

## Task 1 — Local Supabase stack scaffold

Owner: `code-implementer`. Files: `supabase/config.toml` (new), `package.json` (edit), `.gitignore` (edit).

### Step 1 — Verify the gap

- `Glob supabase/**` returns nothing (no local stack configured).
- `package.json` `test:postgres` is `vitest run tests/postgres --no-file-parallelism` — it does **not** load `.env.local`, so `DATABASE_URL` is unset locally and the postgres directory silently skips. The spec's §7/§10 require the runner to load `.env.local`.

### Step 2 — Confirm by running

```
npm run test:postgres
```

Expected today: a pass with the postgres files skipped (no `DATABASE_URL`). This is the "no DB wired in" baseline.

### Step 3 — Implement

**a. Generate the config, then remap ports.** Run:

```
npx supabase init
```

If it prompts "Generate VS Code settings for Deno?", answer **N**. This creates `supabase/config.toml` with `project_id = "okkhor"` (the directory name by default — confirm it reads `okkhor`). Now edit `supabase/config.toml` so the defaults do **not** collide with the already-running `shothik-web-mirror-v2` Supabase stack (which holds 54321–54324):

| Key | Default | Set to |
|---|---|---|
| `[api] port` | `54321` | `64321` |
| `[db] port` | `54322` | `64322` |
| `[db] shadow_port` | `54320` | `64320` |
| `[db] major_version` | `17` | `17` (verify it is `17` to match prod) |
| `[studio] port` | `54323` | `64323` |
| `[inbucket] port` | `54324` | `64324` |
| `[analytics] port` | `54327` | `64327` (only if the section is present) |

Leave every other generated value at its default. Do **not** add `supabase/migrations/` — okkhor's migrations live in `migrations/` (node-pg-migrate) and are applied with `npm run db:migrate`, never `supabase db reset`.

**b. `package.json`** — add the dev dependency and the scripts (the CLI is pinned locally, never a global install):

```
npm install --save-dev supabase
```

Then change/add scripts:

```json
"test:postgres": "node --env-file-if-exists=.env.local ./node_modules/vitest/vitest.mjs run tests/postgres --no-file-parallelism",
"supabase:start": "npx supabase start",
"supabase:stop": "npx supabase stop"
```

(`db:migrate` already loads `.env.local` and falls back `MIGRATION_DATABASE_URL` → `DATABASE_URL`, so it needs no change.)

**c. `.gitignore`** — under the "# Runtime and cache files" block, add:

```
# Supabase CLI local state
supabase/.temp/
```

### Step 4 — Run to pass

```
npm run supabase:start
npm run test:postgres
```

- `supabase:start` prints the stack is up with `API URL: http://127.0.0.1:64321` and `DB URL: postgresql://postgres:postgres@127.0.0.1:64322/postgres`.
- `test:postgres` now loads `.env.local`; if `DATABASE_URL` is set there, the (unmigrated) DB-backed files now *run* and may fail on missing tables — that is expected until Task 3 applies migrations. With no `DATABASE_URL` yet they still skip. Tear down with `npm run supabase:stop` when done.

### Step 5 — Commit

```
chore(test): add local Supabase stack config and env-loading test runner
```

---

## Task 2 — The API gate matrix suite

Owner: `code-implementer`. Files: `tests/postgres/api-gate-matrix.test.ts` (new).

Depends on Task 1.

### Step 1 — Write the suite

Create `tests/postgres/api-gate-matrix.test.ts`:

```ts
import { randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GET as adminTasks } from "@/app/api/admin/tasks/route";
import { POST as grantRolePost } from "@/app/api/admin/users/[id]/roles/route";
import { GET as archiveSearch } from "@/app/api/archive/search/route";
import { GET as authSession } from "@/app/api/auth/session/route";
import { GET as authSessions } from "@/app/api/auth/sessions/route";
import { GET as contentReviews } from "@/app/api/content/reviews/route";
import { GET as listContentItems } from "@/app/api/content/items/route";
import { GET as communityThreads } from "@/app/api/community/threads/route";
import { GET as moderationReports } from "@/app/api/community/moderation/reports/route";
import { GET as moderationThreads } from "@/app/api/community/moderation/threads/route";
import * as communicationsModule from "@/app/api/communications/route";
import * as curriculumModule from "@/app/api/curriculum/route";
import { GET as listEpisodes } from "@/app/api/episodes/route";
import { GET as episodesReviews } from "@/app/api/episodes/reviews/route";
import { GET as episodesWorkspace } from "@/app/api/episodes/workspace/route";
import * as feedbackModule from "@/app/api/feedback/route";
import { GET as health } from "@/app/api/health/route";
import { GET as healthReady } from "@/app/api/health/ready/route";
import { GET as library } from "@/app/api/library/route";
import { GET as membership } from "@/app/api/membership/route";
import { GET as notifications } from "@/app/api/notifications/route";
import { GET as notificationsUnreadCount } from "@/app/api/notifications/unread-count/route";
import { POST as checkoutPost } from "@/app/api/payments/checkout/route";
import * as paymentsModule from "@/app/api/payments/route";
import { GET as sessions, POST as sessionsPost } from "@/app/api/sessions/route";
import { GET as settings } from "@/app/api/settings/route";
import { GET as verificationApplications } from "@/app/api/verification/applications/route";
import * as videoModule from "@/app/api/video/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

// A known signing secret so tokens minted here verify in this process (spec §7).
process.env.AUTH_JWT_SECRET = "okkhor-gate-matrix-signing-secret-0123456789";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

// Force every module this matrix touches onto the Postgres driver. Under NODE_ENV=test the default
// `auto` resolves to the in-memory store, which would never exercise the database (spec §7).
const DRIVER_ENV = [
  "AUTH_STORAGE_DRIVER",
  "MEMBERSHIP_STORAGE_DRIVER",
  "CONTENT_STORAGE_DRIVER",
  "EPISODE_STORAGE_DRIVER",
  "COMMUNITY_STORAGE_DRIVER",
  "VERIFICATION_STORAGE_DRIVER",
  "TASKS_STORAGE_DRIVER",
  "LIBRARY_STORAGE_DRIVER",
  "SESSIONS_STORAGE_DRIVER",
  "NOTIFICATIONS_STORAGE_DRIVER",
  "SETTINGS_STORAGE_DRIVER",
  "FEEDBACK_STORAGE_DRIVER",
  "CURRICULUM_STORAGE_DRIVER",
  "COMMUNICATIONS_STORAGE_DRIVER",
  "VIDEO_STORAGE_DRIVER",
  "PAYMENTS_STORAGE_DRIVER",
  "SEARCH_STORAGE_DRIVER",
  "ANALYTICS_STORAGE_DRIVER",
] as const;

type Tier = "anon" | "free" | "paid" | "admin";
type GateClass = "public" | "auth" | "scholar" | "adminOnly" | "publisher";

const EXPECTED: Record<GateClass, Record<Tier, number>> = {
  public: { anon: 200, free: 200, paid: 200, admin: 200 },
  auth: { anon: 401, free: 200, paid: 200, admin: 200 },
  scholar: { anon: 401, free: 403, paid: 200, admin: 200 },
  adminOnly: { anon: 401, free: 403, paid: 403, admin: 200 },
  publisher: { anon: 401, free: 403, paid: 403, admin: 200 },
};

const TIERS: Tier[] = ["anon", "free", "paid", "admin"];

type MatrixRow = {
  name: string;
  path: string;
  gate: GateClass;
  invoke: (token?: string) => Promise<Response>;
  /** The 403 error code asserted when the gate class denies with 403 (free/paid rows). */
  forbiddenCode?: string;
};

function request(path: string, token?: string, method: "GET" | "POST" = "GET"): NextRequest {
  const req = new NextRequest(`http://localhost${path}`, { method });

  if (token) {
    req.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return req;
}

const MATRIX: MatrixRow[] = [
  // Public — 200 for every tier.
  { name: "GET /api/health", path: "/api/health", gate: "public", invoke: () => health() },
  { name: "GET /api/health/ready", path: "/api/health/ready", gate: "public", invoke: () => healthReady() },
  { name: "GET /api/episodes", path: "/api/episodes", gate: "public", invoke: (t) => listEpisodes(request("/api/episodes", t)) },
  { name: "GET /api/content/items", path: "/api/content/items", gate: "public", invoke: (t) => listContentItems(request("/api/content/items", t)) },
  { name: "GET /api/archive/search", path: "/api/archive/search?q=", gate: "public", invoke: (t) => archiveSearch(request("/api/archive/search?q=", t)) },
  // Auth-required — anon 401, everyone signed in 200.
  { name: "GET /api/auth/session", path: "/api/auth/session", gate: "auth", invoke: (t) => authSession(request("/api/auth/session", t)) },
  { name: "GET /api/membership", path: "/api/membership", gate: "auth", invoke: (t) => membership(request("/api/membership", t)) },
  { name: "GET /api/library", path: "/api/library", gate: "auth", invoke: (t) => library(request("/api/library", t)) },
  { name: "GET /api/sessions", path: "/api/sessions", gate: "auth", invoke: (t) => sessions(request("/api/sessions", t)) },
  { name: "GET /api/community/threads", path: "/api/community/threads", gate: "auth", invoke: (t) => communityThreads(request("/api/community/threads", t)) },
  { name: "GET /api/notifications", path: "/api/notifications", gate: "auth", invoke: (t) => notifications(request("/api/notifications", t)) },
  { name: "GET /api/notifications/unread-count", path: "/api/notifications/unread-count", gate: "auth", invoke: (t) => notificationsUnreadCount(request("/api/notifications/unread-count", t)) },
  { name: "GET /api/settings", path: "/api/settings", gate: "auth", invoke: (t) => settings(request("/api/settings", t)) },
  { name: "GET /api/auth/sessions", path: "/api/auth/sessions", gate: "auth", invoke: (t) => authSessions(request("/api/auth/sessions", t)) },
  // Scholar-or-admin — anon 401, free 403, paid/admin 200.
  { name: "GET /api/episodes/workspace", path: "/api/episodes/workspace", gate: "scholar", forbiddenCode: "EPISODE_FORBIDDEN", invoke: (t) => episodesWorkspace(request("/api/episodes/workspace", t)) },
  // Admin-only — anon 401, free/paid 403, admin 200.
  { name: "GET /api/admin/tasks", path: "/api/admin/tasks", gate: "adminOnly", forbiddenCode: "TASK_FORBIDDEN", invoke: (t) => adminTasks(request("/api/admin/tasks", t)) },
  { name: "GET /api/community/moderation/threads", path: "/api/community/moderation/threads", gate: "adminOnly", forbiddenCode: "COMMUNITY_FORBIDDEN", invoke: (t) => moderationThreads(request("/api/community/moderation/threads", t)) },
  { name: "GET /api/community/moderation/reports", path: "/api/community/moderation/reports", gate: "adminOnly", forbiddenCode: "COMMUNITY_FORBIDDEN", invoke: (t) => moderationReports(request("/api/community/moderation/reports", t)) },
  { name: "GET /api/verification/applications", path: "/api/verification/applications", gate: "adminOnly", forbiddenCode: "VERIFICATION_FORBIDDEN", invoke: (t) => verificationApplications(request("/api/verification/applications", t)) },
  { name: "GET /api/content/reviews", path: "/api/content/reviews", gate: "adminOnly", forbiddenCode: "CONTENT_FORBIDDEN", invoke: (t) => contentReviews(request("/api/content/reviews", t)) },
  // Publisher-or-admin — anon 401, free/paid 403, admin 200.
  { name: "GET /api/episodes/reviews", path: "/api/episodes/reviews", gate: "publisher", forbiddenCode: "EPISODE_FORBIDDEN", invoke: (t) => episodesReviews(request("/api/episodes/reviews", t)) },
];

// These five modules export only POST/PATCH, so the Next.js router answers 405 for GET. A handler
// that is not exported cannot be invoked in-process, so the equivalent fact is asserted directly.
const METHOD_GATED: { name: string; module: object }[] = [
  { name: "/api/curriculum", module: curriculumModule },
  { name: "/api/feedback", module: feedbackModule },
  { name: "/api/communications", module: communicationsModule },
  { name: "/api/video", module: videoModule },
  { name: "/api/payments", module: paymentsModule },
];

// The POST wall: each route resolves its actor before reading the body, so an anonymous POST is 401.
const POST_GATES: { name: string; invoke: () => Promise<Response> }[] = [
  { name: "POST /api/feedback", invoke: () => feedbackModule.POST(request("/api/feedback", undefined, "POST")) },
  { name: "POST /api/communications", invoke: () => communicationsModule.POST(request("/api/communications", undefined, "POST")) },
  { name: "POST /api/video", invoke: () => videoModule.POST(request("/api/video", undefined, "POST")) },
  { name: "POST /api/payments", invoke: () => paymentsModule.POST(request("/api/payments", undefined, "POST")) },
  { name: "POST /api/payments/checkout", invoke: () => checkoutPost(request("/api/payments/checkout", undefined, "POST")) },
  { name: "POST /api/curriculum", invoke: () => curriculumModule.POST(request("/api/curriculum", undefined, "POST")) },
  { name: "POST /api/sessions", invoke: () => sessionsPost(request("/api/sessions", undefined, "POST")) },
  {
    name: "POST /api/admin/users/[id]/roles",
    invoke: () => {
      const id = randomUUID();
      return grantRolePost(request(`/api/admin/users/${id}/roles`, undefined, "POST"), {
        params: Promise.resolve({ id }),
      });
    },
  },
];

describe.skipIf(!HAS_POSTGRES)("API route gate matrix (DB-backed)", () => {
  const userIds: string[] = [];
  const previousDrivers = new Map<string, string | undefined>();
  const tokens: Record<Tier, string | undefined> = {
    anon: undefined,
    free: undefined,
    paid: undefined,
    admin: undefined,
  };

  async function provision(roles: ("learner" | "scholar" | "admin")[]) {
    const result = await provisionUser({
      email: `gate-${randomUUID()}@pg.example.com`,
      displayName: "Gate Matrix",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles,
    });

    userIds.push(result.user.id);

    return { userId: result.user.id, token: result.tokens.accessToken };
  }

  beforeAll(async () => {
    for (const key of DRIVER_ENV) {
      previousDrivers.set(key, process.env[key]);
      process.env[key] = "postgres";
    }

    const free = await provision(["learner"]);
    const paid = await provision(["learner", "scholar"]);
    const admin = await provision(["learner", "scholar", "admin"]);

    tokens.free = free.token;
    tokens.paid = paid.token;
    tokens.admin = admin.token;

    const now = new Date().toISOString();
    await getMembershipRepository().upsertMembership({
      userId: paid.userId,
      accessStartsAt: now,
      accessEndsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      updatedAt: now,
    });
  });

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    // Scoped cleanup: delete only the rows this suite created, in FK order (spec §6).
    const pool = getSharedPostgresPool();
    await pool.query("DELETE FROM membership_payments WHERE user_id = ANY($1::uuid[])", [userIds]);
    await pool.query("DELETE FROM memberships WHERE user_id = ANY($1::uuid[])", [userIds]);
    await pool.query("DELETE FROM auth_verification_codes WHERE user_id = ANY($1::uuid[])", [userIds]);
    await pool.query("DELETE FROM auth_devices WHERE user_id = ANY($1::uuid[])", [userIds]);
    await pool.query("DELETE FROM auth_sessions WHERE user_id = ANY($1::uuid[])", [userIds]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::uuid[])", [userIds]);

    for (const key of DRIVER_ENV) {
      const previous = previousDrivers.get(key);

      if (previous === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous;
      }
    }

    await closeSharedPostgresPool();
  });

  describe("role × route status matrix", () => {
    it.each(MATRIX)("$name", async (row) => {
      for (const tier of TIERS) {
        const response = await row.invoke(tokens[tier]);
        const expected = EXPECTED[row.gate][tier];

        expect(response.status, `${row.path} as ${tier}`).toBe(expected);

        if (expected === 401 || expected === 403) {
          const body = (await response.json()) as { error?: { code?: string } };
          const code = expected === 401 ? "AUTH_UNAUTHORIZED" : row.forbiddenCode;

          expect(body.error?.code, `${row.path} as ${tier} error code`).toBe(code);
        }
      }
    });
  });

  describe("membership payload differential", () => {
    it("reports none for a free member and active for a paid member", async () => {
      const freeResponse = await membership(request("/api/membership", tokens.free));
      expect(freeResponse.status).toBe(200);
      expect(((await freeResponse.json()) as { state: { status: string } }).state.status).toBe("none");

      const paidResponse = await membership(request("/api/membership", tokens.paid));
      expect(paidResponse.status).toBe(200);
      expect(((await paidResponse.json()) as { state: { status: string } }).state.status).toBe("active");
    });
  });

  describe("method gate", () => {
    it.each(METHOD_GATED)("$name does not export GET (router answers 405)", ({ module }) => {
      expect("GET" in module).toBe(false);
    });
  });

  describe("POST requires authentication", () => {
    it.each(POST_GATES)("$name rejects an anonymous caller", async ({ invoke }) => {
      const response = await invoke();
      expect(response.status).toBe(401);

      const body = (await response.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("AUTH_UNAUTHORIZED");
    });
  });
});
```

### Step 2 — Run it against the local stack

```
npm run supabase:start
```

Add `DATABASE_URL` to `.env.local` (local-only, never committed):

```
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:64322/postgres
```

Apply migrations, then run the suite:

```
npm run db:migrate
npm run test:postgres
```

A failing row is one of two things: a **real gate regression** the audit missed (fix/flag it), or a **fixture gap** (a route needing a seed row returns 5xx instead of the gate status). Record which. The suite is expected to go green once migrations are applied — this is a characterization suite pinning behaviour that the audit already proved correct by hand, so a red row is signal, not an expected first failure.

### Step 3 — Resolve any fixture gaps

If Step 2 surfaced a 5xx where a gate status was expected, narrow it: confirm the route resolves the actor *before* it reads any dependency (the actor-first order is what makes the anon/403 rows deterministic). If a route only fails because a list needs a fixture, satisfy it by seeding the row inside the suite's `beforeAll` (scoped and cleaned up in `afterAll`), or exclude that route from `MATRIX` and add a one-line comment recording why. Do not change production code to make a gate row pass.

### Step 4 — Run to pass

```
npm run test:postgres
```

Green: the matrix, the membership differential, the method-gate assertions, and the POST wall all pass. `npm test` stays green and DB-free (the postgres directory skips without `DATABASE_URL`).

### Step 5 — Commit

```
test(api): add DB-backed per-role API gate matrix
```

---

## Task 3 — Final verification gate

Owner: `code-implementer`. Files: none.

Depends on Tasks 1 and 2.

### Step 1 — The full DB-free gate

```
npm run typecheck && npm run lint && npm test
```

`npm test` runs the whole suite; the postgres directory skips when `DATABASE_URL` is unset, so CI needs neither Supabase nor Docker Postgres (spec §8).

### Step 2 — The DB-backed gate

```
npm run supabase:start
npm run db:migrate
npm run test:postgres
npm run supabase:stop
```

### Step 3 — Resolve any residues

Fix any type/lint issue introduced by the new files, or any stale row in `MATRIX`; re-run Step 1.

### Step 4 — Confirm the fidelity gain

Confirm the two Supabase-only migration branches executed against the local stack (the `anon`/`authenticated` lock-down in `migrations/20261203160000_app_role_policies.cjs` and the `pg_cron` install in `migrations/20261203220000_schedule_pg_cron_maintenance.cjs`) — this is the concrete reason for the Supabase target over plain Postgres (spec §7D4).

### Step 5 — Commit (only if Step 3 changed anything)

```
chore(test): finish API gate matrix verification
```

---

## Acceptance criteria (EARS)

- **When** any listed public route is called, the system **shall** answer 200 for every tier. *(Task 2)*
- **When** an anonymous caller hits an auth-required route, the system **shall** answer 401 with code
  `AUTH_UNAUTHORIZED`. *(Task 2)*
- **When** a free or paid member hits an admin-only route, the system **shall** answer 403 with the
  route's module error code (`CONTENT_FORBIDDEN`, `COMMUNITY_FORBIDDEN`, `VERIFICATION_FORBIDDEN`,
  `TASK_FORBIDDEN`). *(Task 2)*
- **When** a paid (non-publisher) member hits `/api/episodes/workspace` or `/api/episodes/reviews`,
  the system **shall** answer 200 for workspace (scholar) and 403 `EPISODE_FORBIDDEN` for reviews
  (publisher). *(Task 2)*
- **Where** a module exports no `GET`, the system **shall** leave GET unhandled (router 405).
  *(Task 2)*
- **When** a free member reads `/api/membership`, the system **shall** report `state.status === "none"`;
  **when** a paid member reads it, the system **shall** report `state.status === "active"`. *(Task 2)*
- **Where** the local stack is up and migrated, the suite **shall** run against it unchanged and also
  **shall** skip (not fail) without `DATABASE_URL`. *(Tasks 1, 3)*

## Out-of-scope follow-ups (separate specs)

- **Audit F1** — add a `members_only` seed fixture to `scripts/seed-demo.ts`.
- **RLS coverage** — a `tests/postgres/rls-access-control.test.ts` connecting as `okkhor_app`
  (`NOBYPASSRLS`); the runbook cites it but it does not exist (spec §11).
