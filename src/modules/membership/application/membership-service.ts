import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { MembershipError } from "../domain/membership-errors";
import { computeAccessWindow, resolvePlanByCode } from "../domain/membership-plans";
import { checkoutSchema } from "../domain/membership-schemas";
import type {
  MembershipActor,
  MembershipPayment,
  MembershipPaymentStatus,
  MembershipState,
} from "../domain/membership-types";
import type { NormalizedEvent, PaymentProvider } from "../domain/payment-provider";
import { getMembershipRepository } from "../infrastructure/membership-repository";
import { logPaymentEvent } from "../infrastructure/payment-log";
import { getPaymentProvider } from "../infrastructure/providers/payment-provider-selector";

function parseInput<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Membership request failed validation.";
      throw new MembershipError(detail, "MEMBERSHIP_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

export type CheckoutUrls = {
  successUrl: string;
  failUrl: string;
  cancelUrl: string;
  ipnUrl: string;
};

export type CheckoutContext = {
  provider: PaymentProvider;
  urls: CheckoutUrls;
  customer: { name: string; phone: string; email?: string };
};

export type CheckoutSession = {
  paymentId: string;
  providerReference: string;
  redirectUrl: string;
};

/**
 * Starts a checkout: writes a `pending` payment carrying the resolved plan, then asks the provider
 * for a hosted gateway URL. The provider is injected by the composition root so this use case never
 * reads the environment or reaches the network directly.
 */
export async function startCheckout(
  actor: MembershipActor,
  input: unknown,
  context: CheckoutContext,
): Promise<CheckoutSession> {
  const parsed = parseInput(checkoutSchema, input);
  const plan = resolvePlanByCode(parsed.planCode);

  if (!plan) {
    throw new MembershipError(
      `Unknown membership plan: ${parsed.planCode}.`,
      "MEMBERSHIP_PLAN_NOT_FOUND",
      404,
    );
  }

  const now = new Date().toISOString();
  const paymentId = randomUUID();
  const providerReference = `${context.provider.name}-${paymentId}`;
  const payment: MembershipPayment = {
    id: paymentId,
    userId: actor.id,
    provider: context.provider.name,
    providerReference,
    planCode: plan.code,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    accessDays: plan.termDays,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  await getMembershipRepository().createPayment(payment);

  const checkout = await context.provider.createCheckout({
    paymentId,
    providerReference,
    amountMinor: plan.amountMinor,
    currency: plan.currency,
    planLabel: plan.label,
    successUrl: context.urls.successUrl,
    failUrl: context.urls.failUrl,
    cancelUrl: context.urls.cancelUrl,
    ipnUrl: context.urls.ipnUrl,
    customer: context.customer,
  });

  // Persist the gateway's own id so later reconciliation/refunds can address the payment.
  await getMembershipRepository().setGatewayPaymentId(paymentId, checkout.gatewayPaymentId);

  return { paymentId, providerReference, redirectUrl: checkout.url };
}

export type ActivationOutcome = {
  status: "activated" | "already_confirmed" | "updated" | "ignored";
};

/**
 * Applies a normalized provider event to the recorded payment inside one storage unit of work, so
 * a concurrent duplicate delivery can never leave a `confirmed` payment with no membership. The
 * repository owns atomicity (Postgres row-locks and writes in one transaction; the memory store
 * runs the callback directly). Idempotent by construction: a payment already `confirmed`
 * short-circuits, so a replayed webhook never moves the access window. An unknown reference is
 * reported as `ignored` (the route answers 200 so the provider stops retrying). A confirmed event
 * whose amount differs from the payment is refused.
 */
export async function activateFromProviderEvent(
  providerName: string,
  event: NormalizedEvent,
): Promise<ActivationOutcome> {
  const repository = getMembershipRepository();

  return repository.transactPayment(providerName, event.providerReference, async (payment, tx) => {
    if (!payment) {
      return { status: "ignored" };
    }

    if (payment.status === "confirmed") {
      return { status: "already_confirmed" };
    }

    if (payment.status === "refunded") {
      return { status: "ignored" };
    }

    // A still-pending gateway answer must not move the payment (used by reconciliation).
    if (event.status === "pending") {
      return { status: "ignored" };
    }

    if (event.status !== "confirmed") {
      await tx.updatePayment({
        ...payment,
        status: event.status === "cancelled" ? "cancelled" : "failed",
        updatedAt: new Date().toISOString(),
      });

      return { status: "updated" };
    }

    if (event.amountMinor !== payment.amountMinor) {
      throw new MembershipError(
        "The confirmed amount does not match the recorded payment amount.",
        "MEMBERSHIP_AMOUNT_MISMATCH",
        409,
      );
    }

    const plan = payment.planCode ? resolvePlanByCode(payment.planCode) : undefined;
    const termDays = payment.accessDays ?? plan?.termDays;

    if (!termDays) {
      throw new MembershipError(
        "The payment has no resolvable term length.",
        "MEMBERSHIP_VALIDATION_FAILED",
        500,
      );
    }

    const existing = await tx.getMembership(payment.userId);
    const now = new Date();
    // An active membership is extended from its current end; otherwise the window starts now.
    const stillActive =
      existing && !existing.revokedAt && new Date(existing.accessEndsAt).getTime() > now.getTime();
    const window = computeAccessWindow(stillActive ? new Date(existing.accessEndsAt) : now, termDays);
    const confirmedAt = now.toISOString();

    logPaymentEvent("activation", {
      provider: providerName,
      providerReference: event.providerReference,
      gatewayPaymentId: payment.gatewayPaymentId,
      outcome: "activated",
    });

    await tx.updatePayment({
      ...payment,
      status: "confirmed",
      confirmedAt,
      accessAppliedAt: confirmedAt,
      gatewayTrxId: event.gatewayTrxId ?? payment.gatewayTrxId,
      updatedAt: confirmedAt,
    });

    await tx.upsertMembership({
      userId: payment.userId,
      accessStartsAt: window.startsAt,
      accessEndsAt: window.endsAt,
      updatedAt: confirmedAt,
    });

    return { status: "activated" };
  });
}

/** The member's access state, for the billing surface and any server-side entitlement read. */
export async function getMembershipState(userId: string): Promise<MembershipState> {
  const record = await getMembershipRepository().getMembership(userId);

  if (!record) {
    return { status: "none" };
  }

  if (record.revokedAt) {
    return {
      status: "revoked",
      accessStartsAt: record.accessStartsAt,
      accessEndsAt: record.accessEndsAt,
    };
  }

  return {
    status:
      new Date(record.accessEndsAt).getTime() > Date.now() ? "active" : "expired",
    accessStartsAt: record.accessStartsAt,
    accessEndsAt: record.accessEndsAt,
  };
}

const RECONCILE_FLOOR_MS = 60_000; // do not disturb a payment that may still be mid-checkout
const RECONCILE_CAP = 5;

/**
 * Best-effort repair of a member's stuck `pending` payments on the next billing-page visit, with no
 * background job (`D2`). Never throws into a render: a gateway failure is logged and swallowed.
 * Empty-pending members cost nothing (no gateway call).
 */
export async function reconcilePendingPaymentsForUser(
  userId: string,
  deps: { provider?: PaymentProvider } = {},
): Promise<number> {
  const repository = getMembershipRepository();
  const pending = await repository.listPendingPaymentsByUser(userId);
  const floor = Date.now() - RECONCILE_FLOOR_MS;
  const candidates = pending
    .filter((p) => p.gatewayPaymentId && new Date(p.createdAt).getTime() < floor)
    .slice(0, RECONCILE_CAP);

  let confirmed = 0;

  for (const payment of candidates) {
    try {
      const provider = deps.provider ?? getPaymentProvider(payment.provider);
      if (!provider.queryPayment) continue;

      const event = await provider.queryPayment(payment.gatewayPaymentId!);
      const outcome = await activateFromProviderEvent(payment.provider, event);

      logPaymentEvent("reconcile", {
        provider: payment.provider,
        providerReference: payment.providerReference,
        gatewayPaymentId: payment.gatewayPaymentId,
        outcome: outcome.status,
      });

      if (outcome.status === "activated") confirmed += 1;
    } catch {
      logPaymentEvent("reconcile", {
        provider: payment.provider,
        providerReference: payment.providerReference,
        gatewayPaymentId: payment.gatewayPaymentId,
        outcome: "error",
        level: "error",
      });
      // Swallow: reconciliation is best-effort and must never break the billing page.
    }
  }

  return confirmed;
}

/** Guards the admin-only membership operator surfaces. */
function requireAdmin(actor: MembershipActor): void {
  if (!actor.roles?.includes("admin")) {
    throw new MembershipError("Administrator access is required.", "MEMBERSHIP_FORBIDDEN", 403);
  }
}

/**
 * The admin-only membership-payment ledger, most recent first. Read-only: the operator surface
 * lists every payment regardless of status so a refund can be issued deliberately (`G7`).
 */
export async function listMembershipPayments(
  actor: MembershipActor,
  options: { limit?: number; status?: MembershipPaymentStatus } = {},
): Promise<MembershipPayment[]> {
  requireAdmin(actor);

  return getMembershipRepository().listPayments({
    limit: options.limit ?? 100,
    status: options.status,
  });
}

/**
 * Admin-initiated refund of a confirmed payment. There is no member-facing flow and no policy
 * classifier: Bangladesh has no refund-policy framework, so the operator decides deliberately and
 * the gateway records the reason. The refund is written atomically with the payment's `refunded`
 * state; `revokeAccess` additionally ends the member's access window.
 */
export async function refundMembershipPayment(
  actor: MembershipActor,
  paymentId: string,
  options: { reason: string; revokeAccess: boolean },
  deps: { provider?: PaymentProvider } = {},
): Promise<MembershipPayment> {
  requireAdmin(actor);
  const repository = getMembershipRepository();
  const payment = await repository.getPaymentById(paymentId);

  if (!payment) {
    throw new MembershipError("The payment does not exist.", "MEMBERSHIP_NOT_FOUND", 404);
  }

  if (payment.status !== "confirmed" || !payment.gatewayPaymentId || !payment.providerReference) {
    throw new MembershipError(
      "Only a confirmed payment with a gateway id can be refunded.",
      "MEMBERSHIP_VALIDATION_FAILED",
      400,
    );
  }

  const provider = deps.provider ?? getPaymentProvider(payment.provider);

  if (!provider.refund) {
    throw new MembershipError("The payment provider does not support refunds.", "MEMBERSHIP_PROVIDER_INVALID", 400);
  }

  logPaymentEvent("refund_requested", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "requested",
  });

  const result = await provider.refund({
    gatewayPaymentId: payment.gatewayPaymentId,
    gatewayTrxId: payment.gatewayTrxId ?? "",
    providerReference: payment.providerReference,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    reason: options.reason,
  });

  const refunded = await repository.transactPayment(
    payment.provider,
    payment.providerReference,
    async (locked, tx) => {
      const current = locked ?? payment;
      const at = new Date().toISOString();
      const next: MembershipPayment = {
        ...current,
        status: "refunded",
        refundedAt: at,
        refundReference: result.refundReference,
        updatedAt: at,
      };

      await tx.updatePayment(next);

      if (options.revokeAccess) {
        await tx.setMembershipRevoked(current.userId, at);
      }

      return next;
    },
  );

  logPaymentEvent("refund_settled", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "refunded",
  });

  return refunded;
}
