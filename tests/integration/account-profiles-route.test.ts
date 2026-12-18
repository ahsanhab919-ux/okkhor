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
});
