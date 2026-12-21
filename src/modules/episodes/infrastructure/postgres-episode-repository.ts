import type { Pool, PoolClient } from "pg";

import { insertContentAuditEvent } from "@/src/modules/audit/infrastructure/postgres-audit-repository";
import type {
  Episode,
  EpisodeCaptionTrack,
  EpisodeRepository,
  NarrationLanguage,
  AccessLevel,
  EpisodeStatus,
  PublishingPreference,
} from "@/src/modules/episodes/domain/episode-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresEpisodeRow = {
  id: string;
  research_item_id: string;
  author_id: string | null;
  title: string;
  description: string | null;
  narration_language: string;
  video_asset_id: string | null;
  video_provider: string | null;
  video_reference: string | null;
  duration_seconds: number | null;
  access_level: string;
  status: string;
  discipline: string | null;
  notes_en: string | null;
  notes_bn: string | null;
  editorial_brief: string | null;
  cover_asset_id: string | null;
  tags: string[] | null;
  approved_by: string | null;
  published_at: Date | string | null;
  reviewed_at: Date | string | null;
  review_note: string | null;
  removed_at: Date | string | null;
  removed_by: string | null;
  removal_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type PostgresPreferenceRow = {
  author_id: string;
  hold_for_review: boolean;
  updated_at: Date | string;
  updated_by: string | null;
};

type PostgresCaptionRow = {
  episode_id: string;
  language: string;
  asset_id: string | null;
  provider_reference: string | null;
};

declare global {
  var __okkhorPostgresEpisodeRepository: EpisodeRepository | undefined;
}

/**
 * Ceiling for the editorial episode list. It feeds only the admin episodes console (a display
 * list), so a bound is safe; counts read from their own methods.
 */
const EPISODE_LIST_LIMIT = 200;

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

function mapCaptionRow(row: PostgresCaptionRow): EpisodeCaptionTrack {
  return {
    language: row.language === "bn" ? "bn" : "en",
    assetId: row.asset_id ?? undefined,
    providerReference: row.provider_reference ?? undefined,
  };
}

