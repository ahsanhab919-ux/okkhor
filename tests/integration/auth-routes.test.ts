import { SignJWT, decodeJwt } from "jose";
import { NextRequest } from "next/server";
import { vi } from "vitest";

import {
  ACCESS_TOKEN_COOKIE,
  DEVICE_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  getAuthSecretKey,
} from "@/src/modules/identity/domain/auth-config";
import { AUTH_RATE_LIMITS } from "@/src/modules/identity/application/auth-rate-limit";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { getMemoryAuthRepository, resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetEphemeralStoreForTesting } from "@/src/modules/platform/infrastructure/ephemeral-store";
import {
  getNotificationMessagesForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";

import { POST as confirmReset } from "@/app/api/auth/password-reset/confirm/route";
import { POST as requestReset } from "@/app/api/auth/password-reset/request/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { PATCH as updateProfile } from "@/app/api/auth/profile/route";
import { POST as refresh, GET as refreshHop } from "@/app/api/auth/refresh/route";
import { POST as register } from "@/app/api/auth/register/route";
import { GET as session } from "@/app/api/auth/session/route";
import { POST as requestVerification } from "@/app/api/auth/verify-email/route";
import { POST as confirmVerification } from "@/app/api/auth/verify-email/confirm/route";

function applyCookies(request: NextRequest, cookie?: string) {
  if (cookie) {
    const [name, value] = cookie.split("=");
    request.cookies.set(name, value);
  }

  return request;
}

function jsonRequest(url: string, body: unknown, cookie?: string) {
  return applyCookies(
    new NextRequest(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

function patchRequest(url: string, body: unknown, cookie?: string) {
  return applyCookies(
    new NextRequest(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    cookie,
  );
}

/** A login request that presents a chosen client IP, so a test can isolate the per-account budget. */
function loginRequestFromIp(email: string, ip: string) {
  return new NextRequest("http://localhost/api/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-real-ip": ip,
    },
    body: JSON.stringify({ email, password: MEMBER_PASSWORD }),
  });
}

function withCookie(request: NextRequest, name: string, value: string) {
  request.cookies.set(name, value);
  return request;
}

/**
 * Re-signs a freshly minted token under the platform's real test secret but with a chosen (or omitted)
 * issuer, so a test can present a token this origin would never have minted — the only way to exercise
 * the `iss` binding end-to-end through a real route.
 */
async function resignToken(token: string, issuer?: string) {
  const { iss: _iss, exp: _exp, iat: _iat, nbf: _nbf, ...claims } = decodeJwt(token);
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(claims.sub))
    .setIssuedAt()
    .setExpirationTime("300s");

  if (issuer !== undefined) {
    jwt.setIssuer(issuer);
  }

  return jwt.sign(await getAuthSecretKey());
}

const MEMBER_EMAIL = "member@example.com";
const MEMBER_PASSWORD = "Okkhor2026";

function registerBody(overrides: Record<string, unknown> = {}) {
  return {
    email: MEMBER_EMAIL,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
    ...overrides,
  };
}

/** A verified member (provisioned, not self-registered) plus the access cookie its session minted. */
async function verifiedAccessCookie(email = MEMBER_EMAIL) {
  const result = await provisionUser({
    email,
    displayName: "Ahsan Habib",
    password: MEMBER_PASSWORD,
    locale: "bn-BD",
    roles: ["learner"],
  });

  return `${ACCESS_TOKEN_COOKIE}=${result.tokens.accessToken}`;
}

describe("auth routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("registers, returns cookies, and exposes the session endpoint", async () => {
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );

    expect(registerResponse.status).toBe(200);

    const accessCookie = registerResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    const refreshCookie = registerResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

    expect(accessCookie).toBeTruthy();
    expect(refreshCookie).toBeTruthy();

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, String(accessCookie));
    const sessionResponse = await session(sessionRequest);

    const sessionPayload = (await sessionResponse.json()) as {
      user: { email: string };
    };

    expect(sessionResponse.status).toBe(200);
    expect(sessionPayload.user.email).toBe(MEMBER_EMAIL);
  });

  it("logs in, refreshes the session, and logs out", async () => {
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );

    const deviceCookie = registerResponse.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const loginResponse = await login(
      withCookie(
        jsonRequest("http://localhost/api/auth/login", {
          email: MEMBER_EMAIL,
          password: MEMBER_PASSWORD,
        }),
        DEVICE_TOKEN_COOKIE,
        String(deviceCookie),
      ),
    );

    const refreshCookie = loginResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    expect(refreshCookie).toBeTruthy();

    const refreshRequest = new NextRequest("http://localhost/api/auth/refresh", {
      method: "POST",
    });
    refreshRequest.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshCookie));
    refreshRequest.cookies.set(DEVICE_TOKEN_COOKIE, String(deviceCookie));
    const refreshResponse = await refresh(refreshRequest);

    expect(refreshResponse.status).toBe(200);
    expect(refreshResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value).not.toBe(refreshCookie);

    const logoutRequest = new NextRequest("http://localhost/api/auth/logout", {
      method: "POST",
    });
    logoutRequest.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value));
    const logoutResponse = await logout(logoutRequest);

    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value).toBe("");
  });

  it("rotates the pair on a navigation hop and continues to the requested page", async () => {
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );
    const refreshCookie = registerResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    const deviceCookie = registerResponse.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    const request = new NextRequest("http://localhost/api/auth/refresh?next=%2Fen%2Flibrary");
    request.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshCookie));
    request.cookies.set(DEVICE_TOKEN_COOKIE, String(deviceCookie));
    const response = await refreshHop(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/en/library");
    expect(response.cookies.get(REFRESH_TOKEN_COOKIE)?.value).toBeTruthy();
    expect(response.cookies.get(REFRESH_TOKEN_COOKIE)?.value).not.toBe(refreshCookie);
  });

  it("builds the hop's redirect on the forwarded public origin, not the internal one", async () => {
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody()),
    );
    const refreshCookie = registerResponse.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    const deviceCookie = registerResponse.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const forwarded = { "x-forwarded-host": "qa.okkhor.io", "x-forwarded-proto": "https" };

    const request = new NextRequest("http://0.0.0.0:3000/api/auth/refresh?next=%2Fen%2Flibrary", {
      headers: forwarded,
    });
    request.cookies.set(REFRESH_TOKEN_COOKIE, String(refreshCookie));
    request.cookies.set(DEVICE_TOKEN_COOKIE, String(deviceCookie));
    const response = await refreshHop(request);

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://qa.okkhor.io/en/library");

    const failed = await refreshHop(
      new NextRequest("http://0.0.0.0:3000/api/auth/refresh?next=%2Fen%2Flibrary", {
        headers: forwarded,
      }),
    );

    expect(failed.headers.get("location")).toBe("https://qa.okkhor.io/auth?next=%2Fen%2Flibrary");
  });

  it("lands on /auth with the same destination when the hop cannot rotate", async () => {
    const response = await refreshHop(
      new NextRequest("http://localhost/api/auth/refresh?next=%2Fen%2Flibrary"),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/auth?next=%2Fen%2Flibrary");
    expect(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value).toBe("");
  });

  it("clears the session cookies even when sign-out fails, so the same request can still retry", async () => {
    const account = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const refreshToken = account.cookies.get(REFRESH_TOKEN_COOKIE)!.value;
    const request = withCookie(new NextRequest("http://localhost/api/auth/logout", { method: "POST" }),
      REFRESH_TOKEN_COOKIE, refreshToken);
    vi.spyOn(getMemoryAuthRepository(), "revokeSessionsByFamilyId")
      .mockRejectedValueOnce(new Error("Database unavailable"));

    const failed = await logout(request);
    expect(failed.status).toBe(500);
    // A failed server-side revoke must not leave the member signed in: the cookies are cleared even
    // on the 500, matching the owner route (backend-audit F-8).
    expect(failed.cookies.get(REFRESH_TOKEN_COOKIE)?.value).toBe("");
    expect(failed.cookies.get(ACCESS_TOKEN_COOKIE)?.value).toBe("");

    const retried = await logout(request);
    expect(retried.status).toBe(200);
    expect(retried.cookies.get(REFRESH_TOKEN_COOKIE)?.value).toBe("");
  });

  it("delivers the reset code through the log channel and confirms with it", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));

    const requestResponse = await requestReset(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: MEMBER_EMAIL,
      }),
    );

    const requestPayload = (await requestResponse.json()) as {
      accepted: boolean;
      resetTokenPreview: string;
    };

    expect(requestResponse.status).toBe(200);
    expect(requestPayload.accepted).toBe(true);
    expect(requestPayload.resetTokenPreview).toMatch(/^\d{6}$/);
    expect(
      getNotificationMessagesForTesting().some((message) =>
        message.body.includes(requestPayload.resetTokenPreview),
      ),
    ).toBe(true);

    const confirmResponse = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        email: MEMBER_EMAIL,
        token: requestPayload.resetTokenPreview,
        newPassword: "Okkhor3030",
      }),
    );

    expect(confirmResponse.status).toBe(200);
  });

  it("never returns the reset code in the response under a real channel", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", "sms");
    vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", "https://sms.example/send");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 200 })));

    const requestResponse = await requestReset(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: MEMBER_EMAIL,
      }),
    );

    const payload = (await requestResponse.json()) as {
      accepted: boolean;
      resetTokenPreview?: string;
    };

    expect(payload.accepted).toBe(true);
    expect(payload.resetTokenPreview).toBeUndefined();
  });

  it("rate limits repeated login attempts from the same client", async () => {
    const { limit } = AUTH_RATE_LIMITS.login;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const response = await login(
        jsonRequest("http://localhost/api/auth/login", {
          email: MEMBER_EMAIL,
          password: MEMBER_PASSWORD,
        }),
      );

      expect(response.status).not.toBe(429);
    }

    const blockedResponse = await login(
      jsonRequest("http://localhost/api/auth/login", {
        email: MEMBER_EMAIL,
        password: MEMBER_PASSWORD,
      }),
    );

    const blockedPayload = (await blockedResponse.json()) as {
      error: { code: string };
    };

    expect(blockedResponse.status).toBe(429);
    expect(blockedPayload.error.code).toBe("AUTH_RATE_LIMITED");
  });

  it("spends one per-account login budget across email case variants", async () => {
    const { limit } = AUTH_RATE_LIMITS.loginAccount;

    // A fresh client IP per attempt keeps the per-client `login` scope from tripping first, so this
    // isolates the per-account budget; alternating the case of one address would otherwise spend two
    // separate budgets and let the caller past the throttle.
    for (let attempt = 0; attempt < limit; attempt += 1) {
      const email = attempt % 2 === 0 ? MEMBER_EMAIL : MEMBER_EMAIL.toUpperCase();
      const response = await login(loginRequestFromIp(email, `203.0.113.${attempt + 1}`));

      expect(response.status).not.toBe(429);
    }

    const blockedResponse = await login(loginRequestFromIp(MEMBER_EMAIL, "203.0.113.200"));
    const blockedPayload = (await blockedResponse.json()) as { error: { code: string } };

    expect(blockedResponse.status).toBe(429);
    expect(blockedPayload.error.code).toBe("AUTH_RATE_LIMITED");
  });

  it("rate limits the reset confirm endpoint", async () => {
    const { limit } = AUTH_RATE_LIMITS.passwordResetConfirm;

    for (let attempt = 0; attempt < limit; attempt += 1) {
      const response = await confirmReset(
        jsonRequest("http://localhost/api/auth/password-reset/confirm", {
          email: MEMBER_EMAIL,
          token: "000000",
          newPassword: "Okkhor3030",
        }),
      );

      expect(response.status).not.toBe(429);
    }

    const blockedResponse = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        email: MEMBER_EMAIL,
        token: "000000",
        newPassword: "Okkhor3030",
      }),
    );

    const blockedPayload = (await blockedResponse.json()) as {
      error: { code: string };
    };

    expect(blockedResponse.status).toBe(429);
    expect(blockedPayload.error.code).toBe("AUTH_RATE_LIMITED");
  });

  it("updates the owner's account email through the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const setResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "new@example.com" }, accessCookie),
    );
    const setPayload = (await setResponse.json()) as { user: { email: string } };

    expect(setResponse.status).toBe(200);
    expect(setPayload.user.email).toBe("new@example.com");
  });

  it("treats an email case variation as the same account on register and sign-in", async () => {
    // Registered in mixed case; the address is normalized to lowercase at the boundary.
    const registerResponse = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody({ email: "Member@Example.com" })),
    );

    expect(registerResponse.status).toBe(200);
    const accessCookie = String(registerResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value);
    const deviceCookie = registerResponse.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, accessCookie);
    const sessionPayload = (await (await session(sessionRequest)).json()) as {
      user: { email: string; emailVerifiedAt?: string };
    };
    expect(sessionPayload.user.email).toBe(MEMBER_EMAIL);
    expect(sessionPayload.user.emailVerifiedAt).toBeUndefined();

    const loginResponse = await login(
      withCookie(
        jsonRequest("http://localhost/api/auth/login", {
          email: "MEMBER@EXAMPLE.COM",
          password: MEMBER_PASSWORD,
        }),
        DEVICE_TOKEN_COOKIE,
        String(deviceCookie),
      ),
    );

    const loginPayload = (await loginResponse.json()) as { status: string; user?: { email: string } };
    expect(loginResponse.status).toBe(200);
    expect(loginPayload.status).toBe("email_unverified");
    expect(loginPayload.user?.email).toBe(MEMBER_EMAIL);

    const verificationCookie = `${ACCESS_TOKEN_COOKIE}=${loginResponse.cookies.get(ACCESS_TOKEN_COOKIE)?.value}`;
    const delivery = await requestVerification(
      jsonRequest("http://localhost/api/auth/verify-email", {}, verificationCookie),
    );
    expect(delivery.status).toBe(200);
    const code = getNotificationMessagesForTesting().at(-1)?.body.match(/\b\d{6}\b/)?.[0];
    expect(code).toBeDefined();

    const proof = await confirmVerification(
      jsonRequest("http://localhost/api/auth/verify-email/confirm", { code }, verificationCookie),
    );
    expect(proof.status).toBe(200);
    expect(await proof.json()).toMatchObject({
      user: { email: MEMBER_EMAIL, emailVerifiedAt: expect.any(String) },
    });
  });

  it("returns a structured 409 when the new email is registered to another account", async () => {
    await verifiedAccessCookie("taken@example.com");
    const accessCookie = await verifiedAccessCookie();

    // A case-variant of another account's address is caught by the case-insensitive guard, so the
    // unique-constraint violation never surfaces as an unmapped 500.
    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "Taken@Example.com" }, accessCookie),
    );
    const payload = (await response.json()) as { error: { code: string; message: string } };

    expect(response.status).toBe(409);
    expect(payload.error.code).toBe("AUTH_USER_EXISTS");
    expect(payload.error.message).toContain("already registered");
  });

  it("refuses to clear the required account email", async () => {
    const accessCookie = await verifiedAccessCookie();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "" }, accessCookie),
    );
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VALIDATION_FAILED");
  });

  it("rejects an unauthenticated profile update", async () => {
    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "member@example.com" }),
    );

    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("rejects a malformed email on the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { email: "not-an-email" }, accessCookie),
    );

    const payload = (await response.json()) as {
      error: {
        code: string;
        requestId: string;
        details?: { issues: { path: string; message: string }[] };
      };
    };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VALIDATION_FAILED");
    // The uniform envelope carries a correlation id (echoed on the response) and field-level issues.
    expect(payload.error.requestId).toBeTruthy();
    expect(response.headers.get("x-request-id")).toBe(payload.error.requestId);
    expect(payload.error.details?.issues.some((issue) => issue.path === "email")).toBe(true);
  });

  it("updates and clears the owner's bio through the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const setResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { bio: "  Soil scientist.  " }, accessCookie),
    );
    const setPayload = (await setResponse.json()) as { user: { bio?: string } };

    expect(setResponse.status).toBe(200);
    expect(setPayload.user.bio).toBe("Soil scientist.");

    const clearResponse = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { bio: "" }, accessCookie),
    );
    const clearPayload = (await clearResponse.json()) as { user: { bio?: string } };

    expect(clearResponse.status).toBe(200);
    expect(clearPayload.user.bio).toBeUndefined();
  });

  it("rejects a bio longer than 280 characters on the profile endpoint", async () => {
    const accessCookie = await verifiedAccessCookie();

    const response = await updateProfile(
      patchRequest("http://localhost/api/auth/profile", { bio: "x".repeat(281) }, accessCookie),
    );

    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(400);
    expect(payload.error.code).toBe("AUTH_VALIDATION_FAILED");
  });

  it("rejects a breached password at register and reset confirm", async () => {
    const blockedRegister = await register(
      jsonRequest("http://localhost/api/auth/register", registerBody({ password: "password1" })),
    );

    expect(blockedRegister.status).toBe(400);
    expect(
      ((await blockedRegister.json()) as { error: { code: string } }).error.code,
    ).toBe("AUTH_PASSWORD_BREACHED");

    await register(
      jsonRequest(
        "http://localhost/api/auth/register",
        registerBody({ email: "reset-target@example.com", password: "vX9!qLm2#Rw7pTz" }),
      ),
    );

    const requestResponse = await requestReset(
      jsonRequest("http://localhost/api/auth/password-reset/request", {
        email: "reset-target@example.com",
      }),
    );
    const requestPayload = (await requestResponse.json()) as { resetTokenPreview: string };

    const blockedReset = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        email: "reset-target@example.com",
        token: requestPayload.resetTokenPreview,
        newPassword: "password1",
      }),
    );

    expect(blockedReset.status).toBe(400);
    expect(
      ((await blockedReset.json()) as { error: { code: string } }).error.code,
    ).toBe("AUTH_PASSWORD_BREACHED");
  });
});

