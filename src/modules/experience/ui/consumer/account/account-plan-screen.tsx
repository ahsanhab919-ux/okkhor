"use client";

import { useState } from "react";

import { fetchWithSession } from "@/src/modules/identity/client/session-client";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import {
  HeroFrame,
  PrimaryAction,
  SecondaryAction,
} from "../primitives";
import type {
  AccountPlanLabels,
  PaymentMethodId,
  PlanTermCode,
  TierCardView,
} from "./account-labels";

export type AccountPlanScreenProps = {
  /** The pre-resolved page headline (the wrapper's `account.page.plan.title`). */
  title: string;
  /** The pre-resolved page lede (the wrapper's `account.page.plan.lead`). */
  lead: string;
  tier: "mobile" | "standard" | "premium" | null;
  /** e.g. `"2027-03-04"` or `null` when there is no active membership. */
  renewalDate: string | null;
  usage: { devices: number; streams: number; deviceLimit: number; streamLimit: number };
  tiers: TierCardView[];
  labels: AccountPlanLabels;
  /** The methods this deployment can actually start, in display order (`bkash`, `stripe`). */
  providers: PaymentMethodId[];
  initialPlanCode?: string;
  /**
   * The buyer's intended destination (e.g. the episode they began checkout from). Forwarded to the
   * checkout API so a verified payment returns them there (`US-3.3`); absent for a plain upgrade.
   */
  next?: string;
  /**
   * The active locale, forwarded to the checkout API so the gateway's return legs land on the same
   * language the member paid in instead of the `en` the edge defaults an un-prefixed path to.
   */
  locale: Locale;
  /**
   * The outcome a non-success gateway return carried (`?status=`). Rendered as an alert above the
   * grid and cleared from the URL once acknowledged.
   */
  status?: "failed" | "cancelled";
  /**
   * Renders the sign-up funnel's focused `Step 3 of 3` checkout step instead of the hub. The funnel
   * sets `?step=payment` when it hands a plan-carrying signup over, so a member who just verified
   * their email meets a checkout screen rather than the account management surface (spec §3.2).
   */
  checkoutStep?: boolean;
};

/** The billing terms in display order — the segmented control above the grid. */
const TERM_ORDER: PlanTermCode[] = ["monthly", "quarterly", "annual"];

/** The funnel's flat primary on the Disney+ ramp — one per step, never a gradient. */
const PRIMARY_STEP_CLASSES =
  "w-full rounded bg-primary px-4 py-3 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-50";

/**
 * The `/account/plan` island (`§4.6`): the member's current tier, live usage against their limits,
 * and a Netflix-style tier grid with a term toggle. A CTA opens a payment-method step (bKash or
 * card) and only then does Checkout start by POSTing a plan code plus the chosen provider — no
 * entitlement logic lives here. Every string arrives pre-resolved (`ADR-002`), so no catalog enters
 * the bundle.
 */
