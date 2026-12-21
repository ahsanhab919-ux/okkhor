import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const SINGLETON_ID = "default";

function hasPostgresDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

let memorySpotlightDiscipline: string | null = null;

/**
 * Reads the admin-promoted discipline for the Watch Spotlight (`null` means Auto).
 * Falls back gracefully to `null` when Postgres is unavailable or the table is not yet migrated.
 */
export async function getWatchSpotlightDiscipline(): Promise<string | null> {
  if (!hasPostgresDatabaseUrl()) {
    return memorySpotlightDiscipline;
  }

  try {
    const pool = getSharedPostgresPool();
    const result = await pool.query<{ spotlight_discipline: string | null }>(
      `
        SELECT spotlight_discipline
        FROM watch_editorial_settings
        WHERE id = $1
        LIMIT 1
      `,
      [SINGLETON_ID],
    );

    const value = result.rows[0]?.spotlight_discipline?.trim();
    return value ? value : null;
  } catch {
    return memorySpotlightDiscipline;
  }
}

/**
 * Sets or clears (`null` = Auto) the admin-promoted discipline for the Watch Spotlight.
 */
export async function setWatchSpotlightDiscipline(
  discipline: string | null,
  updatedBy?: string,
): Promise<string | null> {
  const normalized = discipline?.trim() ? discipline.trim().slice(0, 80) : null;

  if (!hasPostgresDatabaseUrl()) {
    memorySpotlightDiscipline = normalized;
    return normalized;
  }

  const pool = getSharedPostgresPool();
  const result = await pool.query<{ spotlight_discipline: string | null }>(
    `
      INSERT INTO watch_editorial_settings (id, spotlight_discipline, updated_at, updated_by)
      VALUES ($1, $2, now(), $3)
      ON CONFLICT (id) DO UPDATE SET
        spotlight_discipline = EXCLUDED.spotlight_discipline,
        updated_at = EXCLUDED.updated_at,
        updated_by = EXCLUDED.updated_by
      RETURNING spotlight_discipline
    `,
    [SINGLETON_ID, normalized, updatedBy ?? null],
  );

  memorySpotlightDiscipline = result.rows[0]?.spotlight_discipline ?? null;
  return memorySpotlightDiscipline;
}
