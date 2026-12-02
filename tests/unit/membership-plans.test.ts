import { MEMBERSHIP_PLANS, computeAccessWindow, resolvePlanByCode } from "@/src/modules/membership/domain/membership-plans";

describe("membership plans", () => {
  it("exposes three term tiers priced in BDT minor units", () => {
    expect(MEMBERSHIP_PLANS.map((plan) => plan.code)).toEqual(["monthly", "quarterly", "annual"]);
    expect(MEMBERSHIP_PLANS.map((plan) => plan.amountMinor)).toEqual([29900, 79900, 249900]);
    expect(MEMBERSHIP_PLANS.every((plan) => plan.currency === "BDT")).toBe(true);
  });

  it("makes the annual tier the cheapest per day", () => {
    const perDay = MEMBERSHIP_PLANS.map((plan) => plan.amountMinor / plan.termDays);
    const annual = perDay[perDay.length - 1];
    expect(annual).toBeLessThan(perDay[0]);
  });

  it("resolves a plan by code and rejects an unknown code", () => {
    expect(resolvePlanByCode("annual")?.termDays).toBe(365);
    expect(resolvePlanByCode("lifetime")).toBeUndefined();
  });

  it("computes an access window that ends termDays after payment", () => {
    const window = computeAccessWindow(new Date("2026-01-01T00:00:00.000Z"), 30);
    expect(window).toEqual({
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-01-31T00:00:00.000Z",
    });
  });
});
