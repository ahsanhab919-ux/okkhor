import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import {
  activateFromProviderEvent,
  getMembershipState,
  listMembershipPayments,
  reconcilePendingPaymentsForUser,
  refundMembershipPayment,
  startCheckout,
} from "@/src/modules/membership/application/membership-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import type { MembershipActor, MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import type { NormalizedEvent, PaymentProvider } from "@/src/modules/membership/domain/payment-provider";

const FAKE_PROVIDER: PaymentProvider = {
  name: "fake",
  async createCheckout(request) {
    return {
      url: `https://pay.test/${request.providerReference}`,
      providerReference: request.providerReference,
      gatewayPaymentId: request.providerReference,
    };
  },
  async parseWebhook() {
    throw new Error("parseWebhook is not used in this test.");
  },
};

/** A provider whose `queryPayment` always answers with the given reconciled event. */
function fakeQueryProvider(event: NormalizedEvent): PaymentProvider {
  return {
    name: "stripe",
    async createCheckout() {
      throw new Error("createCheckout is not used in this test.");
    },
    async parseWebhook() {
      throw new Error("parseWebhook is not used in this test.");
    },
    async queryPayment() {
      return event;
    },
  };
}

const FIVE_MINUTES_AGO = new Date(Date.now() - 5 * 60_000).toISOString();

const CHECKOUT_CONTEXT = {
  provider: FAKE_PROVIDER,
  urls: {
    successUrl: "https://okkhor.io/ok",
    failUrl: "https://okkhor.io/fail",
    cancelUrl: "https://okkhor.io/cancel",
    ipnUrl: "https://okkhor.io/ipn",
  },
  customer: { name: "Rahim", phone: "01710000000" },
};

const PAYMENT: MembershipPayment = {
  id: "pay-1",
  userId: "user-1",
  provider: "stripe",
  providerReference: "cs_test_123",
  planCode: "monthly",
  amountMinor: 29900,
  currency: "BDT",
  accessDays: 30,
  status: "pending",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("membership repository (memory)", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("stores a payment and reads it back by provider reference", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(PAYMENT);
    const found = await repo.getPaymentByReference("stripe", "cs_test_123");
    expect(found?.id).toBe("pay-1");
  });

  it("returns undefined for an unknown provider reference", async () => {
    const repo = getMembershipRepository();
    expect(await repo.getPaymentByReference("stripe", "missing")).toBeUndefined();
  });

  it("upserts a membership record keyed on the user", async () => {
    const repo = getMembershipRepository();
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2026-01-31T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-02-01T00:00:00.000Z",
      accessEndsAt: "2026-03-03T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    const record = await repo.getMembership("user-1");
    expect(record?.accessEndsAt).toBe("2026-03-03T00:00:00.000Z");
  });
});

describe("payment provider selector", () => {
  it("returns the stripe provider when its secret key is configured", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_1";
    expect(getPaymentProvider("stripe").name).toBe("stripe");
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it("throws a validation error for an unknown provider", () => {
    expect(() => getPaymentProvider("paypal")).toThrowError(
      expect.objectContaining({ code: "MEMBERSHIP_PROVIDER_INVALID" }),
    );
  });

  it("throws when stripe is requested without configuration", () => {
    delete process.env.STRIPE_SECRET_KEY;
    expect(() => getPaymentProvider("stripe")).toThrowError(
      expect.objectContaining({ code: "MEMBERSHIP_PROVIDER_INVALID" }),
    );
  });
});

describe("membership service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("starts a checkout, records a pending payment, and returns the gateway url", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "annual" }, CHECKOUT_CONTEXT);
    expect(session.redirectUrl).toBe(`https://pay.test/${session.providerReference}`);
    const stored = await getMembershipRepository().getPaymentByReference("fake", session.providerReference);
    expect(stored?.status).toBe("pending");
    expect(stored?.amountMinor).toBe(249900);
  });

  it("activates access once and is idempotent on replay", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const first = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(first.status).toBe("activated");
    const state = await getMembershipState("user-1");
    expect(state.status).toBe("active");

    const replay = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(replay.status).toBe("already_confirmed");
    const replayState = await getMembershipState("user-1");
    expect(replayState.accessEndsAt).toBe(state.accessEndsAt);
  });

  it("rejects a confirmed event whose amount does not match the payment", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    await expect(
      activateFromProviderEvent("fake", {
        providerReference: session.providerReference,
        status: "confirmed",
        amountMinor: 1000,
        currency: "BDT",
      }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_AMOUNT_MISMATCH" });
  });

  it("ignores a provider event for an unknown reference", async () => {
    const result = await activateFromProviderEvent("fake", {
      providerReference: "missing",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(result.status).toBe("ignored");
  });

  it("records a failed payment without granting access", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const result = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "failed",
      amountMinor: 0,
      currency: "BDT",
    });
    expect(result.status).toBe("updated");
    const state = await getMembershipState("user-1");
    expect(state.status).toBe("none");
  });
});

