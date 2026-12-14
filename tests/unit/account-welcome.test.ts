import {
  buildAccountWelcomeLabels,
  buildAccountWelcomeView,
} from "@/src/modules/experience/localize";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

/** A confirmed bKash payment for the quarterly Standard plan, the shape the service returns. */
function payment(overrides: Partial<MembershipPayment> = {}): MembershipPayment {
  return {
    id: "pay-1",
    userId: "user-1",
    provider: "bkash",
    providerReference: "ref-1",
    planCode: "standard-quarterly",
    amountMinor: 93900,
    currency: "BDT",
    status: "confirmed",
    confirmedAt: "2026-03-04T10:00:00.000Z",
    gatewayTrxId: "TRX9",
    createdAt: "2026-03-04T09:59:00.000Z",
    updatedAt: "2026-03-04T10:00:00.000Z",
    ...overrides,
  };
}

describe("buildAccountWelcomeView", () => {
  it("builds the transaction-confirmation receipt from the confirmed payment", () => {
    const view = buildAccountWelcomeView("en", payment(), {
      renewalDate: "2026-06-02T00:00:00.000Z",
    });

    expect(view.state).toBe("success");
    expect(view.receipt).toEqual({
      planName: "Standard · Quarterly",
      amount: "৳939",
      method: "bKash",
      transactionId: "TRX9",
      date: "2026-03-04",
      renewsOn: "2026-06-02",
    });
  });

  it("resolves the receipt copy in Bangla", () => {
    const view = buildAccountWelcomeView("bn", payment());

    expect(view.receipt?.planName).toBe("স্ট্যান্ডার্ড · ত্রৈমাসিক");
    expect(view.receipt?.method).toBe("বিকাশ");
  });

  it("falls back to the provider reference when the gateway returned no transaction id", () => {
    const view = buildAccountWelcomeView("en", payment({ gatewayTrxId: undefined }));

    expect(view.receipt?.transactionId).toBe("ref-1");
  });

  it("treats a declined return as a failure even when a confirmed payment exists", () => {
    const view = buildAccountWelcomeView("en", payment(), { status: "failed" });

    expect(view).toEqual({ state: "failed", receipt: null });
  });

  it("stays pending while the provider confirmation is still in flight", () => {
    const view = buildAccountWelcomeView("en", undefined, { status: "success" });

    expect(view).toEqual({ state: "pending", receipt: null });
  });

  it("falls back to the raw plan code when it is not a known plan", () => {
    const view = buildAccountWelcomeView("en", payment({ planCode: "legacy-xyz" }));

    expect(view.receipt?.planName).toBe("legacy-xyz");
  });
});

describe("buildAccountWelcomeLabels", () => {
  it("resolves the confirmation copy for a locale", () => {
    const labels = buildAccountWelcomeLabels("en");

    expect(labels.title).toBe("Thank you — you're a member");
    expect(labels.receiptTitle).toBe("Transaction confirmation");
    expect(labels.receiptActive).toBe("Active");
    expect(labels.start).toBe("Start exploring");
  });
});
