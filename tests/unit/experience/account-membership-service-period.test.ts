import { describe, expect, it } from "vitest";

import { buildAccountMembershipHistoryRows } from "@/src/modules/experience/localize";
import type { MembershipPayment } from "@/src/modules/membership/domain/membership-types";

const payment = {
  accessDays: 90,
  amountMinor: 93900,
  confirmedAt: "2026-03-04T10:05:00.000Z",
  createdAt: "2026-03-04T10:00:00.000Z",
  gatewayTrxId: "TRX-1",
  id: "p1",
  planCode: "standard_quarterly",
  provider: "bkash",
  providerReference: "REF-1",
  refundReference: null,
  refundedAt: null,
  status: "confirmed",
} as unknown as MembershipPayment;

describe("membership receipt service period", () => {
  it("resolves the covered window from the paid date and the access days", () => {
    const [row] = buildAccountMembershipHistoryRows("en", [payment]);

    expect(row.detail.servicePeriod).toBe("2026-03-04 → 2026-06-02");
  });

  it("leaves the period empty when the payment covers no window", () => {
    const [row] = buildAccountMembershipHistoryRows("en", [
      { ...payment, accessDays: 0 } as unknown as MembershipPayment,
    ]);

    expect(row.detail.servicePeriod).toBeNull();
  });
});
