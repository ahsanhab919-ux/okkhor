import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import {
  activateFromProviderEvent,
  getLatestConfirmedPayment,
  getMemberPaymentById,
  getMembershipState,
  refundMembershipPayment,
  setMembershipCancellation,
  startCheckout,
} from "@/src/modules/membership/application/membership-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import {
  getPaymentProvider,
  listOfferedPaymentProviders,
} from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import { MembershipError } from "@/src/modules/membership/domain/membership-errors";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import type { PaymentProvider } from "@/src/modules/membership/domain/payment-provider";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const FAKE_PROVIDER: PaymentProvider = {
  name: "fake",
  async createCheckout(request) {
    return {
      url: `https://pay.test/${request.providerReference}`,
      providerReference: request.providerReference,
      gatewayPaymentId: `gw-${request.providerReference}`,
    };
  },
  async parseWebhook() {
    throw new Error("parseWebhook is not used in this test.");
  },
};

const CHECKOUT_CONTEXT = {
  provider: FAKE_PROVIDER,
  urls: {
    successUrl: () => "https://okkhor.io/ok",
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
  planCode: "standard-monthly",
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
      tier: "standard",
      planCode: "standard-monthly",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await repo.upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-02-01T00:00:00.000Z",
      accessEndsAt: "2026-03-03T00:00:00.000Z",
      tier: "premium",
      planCode: "premium-annual",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
    const record = await repo.getMembership("user-1");
    expect(record?.accessEndsAt).toBe("2026-03-03T00:00:00.000Z");
    expect(record?.tier).toBe("premium");
    expect(record?.planCode).toBe("premium-annual");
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

describe("offered payment methods", () => {
  function clearProviderEnv() {
    delete process.env.BKASH_USERNAME;
    delete process.env.BKASH_PASSWORD;
    delete process.env.BKASH_APP_KEY;
    delete process.env.BKASH_APP_SECRET;
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.MEMBERSHIP_PAYMENT_PROVIDER;
  }

  afterEach(clearProviderEnv);

  it("offers both methods when both are configured", () => {
    process.env.BKASH_USERNAME = "u";
    process.env.BKASH_PASSWORD = "p";
    process.env.BKASH_APP_KEY = "k";
    process.env.BKASH_APP_SECRET = "s";
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_1";

    expect(listOfferedPaymentProviders()).toEqual(["bkash", "stripe"]);
  });

  it("never offers a method whose credentials are missing", () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_1";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_1";

    expect(listOfferedPaymentProviders()).toEqual(["stripe"]);
  });

  it("falls back to the deployment default when nothing is configured", () => {
    clearProviderEnv();
    expect(listOfferedPaymentProviders()).toEqual(["bkash"]);

    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "stripe";
    expect(listOfferedPaymentProviders()).toEqual(["stripe"]);
  });

  it("offers nothing when the deployment's default is not a selectable method", () => {
    // sslcommerz is a supported provider but is not one the plan page can start, so the page must
    // show no chooser and let checkout keep falling back to the configured provider.
    clearProviderEnv();
    process.env.MEMBERSHIP_PAYMENT_PROVIDER = "sslcommerz";

    expect(listOfferedPaymentProviders()).toEqual([]);
  });
});

describe("membership service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("starts a checkout, records a pending payment, and returns the gateway url", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "annual" }, CHECKOUT_CONTEXT);
    expect(session.redirectUrl).toBe(`https://pay.test/${session.providerReference}`);
    const stored = await getMembershipRepository().getPaymentByReference("fake", session.providerReference);
    expect(stored?.status).toBe("pending");
    expect(stored?.planCode).toBe("standard-annual");
    expect(stored?.amountMinor).toBe(269900);
  });

  it("activates access once, records the tier, and is idempotent on replay", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const first = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(first.status).toBe("activated");
    const state = await getMembershipState("user-1");
    expect(state.status).toBe("active");
    expect(state.tier).toBe("standard");
    expect(state.renewalAt).toBe(state.accessEndsAt);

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
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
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

  it("does not let a late failure overwrite a confirmed payment", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const confirmed = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId: "evt_paid",
    });
    expect(confirmed.status).toBe("activated");

    const lateFailure = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "failed",
      amountMinor: 0,
      currency: "BDT",
      eventId: "evt_failed_late",
    });

    expect(lateFailure.status).toBe("already_confirmed");
    const stored = await getMembershipRepository().getPaymentByReference(
      "fake",
      session.providerReference,
    );
    expect(stored?.status).toBe("confirmed");
    expect((await getMembershipState("user-1")).status).toBe("active");
  });

  it("still reports a fresh activation when recording the event id fails", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const repository = getMembershipRepository();
    const claim = vi.spyOn(repository, "claimProviderEvent").mockRejectedValue(
      new Error("event ledger unavailable"),
    );

    try {
      const result = await activateFromProviderEvent("fake", {
        providerReference: session.providerReference,
        status: "confirmed",
        amountMinor: 29900,
        currency: "BDT",
        eventId: "evt_claim_failed",
      });
      expect(result.status).toBe("activated");
      expect((await getMembershipState("user-1")).status).toBe("active");
    } finally {
      claim.mockRestore();
    }

    const retry = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId: "evt_claim_failed",
    });
    expect(retry.status).toBe("already_confirmed");
  });

  it("records a failed payment without granting access", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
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

  it("leaves a pending event's payment untouched", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const result = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "pending",
      amountMinor: 29900,
      currency: "BDT",
    });
    expect(result.status).toBe("ignored");
    const stored = await getMembershipRepository().getPaymentByReference(
      "fake",
      session.providerReference,
    );
    expect(stored?.status).toBe("pending");
  });

  it("does not consume a provider event id when activation fails, so a retry can grant access", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const eventId = "evt_amount_then_ok";

    await expect(
      activateFromProviderEvent("fake", {
        providerReference: session.providerReference,
        status: "confirmed",
        amountMinor: 1000,
        currency: "BDT",
        eventId,
      }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_AMOUNT_MISMATCH" });

    const retry = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId,
    });

    expect(retry.status).toBe("activated");
    expect((await getMembershipState("user-1")).status).toBe("active");
  });

  it("does not consume a provider event id when the payment row is not there yet", async () => {
    const eventId = "evt_before_payment";
    await expect(
      activateFromProviderEvent("fake", {
        providerReference: "ref-late",
        status: "confirmed",
        amountMinor: 29900,
        currency: "BDT",
        eventId,
      }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_NOT_FOUND", status: 503 });

    const now = new Date().toISOString();
    await getMembershipRepository().createPayment({
      ...PAYMENT,
      id: "pay-late",
      provider: "fake",
      providerReference: "ref-late",
      createdAt: now,
      updatedAt: now,
    });

    const retry = await activateFromProviderEvent("fake", {
      providerReference: "ref-late",
      status: "confirmed",
      amountMinor: 29900,
      currency: "BDT",
      eventId,
    });

    expect(retry.status).toBe("activated");
  });

  it("still ignores a replay of an event that was processed successfully", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const event = {
      providerReference: session.providerReference,
      status: "confirmed" as const,
      amountMinor: 29900,
      currency: "BDT",
      eventId: "evt_once",
    };

    expect((await activateFromProviderEvent("fake", event)).status).toBe("activated");
    expect((await activateFromProviderEvent("fake", event)).status).toBe("ignored");
    expect((await getMembershipState("user-1")).status).toBe("active");
  });

  it("rejects a confirmed event whose currency does not match the payment", async () => {
    const session = await startCheckout({ id: "user-1", claims: memberClaims("user-1", []) }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    await expect(
      activateFromProviderEvent("fake", {
        providerReference: session.providerReference,
        status: "confirmed",
        amountMinor: 29900,
        currency: "USD",
      }),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_CURRENCY_MISMATCH" });
  });
});

describe("membership refund service", () => {
  const ADMIN = { id: "admin-1", roles: [], claims: staffClaims("admin-1", "admin", ["membership-admin"]) };

  const CONFIRMED_PAYMENT: MembershipPayment = {
    id: "pay-refund-1",
    userId: "user-r1",
    provider: "bkash",
    providerReference: "bkash-r1",
    planCode: "standard-monthly",
    amountMinor: 29900,
    currency: "BDT",
    accessDays: 30,
    status: "confirmed",
    gatewayPaymentId: "GW-1",
    gatewayTrxId: "TRX-1",
    confirmedAt: "2026-01-01T00:05:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:05:00.000Z",
  };

  function fakeRefundProvider(counter: { calls: number }): PaymentProvider {
    return {
      name: "bkash",
      async createCheckout() {
        throw new Error("createCheckout is not used in this test.");
      },
      async parseWebhook() {
        throw new Error("parseWebhook is not used in this test.");
      },
      async refund() {
        counter.calls += 1;
        return {
          providerReference: "bkash-r1",
          refundReference: "REF-1",
          amountMinor: 29900,
          status: "refunded",
        };
      },
    };
  }

  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("refunds once and replays the same idempotency key without a second gateway call", async () => {
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);
    const counter = { calls: 0 };
    const provider = fakeRefundProvider(counter);

    const first = await refundMembershipPayment(
      ADMIN,
      "pay-refund-1",
      { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-1" },
      { provider },
    );
    expect(first.status).toBe("refunded");
    expect(first.refundReference).toBe("REF-1");
    expect(counter.calls).toBe(1);

    const replay = await refundMembershipPayment(
      ADMIN,
      "pay-refund-1",
      { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-1" },
      { provider },
    );
    expect(replay.status).toBe("refunded");
    expect(counter.calls).toBe(1);
  });

  it("refuses a different idempotency key on an already-refunded payment", async () => {
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);
    const counter = { calls: 0 };
    const provider = fakeRefundProvider(counter);

    await refundMembershipPayment(
      ADMIN,
      "pay-refund-1",
      { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-1" },
      { provider },
    );

    await expect(
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-2" },
        { provider },
      ),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_ALREADY_REFUNDED" });
    expect(counter.calls).toBe(1);
  });

  it("lets an explicitly declined refund be retried without a second successful refund", async () => {
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);
    let calls = 0;
    const provider: PaymentProvider = {
      name: "bkash",
      async createCheckout() {
        throw new Error("createCheckout is not used in this test.");
      },
      async parseWebhook() {
        throw new Error("parseWebhook is not used in this test.");
      },
      async refund() {
        calls += 1;
        if (calls === 1) {
          throw new MembershipError(
            "bKash did not confirm the refund.",
            "MEMBERSHIP_REFUND_DECLINED",
            502,
          );
        }
        return {
          providerReference: "bkash-r1",
          refundReference: "REF-RETRY",
          amountMinor: 29900,
          status: "refunded",
        };
      },
    };

    await expect(
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-retry" },
        { provider },
      ),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_REFUND_DECLINED" });

    const afterFailure = await getMembershipRepository().getPaymentById("pay-refund-1");
    expect(afterFailure?.status).toBe("confirmed");
    expect(afterFailure?.refundIdempotencyKey).toBeUndefined();

    const settled = await refundMembershipPayment(
      ADMIN,
      "pay-refund-1",
      { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-retry" },
      { provider },
    );

    expect(settled.status).toBe("refunded");
    expect(settled.refundReference).toBe("REF-RETRY");
    expect(calls).toBe(2);

    const replay = await refundMembershipPayment(
      ADMIN,
      "pay-refund-1",
      { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-retry" },
      { provider },
    );
    expect(replay.status).toBe("refunded");
    expect(calls).toBe(2);
  });

  it("keeps the refund claim when the gateway throw is ambiguous, so a retry cannot refund twice", async () => {
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);
    let calls = 0;
    const provider: PaymentProvider = {
      name: "bkash",
      async createCheckout() {
        throw new Error("createCheckout is not used in this test.");
      },
      async parseWebhook() {
        throw new Error("parseWebhook is not used in this test.");
      },
      async refund() {
        calls += 1;
        throw new Error("gateway timed out");
      },
    };

    await expect(
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-timeout" },
        { provider },
      ),
    ).rejects.toThrow("gateway timed out");

    const afterFailure = await getMembershipRepository().getPaymentById("pay-refund-1");
    expect(afterFailure?.status).toBe("confirmed");
    expect(afterFailure?.refundIdempotencyKey).toBe("key-timeout");

    await expect(
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-timeout" },
        { provider },
      ),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_REFUND_IN_PROGRESS" });
    expect(calls).toBe(1);
  });

  it("calls the gateway exactly once for concurrent duplicate refunds", async () => {
    await getMembershipRepository().createPayment(CONFIRMED_PAYMENT);
    const counter = { calls: 0 };
    const provider = fakeRefundProvider(counter);

    const results = await Promise.allSettled([
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-1" },
        { provider },
      ),
      refundMembershipPayment(
        ADMIN,
        "pay-refund-1",
        { reason: "duplicate", revokeAccess: false, idempotencyKey: "key-1" },
        { provider },
      ),
    ]);

    expect(counter.calls).toBe(1);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);

    const rejected = results.find((result) => result.status === "rejected");
    expect(
      rejected && rejected.status === "rejected"
        ? (rejected.reason as { code?: string }).code
        : undefined,
    ).toBe("MEMBERSHIP_REFUND_IN_PROGRESS");
  });
});

