import { randomUUID } from "node:crypto";

import { canReadContentAudit } from "@/src/modules/audit/domain/audit-authorization";
import { AuditError } from "@/src/modules/audit/domain/audit-errors";
import {
  CONTENT_AUDIT_ACTIONS,
  CONTENT_AUDIT_ENTITY_TYPES,
  type AuditActor,
  type ContentAuditRecord,
  type ListContentAuditInput,
  type RecordContentAuditInput,
} from "@/src/modules/audit/domain/audit-types";
import { getContentAuditRepository } from "@/src/modules/audit/infrastructure/audit-repository";

export const DEFAULT_CONTENT_AUDIT_PAGE_SIZE = 50;
export const MAX_CONTENT_AUDIT_PAGE_SIZE = 200;

function normalizeLimit(limit?: number): number {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_CONTENT_AUDIT_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_CONTENT_AUDIT_PAGE_SIZE);
}

/**
 * Guards the closed vocabulary at the ledger boundary. The callers are typed, but the trail is the
 * accountability record for takedowns and publishing, so an unknown action or entity type must be
 * rejected rather than silently written.
 */
function assertKnownVocabulary(input: RecordContentAuditInput): void {
  if (!CONTENT_AUDIT_ENTITY_TYPES.includes(input.entityType)) {
    throw new AuditError(
      `Unknown audit entity type: ${input.entityType}.`,
      "AUDIT_VALIDATION_FAILED",
      400,
    );
  }

  if (!CONTENT_AUDIT_ACTIONS.includes(input.action)) {
    throw new AuditError(`Unknown audit action: ${input.action}.`, "AUDIT_VALIDATION_FAILED", 400);
  }
}

/**
 * Builds one ledger entry. Callers that must commit the entry with another write pass the record
 * into that write; `appendContentAudit` persists it on its own.
 */
export function createContentAuditRecord(input: RecordContentAuditInput): ContentAuditRecord {
  assertKnownVocabulary(input);

  return {
    id: randomUUID(),
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    actorId: input.actorId,
    reason: input.reason,
    details: input.details ?? {},
    createdAt: new Date().toISOString(),
  };
}

/**
 * Appends one immutable ledger entry for a publishing, unpublishing, or takedown action. The id and
 * timestamp are minted here so every caller writes a consistent record. The ledger is append-only —
 * there is no update or delete path.
 */
export async function appendContentAudit(
  input: RecordContentAuditInput,
): Promise<ContentAuditRecord> {
  const record = createContentAuditRecord(input);

  await getContentAuditRepository().append(record);

  return record;
}

/**
 * Lists the ledger for an administrator, newest-first and capped at the page size. An optional entity
 * filter narrows the read to one episode or content item. Non-administrators are forbidden.
 */
export async function listContentAudit(
  actor: AuditActor,
  input: ListContentAuditInput = {},
): Promise<ContentAuditRecord[]> {
  if (!canReadContentAudit(actor.claims)) {
    throw new AuditError(
      "Only an audit reader may read the content audit trail.",
      "AUDIT_FORBIDDEN",
      403,
    );
  }

  const repository = getContentAuditRepository();
  const limit = normalizeLimit(input.limit);

  if (input.entityType && input.entityId) {
    return repository.listByEntity(input.entityType, input.entityId, limit);
  }

  return repository.listRecent(limit);
}
