import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";

/** The two content kinds the ledger tracks. */
export type ContentAuditEntityType = "episode" | "content_item";

export const CONTENT_AUDIT_ENTITY_TYPES: readonly ContentAuditEntityType[] = [
  "episode",
  "content_item",
];

/**
 * The audited lifecycle actions. `published`/`unpublished` are the ordinary transitions; `removed`
 * is an administrator takedown. Each value is namespaced by entity so one ledger serves both kinds,
 * and the closed set doubles as a guard so an unknown action can never enter the trail.
 */
export type ContentAuditAction =
  | "episode.published"
  | "episode.unpublished"
  | "episode.removed"
  | "content_item.published"
  | "content_item.unpublished"
  | "content_item.removed";

export const CONTENT_AUDIT_ACTIONS: readonly ContentAuditAction[] = [
  "episode.published",
  "episode.unpublished",
  "episode.removed",
  "content_item.published",
  "content_item.unpublished",
  "content_item.removed",
];

/**
 * One immutable ledger entry: who (`actorId`) did what (`action`) to which content
 * (`entityType`/`entityId`), when (`createdAt`), and why (`reason`). `details` carries the small
 * machine-readable context of the decision — the previous status, the takedown reason, and so on.
 */
export type ContentAuditRecord = {
  id: string;
  entityType: ContentAuditEntityType;
  entityId: string;
  action: ContentAuditAction;
  /** The staff member who acted; absent only when the actor has since been deleted. */
  actorId?: string;
  reason?: string;
  details: Record<string, unknown>;
  createdAt: string;
};

/**
 * The acting user, passed into audit read use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained until Task 17 retires it.
 */
export type AuditActor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

/** The facts a caller supplies to append a ledger entry; the id and timestamp are minted here. */
export type RecordContentAuditInput = {
  entityType: ContentAuditEntityType;
  entityId: string;
  action: ContentAuditAction;
  actorId: string;
  reason?: string;
  details?: Record<string, unknown>;
};

/** The ledger read: an optional entity filter and an optional page size, both clamped by the service. */
export type ListContentAuditInput = {
  entityType?: ContentAuditEntityType;
  entityId?: string;
  limit?: number;
};

export type ContentAuditRepository = {
  /** Appends one entry. Append-only — there is no update or delete. */
  append(record: ContentAuditRecord): Promise<void>;
  /** Up to `limit` entries for one entity, newest first. */
  listByEntity(
    entityType: ContentAuditEntityType,
    entityId: string,
    limit: number,
  ): Promise<ContentAuditRecord[]>;
  /** Up to `limit` entries across the whole ledger, newest first. */
  listRecent(limit: number): Promise<ContentAuditRecord[]>;
};

export type ContentAuditStore = {
  events: ContentAuditRecord[];
};