describe("membership cancellation service", () => {
  const ACTOR = { id: "user-1", roles: [], claims: memberClaims("user-1", []) };

  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  async function seedActive(userId = "user-1") {
    await getMembershipRepository().upsertMembership({
      userId,
      accessStartsAt: "2026-01-01T00:00:00.000Z",
      accessEndsAt: "2999-01-01T00:00:00.000Z",
      tier: "standard",
      planCode: "standard-monthly",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  }

  it("records the intent to stop without touching the access window", async () => {
    await seedActive();
    const state = await setMembershipCancellation(ACTOR, true);

    expect(state.cancelAtPeriodEnd).toBe(true);
    expect(state.status).toBe("active");
    expect(state.accessEndsAt).toBe("2999-01-01T00:00:00.000Z");
  });

  it("is idempotent when the flag is set to the value it already holds", async () => {
    await seedActive();
    await setMembershipCancellation(ACTOR, true);
    const again = await setMembershipCancellation(ACTOR, true);
    expect(again.cancelAtPeriodEnd).toBe(true);
  });

  it("clears the flag when the member resumes", async () => {
    await seedActive();
    await setMembershipCancellation(ACTOR, true);
    const resumed = await setMembershipCancellation(ACTOR, false);
    expect(resumed.cancelAtPeriodEnd).toBeFalsy();
  });

  it("clears a pending cancellation when a fresh payment writes a new window", async () => {
    await seedActive();
    await setMembershipCancellation(ACTOR, true);

    await getMembershipRepository().upsertMembership({
      userId: "user-1",
      accessStartsAt: "2026-02-01T00:00:00.000Z",
      accessEndsAt: "2999-02-01T00:00:00.000Z",
      tier: "standard",
      planCode: "standard-monthly",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });

    expect((await getMembershipState("user-1")).cancelAtPeriodEnd).toBeFalsy();
  });

  it("rejects a member with no membership", async () => {
    await expect(setMembershipCancellation(ACTOR, true)).rejects.toMatchObject({
      code: "MEMBERSHIP_NOT_FOUND",
      status: 404,
    });
  });

  it("rejects a membership that is no longer active", async () => {
    await getMembershipRepository().upsertMembership({
      userId: "user-1",
      accessStartsAt: "2020-01-01T00:00:00.000Z",
      accessEndsAt: "2020-02-01T00:00:00.000Z",
      revokedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });

    await expect(setMembershipCancellation(ACTOR, true)).rejects.toMatchObject({
      code: "MEMBERSHIP_NOT_ACTIVE",
      status: 409,
    });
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

describe("confirmation receipt lookup", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("returns the addressed payment even while it is still pending, so the confirmation can settle", async () => {
    await getMembershipRepository().createPayment({ ...PAYMENT, status: "pending" });

    const found = await getMemberPaymentById("user-1", "pay-1");

    // A still-pending row is returned (not filtered to `confirmed`): the page reads its status and
    // renders the "confirming" state until the webhook lands, rather than borrowing an older receipt.
    expect(found?.status).toBe("pending");
  });

  it("refuses a payment that belongs to another member", async () => {
    await getMembershipRepository().createPayment({ ...PAYMENT, userId: "user-2" });

    // A crafted `?payment=` must not surface another member's transaction.
    expect(await getMemberPaymentById("user-1", "pay-1")).toBeUndefined();
  });

  it("returns undefined for an unknown payment id", async () => {
    expect(await getMemberPaymentById("user-1", "missing")).toBeUndefined();
  });

  it("falls back to the member's latest confirmed payment when no id is named", async () => {
    await getMembershipRepository().createPayment({
      ...PAYMENT,
      id: "pay-old",
      status: "confirmed",
      confirmedAt: "2026-01-01T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await getMembershipRepository().createPayment({
      ...PAYMENT,
      id: "pay-new",
      status: "confirmed",
      confirmedAt: "2026-02-01T00:00:00.000Z",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });

    expect((await getLatestConfirmedPayment("user-1"))?.id).toBe("pay-new");
  });
});
