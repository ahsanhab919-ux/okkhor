import Link from "next/link";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

import { HeroFrame, ImmersiveSurface, PrimaryAction } from "../primitives";
import type { AccountOverviewLabels, AccountOverviewView } from "./account-labels";

export type AccountOverviewScreenProps = {
  /** The pre-resolved page headline (the wrapper's `account.page.overview.title`). */
  title: string;
  /** The pre-resolved page lede. */
  lead: string;
  view: AccountOverviewView;
  labels: AccountOverviewLabels;
  /** Where the plan card's primary CTA lands — the plan & billing surface. */
  planHref?: string;
};

/**
 * The Account Overview (`/account/overview`) — Netflix's account landing, adapted: a Membership
 * Details card and a Quick Links list. It is the Hub's front door; every row is a link into an
 * existing tab, so the screen owns no data and makes no request. Every string arrives pre-resolved
 * (`ADR-002`), so no catalog enters the bundle.
 */
export function AccountOverviewScreen({
  title,
  lead,
  view,
  labels,
  planHref = "/account/plan",
}: AccountOverviewScreenProps) {
  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8" palette="product">
      <HeroFrame variant="immersive" eyebrow={labels.membershipTitle} title={title} lead={lead} />
      <div className="mx-auto flex w-full max-w-[1188px] flex-col gap-6 px-6 pb-16 lg:px-12">
        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-headline text-sm font-bold text-on-surface">{labels.membershipTitle}</h2>
              <p className="mt-1 font-headline text-lg font-bold text-on-surface">
                {view.planName ?? view.membershipLine}
              </p>
              {view.planName && (
                <p className="mt-1 text-sm text-on-surface-variant">{view.membershipLine}</p>
              )}
            </div>
            <PrimaryAction href={planHref} className="mt-4">
              {labels.changePlan}
            </PrimaryAction>
          </div>
        </section>

        <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
          <h2 className="font-headline text-sm font-bold text-on-surface">{labels.quickLinksTitle}</h2>
          <ul className="mt-3 divide-y divide-outline-variant/20">
            {view.quickLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="flex items-center justify-between gap-3 py-3 text-sm font-semibold text-on-surface-variant hover:text-on-surface"
                >
                  <span>{link.label}</span>
                  <span aria-hidden className="material-symbols-outlined text-lg">
                    chevron_right
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ImmersiveSurface>
  );
}
