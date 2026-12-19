import { vi } from "vitest";

import {
  confirmEmailVerification,
  confirmLoginStepUp,
  confirmPhoneVerification,
  ensureSession,
  fetchWithSession,
  getUserInitials,
  login,
  removePhoneNumber,
  requestEmailVerification,
  requestLoginStepUp,
  requestPhoneVerification,
} from "@/src/modules/identity/client/session-client";

describe("session client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns initials from display names", () => {
    expect(getUserInitials("Ahsan Habib")).toBe("AH");
    expect(getUserInitials("Okkhor")).toBe("O");
  });

  it("refreshes and retries session lookup when the first request fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { message: "expired" },
          }),
          { status: 401 },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u-1",
              email: "member@example.com",
              displayName: "Ahsan Habib",
              locale: "bn-BD",
              roles: ["learner"],
              createdAt: "2026-07-18T00:00:00.000Z",
              updatedAt: "2026-07-18T00:00:00.000Z",
              passwordUpdatedAt: "2026-07-18T00:00:00.000Z",
            },
            sessionId: "sess-1",
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal("fetch", fetchMock);

    const session = await ensureSession();

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/refresh",
      expect.objectContaining({
        method: "POST",
      }),
    );
    expect(session.user.email).toBe("member@example.com");
  });

  it("replays a request once after refreshing a lapsed access token", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ viewer: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchWithSession("/api/viewer", { credentials: "include" });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/refresh",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/viewer", { credentials: "include" });
  });

  it("returns the original 401 when the refresh itself fails, without replaying", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchWithSession("/api/viewer")).resolves.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not refresh a request that did not answer 401", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchWithSession("/api/viewer");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("resends the verification code and confirms it through the verify-email endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ user: { id: "u-1" }, tokenMeta: {} }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestEmailVerification()).resolves.toEqual({ sent: true });
    expect((await confirmEmailVerification("123456")).id).toBe("u-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/verify-email",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/verify-email/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "123456" }),
      }),
    );
  });

  it("drives the phone enrollment endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestPhoneVerification("01712345678")).resolves.toEqual({ sent: true });
    expect((await confirmPhoneVerification("123456")).id).toBe("u-1");
    expect((await removePhoneNumber()).id).toBe("u-1");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/verify-phone",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ phoneNumber: "01712345678" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/verify-phone/confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ code: "123456" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/auth/verify-phone",
      expect.objectContaining({
        method: "DELETE",
      }),
    );
  });

  it("returns an authenticated result when the device is already trusted", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "authenticated", user: { id: "u-1" }, tokenMeta: {} }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toMatchObject({
      status: "authenticated",
      user: { id: "u-1" },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "member@example.com",
          identifier: "member@example.com",
          password: "Okkhor2026",
          portal: "member",
          rememberMe: true,
        }),
      }),
    );
  });

  it("returns a step-up-required result with masked destinations for a new device", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ status: "step_up_required", destinations: { email: "m•••@example.com" } }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toEqual({
      status: "step_up_required",
      destinations: { email: "m•••@example.com" },
    });
  });

  it("surfaces the plan nudge for a verified member with no active plan", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "authenticated",
          nextAction: "choose_plan",
          user: { id: "u-1" },
          tokenMeta: {},
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toEqual({
      status: "authenticated",
      user: { id: "u-1" },
      nextAction: "choose_plan",
    });
  });

  it("surfaces the unverified-address branch without a destination", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "email_unverified" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(login("member@example.com", "Okkhor2026")).resolves.toEqual({
      status: "email_unverified",
    });
  });

  it("drives the step-up confirm and resend endpoints", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "u-1" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ sent: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    expect((await confirmLoginStepUp("123456")).user.id).toBe("u-1");
    await expect(requestLoginStepUp()).resolves.toEqual({ sent: true });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/auth/login/step-up",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "123456" }) }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/auth/login/step-up/request",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
