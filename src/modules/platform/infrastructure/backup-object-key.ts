/**
 * Names the object that holds a `pg_dump` for the off-site DR backup (Phase P3).
 *
 * Keys are deterministic and date-partitioned so the R2 lifecycle rule can expire
 * `db-backups/` objects on a fixed schedule:
 *
 *   db-backups/<database>/<YYYY>/<MM>/<database>-<YYYYMMDDTHHMMSSZ>.dump
 */
const PREFIX = "db-backups";

export function buildBackupObjectKey({ database, at }: { database: string; at: Date }): string {
  const iso = at.toISOString();
  const stamp = iso.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const [year, month] = iso.slice(0, 10).split("-");
  return `${PREFIX}/${database}/${year}/${month}/${database}-${stamp}.dump`;
}

export function isBackupObjectKey(key: string): boolean {
  return new RegExp(`^${PREFIX}/[^/]+/\\d{4}/\\d{2}/[^/]+\\.dump$`).test(key);
}
