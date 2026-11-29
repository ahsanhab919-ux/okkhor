import type { RevenueSource } from "@/src/modules/payments/domain/payment-types";

const TAKA_FORMATTER = new Intl.NumberFormat("en-US");

const SOURCE_LABELS: Record<RevenueSource, string> = {
  subscription: "Subscription",
  episode: "Episode",
  sponsorship: "Sponsorship",
  licensing: "Licensing",
};

/**
 * Formats a whole-taka amount for the ledger. Shared by the server page (for the hero totals) and
 * the console island (for each row) so the two never drift (`payments-slice.md` §8).
 */
export function formatTaka(amount: number): string {
  return `৳${TAKA_FORMATTER.format(amount)}`;
}

/** The human label for a revenue stream, used by the record form and the ledger rows. */
export function revenueSourceLabel(source: RevenueSource): string {
  return SOURCE_LABELS[source];
}
