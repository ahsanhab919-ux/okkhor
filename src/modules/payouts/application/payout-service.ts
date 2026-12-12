import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import {
  canManagePayouts,
  canRequestPayout,
} from "@/src/modules/payouts/domain/payout-authorization";
import { DEFAULT_PAYOUT_STATUS } from "@/src/modules/payouts/domain/payout-config";
import { PayoutError } from "@/src/modules/payouts/domain/payout-errors";
import {
  decidePayoutSchema,
  requestPayoutSchema,
  type DecidePayoutPayload,
  type RequestPayoutPayload,
} from "@/src/modules/payouts/domain/payout-schemas";
import type {
  ListPayoutRequestsInput,
  PayoutActor,
  PayoutRequest,
} from "@/src/modules/payouts/domain/payout-types";
import { getPayoutRepository } from "@/src/modules/payouts/infrastructure/payout-repository";

export const DEFAULT_PAYOUT_PAGE_SIZE = 20;
export const MAX_PAYOUT_PAGE_SIZE = 50;

function normalizeLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_PAYOUT_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_PAYOUT_PAGE_SIZE);
}

function parsePayoutSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Payouts request failed validation.";
      throw new PayoutError(detail, "PAYOUT_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * A request is a scholar's own withdrawal. The endpoints and pages still gate on the role, but the
 * service re-checks it so no use case can be reached without it.
 */
function requirePayoutRequester(actor: PayoutActor): void {
  if (!canRequestPayout(actor.roles)) {
    throw new PayoutError(
      "Only scholars and administrators can request a payout.",
      "PAYOUT_FORBIDDEN",
      403,
    );
  }
}

/**
 * Adjudicating the queue is administrator-only, re-checked here so no decision path can skip the
 * rule.
 */
function requirePayoutManager(actor: PayoutActor): void {
  if (!canManagePayouts(actor.roles)) {
    throw new PayoutError("Only administrators can manage payout requests.", "PAYOUT_FORBIDDEN", 403);
  }
}

/** Validates a withdrawal-request payload, converting a schema failure into a 400 `PAYOUT_VALIDATION_FAILED`. */
export function parseRequestPayoutInput(input: unknown): RequestPayoutPayload {
  return parsePayoutSchema(requestPayoutSchema, input);
}

/** Validates a decision payload, converting a schema failure into a 400 `PAYOUT_VALIDATION_FAILED`. */
export function parseDecidePayoutInput(input: unknown): DecidePayoutPayload {
  return parsePayoutSchema(decidePayoutSchema, input);
}

/**
 * Opens a new payout request for the caller. It is stamped with the scholar's id, a fresh id, the
 * requested status, and the request/update time, then persisted.
 */
export async function requestPayout(actor: PayoutActor, input: unknown): Promise<PayoutRequest> {
  requirePayoutRequester(actor);

  const parsed = parseRequestPayoutInput(input);
  const timestamp = new Date().toISOString();
  const request: PayoutRequest = {
    id: randomUUID(),
    scholarId: actor.id,
    amount: parsed.amount,
    method: parsed.method,
    accountReference: parsed.accountReference,
    status: DEFAULT_PAYOUT_STATUS,
    requestedAt: timestamp,
    updatedAt: timestamp,
  };

  return getPayoutRepository().createRequest(request);
}

/**
 * Lists the payout requests the caller may see, newest-first and capped at the page size: an
 * administrator sees the whole queue; a scholar sees only their own. Anyone else is forbidden.
 */
export async function listPayoutRequests(
  actor: PayoutActor,
  input: ListPayoutRequestsInput = {},
): Promise<PayoutRequest[]> {
  const repository = getPayoutRepository();
  const limit = normalizeLimit(input.limit);

  if (canManagePayouts(actor.roles)) {
    return repository.listRequests(limit);
  }

  if (canRequestPayout(actor.roles)) {
    return repository.listRequestsByScholar(actor.id, limit);
  }

  throw new PayoutError("You are not allowed to view payout requests.", "PAYOUT_FORBIDDEN", 403);
}

/**
 * Applies an administrator's decision to a request (approved, paid, or rejected). Administrator-only;
 * an unknown request id is a 404 rather than a silent no-op.
 */
export async function decidePayout(actor: PayoutActor, input: unknown): Promise<PayoutRequest> {
  requirePayoutManager(actor);

  const parsed = parseDecidePayoutInput(input);
  const updated = await getPayoutRepository().updateRequestStatus(
    parsed.id,
    parsed.status,
    actor.id,
    new Date().toISOString(),
    parsed.note,
  );

  if (!updated) {
    throw new PayoutError("That payout request does not exist.", "PAYOUT_NOT_FOUND", 404);
  }

  return updated;
}
