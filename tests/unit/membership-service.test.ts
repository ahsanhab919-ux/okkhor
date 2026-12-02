import { getMembershipRepository } from "@/src/modules/membership/infrastructure/membership-repository";
import { getPaymentProvider } from "@/src/modules/membership/infrastructure/providers/payment-provider-selector";
import { resetMembershipStoreForTesting } from "@/src/modules/membership/infrastructure/membership-store";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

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
