import { NextRequest } from "next/server";

import { PATCH as patchPasswordRoute } from "@/app/api/auth/password/route";
import { DELETE as deleteSessionRoute } from "@/app/api/auth/sessions/[id]/route";
import { GET as getSessionsRoute } from "@/app/api/auth/sessions/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { AuthSessionRecord } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const SESSIONS_URL = "http://localhost/api/auth/sessions";
const PASSWORD_URL = "http://localhost/api/auth/password";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, url: string, body?: unknown, token?: string) {
  const request = new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

function extraSession(id: string, userId: string, deviceId?: string): AuthSessionRecord {
  return {
    id,
    userId,
    familyId: `family-${id}`,
    audience: "member",
    deviceId,
    refreshTokenHash: "test-hash",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastSeenAt: "2026-01-01T00:00:00.000Z",
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

async function persona(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Security Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  const [session] = await getAuthRepository().listSessionsByUserId(result.user.id);

  return { token: result.tokens.accessToken, userId: result.user.id, sessionId: session!.id };
}

describe("security routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
  });

  it("rejects unauthenticated calls with 401", async () => {
    const list = await getSessionsRoute(jsonRequest("GET", SESSIONS_URL));

    expect(list.status).toBe(401);
    expect(((await list.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const remove = await deleteSessionRoute(jsonRequest("DELETE", `${SESSIONS_URL}/s-x`), context("s-x"));

    expect(remove.status).toBe(401);
    expect(((await remove.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const change = await patchPasswordRoute(
      jsonRequest("PATCH", PASSWORD_URL, { currentPassword: "x", newPassword: "BrandNew2026" }),
    );

    expect(change.status).toBe(401);
    expect(((await change.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns only the caller's active sessions, flagging the current one", async () => {
    const member = await persona("01712345678");
    await persona("01798765432");
    await getAuthRepository().createSession(extraSession("s-extra", member.userId));

    const response = await getSessionsRoute(jsonRequest("GET", SESSIONS_URL, undefined, member.token));
    const body = (await response.json()) as {
      sessions: { id: string; isCurrent: boolean }[];
    };

    expect(response.status).toBe(200);
    expect(body.sessions.map((session) => session.id).sort()).toEqual([member.sessionId, "s-extra"].sort());
    expect(body.sessions.filter((session) => session.isCurrent)).toEqual([
      expect.objectContaining({ id: member.sessionId }),
    ]);
  });

  it("revokes an owned session and 404s an unknown one", async () => {
    const member = await persona("01712345678");
    const repository = getAuthRepository();
    await repository.createSession(extraSession("s-extra", member.userId));

    const revoked = await deleteSessionRoute(
      jsonRequest("DELETE", `${SESSIONS_URL}/s-extra`, undefined, member.token),
      context("s-extra"),
    );

    expect(revoked.status).toBe(200);
    expect((await repository.getSessionById("s-extra"))?.revokedAt).toBeDefined();

    const missing = await deleteSessionRoute(
      jsonRequest("DELETE", `${SESSIONS_URL}/s-missing`, undefined, member.token),
      context("s-missing"),
    );

    expect(missing.status).toBe(404);
    expect(((await missing.json()) as ErrorPayload).error.code).toBe("AUTH_SESSION_NOT_FOUND");
  });

  it("404s a session owned by another member and leaves it untouched", async () => {
    const member = await persona("01712345678");
    const other = await persona("01798765432");

    const response = await deleteSessionRoute(
      jsonRequest("DELETE", `${SESSIONS_URL}/${other.sessionId}`, undefined, member.token),
      context(other.sessionId),
    );

    expect(response.status).toBe(404);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_SESSION_NOT_FOUND");
    expect((await getAuthRepository().getSessionById(other.sessionId))?.revokedAt).toBeUndefined();
  });

  it("changes the password and signs the other sessions out", async () => {
    const member = await persona("01712345678");
    const repository = getAuthRepository();
    await repository.createSession(extraSession("s-extra", member.userId));

    const response = await patchPasswordRoute(
      jsonRequest(
        "PATCH",
        PASSWORD_URL,
        { currentPassword: "Okkhor2026", newPassword: "BrandNew2026" },
        member.token,
      ),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ changed: true });
    expect((await repository.getSessionById(member.sessionId))?.revokedAt).toBeUndefined();
    expect((await repository.getSessionById("s-extra"))?.revokedAt).toBeDefined();
  });

  it("400s a wrong current password and 400s a weak new password", async () => {
    const member = await persona("01712345678");

    const mismatched = await patchPasswordRoute(
      jsonRequest(
        "PATCH",
        PASSWORD_URL,
        { currentPassword: "WrongPass1", newPassword: "BrandNew2026" },
        member.token,
      ),
    );

    expect(mismatched.status).toBe(400);
    expect(((await mismatched.json()) as ErrorPayload).error.code).toBe("AUTH_PASSWORD_MISMATCH");

    const weak = await patchPasswordRoute(
      jsonRequest("PATCH", PASSWORD_URL, { currentPassword: "Okkhor2026", newPassword: "weak" }, member.token),
    );

    expect(weak.status).toBe(400);
    expect(((await weak.json()) as ErrorPayload).error.code).toBe("AUTH_VALIDATION_FAILED");
  });

  it("forgets the bound device when its session is revoked", async () => {
    const member = await persona("01712345678");
    const repository = getAuthRepository();
    await repository.createDevice({
      id: "d-extra",
      userId: member.userId,
      deviceHash: "hash-extra",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-01-01T00:00:00.000Z",
    });
    await repository.createSession(extraSession("s-extra", member.userId, "d-extra"));

    const response = await deleteSessionRoute(
      jsonRequest("DELETE", `${SESSIONS_URL}/s-extra`, undefined, member.token),
      context("s-extra"),
    );

    expect(response.status).toBe(200);
    expect(await repository.getDeviceById("d-extra")).toBeUndefined();
  });

  it("refuses a breached new password with AUTH_PASSWORD_BREACHED", async () => {
    const member = await persona("01712345678");

    const response = await patchPasswordRoute(
      jsonRequest(
        "PATCH",
        PASSWORD_URL,
        { currentPassword: "Okkhor2026", newPassword: "password1" },
        member.token,
      ),
    );

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe("AUTH_PASSWORD_BREACHED");
  });
});
