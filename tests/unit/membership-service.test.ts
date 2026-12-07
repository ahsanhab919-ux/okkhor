import { hasActiveAccess } from "@/src/modules/membership/application/access-service";
import {
  activateFromProviderEvent,
  getMembershipState,
  startCheckout,
} from "@/src/modules/membership/application/membership-service";
import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";
import type { PaymentProvider } from "@/src/modules/membership/domain/payment-provider";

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
  planCode: "standard-monthly",
  amountMinor: 34900,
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

describe("membership service", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
  });

  it("starts a checkout, records a pending payment, and returns the gateway url", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "annual" }, CHECKOUT_CONTEXT);
    expect(session.redirectUrl).toBe(`https://pay.test/${session.providerReference}`);
    const stored = await getMembershipRepository().getPaymentByReference("fake", session.providerReference);
    expect(stored?.status).toBe("pending");
    expect(stored?.planCode).toBe("standard-annual");
    expect(stored?.amountMinor).toBe(349900);
  });

  it("activates access once, records the tier, and is idempotent on replay", async () => {
    const session = await startCheckout({ id: "user-1" }, { planCode: "monthly" }, CHECKOUT_CONTEXT);
    const first = await activateFromProviderEvent("fake", {
      providerReference: session.providerReference,
      status: "confirmed",
      amountMinor: 34900,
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
      amountMinor: 34900,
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
      amountMinor: 34900,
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
