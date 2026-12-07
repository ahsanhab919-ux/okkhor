import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import {
  ScholarOsWalletScreen,
  type ScholarOsLedgerRow,
} from "@/src/modules/experience/ui/scholar-os";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { listRevenueEntries } from "@/src/modules/payments/application/payment-service";

import { getLocale } from "../../../i18n";
import { getSettingsViewer } from "../../../settings-session";

import { walletLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Wallet & Payouts screen (`ADR-010`). Resolves real BDT ledger rows for administrators (and
 * an honest empty ledger for scholars until automated creator disbursements land) with safe CSV
 * and printable HTML statement exports.
 */
export default async function WalletScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.user.roles)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const isAdmin = viewer.user.roles.includes("admin");

  let entries: ScholarOsLedgerRow[] = [];
  let availableBdt = 0;
  let pendingBdt = 0;

  if (viewer && isAdmin) {
    const ledger = await listRevenueEntries({ id: viewer.user.id, roles: viewer.user.roles });
    entries = ledger.map((row) => ({
      id: row.id,
      label: row.label,
      source: row.source,
      amount: row.amount,
      status: row.status,
      recordedAt: row.recordedAt,
    }));

    for (const row of entries) {
      if (row.status === "settled") {
        availableBdt += row.amount;
      } else {
        pendingBdt += row.amount;
      }
    }
  }

  return (
    <ScholarOsWalletScreen
      availableBdt={availableBdt}
      entries={entries}
      labels={walletLabels(locale)}
      pendingBdt={pendingBdt}
      totalBdt={availableBdt + pendingBdt}
      viewerName={viewer?.user.displayName ?? "Scholar"}
    />
  );
}
