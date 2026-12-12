import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import type { ContentAuditRecord } from "@/src/modules/audit/domain/audit-types";
import { getPostgresContentRepository } from "@/src/modules/content/infrastructure/postgres-content-repository";
import { getPostgresEpisodeRepository } from "@/src/modules/episodes/infrastructure/postgres-episode-repository";
import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import { closeSharedPostgresPool, getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("episode state change and audit commit together", () => {
  const authorId = `audit-author-${randomUUID()}`;
  const contentId = `audit-item-${randomUUID()}`;
  const episodeId = randomUUID();
  const suffix = Date.now().toString().slice(-6);

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    // The ledger rejects DELETE. The row is keyed by this run's episode id and can stay.
    await pool.query(`DELETE FROM episodes WHERE id = $1::uuid`, [episodeId]);
    await pool.query(`DELETE FROM content_items WHERE id = $1`, [contentId]);
    await pool.query(`DELETE FROM auth_users WHERE id = $1`, [authorId]);
    await closeSharedPostgresPool();
  });

  it("rolls the episode write back when the audit insert fails, and commits both when it succeeds", async () => {
    const now = new Date().toISOString();
    await getPostgresAuthRepository().createUser({
      id: authorId,
      email: `audit-${suffix}@pg.example.com`,
      emailVerifiedAt: now,
      phoneNumber: `+8801912${suffix}`,
      displayName: "Audit Author",
      locale: "en-BD",
      roles: ["learner", "scholar"],
      accountKind: "member",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "hash",
    });
    await getPostgresContentRepository().createItem({
      id: contentId,
      title: "Audit transaction paper",
      abstract: "A paper used only to satisfy the episode foreign key.",
      summaryBn: "অডিট লেনদেনের জন্য একটি গবেষণা।",
      sourceLanguage: "en",
      tags: ["audit"],
      status: "draft",
      authorId,
      createdAt: now,
      updatedAt: now,
    });

    const episodeRepo = getPostgresEpisodeRepository();
    await episodeRepo.saveEpisode({
      id: episodeId,
      researchItemId: contentId,
      authorId,
      title: "Original title",
      narrationLanguage: "en",
      accessLevel: "free",
      status: "draft",
      tags: [],
      captionTracks: [],
      createdAt: now,
      updatedAt: now,
    });

    const broken: ContentAuditRecord = {
      id: randomUUID(),
      entityType: "episode",
      entityId: episodeId,
      action: "not-an-action" as ContentAuditRecord["action"],
      actorId: authorId,
      details: {},
      createdAt: now,
    };
    const renamed = {
      ...(await episodeRepo.getEpisodeById(episodeId))!,
      title: "Should roll back",
      updatedAt: new Date().toISOString(),
    };

    await expect(
      episodeRepo.updateEpisodeIfUnchanged(renamed, now, broken),
    ).rejects.toThrow();

    expect((await episodeRepo.getEpisodeById(episodeId))?.title).toBe("Original title");
    const { rows: afterRollback } = await getSharedPostgresPool().query(
      `SELECT count(*)::int AS total FROM content_audit_events WHERE entity_id = $1`,
      [episodeId],
    );
    expect(afterRollback[0].total).toBe(0);

    const publishedAt = new Date().toISOString();
    const current = (await episodeRepo.getEpisodeById(episodeId))!;
    const published = {
      ...current,
      title: "Published together",
      status: "published" as const,
      videoProvider: "url",
      videoReference: "https://example.com/video.mp4",
      durationSeconds: 15,
      discipline: "oceanography",
      notesEn: "English notes for the publish check.",
      notesBn: "বাংলা নোট।",
      approvedBy: authorId,
      publishedAt,
      reviewedAt: publishedAt,
      updatedAt: publishedAt,
    };
    const audit: ContentAuditRecord = {
      id: randomUUID(),
      entityType: "episode",
      entityId: episodeId,
      action: "episode.published",
      actorId: authorId,
      details: { title: published.title, status: "published" },
      createdAt: publishedAt,
    };

    expect(await episodeRepo.updateEpisodeIfUnchanged(published, current.updatedAt, audit)).toBe(true);

    expect((await episodeRepo.getEpisodeById(episodeId))?.status).toBe("published");
    const { rows: afterCommit } = await getSharedPostgresPool().query(
      `SELECT action FROM content_audit_events WHERE entity_id = $1`,
      [episodeId],
    );
    expect(afterCommit.map((row) => row.action)).toEqual(["episode.published"]);
  });
});
