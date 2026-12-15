import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { MembershipError } from "../domain/membership-errors";
import { computeAccessWindow, resolvePlanByCode } from "../domain/membership-plans";
import { checkoutSchema } from "../domain/membership-schemas";
import type {
  MembershipActor,
  MembershipPayment,
  MembershipPaymentCursor,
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
  /**
   * The return leg after a confirmed payment. Resolved with the freshly minted payment id and
   * provider reference: neither exists until `startCheckout` records the pending payment, so a
   * caller that wants the confirmation page to address *this* checkout — instead of guessing from
   * the member's latest payment — must build the URL here.
   */
  successUrl: (input: { paymentId: string; providerReference: string }) => string;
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
    successUrl: context.urls.successUrl({ paymentId, providerReference }),
    failUrl: context.urls.failUrl,
    cancelUrl: context.urls.cancelUrl,
    ipnUrl: context.urls.ipnUrl,
    customer: context.customer,
  });

  // Persist the gateway's own id so a later refund can address the payment at the provider.
  await getMembershipRepository().setGatewayPaymentId(paymentId, checkout.gatewayPaymentId);

  return { paymentId, providerReference, redirectUrl: checkout.url };
}

export type ActivationOutcome = {
  status: "activated" | "already_confirmed" | "updated" | "ignored";
};

/**
 * Applies a normalized provider event to the recorded payment. Idempotent by construction: a
 * payment already `confirmed` short-circuits, so a replayed webhook never moves the access window.
 * An unknown reference with no event id is reported as `ignored` (the route answers 200 so that
 * provider stops retrying). A delivery that carries an event id but no payment row throws, so
 * Stripe retries, and the id is not recorded. A confirmed event whose amount differs from the
 * payment is refused.
 *
 * The confirmation, the entitlement write, and the outbox event run as one transaction with a
 * conditional one-row update as the guard, so two concurrent deliveries of one event cannot both
 * activate (the loser returns `already_confirmed` and writes nothing) and a crash can never leave a
 * confirmed payment without access.
 *
 * A gateway event id is recorded only after that handling succeeds. A mismatch, a missing payment
 * row, or a database error leaves the id unclaimed, so the provider's retry is applied instead of
 * being answered `ignored`.
 */
