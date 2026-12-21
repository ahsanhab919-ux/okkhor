import type { Pool } from "pg";

import { insertContentAuditEvent } from "@/src/modules/audit/infrastructure/postgres-audit-repository";
import { getItemCursor } from "@/src/modules/content/domain/content-pagination";
import {
  RESEARCH_ITEM_STATUSES,
  type ContentRepository,
  type ContentStatusCount,
  type PublishedItemsSort,
  type ResearchItem,
  type ResearchItemStatus,
  type TagCount,
} from "@/src/modules/content/domain/content-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { appendOutboxEvent, withTransaction } from "@/src/modules/platform/infrastructure/outbox";

type PostgresContentItemRow = {
  id: string;
  title: string;
  abstract: string;
  summary_bn: string;
  source_language: string;
  tags: string[];
  status: string;
  source_url: string | null;
  notes_en: string | null;
  notes_bn: string | null;
  paper_doi: string | null;
  paper_authors: string[];
  paper_venue: string | null;
  paper_year: number | null;
  paper_pdf_asset_id: string | null;
  paper_pdf_redistribution_allowed: boolean;
  published_at: Date | string | null;
  author_id: string | null;
  updated_by: string | null;
  review_note: string | null;
  reviewed_by: string | null;
  submitted_at: Date | string | null;
  reviewed_at: Date | string | null;
  removed_at: Date | string | null;
  removed_by: string | null;
  removal_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/** Narrows a stored status string to the lifecycle union; an unknown value reads back as `draft`. */
function mapContentStatus(status: string): ResearchItemStatus {
  return (RESEARCH_ITEM_STATUSES as readonly string[]).includes(status)
    ? (status as ResearchItemStatus)
    : "draft";
}

type PostgresTagCountRow = {
  tag: string;
  count: number;
};

declare global {
  var __okkhorPostgresContentRepository: ContentRepository | undefined;
}

function mapContentItemRow(row: PostgresContentItemRow): ResearchItem {
  return {
    id: row.id,
    title: row.title,
    abstract: row.abstract,
    summaryBn: row.summary_bn,
    sourceLanguage: row.source_language,
    tags: row.tags,
    status: mapContentStatus(row.status),
    sourceUrl: row.source_url || undefined,
    notesEn: row.notes_en || undefined,
    notesBn: row.notes_bn || undefined,
    paperDoi: row.paper_doi || undefined,
    paperAuthors: row.paper_authors,
    paperVenue: row.paper_venue || undefined,
    paperYear: row.paper_year ?? undefined,
    paperPdfAssetId: row.paper_pdf_asset_id || undefined,
    paperPdfRedistributionAllowed: row.paper_pdf_redistribution_allowed,
    publishedAt: toIso(row.published_at),
    authorId: row.author_id || undefined,
    updatedBy: row.updated_by || undefined,
    reviewNote: row.review_note || undefined,
    reviewedBy: row.reviewed_by || undefined,
    submittedAt: toIso(row.submitted_at),
    reviewedAt: toIso(row.reviewed_at),
    removedAt: toIso(row.removed_at),
    removedBy: row.removed_by || undefined,
    removalReason: row.removal_reason || undefined,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

/** Escapes the `LIKE` metacharacters so a query is matched literally. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/** The SQL `ORDER BY` for a requested ordering — the exact mirror of `compareItemsBySort`. */
function orderByClause(sort: "newest" | "oldest" | "title"): string {
  if (sort === "oldest") {
    return "published_at ASC, id ASC";
  }

  if (sort === "title") {
    return "lower(title) ASC, id ASC";
  }

  return "published_at DESC, id DESC";
}

function createPostgresContentRepository(pool: Pool): ContentRepository {
  return {
    async listPublishedItems({ limit, cursor, query, discipline, sort = "newest" }) {
      const values: unknown[] = ["published"];
      const clauses = ["status = $1"];
      const needle = query?.trim();

      if (needle) {
        values.push(`%${escapeLikePattern(needle)}%`);
        const position = values.length;
        clauses.push(
          `(title ILIKE $${position} OR abstract ILIKE $${position} OR summary_bn ILIKE $${position})`,
        );
      }

      if (discipline) {
        values.push(discipline);
        // A catalogue attribute that lives on the item's published episode, joined here so the
        // keyset cursor stays valid (the filter never re-orders the scan).
        clauses.push(
          `EXISTS (
            SELECT 1 FROM episodes e
            WHERE e.research_item_id = content_items.id
              AND e.status = 'published'
              AND e.discipline = $${values.length}
          )`,
        );
      }

      // The cursor is a publish-instant pair, so it only advances the publish-ordered scans.
      if (cursor && sort !== "title") {
        values.push(cursor.publishedAt, cursor.id);
        const operator = sort === "oldest" ? ">" : "<";
        clauses.push(`(published_at, id) ${operator} ($${values.length - 1}, $${values.length})`);
      }

      values.push(limit + 1);

      const result = await pool.query<PostgresContentItemRow>(
        `SELECT * FROM content_items WHERE ${clauses.join(" AND ")} ORDER BY ${orderByClause(sort)} LIMIT $${values.length}`,
        values,
      );

      const rows = result.rows.map(mapContentItemRow);
      const items = rows.slice(0, limit);
      const last = items[items.length - 1];

      return {
        items,
        nextCursor:
          sort !== "title" && rows.length > limit && last ? getItemCursor(last) : undefined,
      };
    },
    async countPublishedItems() {
      const result = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM content_items WHERE status = 'published'",
      );

      return Number(result.rows[0]?.count ?? 0);
    },
    async countPublishedItemsWithSummary() {
      const result = await pool.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM content_items WHERE status = 'published' AND btrim(summary_bn) <> ''",
      );

      return Number(result.rows[0]?.count ?? 0);
    },
    async listItems(scope) {
      if (scope.kind === "author") {
        const result = await pool.query<PostgresContentItemRow>(
          "SELECT * FROM content_items WHERE author_id = $1 ORDER BY updated_at DESC, id DESC",
          [scope.authorId],
        );

        return result.rows.map(mapContentItemRow);
      }

      const result = await pool.query<PostgresContentItemRow>(
        "SELECT * FROM content_items ORDER BY updated_at DESC, id DESC",
      );

      return result.rows.map(mapContentItemRow);
    },
    async listItemsByStatus(status, { limit }) {
      // The status filter runs in SQL, ahead of the cap: a filtered view keeps its own newest rows
      // instead of losing an older submission behind newer rows of another status (audit D7).
      const result = await pool.query<PostgresContentItemRow>(
        `
          SELECT * FROM content_items
          WHERE ($1::text IS NULL OR status = $1)
          ORDER BY updated_at DESC, id DESC
          LIMIT $2
        `,
        [status ?? null, limit],
      );

      return result.rows.map(mapContentItemRow);
    },
    async getPublishedItemById(id) {
      const result = await pool.query<PostgresContentItemRow>(
        "SELECT * FROM content_items WHERE id = $1 AND status = 'published' LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapContentItemRow(result.rows[0]) : undefined;
    },
    async getPublishedItemsByIds(ids) {
      if (ids.length === 0) {
        return [];
      }

      const result = await pool.query<PostgresContentItemRow>(
        "SELECT * FROM content_items WHERE status = 'published' AND id = ANY($1::text[])",
        [ids],
      );
      const byId = new Map(result.rows.map((row) => {
        const item = mapContentItemRow(row);

        return [item.id, item] as const;
      }));

      return ids.flatMap((id) => {
        const item = byId.get(id);

        return item ? [item] : [];
      });
    },
    async listPublishedItemsByAuthor(authorId, { limit }) {
      const result = await pool.query<PostgresContentItemRow>(
        `
          SELECT * FROM content_items
          WHERE author_id = $1 AND status = 'published'
          ORDER BY published_at DESC, id DESC
          LIMIT $2
        `,
        [authorId, limit],
      );

      return result.rows.map(mapContentItemRow);
    },
    async listDistinctPublishedTags() {
      const result = await pool.query<PostgresTagCountRow>(
        `
          SELECT tag, count(*)::int AS count
          FROM content_items, jsonb_array_elements_text(tags) AS tag
          WHERE status = 'published'
          GROUP BY tag
          ORDER BY count DESC, tag ASC
        `,
      );

      return result.rows.map((row): TagCount => ({ tag: row.tag, count: row.count }));
    },
    async countItemsByStatus() {
      const result = await pool.query<{ status: string; count: string }>(
        `
          SELECT status, COUNT(*)::text AS count
          FROM content_items
          GROUP BY status
        `,
      );

      return result.rows.map((row): ContentStatusCount => ({
        status: row.status as ResearchItemStatus,
        count: Number(row.count),
      }));
    },
    async listItemTagCounts() {
      const result = await pool.query<PostgresTagCountRow>(
        `
          SELECT tag, count(*)::int AS count
          FROM content_items, jsonb_array_elements_text(tags) AS tag
          GROUP BY tag
          ORDER BY count DESC, tag ASC
        `,
      );

      return result.rows.map((row): TagCount => ({ tag: row.tag, count: row.count }));
    },
    async listPublishedItemsByTag(tag, { limit }) {
      const result = await pool.query<PostgresContentItemRow>(
        `
          SELECT * FROM content_items
          WHERE status = 'published' AND tags @> $1::jsonb
          ORDER BY published_at DESC, id DESC
          LIMIT $2
        `,
        [JSON.stringify([tag]), limit],
      );

      return result.rows.map(mapContentItemRow);
    },
    async getItemById(id) {
      const result = await pool.query<PostgresContentItemRow>(
        "SELECT * FROM content_items WHERE id = $1 LIMIT 1",
        [id],
      );

      return result.rows[0] ? mapContentItemRow(result.rows[0]) : undefined;
    },
    async createItem(item) {
      await pool.query(
        `
          INSERT INTO content_items (
            id, title, abstract, summary_bn, source_language, tags, status, source_url,
            published_at, author_id, updated_by, review_note, reviewed_by, submitted_at,
            reviewed_at, created_at, updated_at,
            notes_en, notes_bn, paper_doi, paper_authors, paper_venue, paper_year,
            paper_pdf_asset_id, paper_pdf_redistribution_allowed,
            removed_at, removed_by, removal_reason
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
                    $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28)
          ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title,
            abstract = EXCLUDED.abstract,
            summary_bn = EXCLUDED.summary_bn,
            source_language = EXCLUDED.source_language,
            tags = EXCLUDED.tags,
            status = EXCLUDED.status,
            source_url = EXCLUDED.source_url,
            published_at = EXCLUDED.published_at,
            author_id = EXCLUDED.author_id,
            updated_by = EXCLUDED.updated_by,
            review_note = EXCLUDED.review_note,
            reviewed_by = EXCLUDED.reviewed_by,
            submitted_at = EXCLUDED.submitted_at,
            reviewed_at = EXCLUDED.reviewed_at,
            created_at = EXCLUDED.created_at,
            updated_at = EXCLUDED.updated_at,
            notes_en = EXCLUDED.notes_en,
            notes_bn = EXCLUDED.notes_bn,
            paper_doi = EXCLUDED.paper_doi,
            paper_authors = EXCLUDED.paper_authors,
            paper_venue = EXCLUDED.paper_venue,
            paper_year = EXCLUDED.paper_year,
            paper_pdf_asset_id = EXCLUDED.paper_pdf_asset_id,
            paper_pdf_redistribution_allowed = EXCLUDED.paper_pdf_redistribution_allowed,
            removed_at = EXCLUDED.removed_at,
            removed_by = EXCLUDED.removed_by,
            removal_reason = EXCLUDED.removal_reason
        `,
        [
          item.id,
          item.title,
          item.abstract,
          item.summaryBn,
          item.sourceLanguage,
          JSON.stringify(item.tags),
          item.status,
          item.sourceUrl ?? null,
          item.publishedAt ?? null,
          item.authorId ?? null,
          item.updatedBy ?? null,
          item.reviewNote ?? null,
          item.reviewedBy ?? null,
          item.submittedAt ?? null,
          item.reviewedAt ?? null,
          item.createdAt,
          item.updatedAt,
          item.notesEn ?? null,
          item.notesBn ?? null,
          item.paperDoi ?? null,
          item.paperAuthors ?? [],
          item.paperVenue ?? null,
          item.paperYear ?? null,
          item.paperPdfAssetId ?? null,
          item.paperPdfRedistributionAllowed ?? false,
          item.removedAt ?? null,
          item.removedBy ?? null,
          item.removalReason ?? null,
        ],
      );
    },
    async updateItemIfUnchanged(item, expectedUpdatedAt, event, audit) {
      return withTransaction(async (client) => {
        const result = await client.query(
          `
            UPDATE content_items
            SET title = $2,
                abstract = $3,
                summary_bn = $4,
                source_language = $5,
                tags = $6::jsonb,
                status = $7,
                source_url = $8,
                published_at = $9,
                author_id = $10,
                updated_by = $11,
                review_note = $12,
                reviewed_by = $13,
                submitted_at = $14,
                reviewed_at = $15,
                created_at = $16,
                updated_at = $17,
                notes_en = $18,
                notes_bn = $19,
                paper_doi = $20,
                paper_authors = $21,
                paper_venue = $22,
                paper_year = $23,
                paper_pdf_asset_id = $24,
                paper_pdf_redistribution_allowed = $25,
                removed_at = $26,
                removed_by = $27,
                removal_reason = $28
            WHERE id = $1 AND updated_at = $29
          `,
          [
            item.id,
            item.title,
            item.abstract,
            item.summaryBn,
            item.sourceLanguage,
            JSON.stringify(item.tags),
            item.status,
            item.sourceUrl ?? null,
            item.publishedAt ?? null,
            item.authorId ?? null,
            item.updatedBy ?? null,
            item.reviewNote ?? null,
            item.reviewedBy ?? null,
            item.submittedAt ?? null,
            item.reviewedAt ?? null,
            item.createdAt,
            item.updatedAt,
            item.notesEn ?? null,
            item.notesBn ?? null,
            item.paperDoi ?? null,
            item.paperAuthors ?? [],
            item.paperVenue ?? null,
            item.paperYear ?? null,
            item.paperPdfAssetId ?? null,
            item.paperPdfRedistributionAllowed ?? false,
            item.removedAt ?? null,
            item.removedBy ?? null,
            item.removalReason ?? null,
            expectedUpdatedAt,
          ],
        );

        const written = (result.rowCount ?? 0) === 1;

        // Only a landed write queues the review notification; a lost optimistic-concurrency race
        // appends nothing, so a notice is never sent for a decision that never happened
        // (`transactional-outbox-design.md` §5, §8).
        if (written && event) {
          await appendOutboxEvent(client, event);
        }

        // The accountability record joins the status change's transaction, so a failed ledger insert
        // rolls the write back rather than leaving a published item with no publish entry.
        if (written && audit) {
          await insertContentAuditEvent(client, audit);
        }

        return written;
      });
    },
    async listExpiredTrash(cutoff) {
      const result = await pool.query<PostgresContentItemRow>(
        `
          SELECT * FROM content_items
          WHERE status = 'removed'
            AND removed_by = author_id
            AND removed_at <= $1
          ORDER BY removed_at ASC, id ASC
        `,
        [cutoff],
      );

      return result.rows.map(mapContentItemRow);
    },
    async purgeItem(id, cutoff) {
      const result = await pool.query(
        `
          DELETE FROM content_items
          WHERE id = $1
            AND status = 'removed'
            AND removed_by = author_id
            AND removed_at <= $2
            AND NOT EXISTS (SELECT 1 FROM episodes WHERE research_item_id = content_items.id)
        `,
        [id, cutoff],
      );

      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function getPostgresContentRepository(): ContentRepository {
  if (!globalThis.__okkhorPostgresContentRepository) {
    globalThis.__okkhorPostgresContentRepository = createPostgresContentRepository(getPool());
  }

  return globalThis.__okkhorPostgresContentRepository;
}
