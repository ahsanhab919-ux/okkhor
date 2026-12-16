import { NextRequest } from "next/server";

import { GET as getSettingsRoute, PATCH as patchSettingsRoute } from "@/app/api/settings/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const SETTINGS_URL = "http://localhost/api/settings";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(method: string, body?: unknown, token?: string) {
  const request = new NextRequest(SETTINGS_URL, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function persona(phoneNumber: string) {
  const result = await provisionUser({
    email: "member-" + (phoneNumber) + "@example.com",
    phoneNumber,
    displayName: "Settings Member",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  return { token: result.tokens.accessToken, userId: result.user.id };
}

describe("settings routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetSettingsStoreForTesting();
  });

  it("rejects unauthenticated reads and writes with 401", async () => {
    const read = await getSettingsRoute(jsonRequest("GET"));

    expect(read.status).toBe(401);
    expect(((await read.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");

    const write = await patchSettingsRoute(jsonRequest("PATCH", { theme: "light" }));

    expect(write.status).toBe(401);
    expect(((await write.json()) as ErrorPayload).error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns the defaults for a member who has never saved", async () => {
    const member = await persona("01712345678");

    const response = await getSettingsRoute(jsonRequest("GET", undefined, member.token));
    const payload = (await response.json()) as {
      preferences: { theme: string; fontScale: number; emailDispatch: boolean };
    };

    expect(response.status).toBe(200);
    expect(payload.preferences.theme).toBe("dark");
    expect(payload.preferences.fontScale).toBe(16);
    expect(payload.preferences.emailDispatch).toBe(true);
  });

  it("persists a partial update, preserves unmentioned fields, and reads it back", async () => {
    const member = await persona("01712345678");

    const first = await patchSettingsRoute(
      jsonRequest("PATCH", { theme: "light", weeklyRoundups: true }, member.token),
    );
    const firstBody = (await first.json()) as {
      preferences: { theme: string; weeklyRoundups: boolean; fontScale: number };
    };

    expect(first.status).toBe(200);
    expect(firstBody.preferences.theme).toBe("light");
    expect(firstBody.preferences.weeklyRoundups).toBe(true);

    const second = await patchSettingsRoute(jsonRequest("PATCH", { fontScale: 22 }, member.token));
    const secondBody = (await second.json()) as {
      preferences: { theme: string; fontScale: number; weeklyRoundups: boolean };
    };

    expect(secondBody.preferences.theme).toBe("light");
    expect(secondBody.preferences.fontScale).toBe(22);
    expect(secondBody.preferences.weeklyRoundups).toBe(true);

    const read = await getSettingsRoute(jsonRequest("GET", undefined, member.token));
    const readBody = (await read.json()) as { preferences: { fontScale: number; weeklyRoundups: boolean } };

    expect(readBody.preferences.fontScale).toBe(22);
    expect(readBody.preferences.weeklyRoundups).toBe(true);
  });

  it("mirrors the saved theme into the pre-paint theme cookie", async () => {
    const member = await persona("01712345678");

    const response = await patchSettingsRoute(jsonRequest("PATCH", { theme: "light" }, member.token));

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("okkhor_theme=light");
  });

  it("rejects an empty or out-of-range payload with 400", async () => {
    const member = await persona("01712345678");

    const empty = await patchSettingsRoute(jsonRequest("PATCH", {}, member.token));

    expect(empty.status).toBe(400);
    expect(((await empty.json()) as ErrorPayload).error.code).toBe("SETTINGS_VALIDATION_FAILED");

    const outOfRange = await patchSettingsRoute(jsonRequest("PATCH", { fontScale: 99 }, member.token));

    expect(outOfRange.status).toBe(400);
    expect(((await outOfRange.json()) as ErrorPayload).error.code).toBe("SETTINGS_VALIDATION_FAILED");
  });

  it("keeps preferences isolated between members", async () => {
    const memberA = await persona("01712345678");
    const memberB = await persona("01798765432");

    await patchSettingsRoute(jsonRequest("PATCH", { theme: "light" }, memberA.token));

    const readB = await getSettingsRoute(jsonRequest("GET", undefined, memberB.token));
    const bodyB = (await readB.json()) as { preferences: { theme: string } };

    expect(bodyB.preferences.theme).toBe("dark");
  });
});
