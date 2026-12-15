import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import { getPostgresContentRepository } from "@/src/modules/content/infrastructure/postgres-content-repository";
import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import { closeSharedPostgresPool, getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("content item state change and audit commit together", () => {
  const authorId = `audit-item-author-${randomUUID()}`;
  const contentId = `audit-item-${randomUUID()}`;
  const suffix = Date.now().toString().slice(-6);

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    // The ledger rejects DELETE. The row is keyed by this run's item id and can stay.
    await pool.query(`DELETE FROM content_items WHERE id = $1`, [contentId]);
    await pool.query(`DELETE FROM auth_users WHERE id = $1`, [authorId]);
    await closeSharedPostgresPool();
  });

  it("rolls the item write back when the audit insert fails, and commits both when it succeeds", async () => {
    const now = new Date().toISOString();
    await getPostgresAuthRepository().createUser({
      id: authorId,
      email: `audit-item-${suffix}@pg.example.com`,
      emailVerifiedAt: now,
      phoneNumber: `+8801913${suffix}`,
      displayName: "Audit Item Author",
      locale: "en-BD",
      roles: ["learner", "scholar"],
      accountKind: "member",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "hash",
    });

    const repo = getPostgresContentRepository();
    await repo.createItem({
      id: contentId,
      title: "Original title",
      abstract: "A paper used only to exercise the audit transaction.",
      summaryBn: "অডিট লেনদেনের জন্য একটি গবেষণা।",
      sourceLanguage: "en",
      tags: ["audit"],
      status: "draft",
      authorId,
      createdAt: now,
      updatedAt: now,
    });

    const broken: ContentAuditRecord = {
      id: randomUUID(),
      entityType: "content_item",
      entityId: contentId,
      action: "not-an-action" as ContentAuditRecord["action"],
      actorId: authorId,
      details: {},
      createdAt: now,
    };
    const retitled = {
      ...(await repo.getItemById(contentId))!,
      title: "Should roll back",
      updatedAt: new Date().toISOString(),
    };

    await expect(repo.updateItemIfUnchanged(retitled, now, undefined, broken)).rejects.toThrow();

    expect((await repo.getItemById(contentId))?.title).toBe("Original title");
    const { rows: afterRollback } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM content_audit_events WHERE entity_id = $1`,
      [contentId],
    );
    expect(afterRollback[0].total).toBe(0);

    const publishedAt = new Date().toISOString();
    const current = (await repo.getItemById(contentId))!;
    const published = {
      ...current,
      status: "published" as const,
      publishedAt,
      reviewedAt: publishedAt,
      reviewedBy: authorId,
      updatedAt: publishedAt,
    };
    const audit: ContentAuditRecord = {
      id: randomUUID(),
      entityType: "content_item",
      entityId: contentId,
      action: "content_item.published",
      actorId: authorId,
      details: { title: published.title, status: "published" },
      createdAt: publishedAt,
    };

    expect(await repo.updateItemIfUnchanged(published, current.updatedAt, undefined, audit)).toBe(true);

    expect((await repo.getItemById(contentId))?.status).toBe("published");
    const { rows: afterCommit } = await getSharedPostgresPool().query(
      `SELECT action FROM content_audit_events WHERE entity_id = $1`,
      [contentId],
    );
    expect(afterCommit.map((row) => row.action)).toEqual(["content_item.published"]);
  });
});
