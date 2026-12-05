import { NextRequest } from "next/server";

import { GET as membershipStateRoute } from "@/app/api/membership/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const STATE = "http://localhost/api/membership";

function stateRequest(token?: string) {
  const request = new NextRequest(STATE);

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learner() {
  return provisionUser({
    email: "member-01710000011@example.com",
    phoneNumber: "01710000011",
    displayName: "Viewer",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });
}

describe("membership state route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await membershipStateRoute(stateRequest());
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("returns the plan catalog and a none state for a member without access", async () => {
    const session = await learner();
    const response = await membershipStateRoute(stateRequest(session.tokens.accessToken));
    const payload = (await response.json()) as {
      state: { status: string };
      plans: { code: string }[];
    };

    expect(response.status).toBe(200);
    expect(payload.state.status).toBe("none");
    expect(payload.plans.map((plan) => plan.code)).toEqual([
      "mobile-monthly",
      "mobile-quarterly",
      "mobile-annual",
      "standard-monthly",
      "standard-quarterly",
      "standard-annual",
      "premium-monthly",
      "premium-quarterly",
      "premium-annual",
    ]);
  });

  it("reports an active state for a member with an open window", async () => {
    const session = await learner();
    await getMembershipRepository().upsertMembership({
      userId: session.user.id,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    const response = await membershipStateRoute(stateRequest(session.tokens.accessToken));
    const payload = (await response.json()) as { state: { status: string } };

    expect(payload.state.status).toBe("active");
  });
});
