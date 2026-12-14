import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { canManagePayments } from "@/src/modules/payments/domain/payment-authorization";
import { DEFAULT_REVENUE_STATUS } from "@/src/modules/payments/domain/payment-config";
import { PaymentError } from "@/src/modules/payments/domain/payment-errors";
import {
  recordRevenueEntrySchema,
  settleRevenueEntrySchema,
  type RecordRevenueEntryPayload,
  type SettleRevenueEntryPayload,
} from "@/src/modules/payments/domain/payment-schemas";
import type {
  PaymentActor,
  RecordRevenueInput,
  RevenueEntry,
  RevenueStatusTotal,
  SettleRevenueInput,
} from "@/src/modules/payments/domain/payment-types";
import { getRevenueRepository } from "@/src/modules/payments/infrastructure/payment-repository";

function parsePaymentSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Payments request failed validation.";
      throw new PaymentError(detail, "PAYMENT_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Ledger administration is the `finance` power. The endpoints and pages still gate on it, but the
 * service re-checks it so no use case can be reached without it (spec §6.1, `payments-slice.md` §7).
 */
function requirePaymentManager(actor: PaymentActor): void {
  if (!canManagePayments(actor.claims)) {
    throw new PaymentError("Only a finance operator can manage the revenue ledger.", "PAYMENT_FORBIDDEN", 403);
  }
}

/** Validates a record payload, converting a schema failure into a 400 `PAYMENT_VALIDATION_FAILED`. */
export function parseRecordRevenueEntryInput(input: unknown): RecordRevenueEntryPayload {
  return parsePaymentSchema(recordRevenueEntrySchema, input);
}

/** Validates a settlement payload, converting a schema failure into a 400 `PAYMENT_VALIDATION_FAILED`. */
export function parseSettleRevenueEntryInput(input: unknown): SettleRevenueEntryPayload {
  return parsePaymentSchema(settleRevenueEntrySchema, input);
}

/** Lists the revenue ledger. Administrator-only. */
export async function listRevenueEntries(actor: PaymentActor): Promise<RevenueEntry[]> {
  requirePaymentManager(actor);

  return getRevenueRepository().listEntries();
}

/**
 * A scholar's channel income: the ledger entries attributed to them. Allowed for the scholar
 * themselves or any administrator, so a scholar's Wallet and creator-scoped Analytics can show
 * their own earnings without opening the wider ledger.
 */
export async function listScholarEarnings(actor: PaymentActor, scholarId: string): Promise<RevenueEntry[]> {
  if (actor.id !== scholarId && !canManagePayments(actor.claims)) {
    throw new PaymentError("You can only view your own earnings.", "PAYMENT_FORBIDDEN", 403);
  }

  return getRevenueRepository().listEntriesByScholar(scholarId);
}

/**
 * The ledger's per-status totals — a `SUM(amount), COUNT(*) … GROUP BY status`. The console sums
 * its revenue figures from this rather than adding up the (bounded) ledger in memory (audit D7).
 * Administrator-only.
 */
export async function sumRevenueByStatus(actor: PaymentActor): Promise<RevenueStatusTotal[]> {
  requirePaymentManager(actor);

  return getRevenueRepository().sumEntriesByStatus();
}

/**
 * A scholar's per-status earnings totals, scoped to the entries attributed to `scholarId`. Allowed
 * for the scholar themselves or any administrator, mirroring `listScholarEarnings` (audit D7).
 */
export async function sumScholarEarningsByStatus(
  actor: PaymentActor,
  scholarId: string,
): Promise<RevenueStatusTotal[]> {
  if (actor.id !== scholarId && !canManagePayments(actor.claims)) {
    throw new PaymentError("You can only view your own earnings.", "PAYMENT_FORBIDDEN", 403);
  }

  return getRevenueRepository().sumEntriesByStatus(scholarId);
}

/**
 * Records a new revenue entry. It is stamped with its recorder, a fresh id, the pending status, and
 * the record/update time, then persisted (`payments-slice.md` §6).
 */
export async function recordRevenueEntry(actor: PaymentActor, input: RecordRevenueInput): Promise<RevenueEntry> {
  requirePaymentManager(actor);

  const parsed = parseRecordRevenueEntryInput(input);
  const timestamp = new Date().toISOString();
  const entry: RevenueEntry = {
    id: randomUUID(),
    label: parsed.label,
    source: parsed.source,
    amount: parsed.amount,
    status: DEFAULT_REVENUE_STATUS,
    recordedBy: actor.id,
    recordedAt: timestamp,
    updatedAt: timestamp,
    attributedScholarId: parsed.attributedScholarId,
  };

  return getRevenueRepository().createEntry(entry);
}

/**
 * Advances an entry's status (pending ↔ settled). Administrator-only; an unknown entry id is a 404
 * rather than a silent no-op (`payments-slice.md` §6).
 */
export async function setRevenueEntryStatus(actor: PaymentActor, input: SettleRevenueInput): Promise<RevenueEntry> {
  requirePaymentManager(actor);

  const parsed = parseSettleRevenueEntryInput(input);
  const updated = await getRevenueRepository().updateEntryStatus(
    parsed.id,
    parsed.status,
    new Date().toISOString(),
  );

  if (!updated) {
    throw new PaymentError("That revenue entry does not exist.", "PAYMENT_NOT_FOUND", 404);
  }

  return updated;
}
