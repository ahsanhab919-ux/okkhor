import { NextRequest } from "next/server";

import { PATCH as patchCurriculumRoute, POST as postCurriculumRoute } from "@/app/api/curriculum/route";
import {
  getCurriculumStore,
  resetCurriculumStoreForTesting,
} from "@/src/modules/curriculum/infrastructure/curriculum-store";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";

const CURRICULUM_URL = "http://localhost/api/curriculum";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: "POST" | "PATCH", body?: unknown, token?: string) {
  const request = new NextRequest(CURRICULUM_URL, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function persona(phoneNumber: string, roles: UserRole[]) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Curriculum Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles,
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

async function adminPersona(phoneNumber: string) {
  const grant = await provisionUser({
    email: "staff-" + phoneNumber + "@example.com",
    phoneNumber,
    displayName: "Curriculum Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "curriculum-editor",
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return { token: refreshed.tokens.accessToken, userId: grant.user.id };
}

describe("curriculum routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetCurriculumStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postCurriculumRoute(jsonRequest("POST", { title: "Unit", level: "class-9", subject: "Science" }));

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-administrator with 403 and stores nothing", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await postCurriculumRoute(
      jsonRequest("POST", { title: "Unit", level: "class-9", subject: "Science" }, member.token),
    );

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CURRICULUM_FORBIDDEN");
    expect(getCurriculumStore().units).toHaveLength(0);
  });

  it("records an administrator's unit as a draft with 201", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postCurriculumRoute(
      jsonRequest(
        "POST",
        { title: "Force and Motion", level: "class-9", subject: "Science", summary: "Newton's laws." },
        admin.token,
      ),
    );
    const payload = (await response.json()) as {
      unit: { id: string; createdBy: string; status: string; title: string; level: string; subject: string };
    };

    expect(response.status).toBe(201);
    expect(payload.unit.createdBy).toBe(admin.userId);
    expect(payload.unit.status).toBe("draft");
    expect(payload.unit.title).toBe("Force and Motion");
    expect(payload.unit.level).toBe("class-9");
    expect(payload.unit.id).toHaveLength(36);

    expect(getCurriculumStore().units).toHaveLength(1);
    expect(getCurriculumStore().units[0]?.summary).toBe("Newton's laws.");
  });

  it("rejects an empty title with 400 and stores nothing", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postCurriculumRoute(
      jsonRequest("POST", { title: "", level: "class-9", subject: "Science" }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CURRICULUM_VALIDATION_FAILED");
    expect(getCurriculumStore().units).toHaveLength(0);
  });

  it("rejects an unsupported class level with 400", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postCurriculumRoute(
      jsonRequest("POST", { title: "Unit", level: "class-13", subject: "Science" }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CURRICULUM_VALIDATION_FAILED");
  });

  it("publishes a unit through the status endpoint", async () => {
    const admin = await adminPersona("01712345678");

    const created = (await (
      await postCurriculumRoute(jsonRequest("POST", { title: "Force and Motion", level: "class-9", subject: "Science" }, admin.token))
    ).json()) as { unit: { id: string } };

    const response = await patchCurriculumRoute(
      jsonRequest("PATCH", { id: created.unit.id, status: "published" }, admin.token),
    );
    const payload = (await response.json()) as { unit: { status: string; updatedAt: string } };

    expect(response.status).toBe(200);
    expect(payload.unit.status).toBe("published");
    expect(getCurriculumStore().units[0]?.status).toBe("published");
  });

  it("returns 404 when the unit to advance does not exist", async () => {
    const admin = await adminPersona("01712345678");

    const response = await patchCurriculumRoute(jsonRequest("PATCH", { id: "missing", status: "published" }, admin.token));

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CURRICULUM_NOT_FOUND");
  });

  it("refuses a non-administrator's status change with 403", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await patchCurriculumRoute(jsonRequest("PATCH", { id: "u-1", status: "published" }, member.token));

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("CURRICULUM_FORBIDDEN");
  });
});
