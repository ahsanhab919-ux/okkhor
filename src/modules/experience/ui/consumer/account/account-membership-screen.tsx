"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";
import type { MembershipPaymentStatus } from "@/src/modules/membership/domain/membership-types";

import { HeroFrame, ImmersiveSurface, PrimaryAction, SecondaryAction } from "../primitives";
import type {
  AccountMembershipHistoryCursor,
  AccountMembershipHistoryRow,
  AccountMembershipLabels,
  AccountMembershipView,
} from "./account-labels";

export type AccountMembershipScreenProps = {
  /** The pre-resolved page headline (the wrapper's `account.page.membership.title`). */
  title: string;
  /** The pre-resolved page lede (the wrapper's `account.page.membership.lead`). */
  lead: string;
  view: AccountMembershipView;
  labels: AccountMembershipLabels;
  /** The locale, so "Load more" asks the route for rows in the same language. */
  locale: string;
  /** The keyset cursor of the last prefetched row, or `null` when the first page is the whole list. */
  historyCursor: AccountMembershipHistoryCursor | null;
  /** Where "Change plan" / "Manage payment method" land — the plan & billing surface. */
  planHref?: string;
};

/**
 * The Membership screen (`/account/membership`) — Netflix's Membership screen, adapted: the
 * member's plan details and entitlements, their payment standing (next charge and method), the
 * cancellation standing ("Cancel Membership" / "Resume membership"), and the payment history with
 * each row's receipt and a "Load more" page. Gift-code actions remain out of scope
 * (`subscription-payment-flow.md`). Every string arrives pre-resolved (`ADR-002`), so no catalog and
 * no payment row crosses the boundary; the island holds only busy/status/expand/cursor state and
 * calls the cancel and history routes.
 */
