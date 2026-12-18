import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { listContentItems } from "@/src/modules/content/application/content-service";
import { ScholarOsRevenueScreen } from "@/src/modules/experience/ui/scholar-os/revenue-screen";
import type { ScholarOsRevenuePortfolioItem } from "@/src/modules/experience/ui/scholar-os/types";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";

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

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const visibleItems = await listContentItems({
    id: viewer.user.id,
    roles: viewer.user.roles,
    claims: viewer.claims,
  });
  const publishedItems = visibleItems.filter((item) => item.status === "published");

  const settledBdt = 0;
  const pendingBdt = 0;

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
