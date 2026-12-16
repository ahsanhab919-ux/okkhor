import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import type { ContentScope } from "@/src/modules/content/domain/content-access";
import type { AccessClaims, UserRole } from "@/src/modules/identity/domain/auth-types";
import type { OutboxEventInput } from "@/src/modules/platform/domain/outbox-event";

/**
 * The research-item lifecycle, mirroring the scholar-verification lifecycle:
 * an author edits a `draft` (or an item sent back with `changes_requested`), submits it
 * (`submitted`), an administrator picks it up (`under_review`) and either publishes it
 * (`published`) or sends it back (`changes_requested`). `published` is the only state the
 * public read path exposes. `removed` is the terminal administrator takedown — a copyright,
 * abuse, or policy removal that is never republishable.
 */
export type ResearchItemStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "published"
  | "changes_requested"
  | "removed";

/** Every lifecycle status in workflow order — the single source for iteration and validation. */
export const RESEARCH_ITEM_STATUSES: readonly ResearchItemStatus[] = [
  "draft",
  "submitted",
  "under_review",
  "published",
  "changes_requested",
  "removed",
];

/** The statuses an author may set on an item they own — save a draft or submit it for review. */
export type AuthoringStatus = "draft" | "submitted";

/** The statuses an administrator may set on a submitted item — claim it, publish it, or send it back. */
export type ReviewStatus = "under_review" | "published" | "changes_requested";

/**
 * A research item paired with its Bangla comprehension summary. The abstract stays
 * in its source language; `summaryBn` is the product value and is always Bangla.
 */
export type ResearchItem = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  sourceLanguage: string;
  tags: string[];
  status: ResearchItemStatus;
  sourceUrl?: string;
  /** Optional editorial notes shown alongside the item; English and Bangla. */
  notesEn?: string;
  notesBn?: string;
  /** The source-paper citation. The SQL columns already exist (migration `20261130153300`). */
  paperDoi?: string;
  paperAuthors?: string[];
  paperVenue?: string;
  paperYear?: number;
  /** The stored PDF asset; the UI offers a download only when redistribution is allowed. */
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: boolean;
  publishedAt?: string;
  authorId?: string;
  updatedBy?: string;
  /** The reviewer's note on the latest decision; moderator-authored, never public. */
  reviewNote?: string;
  /** The administrator who made the latest review decision. */
  reviewedBy?: string;
  /** When the author last submitted the item for review. */
  submittedAt?: string;
  /** When the latest review decision was recorded. */
  reviewedAt?: string;
  /** When the item was removed — by its author, or by staff (spec §5.4). */
  removedAt?: string;
  /** Who removed it: the author (`author_trash`) or a staff member (`staff_takedown`). */
  removedBy?: string;
  /** The staff member's stated reason for a takedown; absent on a creator's own trash. */
  removalReason?: string;
  createdAt: string;
  updatedAt: string;
};

/**
 * The acting user, passed into authoring use cases as plain data. `claims` is the authorization
 * source for every predicate in this module; `roles` is retained only so the actor remains
 * assignable to media's `MediaActor` at the composition root (`resolvePaperPdfOnWrite`).
 */
export type ContentAuthor = {
  id: string;
  roles: UserRole[];
  claims: AccessClaims;
};

export type CreateItemInput = {
  title: string;
  abstract: string;
  /** Optional to save; a blank summary is filled by the AI on submit. */
  summaryBn?: string;
  sourceLanguage?: string;
  tags?: string[];
  status?: AuthoringStatus;
  sourceUrl?: string;
  notesEn?: string;
  notesBn?: string;
  paperDoi?: string;
  paperAuthors?: string[];
  paperVenue?: string;
  paperYear?: number;
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: boolean;
};

export type UpdateItemInput = {
  title?: string;
  abstract?: string;
  summaryBn?: string;
  sourceLanguage?: string;
  tags?: string[];
  status?: AuthoringStatus;
  sourceUrl?: string;
  notesEn?: string;
  notesBn?: string;
  paperDoi?: string;
  paperAuthors?: string[];
  paperVenue?: string;
  paperYear?: number;
  paperPdfAssetId?: string;
  paperPdfRedistributionAllowed?: boolean;
  /** The value the client last read; used for the optimistic-concurrency check. */
  updatedAt?: string;
};

/** An administrator's review action on a submitted item. */
export type ReviewItemInput = {
  status: ReviewStatus;
  reviewNote?: string;
  updatedAt?: string;
};

/** An administrator's takedown of any item. A stated reason is recorded in the audit ledger. */
export type RemoveItemInput = {
  reason: string;
};

/**
 * The narrow post-publish correction (`§4.9`): the editorial notes and the paper link only.
 * A correction never reopens review, so it cannot touch the title, abstract, tags, or status.
 */
export type CorrectNotesInput = {
  notesEn?: string;
  notesBn?: string;
  paperDoi?: string;
  sourceUrl?: string;
  /** The value the client last read; used for the optimistic-concurrency check. */
  updatedAt?: string;
};

/**
 * Keyset cursor for the published list. Ordering is `publishedAt` descending, then
 * `id` descending, so a cursor is the position of the last item already returned.
 */
export type ContentCursor = {
  publishedAt: string;
  id: string;
};

/**
 * The public-list orderings the archive may request. `newest`/`oldest` order by publish instant
 * (the keyset cursor's own axis); `title` orders A–Z and so cannot be resumed by that cursor.
 */
export type PublishedItemsSort = "newest" | "oldest" | "title";