export function AccountMembershipScreen({
  title,
  lead,
  view,
  labels,
  locale,
  historyCursor,
  planHref = "/account/plan",
}: AccountMembershipScreenProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<"cancel" | "resume" | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [status, setStatus] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [rows, setRows] = useState<AccountMembershipHistoryRow[]>(view.history);
  const [cursor, setCursor] = useState<AccountMembershipHistoryCursor | null>(historyCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  async function setCancellation(cancel: boolean) {
    setBusy(cancel ? "cancel" : "resume");

    try {
      const response = await fetch("/api/membership/cancel", {
        method: cancel ? "POST" : "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.cancelFailed);
      }

      setConfirmingCancel(false);
      setStatus({
        tone: "success",
        message: cancel
          ? labels.cancelledUntil.replace("{date}", view.expiresOn ?? "")
          : labels.resumed,
      });
      router.refresh();
    } catch (error) {
      setStatus({
        tone: "error",
        message: error instanceof Error ? error.message : labels.cancelFailed,
      });
    } finally {
      setBusy(null);
    }
  }

  async function loadMore() {
    if (!cursor) {
      return;
    }

    setLoadingMore(true);

    try {
      const params = new URLSearchParams({
        locale,
        beforeCreatedAt: cursor.createdAt,
        beforeId: cursor.id,
      });
      const response = await fetch(`/api/membership/payments?${params.toString()}`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(labels.historyFailed);
      }

      const page = (await response.json()) as {
        rows: AccountMembershipHistoryRow[];
        nextCursor: AccountMembershipHistoryCursor | null;
      };

      setRows((current) => [...current, ...page.rows]);
      setCursor(page.nextCursor);
    } catch (error) {
      setStatus({
        tone: "error",
        message: error instanceof Error ? error.message : labels.historyFailed,
      });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
      <HeroFrame variant="immersive" eyebrow={labels.planTitle} title={title} lead={lead} />
      <div className="mx-auto flex w-full max-w-[1188px] flex-col gap-6 px-6 pb-16 lg:px-12">
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={`text-sm ${status.tone === "success" ? "text-primary" : "text-error"}`}
        >
          {status.message}
        </p>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-sm font-bold text-on-surface">{labels.planTitle}</h2>
            <p className="mt-1 font-headline text-lg font-bold text-on-surface">
              {view.planName ?? labels.noPlan}
            </p>
          </div>
          <PrimaryAction href={planHref} className="mt-4">
            {view.hasPlan ? labels.changePlan : labels.choosePlan}
          </PrimaryAction>
        </div>

        {view.entitlementRows.length > 0 && (
          <dl className="mt-4 divide-y divide-outline-variant/20">
            {view.entitlementRows.map((row) => (
              <DetailRow key={row.label} label={row.label} value={row.value} />
            ))}
          </dl>
        )}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface">{labels.paymentTitle}</h2>
        <dl className="mt-3 divide-y divide-outline-variant/20">
          <DetailRow label={labels.nextPaymentLabel} value={view.nextPayment} />
          <DetailRow label={labels.methodLabel} value={view.methodName ?? labels.noMethod} />
        </dl>
        <SecondaryAction href={planHref} className="mt-4">
          {labels.manageMethod}
        </SecondaryAction>

        {/* Resume only makes sense while the window is still running: `expiresOn` is `null` once
            the membership has lapsed, so a cancellation flagged on an expired window offers
            neither Resume (nothing left to reinstate) nor Cancel (nothing left to stop). */}
        {view.cancelAtPeriodEnd && view.expiresOn ? (
          <div className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-high p-4">
            <p className="text-sm text-on-surface">
              {labels.cancelledUntil.replace("{date}", view.expiresOn)}
            </p>
            <button
              type="button"
              onClick={() => void setCancellation(false)}
              disabled={busy !== null}
              className="mt-3 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-on-primary-container disabled:opacity-60"
            >
              {labels.resume}
            </button>
          </div>
        ) : view.expiresOn ? (
          confirmingCancel ? (
            <div className="mt-4 rounded-xl border border-error/30 bg-error/5 p-4">
              <p className="text-sm text-on-surface">
                {labels.cancelHint.replace("{date}", view.expiresOn)}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void setCancellation(true)}
                  disabled={busy !== null}
                  className="rounded-xl bg-error px-4 py-2 text-xs font-bold text-on-error hover:bg-error/90 disabled:opacity-60"
                >
                  {labels.cancelConfirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  className="rounded-xl border border-outline-variant/30 px-4 py-2 text-xs font-bold text-on-surface-variant hover:text-on-surface"
                >
                  {labels.cancelKeep}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingCancel(true)}
              className="mt-4 rounded-xl border border-error/40 px-4 py-2 text-xs font-bold text-error hover:bg-error/10 transition-colors"
            >
              {labels.cancel}
            </button>
          )
        ) : null}
      </section>

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface">{labels.historyTitle}</h2>

        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-on-surface-variant">{labels.historyEmpty}</p>
        ) : (
          <>
            <ul className="mt-2 divide-y divide-outline-variant/20">
              {rows.map((row) => (
                <li key={row.id} className="py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-on-surface">{row.planName}</p>
                      <p className="mt-0.5 text-xs text-on-surface-variant">
                        {row.date} · {row.method}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-on-surface">{row.amount}</p>
                      <p
                        className={`mt-0.5 text-[11px] font-bold uppercase tracking-wide ${statusClass(row.status)}`}
                      >
                        {row.statusLabel}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId((current) => (current === row.id ? null : row.id))}
                    className="mt-1.5 text-xs font-bold text-primary hover:underline"
                  >
                    {expandedId === row.id ? labels.detailHide : labels.detailShow}
                  </button>

                  {expandedId === row.id && (
                    <dl className="mt-2 rounded-xl border border-outline-variant/20 bg-surface-container-high px-3 py-2">
                      <p className="pt-1 text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">
                        {labels.detailTitle}
                      </p>
                      <ReceiptLine
                        label={labels.detailTransaction}
                        value={row.detail.transactionId ?? labels.detailEmpty}
                      />
                      <ReceiptLine
                        label={labels.detailReference}
                        value={row.detail.reference ?? labels.detailEmpty}
                      />
                      <ReceiptLine
                        label={labels.detailPaidOn}
                        value={row.detail.paidOn ?? labels.detailEmpty}
                      />
                      <ReceiptLine
                        label={labels.detailTerm}
                        value={row.detail.term ?? labels.detailEmpty}
                      />
                      {(row.detail.refundedOn || row.detail.refundReference) && (
                        <>
                          <ReceiptLine
                            label={labels.detailRefundedOn}
                            value={row.detail.refundedOn ?? labels.detailEmpty}
                          />
                          <ReceiptLine
                            label={labels.detailRefundReference}
                            value={row.detail.refundReference ?? labels.detailEmpty}
                          />
                        </>
                      )}
                    </dl>
                  )}
                </li>
              ))}
            </ul>

            {cursor && (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline disabled:opacity-60"
              >
                {labels.loadMore}
                <span className="material-symbols-outlined text-base">expand_more</span>
              </button>
            )}
          </>
        )}
      </section>
      </div>
    </ImmersiveSurface>
  );
}

/** One label/value row in a detail block. */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-xs text-on-surface-variant">{label}</dt>
      <dd className="text-right text-sm font-semibold text-on-surface">{value}</dd>
    </div>
  );
}

/** One label/value line in a history row's receipt. */
function ReceiptLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-xs text-on-surface-variant">{label}</dt>
      <dd className="break-all text-right text-xs font-medium text-on-surface">{value}</dd>
    </div>
  );
}

/** The status colour: a paid row reads positive, a declined one cautionary, the rest neutral. */
function statusClass(status: MembershipPaymentStatus): string {
  switch (status) {
    case "confirmed":
      return "text-primary";
    case "failed":
    case "cancelled":
      return "text-tertiary";
    default:
      return "text-on-surface-variant";
  }
}
