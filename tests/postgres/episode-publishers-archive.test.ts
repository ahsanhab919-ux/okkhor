import { afterAll, describe, expect, it } from "vitest";

import { closeSharedPostgresPool, getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("episode_publishers archive", () => {
  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }
    await closeSharedPostgresPool();
  });

  it("keeps an archive table and no live episode_publishers table", async () => {
    const pool = getSharedPostgresPool();
    const { rows } = await pool.query<{ live: string | null; archive: string | null }>(
      `SELECT to_regclass('public.episode_publishers')::text AS live,
              to_regclass('public.episode_publishers_archive')::text AS archive`,
    );

    expect(rows[0].live).toBeNull();
    expect(rows[0].archive).toBe("episode_publishers_archive");

    const { rows: security } = await pool.query<{ relrowsecurity: boolean }>(
      `SELECT c.relrowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = 'episode_publishers_archive'`,
    );
    expect(security[0]?.relrowsecurity).toBe(true);
  });
});