import type { Pool } from "pg";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import type { SearchDocument, SearchQuery, SearchRepository } from "@/src/modules/search/domain/search-types";

type PostgresResearchRow = {
  id: string;
  title: string;
  abstract: string;
  summary_bn: string;
  tags: string[];
  author_id: string | null;
  created_at: Date | string;
};

type PostgresThreadRow = {
  id: string;
  title: string;
  body: string;
  category: string;
  author_id: string;
  created_at: Date | string;
};

declare global {
  var __okkhorPostgresSearchRepository: SearchRepository | undefined;
}

function getPool() {
  return getSharedPostgresPool();
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/** A `%token%` pattern with LIKE metacharacters escaped, so a token is a literal substring. */
function likePattern(token: string): string {
  return `%${token.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function mapResearchRow(row: PostgresResearchRow): SearchDocument {
  return {
    kind: "research",
    id: row.id,
    title: row.title,
    body: `${row.abstract} ${row.summary_bn}`.trim(),
    tags: row.tags,
    authorId: row.author_id || undefined,
    createdAt: toIsoRequired(row.created_at),
  };
}

function mapThreadRow(row: PostgresThreadRow): SearchDocument {
  return {
    kind: "thread",
    id: row.id,
    title: row.title,
    body: row.body,
    tags: [row.category],
    authorId: row.author_id || undefined,
    createdAt: toIsoRequired(row.created_at),
  };
}

/** The `WHERE` conditions and bound values for a research query (published items only). */
function buildResearchFilter(query: SearchQuery): { conditions: string[]; values: unknown[] } {
  const values: unknown[] = [];
  const conditions: string[] = ["status = 'published'"];

  for (const token of query.tokens) {
    values.push(likePattern(token));
    const placeholder = `$${values.length}`;

    conditions.push(
      `(title ILIKE ${placeholder} OR abstract ILIKE ${placeholder} OR summary_bn ILIKE ${placeholder} OR tags::text ILIKE ${placeholder})`,
    );
  }

  if (query.tags && query.tags.length > 0) {
    values.push(JSON.stringify(query.tags));
    conditions.push(`tags @> $${values.length}::jsonb`);
  }

  if (query.authorId) {
    values.push(query.authorId);
    conditions.push(`author_id = $${values.length}`);
  }

  return { conditions, values };
}

/** The `WHERE` conditions and bound values for a thread query (visible threads only). */
function buildThreadFilter(query: SearchQuery): { conditions: string[]; values: unknown[] } {
  const values: unknown[] = [];
  // Hidden threads are a moderator action: they are never searchable, matching the community
  // read path (`community-moderation-slice.md` §5).
  const conditions: string[] = ["moderation_state = 'visible'"];

  for (const token of query.tokens) {
    values.push(likePattern(token));
    const placeholder = `$${values.length}`;

    conditions.push(`(title ILIKE ${placeholder} OR body ILIKE ${placeholder} OR category ILIKE ${placeholder})`);
  }

  if (query.category) {
    values.push(query.category);
    conditions.push(`category = $${values.length}`);
  }

  if (query.authorId) {
    values.push(query.authorId);
    conditions.push(`author_id = $${values.length}`);
  }

  return { conditions, values };
}

async function searchResearch(pool: Pool, query: SearchQuery): Promise<SearchDocument[]> {
  const { conditions, values } = buildResearchFilter(query);

  values.push(query.limit);

  const result = await pool.query<PostgresResearchRow>(
    `
      SELECT id, title, abstract, summary_bn, tags, author_id, created_at
      FROM content_items
      WHERE ${conditions.join(" AND ")}
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length}
    `,
    values,
  );

  return result.rows.map(mapResearchRow);
}

async function countResearch(pool: Pool, query: SearchQuery): Promise<number> {
  const { conditions, values } = buildResearchFilter(query);

  const result = await pool.query<{ count: string }>(
    `
      SELECT COUNT(*) AS count
      FROM content_items
      WHERE ${conditions.join(" AND ")}
    `,
    values,
  );

  return Number(result.rows[0]?.count ?? 0);
}

async function searchThreads(pool: Pool, query: SearchQuery): Promise<SearchDocument[]> {
  const { conditions, values } = buildThreadFilter(query);

  values.push(query.limit);

  const result = await pool.query<PostgresThreadRow>(
    `
      SELECT id, title, body, category, author_id, created_at
      FROM community_threads
      WHERE ${conditions.join(" AND ")}
      ORDER BY created_at DESC, id DESC
      LIMIT $${values.length}
    `,
    values,
  );

  return result.rows.map(mapThreadRow);
}

async function countThreads(pool: Pool, query: SearchQuery): Promise<number> {
  const { conditions, values } = buildThreadFilter(query);

  const result = await pool.query<{ count: string }>(
    `
      SELECT COUNT(*) AS count
      FROM community_threads
      WHERE ${conditions.join(" AND ")}
    `,
    values,
  );

  return Number(result.rows[0]?.count ?? 0);
}

function includesResearch(query: SearchQuery): boolean {
  return query.kind !== "thread" && !query.category;
}

function includesThreads(query: SearchQuery): boolean {
  return query.kind !== "research" && !(query.tags && query.tags.length > 0);
}

function createPostgresSearchRepository(pool: Pool): SearchRepository {
  return {
    async searchDocuments(query) {
      const [research, threads] = await Promise.all([
        includesResearch(query) ? searchResearch(pool, query) : Promise.resolve<SearchDocument[]>([]),
        includesThreads(query) ? searchThreads(pool, query) : Promise.resolve<SearchDocument[]>([]),
      ]);

      return [...research, ...threads]
        .sort((a, b) => {
          const timeDiff = b.createdAt.localeCompare(a.createdAt);
          return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
        })
        .slice(0, query.limit);
    },
    async countDocuments(query) {
      const [research, threads] = await Promise.all([
        includesResearch(query) ? countResearch(pool, query) : Promise.resolve(0),
        includesThreads(query) ? countThreads(pool, query) : Promise.resolve(0),
      ]);

      return research + threads;
    },
  };
}

export function getPostgresSearchRepository(): SearchRepository {
  if (!globalThis.__okkhorPostgresSearchRepository) {
    globalThis.__okkhorPostgresSearchRepository = createPostgresSearchRepository(getPool());
  }

  return globalThis.__okkhorPostgresSearchRepository;
}