function mapEpisodeRow(row: PostgresEpisodeRow, captionTracks: EpisodeCaptionTrack[]): Episode {
  return {
    id: row.id,
    researchItemId: row.research_item_id,
    authorId: row.author_id ?? undefined,
    title: row.title,
    description: row.description ?? undefined,
    narrationLanguage: (row.narration_language === "bn" ? "bn" : "en") as NarrationLanguage,
    videoAssetId: row.video_asset_id ?? undefined,
    videoProvider: row.video_provider ?? undefined,
    videoReference: row.video_reference ?? undefined,
    durationSeconds: row.duration_seconds ?? undefined,
    accessLevel: row.access_level === "members_only" ? "members_only" : ("free" as AccessLevel),
    status: row.status as EpisodeStatus,
    discipline: row.discipline ?? undefined,
    notesEn: row.notes_en ?? undefined,
    notesBn: row.notes_bn ?? undefined,
    editorialBrief: row.editorial_brief ?? undefined,
    coverAssetId: row.cover_asset_id ?? undefined,
    tags: row.tags ?? [],
    captionTracks,
    approvedBy: row.approved_by ?? undefined,
    publishedAt: toIso(row.published_at),
    reviewedAt: toIso(row.reviewed_at),
    reviewNote: row.review_note ?? undefined,
    removedAt: toIso(row.removed_at),
    removedBy: row.removed_by ?? undefined,
    removalReason: row.removal_reason ?? undefined,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

function mapPreferenceRow(row: PostgresPreferenceRow): PublishingPreference {
  return {
    authorId: row.author_id,
    holdForReview: row.hold_for_review,
    updatedBy: row.updated_by ?? undefined,
    updatedAt: toIso(row.updated_at),
  };
}

function groupCaptions(rows: PostgresCaptionRow[]): Map<string, EpisodeCaptionTrack[]> {
  const byEpisode = new Map<string, EpisodeCaptionTrack[]>();

  for (const row of rows) {
    const tracks = byEpisode.get(row.episode_id) ?? [];
    tracks.push(mapCaptionRow(row));
    byEpisode.set(row.episode_id, tracks);
  }

  return byEpisode;
}

function getPool() {
  return getSharedPostgresPool();
}

function createPostgresEpisodeRepository(pool: Pool): EpisodeRepository {
  /** Runs `fn` on a dedicated connection so the episode row and its captions commit together. */
  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");

      return result;
    } catch (error) {
      await client.query("ROLLBACK");

      throw error;
    } finally {
      client.release();
    }
  }

  async function loadCaptions(episodeIds: string[]): Promise<Map<string, EpisodeCaptionTrack[]>> {
    if (episodeIds.length === 0) {
      return new Map();
    }

    const result = await pool.query<PostgresCaptionRow>(
      "SELECT episode_id, language, asset_id, provider_reference FROM episode_caption_tracks WHERE episode_id = ANY($1::uuid[])",
      [episodeIds],
    );

    return groupCaptions(result.rows);
  }

  async function replaceCaptions(client: PoolClient, episode: Episode) {
    await client.query("DELETE FROM episode_caption_tracks WHERE episode_id = $1", [episode.id]);

    for (const track of episode.captionTracks) {
      await client.query(
        `
          INSERT INTO episode_caption_tracks (episode_id, language, asset_id, provider_reference)
          VALUES ($1, $2, $3, $4)
        `,
        [episode.id, track.language, track.assetId ?? null, track.providerReference ?? null],
      );
    }
  }

  return {
    async listPublishedEpisodes({ limit, cursor }) {
      const values: unknown[] = [];
      let whereClause = "WHERE status = 'published'";

      if (cursor) {
        values.push(cursor.publishedAt, cursor.id);
        whereClause += ` AND (published_at, id) < ($1::timestamptz, $2::uuid)`;
      }

      values.push(limit + 1);

      const result = await pool.query<PostgresEpisodeRow>(
        `SELECT * FROM episodes ${whereClause} ORDER BY published_at DESC, id DESC LIMIT $${values.length}`,
        values,
      );

      const rows = result.rows.slice(0, limit);
      const last = rows[rows.length - 1];
      const captions = await loadCaptions(rows.map((row) => row.id));
      const episodes = rows.map((row) => mapEpisodeRow(row, captions.get(row.id) ?? []));

      return {
        episodes,
        nextCursor:
          result.rows.length > limit && last
            ? { publishedAt: toIsoRequired(last.published_at ?? new Date()), id: last.id }
            : undefined,
      };
    },
    async listEpisodes() {
      const result = await pool.query<PostgresEpisodeRow>(
        "SELECT * FROM episodes ORDER BY updated_at DESC, id DESC LIMIT $1",
        [EPISODE_LIST_LIMIT],
      );
      const captions = await loadCaptions(result.rows.map((row) => row.id));

      return result.rows.map((row) => mapEpisodeRow(row, captions.get(row.id) ?? []));
    },
    async listEpisodesByResearchItemIds(researchItemIds) {
      if (researchItemIds.length === 0) {
        return [];
      }

      const result = await pool.query<PostgresEpisodeRow>(
        "SELECT * FROM episodes WHERE research_item_id = ANY($1::text[]) ORDER BY published_at DESC NULLS LAST, id DESC",
        [researchItemIds],
      );
      const captions = await loadCaptions(result.rows.map((row) => row.id));

      return result.rows.map((row) => mapEpisodeRow(row, captions.get(row.id) ?? []));
    },
    async listEpisodeIdsByResearchItemId(researchItemId) {
      const result = await pool.query<{ id: string }>(
        "SELECT id FROM episodes WHERE research_item_id = $1 ORDER BY id",
        [researchItemId],
      );

      return result.rows.map((row) => row.id);
    },
    async getEpisodeById(id) {
      const result = await pool.query<PostgresEpisodeRow>("SELECT * FROM episodes WHERE id = $1 LIMIT 1", [id]);

      if (!result.rows[0]) {
        return undefined;
      }

      const captions = await loadCaptions([id]);

      return mapEpisodeRow(result.rows[0], captions.get(id) ?? []);
    },
    async getPublishedEpisodeById(id) {
      const result = await pool.query<PostgresEpisodeRow>(
        "SELECT * FROM episodes WHERE id = $1 AND status = 'published' LIMIT 1",
        [id],
      );

      if (!result.rows[0]) {
        return undefined;
      }

      const captions = await loadCaptions([id]);

      return mapEpisodeRow(result.rows[0], captions.get(id) ?? []);
    },
    async saveEpisode(episode) {
      await withTransaction(async (client) => {
        await client.query(
          `
            INSERT INTO episodes (
              id, research_item_id, title, description, narration_language, video_asset_id,
              video_provider, video_reference, duration_seconds, access_level, status, discipline,
              notes_en, notes_bn, editorial_brief, cover_asset_id, tags, approved_by, published_at,
              reviewed_at, review_note, removed_at, removed_by, removal_reason, created_at, updated_at, author_id
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
              $19::timestamptz, $20::timestamptz, $21, $22::timestamptz, $23, $24, $25::timestamptz, $26::timestamptz, $27
            )
            ON CONFLICT (id) DO UPDATE SET
              research_item_id = EXCLUDED.research_item_id,
              title = EXCLUDED.title,
              description = EXCLUDED.description,
              narration_language = EXCLUDED.narration_language,
              video_asset_id = EXCLUDED.video_asset_id,
              video_provider = EXCLUDED.video_provider,
              video_reference = EXCLUDED.video_reference,
              duration_seconds = EXCLUDED.duration_seconds,
              access_level = EXCLUDED.access_level,
              status = EXCLUDED.status,
              discipline = EXCLUDED.discipline,
              notes_en = EXCLUDED.notes_en,
              notes_bn = EXCLUDED.notes_bn,
              editorial_brief = EXCLUDED.editorial_brief,
              cover_asset_id = EXCLUDED.cover_asset_id,
              tags = EXCLUDED.tags,
              approved_by = EXCLUDED.approved_by,
              published_at = EXCLUDED.published_at,
              reviewed_at = EXCLUDED.reviewed_at,
              review_note = EXCLUDED.review_note,
              removed_at = EXCLUDED.removed_at,
              removed_by = EXCLUDED.removed_by,
              removal_reason = EXCLUDED.removal_reason,
              updated_at = EXCLUDED.updated_at,
              author_id = EXCLUDED.author_id
          `,
          [
            episode.id,
            episode.researchItemId,
            episode.title,
            episode.description ?? null,
            episode.narrationLanguage,
            episode.videoAssetId ?? null,
            episode.videoProvider ?? null,
            episode.videoReference ?? null,
            episode.durationSeconds ?? null,
            episode.accessLevel,
            episode.status,
            episode.discipline ?? null,
            episode.notesEn ?? null,
            episode.notesBn ?? null,
            episode.editorialBrief ?? null,
            episode.coverAssetId ?? null,
            episode.tags,
            episode.approvedBy ?? null,
            episode.publishedAt ?? null,
            episode.reviewedAt ?? null,
            episode.reviewNote ?? null,
            episode.removedAt ?? null,
            episode.removedBy ?? null,
            episode.removalReason ?? null,
            episode.createdAt,
            episode.updatedAt,
            episode.authorId ?? null,
          ],
        );

        await replaceCaptions(client, episode);
      });
    },
    async updateEpisodeIfUnchanged(episode, expectedUpdatedAt, audit) {
      return withTransaction(async (client) => {
        const result = await client.query(
          `
            UPDATE episodes
            SET research_item_id = $2,
                title = $3,
                description = $4,
                narration_language = $5,
                video_asset_id = $6,
                video_provider = $7,
                video_reference = $8,
                duration_seconds = $9,
                access_level = $10,
                status = $11,
                discipline = $12,
                notes_en = $13,
                notes_bn = $14,
                editorial_brief = $15,
                cover_asset_id = $16,
                tags = $17,
                approved_by = $18,
                published_at = $19::timestamptz,
                reviewed_at = $20::timestamptz,
                review_note = $21,
                removed_at = $22::timestamptz,
                removed_by = $23,
                removal_reason = $24,
                updated_at = $25::timestamptz,
                author_id = $26
            WHERE id = $1 AND updated_at = $27::timestamptz
          `,
          [
            episode.id,
            episode.researchItemId,
            episode.title,
            episode.description ?? null,
            episode.narrationLanguage,
            episode.videoAssetId ?? null,
            episode.videoProvider ?? null,
            episode.videoReference ?? null,
            episode.durationSeconds ?? null,
            episode.accessLevel,
            episode.status,
            episode.discipline ?? null,
            episode.notesEn ?? null,
            episode.notesBn ?? null,
            episode.editorialBrief ?? null,
            episode.coverAssetId ?? null,
            episode.tags,
            episode.approvedBy ?? null,
            episode.publishedAt ?? null,
            episode.reviewedAt ?? null,
            episode.reviewNote ?? null,
            episode.removedAt ?? null,
            episode.removedBy ?? null,
            episode.removalReason ?? null,
            episode.updatedAt,
            episode.authorId ?? null,
            expectedUpdatedAt,
          ],
        );

        if ((result.rowCount ?? 0) !== 1) {
          return false;
        }

        await replaceCaptions(client, episode);

        if (audit) {
          await insertContentAuditEvent(client, audit);
        }

        return true;
      });
    },
    async getPublishingPreference(authorId) {
      const result = await pool.query<PostgresPreferenceRow>(
        "SELECT author_id, hold_for_review, updated_at, updated_by FROM episode_publishing_preferences WHERE author_id = $1 LIMIT 1",
        [authorId],
      );

      return result.rows[0]?.hold_for_review ?? false;
    },
    async setPublishingPreference(authorId, holdForReview, updatedBy) {
      const result = await pool.query<PostgresPreferenceRow>(
        `
          INSERT INTO episode_publishing_preferences (author_id, hold_for_review, updated_by, updated_at)
          VALUES ($1, $2, $3, now())
          ON CONFLICT (author_id) DO UPDATE SET
            hold_for_review = EXCLUDED.hold_for_review,
            updated_by = EXCLUDED.updated_by,
            updated_at = EXCLUDED.updated_at
          RETURNING author_id, hold_for_review, updated_at, updated_by
        `,
        [authorId, holdForReview, updatedBy],
      );

      return mapPreferenceRow(result.rows[0]);
    },
    async getPublishingPreferenceRecord(authorId) {
      const result = await pool.query<PostgresPreferenceRow>(
        "SELECT author_id, hold_for_review, updated_at, updated_by FROM episode_publishing_preferences WHERE author_id = $1 LIMIT 1",
        [authorId],
      );

      return result.rows[0] ? mapPreferenceRow(result.rows[0]) : undefined;
    },
    async listExpiredTrash(cutoff) {
      const result = await pool.query<PostgresEpisodeRow>(
        `
          SELECT * FROM episodes
          WHERE status = 'removed'
            AND removed_by = author_id
            AND removed_at <= $1::timestamptz
          ORDER BY removed_at ASC, id ASC
          LIMIT $2
        `,
        [cutoff, EPISODE_LIST_LIMIT],
      );
      const captions = await loadCaptions(result.rows.map((row) => row.id));

      return result.rows.map((row) => mapEpisodeRow(row, captions.get(row.id) ?? []));
    },
    async purgeEpisode(id) {
      const result = await pool.query("DELETE FROM episodes WHERE id = $1", [id]);

      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function getPostgresEpisodeRepository(): EpisodeRepository {
  if (!globalThis.__okkhorPostgresEpisodeRepository) {
    globalThis.__okkhorPostgresEpisodeRepository = createPostgresEpisodeRepository(getPool());
  }

  return globalThis.__okkhorPostgresEpisodeRepository;
}