describe("the token issuer binding on the auth routes", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetEphemeralStoreForTesting();
    resetLogNotificationChannelForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("mints the session's access and refresh tokens under the platform issuer", async () => {
    const response = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));

    const accessToken = String(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value);
    const refreshToken = String(response.cookies.get(REFRESH_TOKEN_COOKIE)?.value);

    expect(decodeJwt(accessToken).iss).toBe("okkhor");
    expect(decodeJwt(refreshToken).iss).toBe("okkhor");
  });

  it("refuses a session cookie minted by a foreign authority", async () => {
    const response = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const foreign = await resignToken(String(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value), "someone-else");

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, foreign);
    const sessionResponse = await session(sessionRequest);

    expect(sessionResponse.status).toBe(401);
    expect(
      ((await sessionResponse.json()) as { error: { code: string } }).error.code,
    ).toBe("AUTH_TOKEN_INVALID");
  });

  it("refuses a refresh cookie minted by a foreign authority", async () => {
    const response = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const foreign = await resignToken(String(response.cookies.get(REFRESH_TOKEN_COOKIE)?.value), "someone-else");

    const refreshRequest = new NextRequest("http://localhost/api/auth/refresh", { method: "POST" });
    refreshRequest.cookies.set(REFRESH_TOKEN_COOKIE, foreign);
    const refreshResponse = await refresh(refreshRequest);

    expect(refreshResponse.status).toBe(401);
    expect(
      ((await refreshResponse.json()) as { error: { code: string } }).error.code,
    ).toBe("AUTH_TOKEN_INVALID");
  });

  it("refuses a session cookie with a missing issuer", async () => {
    const response = await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    const missingIss = await resignToken(String(response.cookies.get(ACCESS_TOKEN_COOKIE)?.value));

    expect(decodeJwt(missingIss).iss).toBeUndefined();

    const sessionRequest = new NextRequest("http://localhost/api/auth/session");
    sessionRequest.cookies.set(ACCESS_TOKEN_COOKIE, missingIss);
    const sessionResponse = await session(sessionRequest);

    expect(sessionResponse.status).toBe(401);
    expect(
      ((await sessionResponse.json()) as { error: { code: string } }).error.code,
    ).toBe("AUTH_TOKEN_INVALID");
  });

  it("trusts the resetting browser and mints a member session on password reset confirm", async () => {
    await register(jsonRequest("http://localhost/api/auth/register", registerBody()));
    await requestReset(jsonRequest("http://localhost/api/auth/password-reset/request", { email: MEMBER_EMAIL }));

    const messages = getNotificationMessagesForTesting();
    const resetMessage = messages
      .filter((m) => m.body.includes("password reset code"))
      .at(-1);
    const code = resetMessage?.body.match(/\b(\d{6})\b/)?.[1];
    expect(code).toBeDefined();

    const confirmRes = await confirmReset(
      jsonRequest("http://localhost/api/auth/password-reset/confirm", {
        email: MEMBER_EMAIL,
        token: code,
        newPassword: "Updated#Password2026",
      }),
    );

    expect(confirmRes.status).toBe(200);
    const confirmBody = (await confirmRes.json()) as { status?: string };
    expect(confirmBody.status).toBe("authenticated");

    const accessCookie = confirmRes.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    const refreshCookie = confirmRes.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
    const deviceCookie = confirmRes.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    expect(accessCookie).toBeTruthy();
    expect(refreshCookie).toBeTruthy();
    expect(deviceCookie).toBeTruthy();

    // Signing in again with the same browser's device cookie should NOT trigger step_up_required.
    const nextLoginReq = jsonRequest("http://localhost/api/auth/login", {
      email: MEMBER_EMAIL,
      password: "Updated#Password2026",
    });
    nextLoginReq.cookies.set(DEVICE_TOKEN_COOKIE, String(deviceCookie));
    const nextLoginRes = await login(nextLoginReq);
    expect(nextLoginRes.status).toBe(200);
    expect(((await nextLoginRes.json()) as { status: string }).status).toBe("authenticated");
  });
});
