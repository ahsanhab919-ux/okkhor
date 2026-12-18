import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import type {
  ScholarOsLedgerRow,
  ScholarOsPayoutRow,
} from "@/src/modules/experience/ui/scholar-os/types";
import { ScholarOsWalletScreen } from "@/src/modules/experience/ui/scholar-os/wallet-screen";
import { ScholarOsGateCard } from "@/src/modules/experience/ui/scholar-os-gate";
import { listPayoutRequests } from "@/src/modules/payouts/application/payout-service";
import {
  canManagePayouts,
  canRequestPayout,
} from "@/src/modules/payouts/domain/payout-authorization";
import {
  listRevenueEntries,
  listScholarEarnings,
  sumRevenueByStatus,
  sumScholarEarningsByStatus,
} from "@/src/modules/payments/application/payment-service";

import { getLocale } from "../../../i18n-cookie";
import { getSettingsViewer } from "../../../settings-session";

import { walletLabels } from "../scholar-os-copy";

export const dynamic = "force-dynamic";

/**
 * The Wallet & Payouts screen (`ADR-010`). A scholar sees their own channel earnings (the ledger
 * entries attributed to them) plus their withdrawal requests; an administrator sees the whole
 * ledger and the entire payout queue with decision controls. Both can export verifiable CSV/HTML
 * statements, and both may open a withdrawal request.
 */
export default async function WalletScreenPage() {
  const [locale, viewer] = await Promise.all([getLocale(), getSettingsViewer()]);

  if (!viewer || !canAuthor(viewer.claims)) {
    return <ScholarOsGateCard locale={locale} />;
  }

  const actor = { id: viewer.user.id, roles: viewer.user.roles, claims: viewer.claims };
  const isAdmin = canManagePayouts(viewer.claims);
  const canRequest = canRequestPayout(viewer.claims);

  const [ledger, payoutRequests, revenueTotals] = await Promise.all([
    isAdmin ? listRevenueEntries(actor) : listScholarEarnings(actor, viewer.user.id),
    listPayoutRequests(actor),
    isAdmin ? sumRevenueByStatus(actor) : sumScholarEarningsByStatus(actor, viewer.user.id),
  ]);

  const entries: ScholarOsLedgerRow[] = ledger.map((row) => ({
    id: row.id,
    label: row.label,
    source: row.source,
    amount: row.amount,
    status: row.status,
    recordedAt: row.recordedAt,
  }));

  const totalsByStatus = new Map(revenueTotals.map((row) => [row.status, row.total]));
  const availableBdt = totalsByStatus.get("settled") ?? 0;
  const pendingBdt = totalsByStatus.get("pending") ?? 0;

  const requests: ScholarOsPayoutRow[] = payoutRequests.map((request) => ({
    id: request.id,
    amount: request.amount,
    method: request.method,
    accountReference: request.accountReference,
    status: request.status,
    requestedAt: request.requestedAt,
    note: request.note,
  }));

  return (
    <ScholarOsWalletScreen
      availableBdt={availableBdt}
      canDecide={isAdmin}
      canRequest={canRequest}
      entries={entries}
      labels={walletLabels(locale)}
      pendingBdt={pendingBdt}
      requests={requests}
      totalBdt={availableBdt + pendingBdt}
      viewerName={viewer.user.displayName ?? "Scholar"}
    />
  );
}
