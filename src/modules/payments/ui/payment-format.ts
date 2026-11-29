import type { Locale } from "@/src/modules/experience/i18n/locale";
import type { RevenueSource } from "@/src/modules/payments/domain/payment-types";

const TAKA_FORMATTERS: Record<Locale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-US"),
  bn: new Intl.NumberFormat("bn-BD"),
};

const SOURCE_LABELS: Record<Locale, Record<RevenueSource, string>> = {
  en: {
    subscription: "Subscription",
    episode: "Episode",
    sponsorship: "Sponsorship",
    licensing: "Licensing",
  },
  bn: {
    subscription: "সাবস্ক্রিপশন",
    episode: "এপিসোড",
    sponsorship: "স্পনসরশিপ",
    licensing: "লাইসেন্সিং",
  },
};

/**
 * Formats a whole-taka amount for the ledger. Shared by the server page (for the hero totals) and
 * the console island (for each row) so the two never drift (`payments-slice.md` §8). The grouping
 * follows the requested locale; the `৳` prefix is kept in every locale.
 */
export function formatTaka(amount: number, locale: Locale): string {
  return `৳${TAKA_FORMATTERS[locale].format(amount)}`;
}

/** The human label for a revenue stream, used by the record form and the ledger rows. */
export function revenueSourceLabel(source: RevenueSource, locale: Locale): string {
  return SOURCE_LABELS[locale][source];
}
