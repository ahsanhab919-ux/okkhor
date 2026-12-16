import { NextRequest } from "next/server";

import { PATCH as patchVideoRoute, POST as postVideoRoute } from "@/app/api/video/route";
import { provisionUser, refreshUserSession } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import type { UserRole } from "@/src/modules/identity/domain/auth-types";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import {
  getStaffScopeRepository,
  resetStaffScopeRepositoryForTesting,
} from "@/src/modules/identity/infrastructure/staff-scope-repository";
import {
  getVideoStore,
  resetVideoStoreForTesting,
} from "@/src/modules/video/infrastructure/video-store";

const VIDEO_URL = "http://localhost/api/video";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: "POST" | "PATCH", body?: unknown, token?: string) {
  const request = new NextRequest(VIDEO_URL, {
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
    displayName: "Video Administrator",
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
    displayName: "Video Administrator",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: [],
    accountKind: "staff",
    staffTier: "admin",
  });

  await getStaffScopeRepository().grantScope({
    userId: grant.user.id,
    scope: "media-manager",
    grantedBy: grant.user.id,
  });

  const refreshed = await refreshUserSession(grant.tokens.refreshToken, {
    deviceHash: hashDeviceId(grant.deviceToken!),
  });

  return { token: refreshed.tokens.accessToken, userId: grant.user.id };
}

describe("video routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetVideoStoreForTesting();
    resetStaffScopeRepositoryForTesting();
  });

  it("rejects an unauthenticated submission with 401", async () => {
    const response = await postVideoRoute(
      jsonRequest("POST", { title: "Episode", language: "bn", format: "landscape" }),
    );

    expect(response.status).toBe(401);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("refuses a non-administrator with 403 and stores nothing", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await postVideoRoute(
      jsonRequest("POST", { title: "Episode", language: "bn", format: "landscape" }, member.token),
    );

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("VIDEO_FORBIDDEN");
    expect(getVideoStore().productions).toHaveLength(0);
  });

  it("composes an administrator's production as queued with 201", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postVideoRoute(
      jsonRequest(
        "POST",
        { title: "Quantum states, explained", language: "bn", format: "landscape" },
        admin.token,
      ),
    );
    const payload = (await response.json()) as {
      production: { id: string; createdBy: string; status: string; title: string; language: string; format: string };
    };

    expect(response.status).toBe(201);
    expect(payload.production.createdBy).toBe(admin.userId);
    expect(payload.production.status).toBe("queued");
    expect(payload.production.title).toBe("Quantum states, explained");
    expect(payload.production.language).toBe("bn");
    expect(payload.production.format).toBe("landscape");
    expect(payload.production.id).toHaveLength(36);

    expect(getVideoStore().productions).toHaveLength(1);
  });

  it("rejects an empty title with 400 and stores nothing", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postVideoRoute(
      jsonRequest("POST", { title: "", language: "bn", format: "landscape" }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("VIDEO_VALIDATION_FAILED");
    expect(getVideoStore().productions).toHaveLength(0);
  });

  it("rejects an unsupported language with 400", async () => {
    const admin = await adminPersona("01712345678");

    const response = await postVideoRoute(
      jsonRequest("POST", { title: "Episode", language: "fr", format: "landscape" }, admin.token),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("VIDEO_VALIDATION_FAILED");
  });

  it("advances a production through the status endpoint", async () => {
    const admin = await adminPersona("01712345678");

    const created = (await (
      await postVideoRoute(jsonRequest("POST", { title: "Quantum states, explained", language: "bn", format: "landscape" }, admin.token))
    ).json()) as { production: { id: string } };

    const response = await patchVideoRoute(
      jsonRequest("PATCH", { id: created.production.id, status: "in_production" }, admin.token),
    );
    const payload = (await response.json()) as { production: { status: string } };

    expect(response.status).toBe(200);
    expect(payload.production.status).toBe("in_production");
    expect(getVideoStore().productions[0]?.status).toBe("in_production");
  });

  it("returns 404 when the production to advance does not exist", async () => {
    const admin = await adminPersona("01712345678");

    const response = await patchVideoRoute(jsonRequest("PATCH", { id: "missing", status: "published" }, admin.token));

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("VIDEO_NOT_FOUND");
  });

  it("refuses a non-administrator's status change with 403", async () => {
    const member = await persona("01712345678", ["learner"]);

    const response = await patchVideoRoute(jsonRequest("PATCH", { id: "p-1", status: "published" }, member.token));

    expect(response.status).toBe(403);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("VIDEO_FORBIDDEN");
  });
});
