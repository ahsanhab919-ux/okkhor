import { canAuthor } from "@/src/modules/content/domain/content-authorization";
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

function buildMonthlyBuckets(portfolio: ScholarOsRevenuePortfolioItem[]) {
  const now = new Date();
  const buckets: { key: string; label: string; count: number }[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const label =
      offset === 0
        ? "Now"
        : date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    buckets.push({ key, label, count: 0 });
  }

  const bucketByKey = new Map(buckets.map((b) => [b.key, b]));
  for (const item of portfolio) {
    const monthKey = item.publishedAt.slice(0, 7);
    const bucket = bucketByKey.get(monthKey);
    if (bucket) {
      bucket.count += 1;
    }
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  return buckets.map((bucket) => ({
    label: bucket.label,
    count: bucket.count,
    pct: bucket.count > 0 ? Math.max(12, Math.round((bucket.count / maxCount) * 100)) : 4,
  }));
}

/**
 * The Monetization Command Center screen (`ADR-010`). Displays real BDT settled/pending inflows
 * from `payments` (for administrators) alongside the scholar's published research portfolio.
 */
export default async function RevenueScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return null;
  }

  const allItems = await listContentItems();
  const isAdmin = viewer.user.roles.includes("admin");
  const publishedItems = allItems.filter(
    (item) => item.status === "published" && (isAdmin || item.authorId === viewer.user.id),
  );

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

  const monthlyBars = buildMonthlyBuckets(portfolio);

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
