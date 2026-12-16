import { NextRequest } from "next/server";

import { DELETE as resumeMembership, POST as cancelMembership } from "@/app/api/membership/cancel/route";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

const CANCEL = "http://localhost/api/membership/cancel";

function cancelRequest(method: "POST" | "DELETE", token?: string) {
  const request = new NextRequest(CANCEL, { method });

  if (token) {
    request.cookies.set(ACCESS_TOKEN_COOKIE, token);
  }

  return request;
}

async function learner() {
  return provisionUser({
    email: "member-01710000012@example.com",
    phoneNumber: "01710000012",
    displayName: "Viewer",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });
}

/** Gives the member an open window far enough out that it never expires mid-test. */
async function giveActiveWindow(userId: string) {
  await getMembershipRepository().upsertMembership({
    userId,
    accessStartsAt: "2026-01-01T00:00:00.000Z",
    accessEndsAt: "2999-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
}

describe("membership cancel route", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetMembershipStoreForTesting();
  });

  it("rejects a signed-out caller with 401", async () => {
    const response = await cancelMembership(cancelRequest("POST"));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(401);
    expect(payload.error.code).toBe("AUTH_UNAUTHORIZED");
  });

  it("records a cancellation at period end and leaves the window open", async () => {
    const session = await learner();
    await giveActiveWindow(session.user.id);

    const response = await cancelMembership(cancelRequest("POST", session.tokens.accessToken));
    const payload = (await response.json()) as {
      state: { status: string; cancelAtPeriodEnd?: boolean; accessEndsAt?: string };
    };

    expect(response.status).toBe(200);
    expect(payload.state.status).toBe("active");
    expect(payload.state.cancelAtPeriodEnd).toBe(true);
    // The member keeps the window they paid for; the membership simply does not renew.
    expect(payload.state.accessEndsAt).toBe("2999-01-01T00:00:00.000Z");
  });

  it("clears a pending cancellation on resume", async () => {
    const session = await learner();
    await giveActiveWindow(session.user.id);

    await cancelMembership(cancelRequest("POST", session.tokens.accessToken));

    const response = await resumeMembership(cancelRequest("DELETE", session.tokens.accessToken));
    const payload = (await response.json()) as { state: { cancelAtPeriodEnd?: boolean } };

    expect(response.status).toBe(200);
    // The flag is absent once cleared (the repository models "not set" as absent, not `false`).
    expect(Boolean(payload.state.cancelAtPeriodEnd)).toBe(false);
  });

  it("rejects a cancellation for a member with no membership window", async () => {
    const session = await learner();

    const response = await cancelMembership(cancelRequest("POST", session.tokens.accessToken));
    const payload = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(404);
    expect(payload.error.code).toBe("MEMBERSHIP_NOT_FOUND");
  });
});
