import type { Pool } from "pg";

import { TRANSCODE_MAX_ATTEMPTS } from "@/src/modules/media/domain/transcode-types";
import { getTranscodeJobsRepository } from "@/src/modules/media/infrastructure/transcode-jobs-repository";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

/**
 * Regression cover for the `timestamptz` write paths of the transcode-queue repository. The
 * `completed_at = CASE WHEN … THEN $n ELSE NULL END` branches previously let Postgres infer the
 * parameter as `text`, which fails against the normalised `timestamptz` column (originally a
 * standalone timestamp-normalisation migration, now folded into the baseline at
 * `supabase/migrations`). Seeding running rows directly and driving `reclaimExpired`/`markFailed`
 * pins those paths without depending on queue ordering.
 */
describe.skipIf(!HAS_POSTGRES)("postgres transcode jobs repository", () => {
  let pool: Pool;
  const created: string[] = [];

  async function seedRunningJob(attempts: number, startedAt: string): Promise<string> {
    const id = crypto.randomUUID();
    created.push(id);

    await pool.query(
      `INSERT INTO media_transcode_jobs
         (id, asset_id, source_key, output_prefix, status, attempts, error, created_at, updated_at, started_at, completed_at)
       VALUES ($1, $2, $3, $4, 'running', $5, NULL, $6, $6, $6, NULL)`,
      [id, crypto.randomUUID(), "media/test/source.mp4", "media/test/hls", attempts, startedAt],
    );

    return id;
  }

  beforeAll(() => {
    process.env.MEDIA_STORAGE_DRIVER = "postgres";
    pool = getSharedPostgresPool();
  });

  afterAll(async () => {
    if (created.length > 0) {
      await pool.query("DELETE FROM media_transcode_jobs WHERE id = ANY($1::text[])", [created]);
    }

    delete process.env.MEDIA_STORAGE_DRIVER;
    await closeSharedPostgresPool();
  });

  it("reclaims a lease-expired running job and requeues it", async () => {
    const repository = getTranscodeJobsRepository();
    const id = await seedRunningJob(0, "2026-01-01T00:00:00.000Z");

    const reclaimed = await repository.reclaimExpired(
      "2026-01-01T02:00:00.000Z",
      "2026-01-01T01:00:00.000Z",
    );

    expect(reclaimed).toBeGreaterThanOrEqual(1);

    const stored = await repository.getJobById(id);

    expect(stored?.status).toBe("queued");
    expect(stored?.attempts).toBe(1);
    expect(stored?.error).toBe("Transcode worker lease expired.");
    expect(stored?.startedAt).toBeUndefined();
  });

  it("stamps completed_at when a stranded job reaches the attempt ceiling", async () => {
    const repository = getTranscodeJobsRepository();
    const id = await seedRunningJob(TRANSCODE_MAX_ATTEMPTS - 1, "2026-01-01T00:00:00.000Z");

    await repository.reclaimExpired("2026-01-01T02:00:00.000Z", "2026-01-01T01:00:00.000Z");

    const stored = await repository.getJobById(id);

    expect(stored?.status).toBe("failed");
    expect(stored?.attempts).toBe(TRANSCODE_MAX_ATTEMPTS);
    expect(stored?.completedAt).toBeDefined();
  });

  it("stamps completed_at when a job fails at the attempt ceiling", async () => {
    const repository = getTranscodeJobsRepository();
    const id = await seedRunningJob(TRANSCODE_MAX_ATTEMPTS - 1, "2026-01-01T00:00:00.000Z");

    await repository.markFailed(id, "ffmpeg exploded", "2026-01-01T02:00:00.000Z");

    const stored = await repository.getJobById(id);

    expect(stored?.status).toBe("failed");
    expect(stored?.attempts).toBe(TRANSCODE_MAX_ATTEMPTS);
    expect(stored?.completedAt).toBeDefined();
  });
});
