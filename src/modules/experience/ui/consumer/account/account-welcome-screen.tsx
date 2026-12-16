import Link from "next/link";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

import { HeroFrame, ImmersiveSurface, PrimaryAction, SecondaryAction } from "../primitives";
import type { AccountWelcomeLabels, AccountWelcomeView } from "./account-labels";

export type AccountWelcomeScreenProps = {
  view: AccountWelcomeView;
  labels: AccountWelcomeLabels;
  /** Where "Start exploring" lands — the member home. */
  startHref?: string;
  /** Where "View plan & billing" lands — the plan tab. */
  planHref?: string;
};

/**
 * The post-checkout confirmation (`/account/welcome`): the Thank-You hero and, beneath it, the
 * transaction-confirmation receipt. Three states — a confirmed purchase, a provider check still in
 * flight, and a decline — each rendered as a real screen, so the buyer always sees exactly where
 * they stand instead of being dropped on the plan grid. Every string arrives pre-resolved
 * (`ADR-002`), so no catalog enters the bundle.
 */
export function AccountWelcomeScreen({
  view,
  labels,
  startHref = "/home",
  planHref = "/account/plan",
}: AccountWelcomeScreenProps) {
  if (view.state === "pending" || !view.receipt) {
    return (
      <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8" palette="product">
        <div className="mx-auto w-full max-w-[1188px] px-6 py-16 lg:px-12">
          <StatusPanel
            tone={view.state === "failed" ? "error" : "neutral"}
            icon={view.state === "failed" ? "error" : "hourglass_top"}
            title={view.state === "failed" ? labels.failedTitle : labels.pendingTitle}
            lead={view.state === "failed" ? labels.failedLead : labels.pendingLead}
            action={{ href: planHref, label: labels.back }}
          />
        </div>
      </ImmersiveSurface>
    );
  }

  const receipt = view.receipt;

  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8" palette="product">
      <HeroFrame
        variant="immersive"
        eyebrow={labels.eyebrow}
        title={labels.title}
        lead={labels.lead}
        actions={
          <>
            <PrimaryAction href={startHref}>{labels.start}</PrimaryAction>
            <SecondaryAction href={planHref} variant="immersive">
              {labels.plan}
            </SecondaryAction>
          </>
        }
      />
      <div className="mx-auto w-full max-w-[1188px] px-6 pb-16 lg:px-12">
        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
            <h3 className="font-headline text-sm font-bold text-on-surface">{labels.receiptTitle}</h3>
            <dl className="mt-3 divide-y divide-outline-variant/20">
              <ReceiptRow label={labels.receiptPlan} value={receipt.planName} />
              <ReceiptRow label={labels.receiptAmount} value={receipt.amount} strong />
              <ReceiptRow label={labels.receiptMethod} value={receipt.method} />
              <ReceiptRow label={labels.receiptTransaction} value={receipt.transactionId} mono />
              <ReceiptRow label={labels.receiptDate} value={receipt.date} />
              <ReceiptRow label={labels.receiptStatus} value={labels.receiptActive} />
            </dl>
            {receipt.renewsOn && (
              <p className="mt-3 text-xs text-on-surface-variant">
                {labels.receiptRenews.replace("{date}", receipt.renewsOn)}
              </p>
            )}
          </section>

          <p className="text-xs text-on-surface-variant">{labels.help}</p>
        </div>
      </div>
    </ImmersiveSurface>
  );
}

/** The pending / failed state — one panel, its tone and icon chosen by the caller. */
function StatusPanel({
  tone,
  icon,
  title,
  lead,
  action,
}: {
  tone: "neutral" | "error";
  icon: string;
  title: string;
  lead: string;
  action: { href: string; label: string };
}) {
  const isError = tone === "error";

  return (
    <section
      role={isError ? "alert" : "status"}
      className="overflow-hidden rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-6 text-center sm:p-8"
    >
      <span
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
          isError ? "bg-tertiary/10 text-tertiary" : "bg-primary/10 text-primary"
        }`}
      >
        <span className="material-symbols-outlined text-2xl">{icon}</span>
      </span>
      <h2 className="mt-4 font-headline text-xl font-bold text-on-surface">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-on-surface-variant">{lead}</p>
      <Link
        href={action.href}
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-outline-variant/30 px-5 py-2.5 text-sm font-bold text-on-surface"
      >
        {action.label}
      </Link>
    </section>
  );
}

function ReceiptRow({
  label,
  value,
  strong,
  mono,
}: {
  label: string;
  value: string;
  strong?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-xs text-on-surface-variant">{label}</dt>
      <dd
        className={`text-right text-sm ${strong ? "font-bold" : "font-semibold"} text-on-surface ${
          mono ? "font-mono text-xs" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
