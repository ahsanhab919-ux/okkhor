"use client";

import { useState } from "react";

import type { AccountPlanLabels, TierCardView } from "./account-labels";

export type AccountPlanScreenProps = {
  tier: "mobile" | "standard" | "premium" | null;
  /** e.g. `"2027-03-04"` or `null` when there is no active membership. */
  renewalDate: string | null;
  usage: { devices: number; streams: number; deviceLimit: number; streamLimit: number };
  tiers: TierCardView[];
  labels: AccountPlanLabels;
};

/**
 * The `/account/plan` island (`§4.6`): the member's current tier, live usage against their limits,
 * and a tier comparison with the plan (Checkout starts by POSTing a plan code — no entitlement logic
 * lives here). Every string arrives pre-resolved (`ADR-002`), so no catalog enters the bundle.
 */
export function AccountPlanScreen({
  tier,
  renewalDate,
  usage,
  tiers,
  labels,
}: AccountPlanScreenProps) {
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(planCode: string) {
    setPendingPlan(planCode);
    setError(null);

    try {
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planCode }),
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

  return (
    <div className="flex flex-col gap-6">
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
      </section>

      {error && (
        <p role="alert" className="text-sm text-tertiary">
          {error}
        </p>
      )}

      <section>
        <h2 className="font-headline text-sm font-bold text-on-surface mb-3">{labels.compare}</h2>
        <ul className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiers.map((card) => (
            <li
              key={card.tier}
              className={`rounded-2xl border p-5 flex flex-col ${
                card.isCurrent
                  ? "border-primary bg-primary/5"
                  : "border-outline-variant/25 bg-surface-container-lowest"
              }`}
            >
              <strong className="font-headline text-base text-on-surface">{card.name}</strong>

              <dl className="mt-3 flex flex-col gap-1 text-xs text-on-surface-variant">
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

              <ul className="mt-4 flex flex-col gap-2">
                {card.plans.map((plan) => (
                  <li key={plan.code} className="flex items-center justify-between gap-2">
                    <span className="text-xs text-on-surface-variant">
                      {plan.term} · <strong className="text-on-surface">{plan.price}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void startCheckout(plan.code)}
                      disabled={pendingPlan !== null}
                      className="rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-on-primary-container disabled:opacity-60"
                    >
                      {pendingPlan === plan.code ? labels.starting : labels.subscribe}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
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
      <div className="mt-2 h-1.5 w-full rounded-full bg-surface-container">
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
