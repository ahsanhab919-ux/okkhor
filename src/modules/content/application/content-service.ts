import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { createContentAuditRecord } from "@/src/modules/audit/application/audit-service";
import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import { isWithinScope, resolveContentScope } from "@/src/modules/content/domain/content-access";
import { canAuthor, canModerateContent, canReviewContent } from "@/src/modules/content/domain/content-authorization";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import {
  correctNotesSchema,
  createItemSchema,
  recommendationQuerySchema,
  removeItemSchema,
  reviewItemSchema,
  updateItemSchema,
} from "@/src/modules/content/domain/content-schemas";
import type { RecommendationQueryPayload } from "@/src/modules/content/domain/content-schemas";
import { canAuthorEdit, canReviewStatus, resolveRemovalKind } from "@/src/modules/content/domain/content-state";
import {
  RESEARCH_ITEM_STATUSES,
  type ContentAuthor,
  type ContentCursor,
  type ContentStatusCount,
  type CorrectNotesInput,
  type CreateItemInput,
  type PublishedItemsSort,
  type RemoveItemInput,
  type ResearchItem,
  type ResearchItemStatus,
  type ReviewItemInput,
  type TagCount,
  type UpdateItemInput,
} from "@/src/modules/content/domain/content-types";
import { getContentRepository } from "@/src/modules/content/infrastructure/content-repository";

export const DEFAULT_CONTENT_PAGE_SIZE = 20;
export const MAX_CONTENT_PAGE_SIZE = 50;
export const DEFAULT_RECOMMENDATION_LIMIT = 6;
const MAX_RECOMMENDATION_TAGS = 5;

function parseContentSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Content request failed validation.";
      throw new ContentError(detail, "CONTENT_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

function assertCanAuthor(actor: ContentAuthor) {
  if (!canAuthor(actor.claims)) {
    throw new ContentError("You do not have permission to author research items.", "CONTENT_FORBIDDEN", 403);
  }
}

function assertCanReview(actor: ContentAuthor) {
  if (!canReviewContent(actor.claims)) {
    throw new ContentError("You do not have permission to review research items.", "CONTENT_FORBIDDEN", 403);
  }
}

function assertCanModerate(actor: ContentAuthor) {
  if (!canModerateContent(actor.claims)) {
    throw new ContentError("You do not have permission to take content down.", "CONTENT_FORBIDDEN", 403);
  }
}

/**
 * Builds one immutable ledger entry for a publish, unpublish, or takedown of a research item. The
 * ledger is the accountability record that survives the removal of manual review, so every state
 * transition that changes public availability is journalled here. The record is minted here but
 * written by `updateItemIfUnchanged` inside the status change's transaction, so the two commit
 * together and a failed ledger insert rolls the transition back.
 */
function buildContentItemAudit(
  action: "content_item.published" | "content_item.unpublished" | "content_item.removed",
  actor: ContentAuthor,
  item: ResearchItem,
  reason?: string,
): ContentAuditRecord {
  return createContentAuditRecord({
    entityType: "content_item",
    entityId: item.id,
    action,
    actorId: actor.id,
    reason,
    details: {
      title: item.title,
      status: item.status,
      authorId: item.authorId,
    },
  });
}

/**
 * The publish invariant: a published item must carry a non-empty Bangla summary. The composition
 * root fills a blank summary from the AI summarization module when the author submits, so in the
 * normal flow it is always satisfied; this only guards direct or corrupt callers.
 */
function assertPublishableSummary(status: string, summaryBn: string) {
  if (status === "published" && !summaryBn) {
    throw new ContentError(
      "A published item must have a Bangla summary.",
      "CONTENT_VALIDATION_FAILED",
      400,
    );
  }
}

function conflict(message: string) {
  return new ContentError(message, "CONTENT_CONFLICT", 409);
}

/**
 * The publish invariant for the source citation (`§4.9`): a published item must resolve to at
 * least one canonical link — a DOI or a source URL — so every episode that links it can offer the
 * reader a way to the paper. Placed on the content item, not the episode, because the item is the
 * source of truth the episode references; a gate on the episode would need a cross-module read.
 */
function assertPublishableCitation(status: string, paperDoi: string | undefined, sourceUrl: string | undefined) {
  if (status === "published" && !paperDoi && !sourceUrl) {
    throw new ContentError(
      "A published item must carry a DOI or a source URL.",
      "CONTENT_VALIDATION_FAILED",
      400,
    );
  }
}

function normalizeLimit(limit?: number) {
  if (!limit || !Number.isFinite(limit) || limit <= 0) {
    return DEFAULT_CONTENT_PAGE_SIZE;
  }

  return Math.min(Math.floor(limit), MAX_CONTENT_PAGE_SIZE);
}

export function encodeContentCursor(cursor: ContentCursor) {
  return Buffer.from(`${cursor.publishedAt}|${cursor.id}`, "utf8").toString("base64url");
}

export function decodeContentCursor(value: string): ContentCursor {
  const decoded = Buffer.from(value, "base64url").toString("utf8");
  const separatorIndex = decoded.lastIndexOf("|");

  if (separatorIndex <= 0 || separatorIndex === decoded.length - 1) {
    throw new ContentError("Pagination cursor is invalid.", "CONTENT_INVALID_CURSOR", 400);
  }

  return {
    publishedAt: decoded.slice(0, separatorIndex),
    id: decoded.slice(separatorIndex + 1),
  };
}

export type ListPublishedItemsInput = {
  limit?: number;
  cursor?: string;
  /** Case-insensitive match against the item's title, abstract, or Bangla summary. */
  query?: string;
  /** Exact match against the discipline of the item's published episode. */
  discipline?: string;
  /** The list ordering; defaults to `newest`. */
  sort?: PublishedItemsSort;
};

/**
 * The HTTP-facing page shape: the cursor is an opaque string here, not the domain
 * `ContentCursor`. Encoding and decoding happen only at this boundary.
 */
export type PublishedItemPage = {
  items: ResearchItem[];
  nextCursor?: string;
};

export async function listPublishedItems(input: ListPublishedItemsInput = {}): Promise<PublishedItemPage> {
  const result = await getContentRepository().listPublishedItems({
    limit: normalizeLimit(input.limit),
    cursor: input.cursor ? decodeContentCursor(input.cursor) : undefined,
    query: input.query,
    discipline: input.discipline,
    sort: input.sort,
  });

  return {
    items: result.items,
    nextCursor: result.nextCursor ? encodeContentCursor(result.nextCursor) : undefined,
  };
}

/**
 * The number of published items — the public landing's live "Archival Episodes" count. Reads the
 * repository's `COUNT(*)` directly rather than paging the whole catalogue.
 */
export async function countPublishedItems(): Promise<number> {
  return getContentRepository().countPublishedItems();
}

/**
 * How many published items carry a Bangla summary — the AI-coverage console's numerator. A SQL
 * `COUNT(*)`, so the console never materialises the catalogue to filter it in memory (audit D7).
 * Administrators only.
 */
export async function countPublishedItemsWithSummary(actor: ContentAuthor): Promise<number> {
  assertCanReview(actor);

  return getContentRepository().countPublishedItemsWithSummary();
}

export async function getPublishedItem(id: string): Promise<ResearchItem> {
  const item = await getContentRepository().getPublishedItemById(id);

  if (!item) {
    throw new ContentError("Content item was not found.", "CONTENT_ITEM_NOT_FOUND", 404);
  }

  return item;
}

/**
 * The published items for the given ids, in the order requested; ids that no longer resolve to a
 * published item are omitted. Called by the composition root (the library slice) to hydrate a
 * member's saved list and to validate a save target.
 */
export async function getPublishedItemsByIds(ids: string[]): Promise<ResearchItem[]> {
  if (ids.length === 0) {
    return [];
  }

  return getContentRepository().getPublishedItemsByIds(ids);
}

export type ListItemsByAuthorInput = {
  limit?: number;
};

/**
 * The author's published items, newest-published first, capped — the profile public read. Called
 * by the composition root, which owns the identity join; the module never resolves a name.
 */
export async function listPublishedItemsByAuthor(
  authorId: string,
  input: ListItemsByAuthorInput = {},
): Promise<ResearchItem[]> {
  return getContentRepository().listPublishedItemsByAuthor(authorId, { limit: normalizeLimit(input.limit) });
}

/**
 * Every distinct published tag with its published-item count, ordered by count then tag — the
 * public browse index read. Called by the composition root.
 */
export async function listDistinctPublishedTags(): Promise<TagCount[]> {
  return getContentRepository().listDistinctPublishedTags();
}

export type ListPublishedItemsByTagInput = {
  limit?: number;
};

/**
 * The published items carrying `tag` exactly, newest-published first, capped — the public
 * research-by-tag read. Called by the composition root.
 */
export async function listPublishedItemsByTag(
  tag: string,
  input: ListPublishedItemsByTagInput = {},
): Promise<ResearchItem[]> {
  return getContentRepository().listPublishedItemsByTag(tag, { limit: normalizeLimit(input.limit) });
}

export type RecommendationRailInput = {
  limit?: number;
};

/**
 * The "more in this discipline" rail for a published item (§4.11). Other published items are
 * ranked by how many of the source item's tags they share, then by recency, then by id; the
 * source item itself never appears. When its tags yield nothing the rail falls back to the same
 * author's other published work. Built entirely on the existing published-read seam — no new
 * table, no Qdrant (ADR-006 stays deferred to phase two).
 */
export async function getRecommendationsForItem(
  itemId: string,
  input: RecommendationRailInput = {},
): Promise<ResearchItem[]> {
  const limit = normalizeLimit(input.limit ?? DEFAULT_RECOMMENDATION_LIMIT);
  const repository = getContentRepository();
  const source = await repository.getPublishedItemById(itemId);

  if (!source) {
    return [];
  }

  const ranked = new Map<string, { item: ResearchItem; score: number }>();

  for (const tag of source.tags.slice(0, MAX_RECOMMENDATION_TAGS)) {
    const items = await repository.listPublishedItemsByTag(tag, { limit });

    for (const item of items) {
      if (item.id === source.id) {
        continue;
      }

      const existing = ranked.get(item.id);

      if (existing) {
        existing.score += 1;
      } else {
        ranked.set(item.id, { item, score: 1 });
      }
    }
  }

  if (ranked.size === 0 && source.authorId) {
    const authored = await repository.listPublishedItemsByAuthor(source.authorId, { limit });

    for (const item of authored) {
      if (item.id !== source.id) {
        ranked.set(item.id, { item, score: 0 });
      }
    }
  }

  return Array.from(ranked.values())
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }

      const leftAt = left.item.publishedAt ?? "";
      const rightAt = right.item.publishedAt ?? "";

      if (leftAt !== rightAt) {
        return rightAt.localeCompare(leftAt);
      }

      return right.item.id.localeCompare(left.item.id);
    })
    .slice(0, limit)
    .map((entry) => entry.item);
}

