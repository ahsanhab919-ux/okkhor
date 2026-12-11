import type { Pool, PoolClient } from "pg";

import {
  MEDIA_ASSET_KINDS,
  MEDIA_BATCH_STATUSES,
  type MediaAsset,
  type MediaAssetKind,
  type MediaAssetStatus,
  type MediaBatch,
  type MediaBatchStatus,
  type MediaBatchSummary,
  type MediaRepository,
} from "@/src/modules/media/domain/media-types";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

type PostgresMediaBatchRow = {
  id: string;
  owner_id: string;
  label: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
  published_at: Date | string | null;
  asset_count?: number;
  uploaded_count?: number;
};

type PostgresMediaAssetRow = {
  id: string;
  batch_id: string;
  filename: string;
  content_type: string;
  size_bytes: string | number;
  object_key: string;
  kind: string;
  tags: string[];
  status: string;
  created_at: Date | string;
  uploaded_at: Date | string | null;
};

const ASSET_STATUSES: readonly MediaAssetStatus[] = ["pending", "uploaded", "failed"];

/** Narrows a stored batch status string to the union; an unknown value reads back as `draft`. */
function mapBatchStatus(status: string): MediaBatchStatus {
  return (MEDIA_BATCH_STATUSES as readonly string[]).includes(status) ? (status as MediaBatchStatus) : "draft";
}

/** Narrows a stored asset status string to the union; an unknown value reads back as `pending`. */
function mapAssetStatus(status: string): MediaAssetStatus {
  return (ASSET_STATUSES as readonly string[]).includes(status) ? (status as MediaAssetStatus) : "pending";
}

/** Narrows a stored asset kind string to the union; an unknown value reads back as `other`. */
function mapAssetKind(kind: string): MediaAssetKind {
  return (MEDIA_ASSET_KINDS as readonly string[]).includes(kind) ? (kind as MediaAssetKind) : "other";
}

declare global {
  var __okkhorPostgresMediaRepository: MediaRepository | undefined;
}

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

function mapBatchRow(row: PostgresMediaBatchRow): MediaBatch {
  return {
    id: row.id,
    ownerId: row.owner_id,
    label: row.label,
    status: mapBatchStatus(row.status),
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
    publishedAt: toIso(row.published_at),
  };
}

function mapBatchSummaryRow(row: PostgresMediaBatchRow): MediaBatchSummary {
  return {
    ...mapBatchRow(row),
    assetCount: Number(row.asset_count ?? 0),
    uploadedCount: Number(row.uploaded_count ?? 0),
  };
}

function mapAssetRow(row: PostgresMediaAssetRow): MediaAsset {
  return {
    id: row.id,
    batchId: row.batch_id,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    objectKey: row.object_key,
    kind: mapAssetKind(row.kind),
    tags: row.tags,
    status: mapAssetStatus(row.status),
    createdAt: toIsoRequired(row.created_at),
    uploadedAt: toIso(row.uploaded_at),
  };
}

function getPool() {
  return getSharedPostgresPool();
}

const BATCH_COLUMNS = `id, owner_id, label, status, created_at, updated_at, published_at`;
const ASSET_COLUMNS = `id, batch_id, filename, content_type, size_bytes, object_key, kind, tags, status, created_at, uploaded_at`;

function createPostgresMediaRepository(pool: Pool): MediaRepository {
  async function insertAsset(client: PoolClient, asset: MediaAsset) {
    await client.query(
      `
        INSERT INTO media_assets (${ASSET_COLUMNS})
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
      `,
      [
        asset.id,
        asset.batchId,
        asset.filename,
        asset.contentType,
        asset.sizeBytes,
        asset.objectKey,
        asset.kind,
        JSON.stringify(asset.tags),
        asset.status,
        asset.createdAt,
        asset.uploadedAt ?? null,
      ],
    );
  }

  return {
    async createBatch(batch, assets) {
      const client = await pool.connect();

      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO media_batches (${BATCH_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [batch.id, batch.ownerId, batch.label, batch.status, batch.createdAt, batch.updatedAt, batch.publishedAt ?? null],
        );

        for (const asset of assets) {
          await insertAsset(client, asset);
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    },
    async getBatchById(id) {
      const result = await pool.query<PostgresMediaBatchRow>(
        `SELECT ${BATCH_COLUMNS} FROM media_batches WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapBatchRow(result.rows[0]) : undefined;
    },
    async listBatches(limit) {
      const result = await pool.query<PostgresMediaBatchRow>(
        `
          SELECT ${BATCH_COLUMNS.split(", ")
            .map((column) => `b.${column}`)
            .join(", ")},
                 count(a.id)::int AS asset_count,
                 count(a.id) FILTER (WHERE a.status = 'uploaded')::int AS uploaded_count
          FROM media_batches b
          LEFT JOIN media_assets a ON a.batch_id = b.id
          GROUP BY b.id
          ORDER BY b.created_at DESC, b.id DESC
          LIMIT $1
        `,
        [limit],
      );

      return result.rows.map(mapBatchSummaryRow);
    },
    async listAssetsByBatchId(batchId) {
      const result = await pool.query<PostgresMediaAssetRow>(
        `SELECT ${ASSET_COLUMNS} FROM media_assets WHERE batch_id = $1 ORDER BY created_at ASC, id ASC`,
        [batchId],
      );

      return result.rows.map(mapAssetRow);
    },
    async getAssetById(id) {
      const result = await pool.query<PostgresMediaAssetRow>(
        `SELECT ${ASSET_COLUMNS} FROM media_assets WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapAssetRow(result.rows[0]) : undefined;
    },
    async updateAsset(asset) {
      await pool.query(
        `
          UPDATE media_assets
          SET filename = $2,
              content_type = $3,
              size_bytes = $4,
              object_key = $5,
              kind = $6,
              tags = $7::jsonb,
              status = $8,
              created_at = $9,
              uploaded_at = $10
          WHERE id = $1
        `,
        [
          asset.id,
          asset.filename,
          asset.contentType,
          asset.sizeBytes,
          asset.objectKey,
          asset.kind,
          JSON.stringify(asset.tags),
          asset.status,
          asset.createdAt,
          asset.uploadedAt ?? null,
        ],
      );
    },
    async updateBatchIfUnchanged(batch, expectedUpdatedAt) {
      const result = await pool.query(
        `
          UPDATE media_batches
          SET owner_id = $2,
              label = $3,
              status = $4,
              created_at = $5,
              updated_at = $6,
              published_at = $7
          WHERE id = $1 AND updated_at = $8
        `,
        [
          batch.id,
          batch.ownerId,
          batch.label,
          batch.status,
          batch.createdAt,
          batch.updatedAt,
          batch.publishedAt ?? null,
          expectedUpdatedAt,
        ],
      );

      return (result.rowCount ?? 0) === 1;
    },
  };
}

export function getPostgresMediaRepository(): MediaRepository {
  if (!globalThis.__okkhorPostgresMediaRepository) {
    globalThis.__okkhorPostgresMediaRepository = createPostgresMediaRepository(getPool());
  }

  return globalThis.__okkhorPostgresMediaRepository;
}
