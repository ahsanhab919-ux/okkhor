import { beforeEach, describe, expect, it } from "vitest";

import {
  MAX_PAYOUT_PAGE_SIZE,
  listPayoutRequests,
  requestPayout,
} from "@/src/modules/payouts/application/payout-service";
import type { PayoutActor } from "@/src/modules/payouts/domain/payout-types";
import { resetPayoutStoreForTesting } from "@/src/modules/payouts/infrastructure/payout-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: PayoutActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["finance"]),
};
const scholar: PayoutActor = {
  id: "u-scholar",
  roles: ["scholar"],
  claims: memberClaims("u-scholar", ["scholar"]),
};
const other: PayoutActor = {
  id: "u-other",
  roles: ["scholar"],
  claims: memberClaims("u-other", ["scholar"]),
};
const learner: PayoutActor = {
  id: "u-learner",
  roles: ["learner"],
  claims: memberClaims("u-learner", ["learner"]),
};

function withdrawal(amount = 5000) {
  return { amount, method: "bkash" as const, accountReference: "01712345678" };
}

beforeEach(() => {
  resetPayoutStoreForTesting();
});

describe("payout service", () => {
  it("opens a request stamped with the caller, the default status, and a decision trail-free id", async () => {
    const request = await requestPayout(scholar, withdrawal());

    expect(request).toMatchObject({
      scholarId: "u-scholar",
      amount: 5000,
      method: "bkash",
      status: "requested",
    });
    expect(request.id).toHaveLength(36);
  });

  it("lets an administrator see the whole queue and a scholar only their own", async () => {
    await requestPayout(scholar, withdrawal());
    await requestPayout(other, withdrawal());

    const queue = await listPayoutRequests(admin);
    expect(queue.map((request) => request.scholarId).sort()).toEqual(["u-other", "u-scholar"]);

    const mine = await listPayoutRequests(scholar);
    expect(mine).toHaveLength(1);
    expect(mine[0].scholarId).toBe("u-scholar");
  });

  it("caps the queue at the page size regardless of the requested limit", async () => {
    for (let index = 0; index < MAX_PAYOUT_PAGE_SIZE + 3; index += 1) {
      await requestPayout(scholar, withdrawal());
    }

    expect(await listPayoutRequests(admin, { limit: 999 })).toHaveLength(MAX_PAYOUT_PAGE_SIZE);
  });

  it("rejects a caller who may neither request nor manage payouts", async () => {
    await expect(listPayoutRequests(learner)).rejects.toMatchObject({
      code: "PAYOUT_FORBIDDEN",
      status: 403,
    });
  });

  it("converts a bad withdrawal payload into a 400 PAYOUT_VALIDATION_FAILED", async () => {
    await expect(requestPayout(scholar, withdrawal(0))).rejects.toMatchObject({
      code: "PAYOUT_VALIDATION_FAILED",
      status: 400,
    });
  });
});
