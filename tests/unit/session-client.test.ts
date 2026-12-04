import { vi } from "vitest";

import {
  confirmEmailVerification,
  confirmPhoneVerification,
  ensureSession,
  getUserInitials,
  removePhoneNumber,
  requestEmailVerification,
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
});
