export type MembershipPlan = {
  code: string;
  label: string;
  termDays: number;
  amountMinor: number;
  currency: string;
};

export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  { code: "monthly", label: "Monthly", termDays: 30, amountMinor: 29900, currency: "BDT" },
  { code: "quarterly", label: "Quarterly", termDays: 90, amountMinor: 79900, currency: "BDT" },
  { code: "annual", label: "Annual", termDays: 365, amountMinor: 249900, currency: "BDT" },
];

export function resolvePlanByCode(code: string): MembershipPlan | undefined {
  return MEMBERSHIP_PLANS.find((plan) => plan.code === code);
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
