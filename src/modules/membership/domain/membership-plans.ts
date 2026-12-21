import type { BillingTerm, MembershipTier } from "@/src/modules/membership/domain/membership-tiers";

export type MembershipPlan = {
  code: string; // `${tier}-${term}`
  tier: MembershipTier;
  term: BillingTerm;
  label: string;
  termDays: number;
  amountMinor: number;
  currency: string;
};

const TERM_DAYS: Record<BillingTerm, number> = { monthly: 30, quarterly: 90, annual: 365 };

function plan(
  tier: MembershipTier,
  term: BillingTerm,
  amountMinor: number,
  label: string,
): MembershipPlan {
  return {
    code: `${tier}-${term}`,
    tier,
    term,
    label,
    termDays: TERM_DAYS[term],
    amountMinor,
    currency: "BDT",
  };
}

/**
 * Three tiers × three terms, priced explicitly in BDT minor units (`OD1`). Entry price is ৳149
 * (Mobile), Standard sits at ৳299 (2.0× center-stage anchor), Premium at ৳549, with ~25% annual
 * savings ("3 months free") to reduce monthly mobile-wallet renewal churn.
 */
export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  plan("mobile", "monthly", 14900, "Mobile · Monthly"),
  plan("mobile", "quarterly", 39900, "Mobile · Quarterly"),
  plan("mobile", "annual", 134900, "Mobile · Annual"),
  plan("standard", "monthly", 29900, "Standard · Monthly"),
  plan("standard", "quarterly", 79900, "Standard · Quarterly"),
  plan("standard", "annual", 269900, "Standard · Annual"),
  plan("premium", "monthly", 54900, "Premium · Monthly"),
  plan("premium", "quarterly", 147900, "Premium · Quarterly"),
  plan("premium", "annual", 479900, "Premium · Annual"),
];

/** Legacy single-tier codes resolve to the Standard tier at the matching term (`D11`). */
const LEGACY_PLAN_CODES: Record<string, string> = {
  monthly: "standard-monthly",
  quarterly: "standard-quarterly",
  annual: "standard-annual",
};

export function resolvePlanByCode(code: string): MembershipPlan | undefined {
  const normalized = LEGACY_PLAN_CODES[code] ?? code;
  return MEMBERSHIP_PLANS.find((plan) => plan.code === normalized);
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeAccessWindow(
  paidAt: Date,
  termDays: number,
): { startsAt: string; endsAt: string } {
  return {
    startsAt: paidAt.toISOString(),
    endsAt: new Date(paidAt.getTime() + termDays * DAY_MS).toISOString(),
  };
}
