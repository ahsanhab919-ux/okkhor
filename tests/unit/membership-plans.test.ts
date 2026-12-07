import {
  MEMBERSHIP_PLANS,
  computeAccessWindow,
  resolvePlanByCode,
} from "@/src/modules/membership/domain/membership-plans";

describe("membership plans", () => {
  it("exposes nine tier × term plans priced in BDT minor units", () => {
    expect(MEMBERSHIP_PLANS.map((plan) => plan.code)).toEqual([
      "mobile-monthly",
      "mobile-quarterly",
      "mobile-annual",
      "standard-monthly",
      "standard-quarterly",
      "standard-annual",
      "premium-monthly",
      "premium-quarterly",
      "premium-annual",
    ]);
    expect(MEMBERSHIP_PLANS.every((plan) => plan.currency === "BDT")).toBe(true);
  });

  it("derives code = `${tier}-${term}` and the correct term days", () => {
    for (const plan of MEMBERSHIP_PLANS) {
      expect(plan.code).toBe(`${plan.tier}-${plan.term}`);
    }
    expect(resolvePlanByCode("standard-annual")?.termDays).toBe(365);
  });

  it("prices the ladder per the spec table (§4.1)", () => {
    expect(resolvePlanByCode("mobile-monthly")?.amountMinor).toBe(14900);
    expect(resolvePlanByCode("standard-monthly")?.amountMinor).toBe(34900);
    expect(resolvePlanByCode("premium-monthly")?.amountMinor).toBe(54900);
    expect(resolvePlanByCode("mobile-quarterly")?.amountMinor).toBe(39900);
    expect(resolvePlanByCode("standard-quarterly")?.amountMinor).toBe(93900);
    expect(resolvePlanByCode("premium-quarterly")?.amountMinor).toBe(147900);
    expect(resolvePlanByCode("mobile-annual")?.amountMinor).toBe(149900);
    expect(resolvePlanByCode("standard-annual")?.amountMinor).toBe(349900);
    expect(resolvePlanByCode("premium-annual")?.amountMinor).toBe(549900);
  });

  it("makes the annual term the cheapest per day within every tier", () => {
    for (const tier of ["mobile", "standard", "premium"] as const) {
      const monthly = resolvePlanByCode(`${tier}-monthly`);
      const annual = resolvePlanByCode(`${tier}-annual`);
      expect(monthly).toBeDefined();
      expect(annual).toBeDefined();
      expect(annual!.amountMinor / annual!.termDays).toBeLessThan(
        monthly!.amountMinor / monthly!.termDays,
      );
    }
  });

  it("maps a legacy plan code onto the standard tier (D11)", () => {
    expect(resolvePlanByCode("annual")?.code).toBe("standard-annual");
    expect(resolvePlanByCode("monthly")?.tier).toBe("standard");
    expect(resolvePlanByCode("quarterly")?.term).toBe("quarterly");
  });

  it("rejects an unknown code", () => {
    expect(resolvePlanByCode("lifetime")).toBeUndefined();
    expect(resolvePlanByCode("gold-monthly")).toBeUndefined();
  });

  it("computes an access window that ends termDays after payment", () => {
    const window = computeAccessWindow(new Date("2026-01-01T00:00:00.000Z"), 30);
    expect(window).toEqual({
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-01-31T00:00:00.000Z",
    });
  });
});