export type ListPublishedItemsOptions = {
  limit: number;
  cursor?: ContentCursor;
  /** Case-insensitive match against the item's title, abstract, or Bangla summary. */
  query?: string;
  /** Exact match against the discipline of the item's published episode. */
  discipline?: string;
  /** The list ordering; defaults to `newest`. */
  sort?: PublishedItemsSort;
};

export type ListPublishedItemsResult = {
  items: ResearchItem[];
  nextCursor?: ContentCursor;
};

export type ListItemsByAuthorOptions = {
  limit: number;
};

/** A distinct tag with how many published items carry it (`topic-browse-slice.md` §5). */
export type TagCount = {
  tag: string;
  count: number;
};

/** A content status with how many items hold it — the review console's breakdown (audit D7). */
export type ContentStatusCount = {
  status: ResearchItemStatus;
  count: number;
};

export type ListPublishedItemsByTagOptions = {
  limit: number;
};

export type ListItemsByStatusOptions = {
  limit: number;
};

export type ContentRepository = {
  listPublishedItems(options: ListPublishedItemsOptions): Promise<ListPublishedItemsResult>;
  /**
   * The number of published items — the archive's live episode count for the public landing. A
   * `COUNT(*)` only, so the landing never materialises the catalogue to render one number.
   */
  countPublishedItems(): Promise<number>;
  /**
   * How many published items carry a non-empty Bangla summary — a `COUNT(*)` over the published
   * rows whose `summary_bn` is not blank. The AI-coverage console reads this rather than
   * materialising the catalogue to filter in memory (audit D7).
   */
  countPublishedItemsWithSummary(): Promise<number>;
  /** All items visible to `scope`, newest-edited first. The authoring view. */
  listItems(scope: ContentScope): Promise<ResearchItem[]>;
  /**
   * At most `limit` items, newest-edited first, narrowed to `status` **in SQL** when given. The
   * filter runs before the cap, so a status view is never emptied by newer rows of another status;
   * the review queue's headline figures come from `countItemsByStatus` regardless (audit D7).
   */
  listItemsByStatus(status: ResearchItemStatus | undefined, options: ListItemsByStatusOptions): Promise<ResearchItem[]>;
  getPublishedItemById(id: string): Promise<ResearchItem | undefined>;
  /**
   * Published items for the given ids, in the order requested; ids that do not resolve to a
   * published item are omitted. Used by the composition root to hydrate a saved list.
   */
  getPublishedItemsByIds(ids: string[]): Promise<ResearchItem[]>;
  /**
   * The author's published items, `publishedAt` descending then `id` descending, truncated to
   * `limit`. Used by the composition root to render a member profile.
   */
  listPublishedItemsByAuthor(authorId: string, options: ListItemsByAuthorOptions): Promise<ResearchItem[]>;
  /**
   * Every distinct tag across published items, each with how many published items carry it;
   * `count` descending, then `tag` ascending. The topic-browse index reads this
   * (`topic-browse-slice.md` §5).
   */
  listDistinctPublishedTags(): Promise<TagCount[]>;
  /**
   * How many items hold each status across *every* item — a `COUNT(*) … GROUP BY status`. The review
   * console renders its counts from this rather than materialising the catalogue to tally in memory
   * (audit D7).
   */
  countItemsByStatus(): Promise<ContentStatusCount[]>;
  /**
   * How many items carry each tag across *every* item — the review console's tag breakdown. Distinct
   * from `listDistinctPublishedTags`, which counts published items only (audit D7).
   */
  listItemTagCounts(): Promise<TagCount[]>;
  /**
   * The published items carrying `tag` exactly, `publishedAt` descending then `id` descending,
   * truncated to `limit`. Used by the topic-browse tag page.
   */
  listPublishedItemsByTag(tag: string, options: ListPublishedItemsByTagOptions): Promise<ResearchItem[]>;
  /** Any item regardless of status. The authoring path. */
  getItemById(id: string): Promise<ResearchItem | undefined>;
  createItem(item: ResearchItem): Promise<void>;
  /**
   * Writes the item only if the stored `updated_at` still equals `expectedUpdatedAt`.
   * Returns `false` when another writer changed the row first. When supplied, `event` is appended to
   * the outbox **inside the same transaction**, and only when the write actually lands — so a lost
   * optimistic-concurrency race never queues a notification for a decision that did not happen
   * (transactional outbox). When `audit` is set, that ledger row is written in the same transaction
   * as the item, so the status change and its accountability record commit or roll back together.
   */
  updateItemIfUnchanged(
    item: ResearchItem,
    expectedUpdatedAt: string,
    event?: OutboxEventInput,
    audit?: ContentAuditRecord,
  ): Promise<boolean>;
  /**
   * The author-trashed items whose takedown predates `cutoff` (an ISO instant) — the purge job's
   * worklist (spec §5.4). A staff takedown is never listed, however old: it is the permanent record.
   */
  listExpiredTrash(cutoff: string): Promise<ResearchItem[]>;
  /**
   * Hard-deletes an expired piece of creator trash, but only when nothing still references it.
   * `episodes.research_item_id` is a `NO ACTION` foreign key, so purging a linked item would abort
   * and could orphan an episode. The predicate is re-applied here rather than trusted from the
   * worklist: between `listExpiredTrash` listing an item and this delete the author may have
   * restored it (or staff escalated it) — so the row is deleted only when it is still a `removed`
   * author-trash whose `removedAt` is at or below `cutoff`. Returns `false` when the row was left in
   * place — it is gone already, no longer qualifies, or an episode still points at it.
   */
  purgeItem(id: string, cutoff: string): Promise<boolean>;
};

export type ContentStore = {
  items: Map<string, ResearchItem>;
};
