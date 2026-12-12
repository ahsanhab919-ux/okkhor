import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";

import { DELETE, GET, PATCH, POST } from "@/app/api/admin/tasks/route";
import { POST as grantRoleRoute } from "@/app/api/admin/users/[id]/roles/route";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import { resetTaskStoreForTesting } from "@/src/modules/tasks/infrastructure/task-store";

function authedRequest(url: string, method: string, token?: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { cookie: `${ACCESS_TOKEN_COOKIE}=${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("admin tasks & role grant API routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetTaskStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("enforces admin auth on /api/admin/tasks and supports CRUD", async () => {
    const learner = await provisionUser({
      email: "member-01710000111@example.com",
      phoneNumber: "01710000111",
      displayName: "Learner User",
      password: "Password1",
      locale: "bn-BD",
      roles: ["learner"],
    });
    const admin = await provisionUser({
      email: "member-01710000222@example.com",
      phoneNumber: "01710000222",
      displayName: "Admin User",
      password: "Password1",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    // `/api/admin/tasks` is `hasScope(claims, "task-manager")` (Task 15); grant, then re-mint.
    await getStaffScopeRepository().grantScope({
      userId: admin.user.id,
      scope: "task-manager",
      grantedBy: admin.user.id,
    });
    const refreshed = await refreshUserSession(admin.tokens.refreshToken, {
      deviceHash: hashDeviceId(admin.deviceToken!),
    });
    const adminToken = refreshed.tokens.accessToken;

    const unauthRes = await GET(authedRequest("http://localhost/api/admin/tasks", "GET"));
    expect(unauthRes.status).toBe(401);

    const forbiddenRes = await GET(
      authedRequest("http://localhost/api/admin/tasks", "GET", learner.tokens.accessToken),
    );
    expect(forbiddenRes.status).toBe(403);

    const createRes = await POST(
      authedRequest("http://localhost/api/admin/tasks", "POST", adminToken, {
        title: "Audit weekly digest schedule",
        priority: "high",
      }),
    );
    expect(createRes.status).toBe(201);
    const { task } = (await createRes.json()) as { task: { id: string; status: string } };
    expect(task.status).toBe("todo");

    const patchRes = await PATCH(
      authedRequest("http://localhost/api/admin/tasks", "PATCH", adminToken, {
        id: task.id,
        status: "in_progress",
      }),
    );
    expect(patchRes.status).toBe(200);

    const delRes = await DELETE(
      authedRequest(
        `http://localhost/api/admin/tasks?id=${encodeURIComponent(task.id)}`,
        "DELETE",
        adminToken,
      ),
    );
    expect(delRes.status).toBe(200);
  });

  it("enforces admin-only role grants on POST /api/admin/users/[id]/roles", async () => {
    const learner = await provisionUser({
      email: "member-01710000333@example.com",
      phoneNumber: "01710000333",
      displayName: "Target Learner",
      password: "Password1",
      locale: "bn-BD",
      roles: ["learner"],
    });
    const admin = await provisionUser({
      email: "member-01710000444@example.com",
      phoneNumber: "01710000444",
      displayName: "Platform Admin",
      password: "Password1",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });

    const forbidden = await grantRoleRoute(
      authedRequest(
        `http://localhost/api/admin/users/${learner.user.id}/roles`,
        "POST",
        learner.tokens.accessToken,
        { role: "scholar" },
      ),
      { params: Promise.resolve({ id: learner.user.id }) },
    );
    expect(forbidden.status).toBe(403);

    const ok = await grantRoleRoute(
      authedRequest(
        `http://localhost/api/admin/users/${learner.user.id}/roles`,
        "POST",
        admin.tokens.accessToken,
        { role: "scholar" },
      ),
      { params: Promise.resolve({ id: learner.user.id }) },
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { user: { roles: string[] } };
    expect(body.user.roles).toContain("scholar");
  });

  it("reserves administrator grants for super admins", async () => {
    const learner = await provisionUser({
      email: "member-01710000555@example.com",
      phoneNumber: "01710000555",
      displayName: "Role Target",
      password: "Password1",
      locale: "bn-BD",
      roles: ["learner"],
    });
    const staffAdmin = await provisionUser({
      email: "member-01710000666@example.com",
      phoneNumber: "01710000666",
      displayName: "Staff Admin",
      password: "Password1",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
    });
    const superAdmin = await provisionUser({
      email: "member-01710000777@example.com",
      phoneNumber: "01710000777",
      displayName: "Super Admin",
      password: "Password1",
      locale: "bn-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "owner",
    });

    const forbidden = await grantRoleRoute(
      authedRequest(
        `http://localhost/api/admin/users/${learner.user.id}/roles`,
        "POST",
        staffAdmin.tokens.accessToken,
        { role: "admin" },
      ),
      { params: Promise.resolve({ id: learner.user.id }) },
    );
    expect(forbidden.status).toBe(403);

    const ok = await grantRoleRoute(
      authedRequest(
        `http://localhost/api/admin/users/${learner.user.id}/roles`,
        "POST",
        superAdmin.tokens.accessToken,
        { role: "super_admin" },
      ),
      { params: Promise.resolve({ id: learner.user.id }) },
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { user: { roles: string[] } };
    expect(body.user.roles).toContain("super_admin");
    expect(body.user.roles).toContain("admin");
  });
});