describe("membership reconciliation", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("confirms a stuck pending payment on reconcile", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment({
      ...PAYMENT,
      id: "pay-reconcile-1",
      providerReference: "reconcile-1",
      gatewayPaymentId: "GWP-1",
      createdAt: FIVE_MINUTES_AGO,
      updatedAt: FIVE_MINUTES_AGO,
    });

    const provider = fakeQueryProvider({
      providerReference: "reconcile-1",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      gatewayTrxId: "TRX-1",
    });

    expect(await reconcilePendingPaymentsForUser("user-1", { provider })).toBe(1);
    expect((await getMembershipState("user-1")).status).toBe("active");

    const stored = await repo.getPaymentByReference("stripe", "reconcile-1");
    expect(stored?.status).toBe("confirmed");
    expect(stored?.gatewayTrxId).toBe("TRX-1");
  });

  it("leaves the payment untouched while the gateway still reports pending", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment({
      ...PAYMENT,
      id: "pay-reconcile-2",
      providerReference: "reconcile-2",
      gatewayPaymentId: "GWP-2",
      createdAt: FIVE_MINUTES_AGO,
      updatedAt: FIVE_MINUTES_AGO,
    });

    const provider = fakeQueryProvider({
      providerReference: "reconcile-2",
      status: "pending",
      amountMinor: 29900,
      currency: "BDT",
    });

    expect(await reconcilePendingPaymentsForUser("user-1", { provider })).toBe(0);
    expect((await getMembershipState("user-1")).status).toBe("none");
    expect((await repo.getPaymentByReference("stripe", "reconcile-2"))?.status).toBe("pending");
  });

  it("does not disturb a payment that may still be mid-checkout", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment({
      ...PAYMENT,
      id: "pay-reconcile-3",
      providerReference: "reconcile-3",
      gatewayPaymentId: "GWP-3",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    let queried = false;
    const provider: PaymentProvider = {
      ...fakeQueryProvider({
        providerReference: "reconcile-3",
        status: "confirmed",
        amountMinor: 29900,
        currency: "BDT",
      }),
      async queryPayment() {
        queried = true;
        return { providerReference: "reconcile-3", status: "confirmed", amountMinor: 29900, currency: "BDT" };
      },
    };

    expect(await reconcilePendingPaymentsForUser("user-1", { provider })).toBe(0);
    expect(queried).toBe(false);
  });
});

/** A provider whose `refund` always settles with the given gateway refund id. */
function fakeRefundProvider(refundReference: string): PaymentProvider {
  return {
    name: "stripe",
    async createCheckout() {
      throw new Error("createCheckout is not used in this test.");
    },
    async parseWebhook() {
      throw new Error("parseWebhook is not used in this test.");
    },
    async refund() {
      return {
        providerReference: "cs_test_123",
        refundReference,
        amountMinor: 29900,
        status: "refunded",
      };
    },
  };
}

