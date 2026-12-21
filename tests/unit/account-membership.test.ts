import {
  buildAccountMembershipLabels,
  buildAccountMembershipView,
} from "@/src/modules/experience/localize";
import { listMemberPayments } from "@/src/modules/membership/application/membership-service";
import type {
  MembershipPayment,
  MembershipState,
} from "@/src/modules/membership/domain/membership-types";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";

/** A confirmed bKash payment for the quarterly Standard plan, the shape the service returns. */
function payment(overrides: Partial<MembershipPayment> = {}): MembershipPayment {
  return {
    id: "pay-1",
    userId: "user-1",
    provider: "bkash",
    providerReference: "ref-1",
    planCode: "standard-quarterly",
    amountMinor: 79900,
    currency: "BDT",
    status: "confirmed",
    confirmedAt: "2026-03-04T10:00:00.000Z",
    gatewayTrxId: "TRX9",
    createdAt: "2026-03-04T09:59:00.000Z",
    updatedAt: "2026-03-04T10:00:00.000Z",
    ...overrides,
  };
}

/** An active member on Standard · Quarterly, renewing 2026-06-02. */
const ACTIVE: MembershipState = {
  status: "active",
  planCode: "standard-quarterly",
  tier: "standard",
  accessStartsAt: "2026-03-04T10:00:00.000Z",
  accessEndsAt: "2026-06-02T10:00:00.000Z",
  renewalAt: "2026-06-02T10:00:00.000Z",
};

describe("buildAccountMembershipView", () => {
  it("builds the plan details, next charge, and method for an active member", () => {
    const view = buildAccountMembershipView("en", ACTIVE, payment(), [payment()]);

    expect(view.hasPlan).toBe(true);
    expect(view.planName).toBe("Standard · Quarterly");
    expect(view.entitlementRows).toEqual([
      { label: "Max video quality", value: "1080p" },
      { label: "Screens at once", value: "2" },
      { label: "Signed-in devices", value: "3" },
      { label: "Downloads", value: "2" },
      { label: "Allowed device types", value: "Phone, Tablet, Computer, TV" },
    ]);
    expect(view.nextPayment).toBe("৳799 on 2026-06-02");
    expect(view.methodName).toBe("bKash");
    expect(view.cancelAtPeriodEnd).toBe(false);
    expect(view.expiresOn).toBe("2026-06-02");
  });

  it("surfaces a pending cancellation and the date access ends", () => {
    const view = buildAccountMembershipView("en", { ...ACTIVE, cancelAtPeriodEnd: true }, payment(), []);

    expect(view.cancelAtPeriodEnd).toBe(true);
    expect(view.expiresOn).toBe("2026-06-02");
  });

  it("has no expiry when there is no active window", () => {
    const view = buildAccountMembershipView("en", { status: "expired" }, undefined, []);

    expect(view.cancelAtPeriodEnd).toBe(false);
    expect(view.expiresOn).toBeNull();
  });

  it("resolves the settled rows with their status labels and receipts", () => {
    const view = buildAccountMembershipView("en", ACTIVE, payment(), [
      payment({ id: "p2", accessDays: 30 }),
      payment({ id: "p3", planCode: "mobile-monthly", amountMinor: 14900, status: "refunded" }),
    ]);

    expect(view.history).toEqual([
      {
        id: "p2",
        date: "2026-03-04",
        planName: "Standard · Quarterly",
        amount: "৳799",
        method: "bKash",
        status: "confirmed",
        statusLabel: "Paid",
        detail: {
          transactionId: "TRX9",
          reference: "ref-1",
          paidOn: "2026-03-04",
          term: "30 days",
          servicePeriod: "2026-03-04 → 2026-04-03",
          refundedOn: null,
          refundReference: null,
        },
      },
      {
        id: "p3",
        date: "2026-03-04",
        planName: "Mobile · Monthly",
        amount: "৳149",
        method: "bKash",
        status: "refunded",
        statusLabel: "Refunded",
        detail: {
          transactionId: "TRX9",
          reference: "ref-1",
          paidOn: "2026-03-04",
          term: null,
          servicePeriod: null,
          refundedOn: null,
          refundReference: null,
        },
      },
    ]);
  });

  it("hides abandoned checkout attempts, so a never-paying member sees an empty history", () => {
    const view = buildAccountMembershipView("en", { status: "none" }, undefined, [
      payment({ id: "p1", status: "pending", confirmedAt: undefined, gatewayTrxId: undefined }),
      payment({ id: "p2", status: "cancelled", confirmedAt: undefined, gatewayTrxId: undefined }),
    ]);

    expect(view.history).toEqual([]);
  });

  it("carries a row's refund receipt when the payment was refunded", () => {
    const view = buildAccountMembershipView("en", ACTIVE, payment(), [
      payment({ id: "p5", status: "refunded", refundedAt: "2026-04-01T00:00:00.000Z", refundReference: "REF-9" }),
    ]);

    expect(view.history[0].detail.refundedOn).toBe("2026-04-01");
    expect(view.history[0].detail.refundReference).toBe("REF-9");
  });

  it("falls back to the raw plan code when a history row is not a known plan", () => {
    const view = buildAccountMembershipView("en", ACTIVE, undefined, [
      payment({ id: "p4", planCode: "legacy-xyz" }),
    ]);

    expect(view.history[0].planName).toBe("legacy-xyz");
  });

  it("shows no plan, no entitlements, and no upcoming charge for a member with none", () => {
    const view = buildAccountMembershipView("en", { status: "none" }, undefined, []);

    expect(view.hasPlan).toBe(false);
    expect(view.planName).toBeNull();
    expect(view.entitlementRows).toEqual([]);
    expect(view.nextPayment).toBe("No upcoming charge.");
    expect(view.methodName).toBeNull();
    expect(view.history).toEqual([]);
  });

  it("resolves the plan, method, and charge copy in Bangla", () => {
    const view = buildAccountMembershipView("bn", ACTIVE, payment(), []);

    expect(view.planName).toBe("স্ট্যান্ডার্ড · ত্রৈমাসিক");
    expect(view.methodName).toBe("বিকাশ");
    expect(view.nextPayment).toBe("2026-06-02 তারিখে ৳799");
  });
});

