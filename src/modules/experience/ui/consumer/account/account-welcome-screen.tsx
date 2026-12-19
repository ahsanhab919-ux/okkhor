import Link from "next/link";

import { HeroFrame, PrimaryAction, SecondaryAction } from "../primitives";
import type { AccountWelcomeLabels, AccountWelcomeView } from "./account-labels";
import { WelcomePendingRefresher } from "./welcome-pending-refresher";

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
    const isFailed = view.state === "failed";
    return (
      <div className="-mx-4 bg-surface bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
        <div className="mx-auto w-full max-w-[1188px] px-6 py-16 lg:px-12">
          {!isFailed ? <WelcomePendingRefresher /> : null}
          <StatusPanel
            tone={isFailed ? "error" : "neutral"}
            icon={isFailed ? "error" : "progress_activity"}
            spin={!isFailed}
            title={isFailed ? labels.failedTitle : labels.pendingTitle}
            lead={isFailed ? labels.failedLead : labels.pendingLead}
            action={{ href: planHref, label: labels.back }}
          />
        </div>
      </div>
    );
  }

  const receipt = view.receipt;

  return (
    <div className="-mx-4 bg-surface bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-[1188px] px-6 py-16 lg:px-12">
        <div className="flex flex-col gap-6">
          <HeroFrame
            eyebrow={labels.eyebrow}
            title={labels.title}
            lead={labels.lead}
            actions={
              <>
                <PrimaryAction href={startHref}>{labels.start}</PrimaryAction>
                <SecondaryAction href={planHref}>{labels.plan}</SecondaryAction>
              </>
            }
          />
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
    </div>
  );
}

/** The pending / failed state — one panel, its tone and icon chosen by the caller. */
function StatusPanel({
  tone,
  icon,
  spin = false,
  title,
  lead,
  action,
}: {
  tone: "neutral" | "error";
  icon: string;
  spin?: boolean;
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
          isError ? "bg-error/10 text-error" : "bg-primary/10 text-primary"
        }`}
      >
        {spin ? (
          /* eslint-disable-next-line @next/next/no-img-element -- unified brand SVG loader (M8) */
          <img alt="" className="h-8 w-8" height={32} src="/brand/okkhor-loader.svg" width={32} />
        ) : (
          <span className="material-symbols-outlined text-2xl">{icon}</span>
        )}
      </span>
      <h2 className="mt-4 font-headline text-xl font-bold text-on-surface">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-on-surface-variant">{lead}</p>
      <Link
        href={action.href}
        className={`mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold ${
          isError
            ? "bg-primary text-on-primary hover:opacity-95"
            : "border border-outline-variant/30 text-on-surface"
        }`}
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
