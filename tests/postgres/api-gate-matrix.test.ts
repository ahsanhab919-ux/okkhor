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
import {
  provisionUser,
  refreshUserSession,
} from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { STAFF_SCOPES } from "@/src/modules/identity/domain/staff-scopes";
import { getStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";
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
  /**
   * The `admin` column's authority for this row is a *staff* principal holding a scope, not a member
   * holding the retired `admin` role (spec §3.1, §5.4). Under D5 review power is `hasScope(claims,
   * "content-review")`, which a member-audience claim can never satisfy, so the `admin` tier swaps
   * the staff-executive token in. The member tiers are unchanged — a member `admin` is just a member.
   */
  staffAdmin?: boolean;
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
  // Public, but `q` is required (a blank query is 400 SEARCH_VALIDATION_FAILED), so send a real term.
  { name: "GET /api/archive/search", path: "/api/archive/search?q=okkhor", gate: "public", invoke: (t) => archiveSearch(request("/api/archive/search?q=okkhor", t)) },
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
  // Admin-only — anon 401, free/paid 403, admin 200. Content review is scope-gated (Task 13), so its
  // `admin` column is a staff executive carrying `content-review` rather than a member `admin`.
  { name: "GET /api/admin/tasks", path: "/api/admin/tasks", gate: "adminOnly", forbiddenCode: "TASK_FORBIDDEN", invoke: (t) => adminTasks(request("/api/admin/tasks", t)) },
  { name: "GET /api/community/moderation/threads", path: "/api/community/moderation/threads", gate: "adminOnly", forbiddenCode: "COMMUNITY_FORBIDDEN", invoke: (t) => moderationThreads(request("/api/community/moderation/threads", t)) },
  { name: "GET /api/community/moderation/reports", path: "/api/community/moderation/reports", gate: "adminOnly", forbiddenCode: "COMMUNITY_FORBIDDEN", invoke: (t) => moderationReports(request("/api/community/moderation/reports", t)) },
  { name: "GET /api/verification/applications", path: "/api/verification/applications", gate: "adminOnly", forbiddenCode: "VERIFICATION_FORBIDDEN", invoke: (t) => verificationApplications(request("/api/verification/applications", t)) },
  { name: "GET /api/content/reviews", path: "/api/content/reviews", gate: "adminOnly", forbiddenCode: "CONTENT_FORBIDDEN", invoke: (t) => contentReviews(request("/api/content/reviews", t)), staffAdmin: true },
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
  /** The `staffAdmin` rows' token: a staff executive holding `content-review` (spec §5.4). */
  let staffAdminToken: string | undefined;

  async function provision(roles: ("learner" | "scholar")[]) {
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

    tokens.free = free.token;
    tokens.paid = paid.token;

    // The staff executive behind the `staffAdmin` rows. A staff account carries no member role; its
    // review power is the `content-review` scope. `provisionUser` mints the token before any grant
    // exists, so the claim only carries the scope after a re-mint (Task 8).
    const staff = await provisionUser({
      email: `gate-staff-${randomUUID()}@pg.example.com`,
      displayName: "Gate Staff Executive",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    userIds.push(staff.user.id);

    await getStaffScopeRepository().grantScope({
      userId: staff.user.id,
      scope: "content-review",
      grantedBy: staff.user.id,
    });

    staffAdminToken = (
      await refreshUserSession(staff.tokens.refreshToken, {
        deviceHash: hashDeviceId(staff.deviceToken!),
      })
    ).tokens.accessToken;

    // The `admin` column's authority: the retired member `admin` role no longer exists (spec §3.1),
    // so the matrix's administrator is a staff principal. It is an `admin`-tier account granted all
    // thirteen scopes — the breadth the retired role gave every `adminOnly` and `publisher` gate, which
    // a single-scope staff executive could not satisfy. It is deliberately *not* provisioned at the
    // owner tier: `auth_users_single_owner` admits exactly one owner row and the bootstrapped owner
    // already holds it, so a second owner would abort this suite in `beforeAll`.
    const administrator = await provisionUser({
      email: `gate-admin-${randomUUID()}@pg.example.com`,
      displayName: "Gate Matrix Administrator",
      password: "Okkhor2026",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    userIds.push(administrator.user.id);

    await getStaffScopeRepository().replaceScopes(
      administrator.user.id,
      [...STAFF_SCOPES],
      administrator.user.id,
    );

    // Re-mint so the access token carries the granted scopes: `provisionUser` signed the token before
    // any grant row existed, and `scopesForStaff` reads the grants at mint time (spec §6.3).
    tokens.admin = (
      await refreshUserSession(administrator.tokens.refreshToken, {
        deviceHash: hashDeviceId(administrator.deviceToken!),
      })
    ).tokens.accessToken;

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
    // Identity keys are `text` in the schema (not `uuid`), so the arrays are cast as text.
    await pool.query("DELETE FROM membership_payments WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM memberships WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_verification_codes WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_devices WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_sessions WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_staff_scope_grants WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [userIds]);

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
        const token = row.staffAdmin && tier === "admin" ? staffAdminToken : tokens[tier];
        const response = await row.invoke(token);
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
