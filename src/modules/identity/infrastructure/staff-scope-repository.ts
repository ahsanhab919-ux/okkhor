import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { isStaffScope, type StaffScope } from "@/src/modules/identity/domain/staff-scopes";

/**
 * One row of `auth_staff_scope_grants` (spec §3.3). `grantedBy`/`grantedAt` make "who gave this admin
 * finance access, and when" a query rather than a guess.
 */
export type StaffScopeGrant = {
  userId: string;
  scope: StaffScope;
  grantedBy: string;
  grantedAt?: string;
};

export type StaffScopeRepository = {
  listScopesByUserId(userId: string): Promise<StaffScopeGrant[]>;
  grantScope(grant: { userId: string; scope: StaffScope; grantedBy: string }): Promise<void>;
  revokeScope(userId: string, scope: StaffScope): Promise<void>;
  /** Set the whole scope set for one admin — the shape the owner console's save uses (spec §6.4). */
  replaceScopes(userId: string, scopes: StaffScope[], grantedBy: string): Promise<void>;
};

export function createMemoryStaffScopeRepository(): StaffScopeRepository {
  const grants = new Map<string, StaffScopeGrant[]>();

  return {
    async listScopesByUserId(userId) {
      return [...(grants.get(userId) ?? [])]
        .filter((entry) => isStaffScope(entry.scope))
        .sort((a, b) => a.scope.localeCompare(b.scope));
    },

    async grantScope(grant) {
      if (!isStaffScope(grant.scope)) return;
      const existing = grants.get(grant.userId) ?? [];
      const index = existing.findIndex((entry) => entry.scope === grant.scope);

      if (index === -1) {
        existing.push({ ...grant, grantedAt: new Date().toISOString() });
      } else {
        existing[index] = { ...existing[index], grantedBy: grant.grantedBy };
      }

      grants.set(grant.userId, existing);
    },

    async revokeScope(userId, scope) {
      grants.set(userId, (grants.get(userId) ?? []).filter((entry) => entry.scope !== scope));
    },

    async replaceScopes(userId, scopes, grantedBy) {
      const accepted = Array.from(new Set(scopes.filter(isStaffScope))).sort((a, b) =>
        a.localeCompare(b),
      );
      grants.set(
        userId,
        accepted.map((scope) => ({ userId, scope, grantedBy, grantedAt: new Date().toISOString() })),
      );
    },
  };
}

/**
 * The Postgres driver. A scope outside the catalogue is dropped rather than written, so a bug in a
 * caller can never make the `CHECK` constraint abort an owner's whole save.
 */
export function createPostgresStaffScopeRepository(): StaffScopeRepository {
  return {
    async listScopesByUserId(userId) {
      const result = await getSharedPostgresPool().query(
        `SELECT user_id, scope, granted_by, granted_at
           FROM auth_staff_scope_grants
          WHERE user_id = $1
          ORDER BY scope`,
        [userId],
      );

      return result.rows
        .filter((row) => isStaffScope(row.scope))
        .map((row) => ({
          userId: row.user_id,
          scope: row.scope as StaffScope,
          grantedBy: row.granted_by,
          grantedAt:
            row.granted_at instanceof Date
              ? row.granted_at.toISOString()
              : row.granted_at
                ? String(row.granted_at)
                : undefined,
        }));
    },

    async grantScope({ userId, scope, grantedBy }) {
      if (!isStaffScope(scope)) return;

      await getSharedPostgresPool().query(
        `INSERT INTO auth_staff_scope_grants (user_id, scope, granted_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, scope) DO UPDATE SET granted_by = EXCLUDED.granted_by, granted_at = now()`,
        [userId, scope, grantedBy],
      );
    },

    async revokeScope(userId, scope) {
      await getSharedPostgresPool().query(
        `DELETE FROM auth_staff_scope_grants WHERE user_id = $1 AND scope = $2`,
        [userId, scope],
      );
    },

    async replaceScopes(userId, scopes, grantedBy) {
      const accepted = Array.from(new Set(scopes.filter(isStaffScope)));
      const client = await getSharedPostgresPool().connect();

      try {
        await client.query("BEGIN");
        await client.query(`SELECT pg_advisory_xact_lock(hashtext('staff_scopes:' || $1))`, [userId]);
        await client.query(`DELETE FROM auth_staff_scope_grants WHERE user_id = $1`, [userId]);

        for (const scope of accepted) {
          await client.query(
            `INSERT INTO auth_staff_scope_grants (user_id, scope, granted_by) VALUES ($1, $2, $3)`,
            [userId, scope, grantedBy],
          );
        }

        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

let shared: StaffScopeRepository | undefined;

/**
 * The composition root's single instance. The driver is selected exactly as `getAuthRepository`
 * selects its own, so a unit suite gets the memory driver and the running stack gets the Postgres one
 * — without this, `auth-service`'s owner mutations would reach for a pool under vitest.
 */
export function getStaffScopeRepository(): StaffScopeRepository {
  const driver = process.env.AUTH_STORAGE_DRIVER;

  if (
    driver === "memory" ||
    (driver !== "postgres" &&
      (process.env.NODE_ENV === "test" || process.env.NEXT_PHASE === "phase-production-build"))
  ) {
    shared ??= createMemoryStaffScopeRepository();

    return shared;
  }

  shared ??= createPostgresStaffScopeRepository();

  return shared;
}

/** Test seam mirroring `resetAuthStoreForTesting()` — drops the shared instance between tests. */
export function resetStaffScopeRepositoryForTesting(): void {
  shared = undefined;
}