export function AccountPlanScreen({
  title,
  lead,
  tier,
  renewalDate,
  usage,
  tiers,
  labels,
  providers,
  initialPlanCode,
  next,
  locale,
  status,
  checkoutStep = false,
}: AccountPlanScreenProps) {
  const initialPlan = initialPlanCode ? findPlan(tiers, initialPlanCode) : undefined;
  const [term, setTerm] = useState<PlanTermCode>(initialPlan?.plan.term ?? "monthly");
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The checkout step's consent gate; the CTA will not submit until it is ticked. */
  const [consent, setConsent] = useState(false);
  /** The plan whose payment-method step is open; `null` keeps the comparison grid only. */
  const [methodPlan, setMethodPlan] = useState<string | null>(initialPlan?.plan.code ?? null);
  const [method, setMethod] = useState<PaymentMethodId>(providers[0] ?? "bkash");
  /** Whether the non-success return alert is still on screen; dismissing it also drops the query. */
  const [showReturn, setShowReturn] = useState(Boolean(status));

  function dismissReturn() {
    setShowReturn(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("status");
    window.history.replaceState(null, "", url);
  }

  const selected = methodPlan ? findPlan(tiers, methodPlan) : null;

  async function startCheckout(planCode: string, provider: PaymentMethodId) {
    // Enforced here as well as on the `disabled` attribute, so an `Enter`-key submit cannot bypass
    // the gate the checkout step puts in front of the gateway.
    if (checkoutStep && !consent) {
      setError(labels.consentRequired);
      return;
    }

    setPendingPlan(planCode);
    setError(null);

    try {
      const body: { planCode: string; provider: PaymentMethodId; next?: string; locale: string } = {
        planCode,
        provider,
        locale,
      };
      if (next) body.next = next;

      // A lapsed access token would otherwise fail the checkout with a bare "could not start" — heal
      // the session first so a signed-in member reaches the gateway.
      const response = await fetchWithSession("/api/payments/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { checkout?: { redirectUrl: string } };

      if (!response.ok || !payload.checkout) {
        setError(labels.checkoutFailed);
        return;
      }

      window.location.assign(payload.checkout.redirectUrl);
    } catch {
      setError(labels.unreachable);
    } finally {
      setPendingPlan(null);
    }
  }

  // The sign-up funnel's focused checkout step: `/account/plan?step=payment`. It is the whole page —
  // the hub's cards, meters, comparison grid and method dialog are all skipped, because the plan is
  // already chosen and is restated here. Netflix's `S4`.
  const stepPlan = checkoutStep && initialPlanCode ? findPlan(tiers, initialPlanCode) : null;

  if (stepPlan) {
    const stepPrice: TierCardView["plans"][number] =
      stepPlan.card.plans.find((plan) => plan.term === term) ?? stepPlan.plan;
    const stepTotal = labels.priceTemplate
      .replace("{price}", stepPrice.price)
      .replace("{term}", labels.termNames[stepPrice.term]);

    return (
      <div className="-mx-4 bg-surface bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
        <div className="mx-auto w-full max-w-[46rem] px-6 pb-16 pt-10 lg:px-12">
          <p className="text-xs font-bold uppercase tracking-wide text-primary">
            {labels.checkoutStep.replace("{current}", "3").replace("{total}", "3")}
          </p>
          <h1 className="mt-2 font-headline text-3xl font-extrabold text-on-surface sm:text-4xl">
            {labels.checkoutTitle}
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant">{labels.checkoutLead}</p>

          <button
            type="button"
            onClick={() => window.location.assign(localizePath(locale, "/account/plan"))}
            className="mt-4 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
          >
            {`\u2039 ${labels.methodCancel}`}
          </button>

          <div className="mt-6 rounded border border-outline-variant bg-surface-container px-5 py-5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
              {labels.methodPlanLabel}
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <strong className="text-sm font-bold text-on-surface">
                {stepPlan.card.name} · {labels.termNames[stepPrice.term]}
              </strong>
              <strong className="font-headline text-lg font-bold text-on-surface">{stepTotal}</strong>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-on-surface-variant">
              <li>{labels.reassureCancel}</li>
              <li>{labels.reassureDevices}</li>
              <li>{labels.reassureSwitch}</li>
            </ul>
          </div>

          <div role="group" aria-label={labels.termAria} className="mt-4 grid grid-cols-3 gap-2">
            {TERM_ORDER.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === term}
                onClick={() => setTerm(value)}
                className={`rounded border px-3 py-3 text-xs font-bold transition-colors ${
                  value === term
                    ? "border-primary bg-surface-container text-on-surface"
                    : "border-outline-variant bg-surface-container-low text-on-surface-variant"
                }`}
              >
                {labels.termNames[value]}
              </button>
            ))}
          </div>

          <div role="radiogroup" aria-label={labels.methodAria} className="mt-5 flex flex-col gap-2">
            {providers.map((provider) => (
              <label
                key={provider}
                className={`flex cursor-pointer items-start gap-3 rounded border p-3 ${
                  provider === method ? "border-primary bg-primary/5" : "border-outline-variant/25"
                }`}
              >
                <input
                  type="radio"
                  name="checkout-method"
                  value={provider}
                  checked={provider === method}
                  onChange={() => setMethod(provider)}
                  className="mt-1"
                />
                <span className="flex flex-col">
                  <span className="text-sm font-bold text-on-surface">{labels.methodNames[provider]}</span>
                  <span className="text-xs text-on-surface-variant">{labels.methodHints[provider]}</span>
                </span>
              </label>
            ))}
          </div>

          <label className="mt-5 flex items-start gap-3 text-xs text-on-surface-variant">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-0.5"
            />
            <span>{labels.consent}</span>
          </label>

          {error && (
            <p role="alert" className="mt-3 text-sm text-tertiary">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={pendingPlan !== null || !consent}
            onClick={() => void startCheckout(stepPrice.code, method)}
            className={`${PRIMARY_STEP_CLASSES} mt-4`}
          >
            {pendingPlan !== null ? labels.starting : labels.checkoutCta}
          </button>

          <SecondaryAction href={localizePath(locale, "/archive")} className="mt-3 w-full justify-center">
            {labels.continueFree}
          </SecondaryAction>
        </div>
      </div>
    );
  }

  return (
    <div className="-mx-4 bg-surface bg-gradient-to-b from-primary/[0.06] via-surface to-surface text-on-surface sm:-mx-6 lg:-mx-8">
      <div className="mx-auto flex w-full max-w-[1188px] flex-col gap-6 px-6 py-16 lg:px-12">
        <HeroFrame
          eyebrow={labels.currentTier}
          title={title}
          lead={lead}
          actions={
            <>
              <PrimaryAction href="#plans">{labels.choosePlan}</PrimaryAction>
              {!tier && <SecondaryAction href={localizePath(locale, "/archive")}>{labels.continueFree}</SecondaryAction>}
            </>
          }
        />
      {showReturn && status && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-tertiary/30 bg-tertiary/5 p-4"
        >
          <span className="material-symbols-outlined text-lg text-tertiary">error</span>
          <p className="flex-1 text-sm text-on-surface">
            {status === "cancelled" ? labels.returnedCancelled : labels.returnedFailed}
          </p>
          <button
            type="button"
            onClick={dismissReturn}
            className="text-xs font-bold text-on-surface-variant hover:text-on-surface"
          >
            {labels.returnedDismiss}
          </button>
        </div>
      )}

      <section className="rounded-2xl border border-outline-variant/25 bg-surface-container-lowest p-5">
        <h2 className="font-headline text-sm font-bold text-on-surface mb-1">{labels.currentTier}</h2>
        <p className="text-lg font-bold text-on-surface">
          {tier ? labels.tierNames[tier] : labels.none}
        </p>
        {renewalDate && (
          <p className="text-xs text-on-surface-variant mt-0.5">
            {labels.renewsOn.replace("{date}", renewalDate)}
          </p>
        )}

        {/* Usage is measured against the member's tier cap, so a plan-less member has nothing to
            measure against: showing e.g. "10 of 3 devices" would invent a limit they never had and
            contradict the sign-in gate (no tier → no device cap). Only render it with an active tier. */}
        {tier && (
          <>
            <h3 className="font-headline text-xs font-bold uppercase tracking-wide text-on-surface-variant mt-4 mb-2">
              {labels.usage}
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              <UsageMeter
                label={labels.limitDevices}
                template={labels.usageDevices}
                used={usage.devices}
                limit={usage.deviceLimit}
              />
              <UsageMeter
                label={labels.limitStreams}
                template={labels.usageStreams}
                used={usage.streams}
                limit={usage.streamLimit}
              />
            </dl>
          </>
        )}
      </section>

      <section className="rounded-2xl border border-primary/25 bg-primary/5 p-5">
        <h2 className="font-headline text-base font-bold text-on-surface">{labels.reassureTitle}</h2>
        <ul className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm text-on-surface-variant">
          <li className="flex items-start gap-2">
            <span className="material-symbols-outlined text-base text-primary">check_circle</span>
            <span>{labels.reassureCancel}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="material-symbols-outlined text-base text-primary">check_circle</span>
            <span>{labels.reassureDevices}</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="material-symbols-outlined text-base text-primary">check_circle</span>
            <span>{labels.reassureSwitch}</span>
          </li>
        </ul>
        <SecondaryAction href="#plans" className="mt-4">
          {labels.choosePlan}
        </SecondaryAction>
      </section>

      <section id="plans" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-headline text-sm font-bold text-on-surface">{labels.compare}</h2>
          <div
            role="group"
            aria-label={labels.termAria}
            className="inline-flex rounded-xl border border-outline-variant/30 bg-surface-container-lowest p-1"
          >
            {TERM_ORDER.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === term}
                onClick={() => setTerm(value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  value === term
                    ? "bg-primary text-on-primary-container"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {labels.termNames[value]}
              </button>
            ))}
          </div>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiers.map((card) => {
            const price = card.plans.find((plan) => plan.term === term) ?? card.plans[0];

            return (
              <li
                key={card.tier}
                className={`flex flex-col overflow-hidden rounded-2xl border bg-surface-container-lowest ${
                  card.isCurrent ? "border-primary" : "border-outline-variant/35"
                }`}
              >
                {card.tier === "standard" && (
                  <div className="bg-primary py-1 text-center text-[11px] font-bold uppercase tracking-wide text-on-primary-container">
                    {labels.mostPopular}
                  </div>
                )}

                <div className="border-b border-outline-variant/20 bg-surface-container-lowest px-5 py-4">
                  <strong className="font-headline text-base font-bold text-on-surface">
                    {card.name}
                  </strong>
                  {card.isCurrent && (
                    <span className="ml-2 text-[11px] font-semibold uppercase tracking-wide text-primary">
                      {labels.currentTier}
                    </span>
                  )}
                  {price && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="font-headline text-lg font-bold text-on-surface">
                        {labels.priceTemplate
                          .replace("{price}", price.price)
                          .replace("{term}", labels.termNames[term])}
                      </p>
                      {term === "annual" && (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">
                          {locale === "bn" ? "২৫% সাশ্রয় · ৩ মাস ফ্রি" : "Save 25% · 3 months free"}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <dl className="flex flex-1 flex-col gap-1 px-5 py-4 text-xs text-on-surface-variant">
                  <LimitRow label={labels.limitDevices} value={String(card.maxSignedInDevices)} />
                  <LimitRow label={labels.limitStreams} value={String(card.maxConcurrentStreams)} />
                  <LimitRow label={labels.limitDownloads} value={String(card.maxDownloads)} />
                  <LimitRow
                    label={labels.limitQuality}
                    value={String(card.maxVideoHeight) + "p"}
                  />
                  <LimitRow
                    label={labels.limitDeviceTypes}
                    value={card.allowedDeviceTypes.join(", ")}
                  />
                </dl>

                <div className="px-5 pb-5">
                  <button
                    type="button"
                    aria-label={labels.subscribeAria.replace("{plan}", card.name)}
                    onClick={() => {
                      setError(null);
                      setMethodPlan(price?.code ?? null);
                    }}
                    disabled={!price || pendingPlan !== null}
                    className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-on-primary-container disabled:opacity-60"
                  >
                    {labels.subscribe}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={labels.methodTitle}
            className="w-full max-w-sm rounded-2xl border border-outline-variant/25 bg-surface-container-highest p-5"
          >
            <h2 className="font-headline text-base font-bold text-on-surface">{labels.methodTitle}</h2>
            <p className="mt-1 text-sm text-on-surface-variant">{labels.methodLead}</p>

            <div className="mt-4 rounded-xl border border-outline-variant/20 bg-surface-container-high p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-on-surface-variant">
                {labels.methodPlanLabel}
              </p>
              <p className="mt-0.5 text-sm font-bold text-on-surface">
                {selected.card.name} · {labels.termNames[selected.plan.term]}
              </p>
              <dl className="mt-2 flex items-center justify-between gap-2 border-t border-outline-variant/25 pt-2 text-sm">
                <dt className="text-on-surface-variant">{labels.methodTotal}</dt>
                <dd className="font-bold text-on-surface">{selected.plan.price}</dd>
              </dl>
            </div>

            <div
              role="radiogroup"
              aria-label={labels.methodAria}
              className="mt-4 flex flex-col gap-2"
            >
              {providers.map((provider) => (
                <label
                  key={provider}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                    provider === method
                      ? "border-primary bg-primary/5"
                      : "border-outline-variant/25"
                  }`}
                >
                  <input
                    type="radio"
                    name="payment-method"
                    value={provider}
                    checked={provider === method}
                    onChange={() => setMethod(provider)}
                    className="mt-1"
                  />
                  <span className="flex flex-col">
                    <span className="text-sm font-bold text-on-surface">
                      {labels.methodNames[provider]}
                    </span>
                    <span className="text-xs text-on-surface-variant">
                      {labels.methodHints[provider]}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {error && (
              <p role="alert" className="mt-3 text-sm text-tertiary">
                {error}
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMethodPlan(null);
                  setError(null);
                }}
                disabled={pendingPlan !== null}
                className="rounded-xl px-4 py-2 text-sm font-bold text-on-surface-variant disabled:opacity-60"
              >
                {labels.methodCancel}
              </button>
              <button
                type="button"
                onClick={() => void startCheckout(selected.plan.code, method)}
                disabled={pendingPlan !== null}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary-container disabled:opacity-60"
              >
                {pendingPlan === selected.plan.code ? labels.starting : labels.methodContinue}
              </button>
            </div>
            {!tier && (
              <SecondaryAction href={localizePath(locale, "/archive")} className="mt-3 w-full justify-center">
                {labels.continueFree}
              </SecondaryAction>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

/** Finds the tier card and plan holding `code`, so the method step can show what is being bought. */
function findPlan(tiers: TierCardView[], code: string) {
  for (const card of tiers) {
    const plan = card.plans.find((entry) => entry.code === code);

    if (plan) {
      return { card, plan };
    }
  }

  return null;
}

function UsageMeter({
  label,
  template,
  used,
  limit,
}: {
  label: string;
  template: string;
  used: number;
  limit: number;
}) {
  const text = template.replace("{used}", String(used)).replace("{limit}", String(limit));
  const ratio = limit > 0 ? Math.min(used / limit, 1) : 0;

  return (
    <div className="rounded-xl border border-outline-variant/20 p-3">
      <dt className="text-xs text-on-surface-variant">{label}</dt>
      <dd className="text-sm font-bold text-on-surface">{text}</dd>
      <div className="mt-2 h-1.5 w-full rounded-full bg-surface-container-high">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

function LimitRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt>{label}</dt>
      <dd className="font-semibold text-on-surface">{value}</dd>
    </div>
  );
}