/** Validates a similar-items query, converting a schema failure into a 400. */
export function parseRecommendationQuery(input: unknown): RecommendationQueryPayload {
  return parseContentSchema(recommendationQuerySchema, input);
}

/**
 * The single predicate for single-item authoring access: missing **or** out-of-scope resolves to
 * the same not-found error, so a non-owner cannot probe for an item's existence (spec §6.1).
 */
async function loadScopedItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  const item = await getContentRepository().getItemById(id);

  if (!item || !isWithinScope(resolveContentScope(actor), item)) {
    throw new ContentError("Research item not found.", "CONTENT_ITEM_NOT_FOUND", 404);
  }

  return item;
}

/** The authoring list: items visible to the actor, newest-edited first. */
export async function listContentItems(actor: ContentAuthor): Promise<ResearchItem[]> {
  return getContentRepository().listItems(resolveContentScope(actor));
}

/** Fetches an item the actor may author, regardless of status. */
export async function getContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  return loadScopedItem(actor, id);
}

export async function createContentItem(actor: ContentAuthor, input: CreateItemInput): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const parsed = parseContentSchema(createItemSchema, input);
  const now = new Date().toISOString();
  const item: ResearchItem = {
    id: randomUUID(),
    title: parsed.title,
    abstract: parsed.abstract,
    summaryBn: parsed.summaryBn,
    sourceLanguage: parsed.sourceLanguage,
    tags: parsed.tags,
    status: parsed.status,
    sourceUrl: parsed.sourceUrl || undefined,
    notesEn: parsed.notesEn || undefined,
    notesBn: parsed.notesBn || undefined,
    paperDoi: parsed.paperDoi || undefined,
    paperAuthors: parsed.paperAuthors,
    paperVenue: parsed.paperVenue || undefined,
    paperYear: parsed.paperYear,
    paperPdfAssetId: parsed.paperPdfAssetId || undefined,
    paperPdfRedistributionAllowed: parsed.paperPdfRedistributionAllowed,
    publishedAt: undefined,
    submittedAt: parsed.status === "submitted" ? now : undefined,
    authorId: actor.id,
    updatedBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };

  await getContentRepository().createItem(item);

  return item;
}