export async function activateFromProviderEvent(
  providerName: string,
  event: NormalizedEvent,
): Promise<ActivationOutcome> {
  const repository = getMembershipRepository();

  // Replay guard keyed on the gateway's own event id. Only an event that was handled successfully
  // is recorded, so a retry after a failure is not short-circuited. bKash and SSLCommerz deliver
  // no event id, so their behavior is unchanged.
  if (event.eventId && (await repository.isProviderEventProcessed(providerName, event.eventId))) {
    return { status: "ignored" };
  }

  const payment = await repository.getPaymentByReference(providerName, event.providerReference);

  async function handled(status: ActivationOutcome["status"]): Promise<ActivationOutcome> {
    if (event.eventId) {
      try {
        await repository.claimProviderEvent(providerName, event.eventId, new Date().toISOString());
      } catch (error) {
        // The payment and entitlement are already committed. Failing here would hide the fresh
        // activation from the webhook, and the retry would only see `already_confirmed`, so the
        // checkout success record and the activation notice would never be written.
        if (status !== "activated") {
          throw error;
        }
        logPaymentEvent("activation", {
          provider: providerName,
          providerReference: event.providerReference,
          outcome: "event_claim_failed",
          level: "error",
        });
      }
    }
    return { status };
  }

  // The payment row is not here yet. Do not record the event. A provider that sent an event id
  // (Stripe) must get a non-2xx so it retries; answering 200 would end the delivery. Providers
  // with no event id still answer `ignored` so they stop retrying an unknown reference.
  if (!payment) {
    if (event.eventId) {
      throw new MembershipError(
        "The payment is not recorded yet.",
        "MEMBERSHIP_NOT_FOUND",
        503,
      );
    }
    return { status: "ignored" };
  }

  if (payment.status === "confirmed") {
    return handled("already_confirmed");
  }

  // A refunded payment is terminal: a late or replayed webhook must not re-grant access.
  if (payment.status === "refunded") {
    return handled("ignored");
  }

  // A not-yet-paid session (e.g. Stripe's `checkout.session.completed` with `payment_status`
  // other than `paid`) must not change the payment; it stays `pending` until it is actually paid.
  if (event.status === "pending") {
    return handled("ignored");
  }

  if (event.status !== "confirmed") {
    const unpaid = event.status === "cancelled" ? "cancelled" : "failed";
    const changed = await repository.markPaymentUnpaidIfPending(
      payment.id,
      unpaid,
      new Date().toISOString(),
    );

    if (!changed) {
      const current = await repository.getPaymentById(payment.id);
      if (current?.status === "confirmed") {
        return handled("already_confirmed");
      }
      if (current?.status === "refunded") {
        return handled("ignored");
      }
    }

    return handled("updated");
  }

  if (event.amountMinor !== payment.amountMinor) {
    throw new MembershipError(
      "The confirmed amount does not match the recorded payment amount.",
      "MEMBERSHIP_AMOUNT_MISMATCH",
      409,
    );
  }

  if (event.currency && event.currency !== payment.currency) {
    throw new MembershipError(
      "The confirmed currency does not match the recorded payment currency.",
      "MEMBERSHIP_CURRENCY_MISMATCH",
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

  const now = new Date();
  const confirmedAt = now.toISOString();

  // Confirmation, entitlement, and the outbox event commit as one unit of work, and the window is
  // computed from the member's window *inside* that transaction (under a per-member lock). A crash
  // can no longer strand a confirmed payment without access, two concurrent renewals each extend
  // from the other's committed result instead of one overwriting the other's term (`P1`), and the
  // conditional update keeps a concurrent duplicate delivery from double-activating.
  const activated = await repository.activatePayment(
    {
      ...payment,
      status: "confirmed",
      confirmedAt,
      accessAppliedAt: confirmedAt,
      gatewayTrxId: event.gatewayTrxId ?? payment.gatewayTrxId,
      updatedAt: confirmedAt,
    },
    (existing, appliedAt) => {
      // An active membership is extended from its current end; otherwise the window starts now.
      const stillActive =
        existing &&
        !existing.revokedAt &&
        new Date(existing.accessEndsAt).getTime() > new Date(appliedAt).getTime();
      const window = computeAccessWindow(
        stillActive ? new Date(existing.accessEndsAt) : new Date(appliedAt),
        termDays,
      );

      return {
        record: {
          userId: payment.userId,
          accessStartsAt: window.startsAt,
          accessEndsAt: window.endsAt,
          tier: plan?.tier,
          planCode: payment.planCode,
          updatedAt: appliedAt,
        },
        event: {
          type: "membership.activated",
          payload: {
            userId: payment.userId,
            planLabel: payment.planCode ?? "archive",
            accessEndsAt: window.endsAt,
            planCode: payment.planCode,
          },
          dedupeKey: `membership_activated:${payment.userId}:${window.endsAt}`,
        },
      };
    },
  );

  if (!activated) {
    return handled("already_confirmed");
  }

  return handled("activated");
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
      tier: record.tier,
      planCode: record.planCode,
    };
  }

  return {
    status: new Date(record.accessEndsAt).getTime() > Date.now() ? "active" : "expired",
    accessStartsAt: record.accessStartsAt,
    accessEndsAt: record.accessEndsAt,
    tier: record.tier,
    planCode: record.planCode,
    renewalAt: record.accessEndsAt,
    cancelAtPeriodEnd: record.cancelAtPeriodEnd,
  };
}

/**
 * Records (or clears) the member's request to stop at the end of the current window — the
 * member-facing half of Netflix's "Cancel Membership". Access is left untouched: the member keeps
 * the window they paid for and the membership simply does not renew. A money-back cancellation is a
 * different, admin-only use case (`refundMembershipPayment`).
 *
 * Member-scoped: the actor is the member themself, so no admin scope is required and the caller can
 * never address another member's membership. Idempotent: setting the flag to the value it already
 * holds is a no-op that returns the current state.
 */
