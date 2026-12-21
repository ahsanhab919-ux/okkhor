import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetSession, mockGetMembershipState } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetMembershipState: vi.fn(),
}));

vi.mock("@/src/modules/identity/application/auth-service", () => ({
  getSessionFromAccessToken: mockGetSession,
}));

vi.mock("@/src/modules/membership/application/membership-service", () => ({
  getMembershipState: mockGetMembershipState,
}));

import { GET, POST } from "@/app/api/account/profiles/route";
import { DELETE, PATCH } from "@/app/api/account/profiles/[id]/route";
import { POST as verifyPin } from "@/app/api/account/profiles/[id]/verify-pin/route";
import { resetMemberProfilesForTesting } from "@/src/modules/identity/infrastructure/member-profiles-repository";

function makeReq(url: string, init?: { method?: string; body?: unknown; cookie?: string }) {
  return new NextRequest(url, {
    method: init?.method ?? "GET",
    headers: {
      ...(init?.cookie ? { cookie: init.cookie } : {}),
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
}

describe("/api/account/profiles routes", () => {
  beforeEach(() => {
    resetMemberProfilesForTesting();
    mockGetSession.mockResolvedValue({
      user: { id: "user-p1", displayName: "Ahsan" },
    });
    mockGetMembershipState.mockResolvedValue({ tier: "standard", status: "active" });
  });

  it("rejects anonymous callers with 401", async () => {
    const res = await GET(makeReq("http://localhost:3000/api/account/profiles"));
    expect(res.status).toBe(401);
  });

  it("lists seeded primary profile, creates up to tier limit, updates, and protects primary delete", async () => {
    const cookie = "okkhor_access=valid-token";
    const listRes = await GET(makeReq("http://localhost:3000/api/account/profiles", { cookie }));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      profiles: { id: string; isDefault: boolean }[];
      maxProfiles: number;
    };
    expect(listBody.maxProfiles).toBe(3);
    expect(listBody.profiles).toHaveLength(1);
    const primaryId = listBody.profiles[0].id;

    const create2 = await POST(
      makeReq("http://localhost:3000/api/account/profiles", {
        method: "POST",
        cookie,
        body: { name: "Partner", preferredDevices: ["mobile", "tv"] },
      }),
    );
    expect(create2.status).toBe(201);
    const { profile: second } = (await create2.json()) as { profile: { id: string } };

    const create3 = await POST(
      makeReq("http://localhost:3000/api/account/profiles", {
        method: "POST",
        cookie,
        body: { name: "Kids", isKids: true, preferredDevices: ["mobile"] },
      }),
    );
    expect(create3.status).toBe(201);

    const create4 = await POST(
      makeReq("http://localhost:3000/api/account/profiles", {
        method: "POST",
        cookie,
        body: { name: "Fourth" },
      }),
    );
    expect(create4.status).toBe(403);

    const patchRes = await PATCH(
      makeReq(`http://localhost:3000/api/account/profiles/${primaryId}`, {
        method: "PATCH",
        cookie,
        body: { preferredDevices: ["mobile", "desktop", "web", "tv"] },
      }),
      { params: Promise.resolve({ id: primaryId }) },
    );
    expect(patchRes.status).toBe(200);

    const delPrimary = await DELETE(
      makeReq(`http://localhost:3000/api/account/profiles/${primaryId}`, {
        method: "DELETE",
        cookie,
      }),
      { params: Promise.resolve({ id: primaryId }) },
    );
    expect(delPrimary.status).toBe(400);

    const delSecond = await DELETE(
      makeReq(`http://localhost:3000/api/account/profiles/${second.id}`, {
        method: "DELETE",
        cookie,
      }),
      { params: Promise.resolve({ id: second.id }) },
    );
    expect(delSecond.status).toBe(200);
  });

  it("supports optional 4-digit Profile Lock PIN set, clear, and verify without exposing pinHash", async () => {
    const cookie = "okkhor_access=valid-token";
    const created = await POST(
      makeReq("http://localhost:3000/api/account/profiles", {
        method: "POST",
        cookie,
        body: { name: "Locked Scholar", pin: "4821" },
      }),
    );
    expect(created.status).toBe(201);
    const { profile } = (await created.json()) as {
      profile: { id: string; hasPin: boolean; pinHash?: unknown };
    };
    expect(profile.hasPin).toBe(true);
    expect(profile.pinHash).toBeUndefined();

    // Wrong PIN returns 403 PROFILE_PIN_INVALID
    const wrongRes = await verifyPin(
      makeReq(`http://localhost:3000/api/account/profiles/${profile.id}/verify-pin`, {
        method: "POST",
        cookie,
        body: { pin: "0000" },
      }),
      { params: Promise.resolve({ id: profile.id }) },
    );
    expect(wrongRes.status).toBe(403);
    const wrongBody = (await wrongRes.json()) as { error: { code: string; message: string } };
    expect(wrongBody.error.code).toBe("PROFILE_PIN_INVALID");

    // Correct PIN returns 200 { verified: true }
    const okRes = await verifyPin(
      makeReq(`http://localhost:3000/api/account/profiles/${profile.id}/verify-pin`, {
        method: "POST",
        cookie,
        body: { pin: "4821" },
      }),
      { params: Promise.resolve({ id: profile.id }) },
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ verified: true });

    // Invalid PIN format returns 400
    const badFormat = await PATCH(
      makeReq(`http://localhost:3000/api/account/profiles/${profile.id}`, {
        method: "PATCH",
        cookie,
        body: { pin: "12ab" },
      }),
      { params: Promise.resolve({ id: profile.id }) },
    );
    expect(badFormat.status).toBe(400);

    // Clearing PIN via null sets hasPin: false
    const cleared = await PATCH(
      makeReq(`http://localhost:3000/api/account/profiles/${profile.id}`, {
        method: "PATCH",
        cookie,
        body: { pin: null },
      }),
      { params: Promise.resolve({ id: profile.id }) },
    );
    expect(cleared.status).toBe(200);
    const clearedBody = (await cleared.json()) as { profile: { hasPin: boolean } };
    expect(clearedBody.profile.hasPin).toBe(false);
  });
});
