import { listContentItems } from "@/src/modules/content/application/content-service";
import {
  ScholarOsRevenueScreen,
  type ScholarOsRevenuePortfolioItem,
} from "@/src/modules/experience/ui/scholar-os";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { revenueLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

const MONTH_LABELS = ["M-6", "M-5", "M-4", "M-3", "M-2", "M-1", "Now"] as const;

/**
 * The Monetization Command Center screen (`ADR-010`). Displays real BDT settled/pending inflows
 * from `payments` (for administrators) alongside the scholar's published research portfolio.
 */
export default async function RevenueScreenPage() {
  const [locale, viewer, allItems] = await Promise.all([
    getLocale(),
    getSettingsViewer(),
    listContentItems(),
  ]);

  const isAdmin = viewer?.user.roles.includes("admin") ?? false;
  const publishedItems = viewer
    ? allItems.filter(
        (item) =>
          item.status === "published" && (isAdmin || item.authorId === viewer.user.id),
      )
    : [];

  let settledBdt = 0;
  let pendingBdt = 0;

  if (viewer && isAdmin) {
    const entries = await listRevenueEntries({ id: viewer.user.id, roles: viewer.user.roles });

    for (const entry of entries) {
      if (entry.status === "settled") {
        settledBdt += entry.amount;
      } else {
        pendingBdt += entry.amount;
      }
    }
  }

  const portfolio: ScholarOsRevenuePortfolioItem[] = publishedItems.map((item) => ({
    id: item.id,
    title: item.title,
    tags: item.tags,
    publishedAt: item.publishedAt ?? item.updatedAt,
  }));

  const maxCount = Math.max(1, portfolio.length);
  const monthlyBars = MONTH_LABELS.map((label, idx) => {
    const count = idx === MONTH_LABELS.length - 1 ? portfolio.length : Math.min(portfolio.length, Math.floor((portfolio.length * (idx + 1)) / MONTH_LABELS.length));
    return {
      label,
      count,
      pct: Math.round((count / maxCount) * 100),
    };
  });

  return (
    <ScholarOsRevenueScreen
      labels={revenueLabels(locale)}
      monthlyBars={monthlyBars}
      pendingBdt={pendingBdt}
      portfolio={portfolio}
      settledBdt={settledBdt}
    />
  );
}