export async function setMembershipCancellation(
  actor: MembershipActor,
  cancelAtPeriodEnd: boolean,
): Promise<MembershipState> {
  const repository = getMembershipRepository();
  const record = await repository.getMembership(actor.id);

  if (!record) {
    throw new MembershipError("There is no membership on this account.", "MEMBERSHIP_NOT_FOUND", 404);
  }

  if (record.revokedAt || new Date(record.accessEndsAt).getTime() <= Date.now()) {
    throw new MembershipError("This membership is no longer active.", "MEMBERSHIP_NOT_ACTIVE", 409);
  }

  await repository.setMembershipCancelAtPeriodEnd(
    actor.id,
    cancelAtPeriodEnd,
    new Date().toISOString(),
  );

  return getMembershipState(actor.id);
}

/**
 * The member's most recent confirmed payment — the receipt behind the post-checkout confirmation.
 * Scoped to the member's own `user_id`, so the confirmation can never show another member's
 * transaction.
 */
export async function getLatestConfirmedPayment(
  userId: string,
): Promise<MembershipPayment | undefined> {
  return getMembershipRepository().getLatestPaymentForUser(userId, "confirmed");
}

/**
 * One of the member's own payments, addressed by id — the receipt behind the post-checkout
 * confirmation when the returning checkout carried its payment id. Scoped to `userId`, so a crafted
 * `?payment=` cannot surface another member's transaction; returns `undefined` for an unknown id or
 * one that belongs to someone else.
 */
export async function getMemberPaymentById(
  userId: string,
  paymentId: string,
): Promise<MembershipPayment | undefined> {
  const payment = await getMembershipRepository().getPaymentById(paymentId);

  return payment && payment.userId === userId ? payment : undefined;
}

/** The page size for the Membership screen's payment history (first page and each "Load more"). */
export const MEMBERSHIP_HISTORY_PAGE_SIZE = 25;

/** The keyset cursor of a payment, so the next "Load more" page resumes strictly after it. */
export function paymentCursorOf(payment: MembershipPayment): MembershipPaymentCursor {
  return { createdAt: payment.createdAt, id: payment.id };
}

/**
 * The member's own payment history, most recent first — the billing-history list on the Membership
 * screen. Scoped to the member's `user_id` in the repository, so it can never surface another
 * member's transactions, and read-only: no entitlement logic runs here. `before` pages strictly
 * older than a cursor, so "Load more" never skips or repeats a row.
 */
export async function listMemberPayments(
  userId: string,
  options: { limit?: number; before?: MembershipPaymentCursor } = {},
): Promise<MembershipPayment[]> {
  return getMembershipRepository().listPaymentsForUser(userId, {
    limit: options.limit ?? MEMBERSHIP_HISTORY_PAGE_SIZE,
    before: options.before,
  });
}

/** Guards the membership-operator surfaces (`membership-admin`, spec §6.1). */
function requireAdmin(actor: MembershipActor): void {
  if (!hasScope(actor.claims, "membership-admin")) {
    throw new MembershipError("Membership administration is required.", "MEMBERSHIP_FORBIDDEN", 403);
  }
}

/**
 * The admin-only membership-payment ledger, most recent first. Read-only: the operator surface
 * lists every payment regardless of status so a refund can be issued deliberately.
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
 * the gateway records the reason. `revokeAccess` additionally ends the member's access window.
 */
