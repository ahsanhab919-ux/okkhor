import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { MembershipError } from "../domain/membership-errors";
import { computeAccessWindow, resolvePlanByCode } from "../domain/membership-plans";
import { checkoutSchema } from "../domain/membership-schemas";
import type {
  MembershipActor,
  MembershipPayment,
  MembershipState,
} from "../domain/membership-types";
import type { NormalizedEvent, PaymentProvider } from "../domain/payment-provider";
import { getMembershipRepository } from "../infrastructure/membership-repository";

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

  return { paymentId, providerReference, redirectUrl: checkout.url };
}

export type ActivationOutcome = {
  status: "activated" | "already_confirmed" | "updated" | "ignored";
};

/**
 * Applies a normalized provider event to the recorded payment. Idempotent by construction: a
 * payment already `confirmed` short-circuits, so a replayed webhook never moves the access window.
 * An unknown reference is reported as `ignored` (the route answers 200 so the provider stops
 * retrying). A confirmed event whose amount differs from the payment is refused.
 */
export async function activateFromProviderEvent(
  providerName: string,
  event: NormalizedEvent,
): Promise<ActivationOutcome> {
  const repository = getMembershipRepository();
  const payment = await repository.getPaymentByReference(providerName, event.providerReference);

  if (!payment) {
    return { status: "ignored" };
  }

  if (payment.status === "confirmed") {
    return { status: "already_confirmed" };
  }

  if (event.status !== "confirmed") {
    await repository.updatePayment({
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

  const existing = await repository.getMembership(payment.userId);
  const now = new Date();
  // An active membership is extended from its current end; otherwise the window starts now.
  const stillActive =
    existing && !existing.revokedAt && new Date(existing.accessEndsAt).getTime() > now.getTime();
  const window = computeAccessWindow(stillActive ? new Date(existing.accessEndsAt) : now, termDays);
  const confirmedAt = now.toISOString();

  await repository.updatePayment({
    ...payment,
    status: "confirmed",
    confirmedAt,
    accessAppliedAt: confirmedAt,
    updatedAt: confirmedAt,
  });

  await repository.upsertMembership({
    userId: payment.userId,
    accessStartsAt: window.startsAt,
    accessEndsAt: window.endsAt,
    updatedAt: confirmedAt,
  });

  return { status: "activated" };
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
