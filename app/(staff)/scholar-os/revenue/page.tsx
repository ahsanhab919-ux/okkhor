import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { listContentItems } from "@/src/modules/content/application/content-service";
import {
  ScholarOsRevenueScreen,
  type ScholarOsRevenuePortfolioItem,
} from "@/src/modules/experience/ui/scholar-os";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { revenueLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Monetization Command Center screen (`ADR-010`). Displays real BDT settled/pending inflows
 * from `payments` (for administrators) alongside the scholar's published research portfolio.
 */
export default async function RevenueScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const isAdmin = viewer.user.roles.includes("admin");
  const visibleItems = await listContentItems({ id: viewer.user.id, roles: viewer.user.roles });
  const publishedItems = visibleItems.filter((item) => item.status === "published");

  let settledBdt = 0;
  let pendingBdt = 0;

  if (isAdmin) {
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

  return (
    <ScholarOsRevenueScreen
      generatedAt={new Date().toISOString()}
      labels={revenueLabels(locale)}
      pendingBdt={pendingBdt}
      portfolio={portfolio}
      settledBdt={settledBdt}
    />
  );
}
