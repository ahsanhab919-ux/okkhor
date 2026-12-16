import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import { createPostgresStaffScopeRepository } from "@/src/modules/identity/infrastructure/staff-scope-repository";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";
import {
  closeSharedPostgresPool,
  getSharedPostgresPool,
} from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("real PostgreSQL staff scope-grant repository", () => {
  const adminId = `pg-scope-admin-${randomUUID()}`;
  const ownerId = `pg-scope-owner-${randomUUID()}`;
  const repository = createPostgresStaffScopeRepository();

  beforeAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const now = new Date().toISOString();
    const auth = getPostgresAuthRepository();

    // `auth_staff_scope_grants` FK-references `auth_users` for both `user_id` and `granted_by`, so the
    // suite seeds the two staff rows the grants point at. Both are admins (not owners) to stay clear
    // of the single-owner partial unique index.
    await auth.createUser({
      id: adminId,
      email: `scope-admin-${randomUUID()}@pg.example.com`,
      displayName: "Scope Admin",
      locale: "bn-BD",
      roles: ["learner"],
      accountKind: "staff",
      staffTier: "admin",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "hash",
    });

    await auth.createUser({
      id: ownerId,
      email: `scope-granter-${randomUUID()}@pg.example.com`,
      displayName: "Scope Granter",
      locale: "bn-BD",
      roles: ["learner"],
      accountKind: "staff",
      staffTier: "admin",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "hash",
    });
  });

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    // The grants cascade from the user rows, but delete them first so the intent is explicit.
    await pool.query("DELETE FROM auth_staff_scope_grants WHERE user_id = ANY($1::text[])", [
      [adminId, ownerId],
    ]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [[adminId, ownerId]]);
    await closeSharedPostgresPool();
  });

  it("upserts on conflict so a re-grant neither duplicates nor leaves the old grantor", async () => {
    await repository.grantScope({ userId: adminId, scope: "content-review", grantedBy: ownerId });
    await repository.grantScope({ userId: adminId, scope: "content-review", grantedBy: adminId });

    const grants = await repository.listScopesByUserId(adminId);

    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({
      userId: adminId,
      scope: "content-review",
      grantedBy: adminId,
    });
    expect(grants[0]?.grantedAt).toBeTruthy();
  });

  it("revokes one scope without disturbing the rest of the set", async () => {
    await repository.grantScope({ userId: adminId, scope: "moderation", grantedBy: ownerId });
    await repository.revokeScope(adminId, "content-review");

    expect(await repository.listScopesByUserId(adminId)).toEqual([
      expect.objectContaining({ scope: "moderation" }),
    ]);
  });

  it("replaces the whole set transactionally and drops a scope outside the catalogue", async () => {
    await repository.replaceScopes(adminId, ["finance", "analytics-viewer"], ownerId);
    expect(await repository.listScopesByUserId(adminId)).toEqual([
      expect.objectContaining({ scope: "analytics-viewer" }),
      expect.objectContaining({ scope: "finance" }),
    ]);

    // An out-of-catalogue value (a caller bug the type system cannot see at runtime) is filtered out
    // rather than handed to the `CHECK`, so the owner's whole save never aborts.
    await repository.replaceScopes(
      adminId,
      ["finance", "not-a-real-scope" as unknown as StaffScope],
      ownerId,
    );
    expect(await repository.listScopesByUserId(adminId)).toEqual([
      expect.objectContaining({ scope: "finance" }),
    ]);

    await repository.replaceScopes(adminId, [], ownerId);
    expect(await repository.listScopesByUserId(adminId)).toEqual([]);
  });

  it("returns an empty set for an admin who holds no scopes", async () => {
    expect(await repository.listScopesByUserId(ownerId)).toEqual([]);
  });
});
