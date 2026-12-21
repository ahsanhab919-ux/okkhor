"use client";

import { useState } from "react";

import { fetchWithSession } from "@/src/modules/identity/client/session-client";

import type { MembershipPlan } from "../domain/membership-plans";
import type { MembershipState } from "../domain/membership-types";

export type BillingScreenProps = {
  initialState: MembershipState;
  plans: readonly MembershipPlan[];
};

function formatBdt(amountMinor: number): string {
  return `৳${(amountMinor / 100).toLocaleString("en-BD")}`;
}

function statusCopy(state: MembershipState): string {
  if (state.status === "active") {
    const until = state.accessEndsAt ? ` until ${state.accessEndsAt.slice(0, 10)}` : "";
    return `Your membership is active${until}.`;
  }

  if (state.status === "expired") {
    return "Your membership has expired. Renew to keep watching members-only titles.";
  }

  if (state.status === "revoked") {
    return "Your membership access has been revoked.";
  }

  return "You do not have an active membership yet.";
}

/**
 * The billing island: it reads the server-resolved access state and the plan catalog, then starts a
 * checkout by POSTing a plan code and following the gateway URL the API returns. It holds no
 * entitlement logic — the server is the only authority on access.
 */
export function BillingScreen({ initialState, plans }: BillingScreenProps) {
  const [state] = useState(initialState);
  const [pendingPlan, setPendingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startCheckout(planCode: string) {
    setPendingPlan(planCode);
    setError(null);

    try {
      const response = await fetchWithSession("/api/payments/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planCode }),
      });
      const payload = (await response.json()) as { checkout?: { redirectUrl: string } };

      if (!response.ok || !payload.checkout) {
        setError("We could not start the checkout. Please try again.");
        return;
      }

      window.location.assign(payload.checkout.redirectUrl);
    } catch {
      setError("We could not reach the payment service. Please try again.");
    } finally {
      setPendingPlan(null);
    }
  }

  return (
    <div className="billing-screen">
      <p className="billing-status">{statusCopy(state)}</p>

      {error && (
        <p role="alert" className="billing-error">
          {error}
        </p>
      )}

      <ul className="billing-plans">
        {plans.map((plan) => (
          <li key={plan.code} className="billing-plan">
            <span className="billing-plan__label">{plan.label}</span>
            <span className="billing-plan__price">{formatBdt(plan.amountMinor)}</span>
            <span className="billing-plan__term">{plan.termDays} days</span>
            <button
              type="button"
              onClick={() => void startCheckout(plan.code)}
              disabled={pendingPlan !== null}
              className="billing-plan__cta"
            >
              {pendingPlan === plan.code ? "Starting…" : "Subscribe"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