export async function updateContentItem(
  actor: ContentAuthor,
  id: string,
  input: UpdateItemInput,
): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const parsed = parseContentSchema(updateItemSchema, input);
  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (!canAuthorEdit(existing.status)) {
    throw conflict("An item that is in review or published cannot be edited.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The item was changed by another author. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const nextStatus = parsed.status ?? existing.status;
  const isSubmitTransition = nextStatus === "submitted";
  const updated: ResearchItem = {
    ...existing,
    title: parsed.title ?? existing.title,
    abstract: parsed.abstract ?? existing.abstract,
    summaryBn: parsed.summaryBn ?? existing.summaryBn,
    sourceLanguage: parsed.sourceLanguage ?? existing.sourceLanguage,
    tags: parsed.tags ?? existing.tags,
    status: nextStatus,
    sourceUrl: parsed.sourceUrl !== undefined ? parsed.sourceUrl || undefined : existing.sourceUrl,
    notesEn: parsed.notesEn !== undefined ? parsed.notesEn || undefined : existing.notesEn,
    notesBn: parsed.notesBn !== undefined ? parsed.notesBn || undefined : existing.notesBn,
    paperDoi: parsed.paperDoi !== undefined ? parsed.paperDoi || undefined : existing.paperDoi,
    paperAuthors: parsed.paperAuthors ?? existing.paperAuthors,
    paperVenue: parsed.paperVenue !== undefined ? parsed.paperVenue || undefined : existing.paperVenue,
    paperYear: parsed.paperYear ?? existing.paperYear,
    paperPdfAssetId:
      parsed.paperPdfAssetId !== undefined ? parsed.paperPdfAssetId || undefined : existing.paperPdfAssetId,
    paperPdfRedistributionAllowed:
      parsed.paperPdfRedistributionAllowed ?? existing.paperPdfRedistributionAllowed,
    // A submission clears the previous review; a plain save keeps whatever was recorded.
    reviewNote: isSubmitTransition ? undefined : existing.reviewNote,
    reviewedBy: isSubmitTransition ? undefined : existing.reviewedBy,
    reviewedAt: isSubmitTransition ? undefined : existing.reviewedAt,
    submittedAt: isSubmitTransition ? now : existing.submittedAt,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The item was changed by another author. Reload it and try again.");
  }

  return updated;
}

/**
 * The review queue's display ceiling. The queue is bounded on top of the exact `countItemsByStatus`
 * aggregate, and the status filter runs in SQL ahead of the cap so a filtered view still surfaces an
 * older submission (audit D7).
 */
export const REVIEW_QUEUE_LIST_LIMIT = 200;

/**
 * The review queue: the newest `REVIEW_QUEUE_LIST_LIMIT` items, optionally narrowed to a single
 * status — filtered in SQL, not in memory. Administrators only.
 */
export async function listItemsForReview(actor: ContentAuthor, status?: string): Promise<ResearchItem[]> {
  assertCanReview(actor);

  if (status && !RESEARCH_ITEM_STATUSES.includes(status as ResearchItemStatus)) {
    throw new ContentError("Unknown content status filter.", "CONTENT_VALIDATION_FAILED", 400);
  }

  return getContentRepository().listItemsByStatus(status ? (status as ResearchItemStatus) : undefined, {
    limit: REVIEW_QUEUE_LIST_LIMIT,
  });
}

/**
 * The review queue's status counts — a SQL `COUNT(*) … GROUP BY status`, so the console's headline
 * numbers never materialise the whole catalogue to tally in memory (audit D7). Administrators only.
 */
export async function countItemsByStatus(actor: ContentAuthor): Promise<ContentStatusCount[]> {
  assertCanReview(actor);

  return getContentRepository().countItemsByStatus();
}

/**
 * The review queue's tag counts across every item — a SQL `GROUP BY`, so the analytics view's top
 * tags never materialise the whole catalogue (audit D7). Administrators only.
 */
export async function listItemTagCounts(actor: ContentAuthor): Promise<TagCount[]> {
  assertCanReview(actor);

  return getContentRepository().listItemTagCounts();
}

/** One item for review, regardless of status. Administrators only. */
export async function getItemForReview(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanReview(actor);

  return loadScopedItem(actor, id);
}

/**
 * The administrator review decision: claim (`under_review`), publish (`published`), or send back
 * (`changes_requested`). Publishing stamps `publishedAt` once and requires a Bangla summary.
 */
export async function reviewContentItem(
  actor: ContentAuthor,
  id: string,
  input: ReviewItemInput,
): Promise<ResearchItem> {
  assertCanReview(actor);

  const parsed = parseContentSchema(reviewItemSchema, input);
  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (!canReviewStatus(existing.status)) {
    throw conflict("Only a submitted or under-review item can be reviewed.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: parsed.status,
    reviewNote: parsed.reviewNote || undefined,
    reviewedBy: actor.id,
    reviewedAt: now,
    publishedAt: parsed.status === "published" ? existing.publishedAt ?? now : existing.publishedAt,
    updatedAt: now,
  };

  assertPublishableSummary(updated.status, updated.summaryBn);
  assertPublishableCitation(updated.status, updated.paperDoi, updated.sourceUrl);

  // Only a publish or a change-request reaches the author; an in-progress `under_review` claim
  // queues no event (transactional outbox, §8). A publish also mints its ledger entry here, so the
  // status change and its accountability record commit in one transaction.
  const written = await repository.updateItemIfUnchanged(
    updated,
    existing.updatedAt,
    updated.status === "published" || updated.status === "changes_requested"
      ? {
          type: "content.review_decided",
          payload: { itemId: updated.id, actorId: actor.id, reviewedAt: updated.reviewedAt },
          dedupeKey: `${updated.status === "published" ? "content_approved" : "content_changes_requested"}:${updated.id}:${updated.reviewedAt}`,
        }
      : undefined,
    updated.status === "published"
      ? buildContentItemAudit("content_item.published", actor, updated)
      : undefined,
  );

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Retract a published item. Administrators only: the item returns to `draft`, so its `publishedAt`
 * clears and it leaves the public catalogue immediately. Journalled to the immutable audit ledger.
 */
export async function unpublishContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanReview(actor);

  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status !== "published") {
    throw conflict("Only a published item can be unpublished.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(
    updated,
    existing.updatedAt,
    undefined,
    buildContentItemAudit("content_item.unpublished", actor, updated),
  );

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The staff takedown: an immediate, permanent removal of any item regardless of its status, for
 * copyright, abuse, or any other policy violation. Only `moderation` holds this power — not
 * `content-review` — the terminal `removed` state is never republishable, and the stated reason is
 * recorded in the immutable audit ledger. Distinct from `trashContentItem`, which only an author can
 * invoke on their own item and which expires (spec §5.4, §6.1).
 */
export async function removeContentItem(
  actor: ContentAuthor,
  id: string,
  input: unknown,
): Promise<ResearchItem> {
  assertCanModerate(actor);

  const parsed = parseContentSchema(removeItemSchema, input);
  const repository = getContentRepository();
  // The takedown is a platform power over *any* item, so it is loaded unscoped: a `moderation`
  // holder holds no `content-review`, and only `content-review` resolves to the all-items scope, so
  // a scoped load would wrongly 404 a moderator. This mirrors the episode module's `removeEpisode`.
  const existing = await repository.getItemById(id);

  if (!existing) {
    throw new ContentError("Research item not found.", "CONTENT_ITEM_NOT_FOUND", 404);
  }

  // Only an item that is *already* a staff takedown is refused. An item sitting in the author's own
  // trash is still fair game: escalating it to a permanent takedown is exactly the moderator's job,
  // and refusing it would let the author's (restorable) trash shield content from a policy removal.
  // Re-stamping `removedBy` with the moderator's id is what flips `resolveRemovalKind` to
  // `staff_takedown`, closing the restore window.
  if (resolveRemovalKind(existing) === "staff_takedown") {
    throw conflict("This item has already been taken down.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: parsed.reason,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(
    updated,
    existing.updatedAt,
    undefined,
    buildContentItemAudit("content_item.removed", actor, updated, parsed.reason),
  );

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The creator's own trash (spec §5.4): a scholar takes their own item out of circulation, published
 * or not, without a stated reason — the ~30-day window is the safety net, not a justification. Only
 * the author reaches this path: `loadScopedItem` resolves every other principal's id to `404`, and a
 * staff principal is refused outright, so neither can trash a scholar's item.
 */
export async function trashContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status === "removed") {
    throw conflict("This item is already in the trash.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "removed",
    removedAt: now,
    removedBy: actor.id,
    removalReason: undefined,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(
    updated,
    existing.updatedAt,
    undefined,
    buildContentItemAudit("content_item.removed", actor, updated),
  );

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * Undoes a creator trash inside the window (spec §5.4). The item returns to `draft`, never to
 * `published`, so a restore can never put content back in front of readers without a fresh review
 * decision — `publishedAt` therefore stays cleared. A staff takedown is *not* restorable
 * (`resolveRemovalKind`), which is what makes it the terminal state §5.1 promises.
 *
 * The restore is journalled as `content_item.unpublished`: the audit vocabulary is closed in both
 * `audit-types.ts` and the SQL `CHECK`, and "left the public catalogue" is exactly what happened.
 */
export async function restoreContentItem(actor: ContentAuthor, id: string): Promise<ResearchItem> {
  assertCanAuthor(actor);

  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status !== "removed" || resolveRemovalKind(existing) !== "author_trash") {
    throw conflict("Only an item in your own trash can be restored.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    status: "draft",
    publishedAt: undefined,
    removedAt: undefined,
    removedBy: undefined,
    removalReason: undefined,
    updatedBy: actor.id,
    updatedAt: now,
  };

  const written = await repository.updateItemIfUnchanged(
    updated,
    existing.updatedAt,
    undefined,
    buildContentItemAudit("content_item.unpublished", actor, updated),
  );

  if (!written) {
    throw conflict("The item was changed elsewhere. Reload it and try again.");
  }

  return updated;
}

/**
 * The narrow post-publish correction (`§4.9`): an administrator may fix the editorial notes and the
 * paper link on a `published` item without reopening full review. Only the corrected fields,
 * `updatedBy`, and the correction timestamp (`updatedAt`) change — the status, the author, and the
 * `publishedAt`/`reviewedBy`/`reviewedAt` audit stamps are left intact.
 */
export async function correctPublishedNotes(
  actor: ContentAuthor,
  id: string,
  input: CorrectNotesInput,
): Promise<ResearchItem> {
  assertCanReview(actor);

  const parsed = parseContentSchema(correctNotesSchema, input);
  const repository = getContentRepository();
  const existing = await loadScopedItem(actor, id);

  if (existing.status !== "published") {
    throw conflict("Only a published item can be corrected; edit it through review instead.");
  }

  if (parsed.updatedAt && parsed.updatedAt !== existing.updatedAt) {
    throw conflict("The item was changed by another editor. Reload it and try again.");
  }

  const now = new Date().toISOString();
  const updated: ResearchItem = {
    ...existing,
    notesEn: parsed.notesEn ?? existing.notesEn,
    notesBn: parsed.notesBn ?? existing.notesBn,
    paperDoi: parsed.paperDoi ?? existing.paperDoi,
    sourceUrl: parsed.sourceUrl !== undefined ? parsed.sourceUrl || undefined : existing.sourceUrl,
    updatedBy: actor.id,
    updatedAt: now,
  };

  // A correction must not strip the citation the publish gate guaranteed.
  assertPublishableCitation(updated.status, updated.paperDoi, updated.sourceUrl);

  const written = await repository.updateItemIfUnchanged(updated, existing.updatedAt);

  if (!written) {
    throw conflict("The item was changed by another editor. Reload it and try again.");
  }

  return updated;
}