const ADMIN: MembershipActor = { id: "admin-1", roles: ["admin"] };
const MEMBER: MembershipActor = { id: "user-1", roles: ["learner"] };

const CONFIRMED_PAYMENT: MembershipPayment = {
  ...PAYMENT,
  id: "pay-confirmed-1",
  providerReference: "reconciled-1",
  gatewayPaymentId: "GWP-CONF-1",
  gatewayTrxId: "TRX-CONF-1",
  status: "confirmed",
  confirmedAt: "2026-01-01T00:05:00.000Z",
};

describe("membership admin ledger & refund", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("refuses the payment ledger to a non-admin", async () => {
    await expect(listMembershipPayments(MEMBER)).rejects.toMatchObject({
      code: "MEMBERSHIP_FORBIDDEN",
      status: 403,
    });
  });

  it("lists every payment for an admin, most recent first", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment({
      ...PAYMENT,
      id: "pay-old",
      providerReference: "old",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await repo.createPayment({
      ...PAYMENT,
      id: "pay-new",
      providerReference: "new",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });

    const ledger = await listMembershipPayments(ADMIN);
    expect(ledger.map((payment) => payment.id)).toEqual(["pay-new", "pay-old"]);
  });

  it("filters the ledger by status", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment({ ...PAYMENT, id: "pay-pending", providerReference: "pending-1" });
    await repo.createPayment(CONFIRMED_PAYMENT);

    const confirmed = await listMembershipPayments(ADMIN, { status: "confirmed" });
    expect(confirmed.map((payment) => payment.id)).toEqual(["pay-confirmed-1"]);
  });

  it("refuses a refund to a non-admin", async () => {
    await expect(
      refundMembershipPayment(MEMBER, "pay-confirmed-1", { reason: "duplicate", revokeAccess: false }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_FORBIDDEN", status: 403 });
  });

  it("refuses to refund a payment that does not exist", async () => {
    await expect(
      refundMembershipPayment(ADMIN, "missing", { reason: "duplicate", revokeAccess: false }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_NOT_FOUND", status: 404 });
  });

  it("refuses to refund a payment that is not confirmed", async () => {
    await getMembershipRepository().createPayment(PAYMENT);
    await expect(
      refundMembershipPayment(ADMIN, "pay-1", { reason: "duplicate", revokeAccess: false }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_VALIDATION_FAILED", status: 400 });
  });

  it("refunds a confirmed payment and records the gateway refund id", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(CONFIRMED_PAYMENT);

    const refunded = await refundMembershipPayment(
      ADMIN,
      "pay-confirmed-1",
      { reason: "member request", revokeAccess: false },
      { provider: fakeRefundProvider("REF-123") },
    );

    expect(refunded.status).toBe("refunded");
    expect(refunded.refundReference).toBe("REF-123");
    expect(refunded.refundedAt).toBeTruthy();
    expect((await repo.getPaymentById("pay-confirmed-1"))?.status).toBe("refunded");
  });

  it("revokes the member's access when the refund asks for it", async () => {
    const repo = getMembershipRepository();
    await repo.createPayment(CONFIRMED_PAYMENT);
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await refundMembershipPayment(
      ADMIN,
      "pay-confirmed-1",
      { reason: "chargeback", revokeAccess: true },
      { provider: fakeRefundProvider("REF-456") },
    );

    expect((await repo.getMembership("user-1"))?.revokedAt).toBeTruthy();
  });
});

describe("membership access service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("is true for a membership whose window is open", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-1")).toBe(true);
  });

  it("is false once the window has ended", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-2",
      accessStartsAt: "2020-01-01T00:00:00.000Z",
      accessEndsAt: "2020-02-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-2")).toBe(false);
  });

  it("is false when the membership is revoked", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-3",
      accessStartsAt: "2020-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      revokedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(await hasActiveAccess("user-3")).toBe(false);
  });

  it("is false when no membership exists", async () => {
    expect(await hasActiveAccess("user-4")).toBe(false);
  });
});