export async function refundMembershipPayment(
  actor: MembershipActor,
  paymentId: string,
  options: { reason: string; revokeAccess: boolean; idempotencyKey?: string },
  deps: { provider?: PaymentProvider } = {},
): Promise<MembershipPayment> {
  requireAdmin(actor);
  const repository = getMembershipRepository();
  const at = new Date().toISOString();
  const key = options.idempotencyKey?.trim() || `refund:${paymentId}`;

  const current = await repository.getPaymentById(paymentId);

  if (!current) {
    throw new MembershipError("The payment does not exist.", "MEMBERSHIP_NOT_FOUND", 404);
  }

  if (current.status === "refunded" && current.refundIdempotencyKey === key) {
    return current;
  }

  if (current.status === "refunded") {
    throw new MembershipError(
      "This payment has already been refunded.",
      "MEMBERSHIP_ALREADY_REFUNDED",
      409,
    );
  }

  // Refuse before claiming, so a payment the gateway cannot refund does not stick a key.
  if (!current.gatewayPaymentId || !current.providerReference || current.status !== "confirmed") {
    throw new MembershipError(
      "Only a confirmed payment with a gateway id can be refunded.",
      "MEMBERSHIP_VALIDATION_FAILED",
      400,
    );
  }

  const provider = deps.provider ?? getPaymentProvider(current.provider);

  if (!provider.refund) {
    throw new MembershipError(
      "The payment provider does not support refunds.",
      "MEMBERSHIP_PROVIDER_INVALID",
      400,
    );
  }

  if (current.refundIdempotencyKey) {
    throw new MembershipError(
      "A refund for this payment is already in progress.",
      "MEMBERSHIP_REFUND_IN_PROGRESS",
      409,
    );
  }

  // Claim the refund atomically before touching the gateway: only the caller that stamps the key
  // proceeds to refund, so two concurrent requests cannot both call the gateway and double-refund.
  // A replay of the *same* key returns the already-refunded payment; a concurrent request with a
  // different key is refused.
  const claimed = await repository.claimRefund(paymentId, key, at);

  if (!claimed) {
    const existing = await repository.getPaymentById(paymentId);

    if (!existing) {
      throw new MembershipError("The payment does not exist.", "MEMBERSHIP_NOT_FOUND", 404);
    }

    if (existing.status === "refunded" && existing.refundIdempotencyKey === key) {
      return existing;
    }

    if (existing.status === "refunded") {
      throw new MembershipError(
        "This payment has already been refunded.",
        "MEMBERSHIP_ALREADY_REFUNDED",
        409,
      );
    }

    if (existing.refundIdempotencyKey) {
      throw new MembershipError(
        "A refund for this payment is already in progress.",
        "MEMBERSHIP_REFUND_IN_PROGRESS",
        409,
      );
    }

    throw new MembershipError(
      "Only a confirmed payment with a gateway id can be refunded.",
      "MEMBERSHIP_VALIDATION_FAILED",
      400,
    );
  }

  const payment = claimed;

  logPaymentEvent("refund_requested", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "requested",
  });

  let result;
  try {
    result = await provider.refund({
      gatewayPaymentId: payment.gatewayPaymentId ?? "",
      gatewayTrxId: payment.gatewayTrxId ?? "",
      providerReference: payment.providerReference ?? "",
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      reason: options.reason,
    });
  } catch (error) {
    // Release only an explicit decline. A timeout or a dropped response may mean bKash already
    // refunded and this process never saw the body. bKash has no idempotency key on
    // `/payment/refund`, so clearing the claim and retrying could refund the payment twice.
    // The claim stays, and a later attempt returns MEMBERSHIP_REFUND_IN_PROGRESS.
    if (error instanceof MembershipError && error.code === "MEMBERSHIP_REFUND_DECLINED") {
      await repository.releaseRefundClaim(paymentId, key).catch(() => undefined);
    }
    throw error;
  }

  // Settle only against our own claim (`refund_idempotency_key = key`). If the guarded update
  // matched no row, a concurrent request settled it first: re-read and return that state.
  const settled = await repository.settleRefund(paymentId, key, {
    refundedAt: at,
    refundReference: result.refundReference,
  });

  if (!settled) {
    const current = await repository.getPaymentById(paymentId);
    if (current) {
      return current;
    }
  }

  const refunded: MembershipPayment = {
    ...payment,
    status: "refunded",
    refundedAt: at,
    refundReference: result.refundReference,
    updatedAt: at,
  };

  if (options.revokeAccess) {
    await repository.setMembershipRevoked(payment.userId, at);
  }

  logPaymentEvent("refund_settled", {
    provider: payment.provider,
    providerReference: payment.providerReference,
    gatewayPaymentId: payment.gatewayPaymentId,
    outcome: "refunded",
  });

  return refunded;
}