describe("buildAccountMembershipLabels", () => {
  it("resolves the membership copy for a locale", () => {
    const labels = buildAccountMembershipLabels("en");

    expect(labels.planTitle).toBe("Plan details");
    expect(labels.changePlan).toBe("Change plan");
    expect(labels.paymentTitle).toBe("Payment info");
    expect(labels.historyTitle).toBe("Payment history");
    expect(labels.statusNames.confirmed).toBe("Paid");
  });
});

describe("listMemberPayments", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("returns only the member's own payments, most recent first", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(
      payment({ id: "a", userId: "u1", providerReference: "ra", createdAt: "2026-03-01T00:00:00.000Z" }),
    );
    await repo.createPayment(
      payment({ id: "b", userId: "u1", providerReference: "rb", createdAt: "2026-03-05T00:00:00.000Z" }),
    );
    await repo.createPayment(
      payment({ id: "c", userId: "u2", providerReference: "rc", createdAt: "2026-03-09T00:00:00.000Z" }),
    );

    const list = await listMemberPayments("u1");

    expect(list.map((row) => row.id)).toEqual(["b", "a"]);
  });

  it("honours the requested limit", async () => {
    const repo = getMembershipRepository();
    for (let index = 0; index < 3; index += 1) {
      await repo.createPayment(
        payment({
          id: `p${index}`,
          userId: "u1",
          providerReference: `r${index}`,
          createdAt: `2026-03-0${index + 1}T00:00:00.000Z`,
        }),
      );
    }

    const list = await listMemberPayments("u1", { limit: 2 });

    expect(list.map((row) => row.id)).toEqual(["p2", "p1"]);
  });

  it("pages strictly older than the cursor, so no payment is skipped or repeated", async () => {
    const repo = getMembershipRepository();
    for (let index = 0; index < 4; index += 1) {
      await repo.createPayment(
        payment({
          id: `p${index}`,
          userId: "u1",
          providerReference: `r${index}`,
          createdAt: `2026-03-0${index + 1}T00:00:00.000Z`,
        }),
      );
    }

    const firstPage = await listMemberPayments("u1", { limit: 2 });
    expect(firstPage.map((row) => row.id)).toEqual(["p3", "p2"]);

    const last = firstPage[firstPage.length - 1];
    const secondPage = await listMemberPayments("u1", {
      limit: 2,
      before: { createdAt: last.createdAt, id: last.id },
    });

    expect(secondPage.map((row) => row.id)).toEqual(["p1", "p0"]);
  });

  it("breaks ties on id when two payments share a timestamp", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(
      payment({ id: "p-a", userId: "u1", providerReference: "ra", createdAt: "2026-03-01T00:00:00.000Z" }),
    );
    await repo.createPayment(
      payment({ id: "p-b", userId: "u1", providerReference: "rb", createdAt: "2026-03-01T00:00:00.000Z" }),
    );

    const first = await listMemberPayments("u1", { limit: 1 });
    expect(first.map((row) => row.id)).toEqual(["p-b"]);

    const second = await listMemberPayments("u1", {
      limit: 1,
      before: { createdAt: first[0].createdAt, id: first[0].id },
    });

    expect(second.map((row) => row.id)).toEqual(["p-a"]);
  });
});
