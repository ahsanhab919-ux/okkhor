import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { getPostgresAnnouncementRepository } from "@/src/modules/communications/infrastructure/postgres-announcement-repository";
import { getPostgresContentRepository } from "@/src/modules/content/infrastructure/postgres-content-repository";
import { getPostgresEpisodeRepository } from "@/src/modules/episodes/infrastructure/postgres-episode-repository";
import { getPostgresAuthRepository } from "@/src/modules/identity/infrastructure/postgres-auth-repository";
import { closeSharedPostgresPool, getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { getPostgresSearchRepository } from "@/src/modules/search/infrastructure/postgres-search-repository";
import { TaskError } from "@/src/modules/tasks/domain/task-schemas";
import { getPostgresTaskRepository } from "@/src/modules/tasks/infrastructure/postgres-task-repository";

const HAS_POSTGRES = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_POSTGRES)("real PostgreSQL repositories integration", () => {
  const scholarId = `pg-scholar-${randomUUID()}`;
  const adminId = `pg-admin-${randomUUID()}`;
  const contentId = `pg-item-${randomUUID()}`;
  const episodeId = randomUUID();
  const taskId = `pg-task-${randomUUID()}`;
  const suffix = Date.now().toString().slice(-6);
  const scholarEmail = `scholar-${suffix}@pg.example.com`;
  const adminEmail = `admin-${suffix}@pg.example.com`;
  const scholarPhone = `+8801712${suffix}`;
  const adminPhone = `+8801812${suffix}`;
  // Rows for the list-ceiling test. Each seeded list gets one row more than the 200-row ceiling, so
  // the last (oldest) row is the one a bounded read must drop. The episode, announcement, and
  // review-queue reads are bounded; the authoring content read stays whole. A `LIKE` prefix keeps
  // cleanup scoped.
  const capRun = randomUUID();
  const capAuthorId = `pg-cap-author-${capRun}`;
  const capIdPrefix = `pg-cap-${capRun}-`;
  const CAP_ROWS = 201;

  afterAll(async () => {
    if (!HAS_POSTGRES) {
      return;
    }

    const pool = getSharedPostgresPool();
    // Scope every delete to the rows this suite created so the cleanup never touches seeded or
    // concurrently-written data. episodes.approved_by, episode_publishing_preferences.author_id and
    // membership_payments.user_id reference auth_users, and episodes.research_item_id references
    // content_items, all without ON DELETE, so the dependents must be removed before the rows they
    // point at.
    const userIds = [scholarId, adminId, "pg-user-1"];

    await pool.query("DELETE FROM episode_publishing_preferences WHERE author_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM episodes WHERE id = $1::uuid", [episodeId]);
    await pool.query("DELETE FROM content_items WHERE id = $1::text", [contentId]);
    await pool.query("DELETE FROM episodes WHERE research_item_id LIKE $1", [`${capIdPrefix}%`]);
    await pool.query("DELETE FROM content_items WHERE id LIKE $1", [`${capIdPrefix}%`]);
    await pool.query("DELETE FROM announcements WHERE id LIKE $1", [`${capIdPrefix}%`]);
    await pool.query("DELETE FROM membership_payments WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM memberships WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_verification_codes WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_devices WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_sessions WHERE user_id = ANY($1::text[])", [userIds]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [userIds]);
  });

  it("persists users and filters scholars via GIN-indexed JSONB roles query", async () => {
    const authRepo = getPostgresAuthRepository();
    const now = new Date().toISOString();

    await authRepo.createUser({
      id: scholarId,
      email: scholarEmail,
      emailVerifiedAt: now,
      phoneNumber: scholarPhone,
      displayName: "Dr. Postgres Scholar",
      locale: "bn-BD",
      roles: ["learner", "scholar"],
      accountKind: "member",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    await authRepo.createUser({
      id: adminId,
      email: adminEmail,
      emailVerifiedAt: now,
      phoneNumber: adminPhone,
      displayName: "Pure Admin Account",
      locale: "en-BD",
      roles: [],
      accountKind: "staff",
      staffTier: "admin",
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    const fetched = await authRepo.getUserByEmail(scholarEmail);
    expect(fetched?.id).toBe(scholarId);

    const byPhone = await authRepo.getUserByPhone(scholarPhone);
    expect(byPhone?.id).toBe(scholarId);

    const scholars = await authRepo.listUsersByRole("scholar", { limit: 50 });
    expect(scholars.some((u) => u.id === scholarId)).toBe(true);
    expect(scholars.some((u) => u.id === adminId)).toBe(false);
  });

  it("round-trips a verification code through PostgresAuthRepository", async () => {
    const authRepo = getPostgresAuthRepository();
    const now = new Date().toISOString();
    const codeId = `pg-code-${randomUUID()}`;

    await authRepo.createVerificationCode({
      id: codeId,
      userId: scholarId,
      purpose: "email_verify",
      destination: scholarEmail,
      codeHash: "code-hash",
      createdAt: now,
      expiresAt: now,
    });

    const latest = await authRepo.getLatestVerificationCode(scholarId, "email_verify");
    expect(latest?.id).toBe(codeId);

    const byHash = await authRepo.getVerificationCodeByHash("code-hash", "email_verify");
    expect(byHash?.id).toBe(codeId);
  });

  it("persists published research items and searches them via PostgresSearchRepository", async () => {
    const contentRepo = getPostgresContentRepository();
    const searchRepo = getPostgresSearchRepository();
    const now = new Date().toISOString();

    await contentRepo.createItem({
      id: contentId,
      title: "Deltaic Sedimentology & River Hydraulics",
      abstract: "Empirical survey of Padma basin sediment transport.",
      summaryBn: "পদ্মা অববাহিকার পলি পরিবহনের গবেষণামূলক সারসংক্ষেপ।",
      sourceLanguage: "en",
      tags: ["hydrology", "bengal"],
      status: "published",
      authorId: scholarId,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const published = await contentRepo.listPublishedItems({ limit: 50 });
    expect(published.items.some((item) => item.id === contentId)).toBe(true);

    const scoped = await contentRepo.listItems({ kind: "author", authorId: scholarId });
    expect(scoped.some((item) => item.id === contentId)).toBe(true);
    expect(scoped.every((item) => item.authorId === scholarId)).toBe(true);

    const byTag = await searchRepo.searchDocuments({
      tokens: ["sedimentology"],
      kind: "research",
      tags: ["hydrology"],
      limit: 10,
    });
    expect(byTag.some((doc) => doc.id === contentId)).toBe(true);
  });

  it("performs full CRUD and concurrent-delete 404 detection in PostgresTaskRepository", async () => {
    const taskRepo = getPostgresTaskRepository();
    const now = new Date().toISOString();

    const created = await taskRepo.createTask({
      id: taskId,
      title: "Verify regional Postgres deployment",
      description: "Check pool stats and backup rotation.",
      assigneeId: adminId,
      assigneeName: "Pure Admin Account",
      priority: "high",
      status: "todo",
      category: "infrastructure",
      dueAt: "2026-12-15",
      createdBy: adminId,
      createdAt: now,
      updatedAt: now,
    });
    expect(created.id).toBe(taskId);

    const updated = await taskRepo.updateTask({
      ...created,
      status: "in_progress",
      title: "Verify regional Postgres deployment (active)",
      updatedAt: new Date().toISOString(),
    });
    expect(updated.status).toBe("in_progress");

    const listed = await taskRepo.listTasks();
    expect(listed.some((row) => row.id === taskId && row.status === "in_progress")).toBe(true);

    const deleted = await taskRepo.deleteTask(taskId);
    expect(deleted).toBe(true);

    await expect(taskRepo.updateTask(updated)).rejects.toBeInstanceOf(TaskError);
  });

  it("round-trips a published episode with its paper link and bilingual captions", async () => {
    const episodeRepo = getPostgresEpisodeRepository();
    const now = new Date().toISOString();

    await episodeRepo.saveEpisode({
      id: episodeId,
      researchItemId: contentId,
      title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
      narrationLanguage: "en",
      videoProvider: "url",
      videoReference: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
      durationSeconds: 15,
      accessLevel: "free",
      status: "published",
      discipline: "oceanography",
      notesEn: "Three North Atlantic sediment cores record an abrupt AMOC slowdown.",
      notesBn: "উত্তর আটলান্টিকের তিনটি পলির স্তর আমোক-এর আকস্মিক দুর্বলতা দেখায়।",
      editorialBrief: "Links deep-circulation reorganisation to the delayed CO2 decline.",
      tags: ["oceanography", "climate"],
      captionTracks: [
        { language: "en", providerReference: "/captions/first-episode.en.vtt" },
        { language: "bn", providerReference: "/captions/first-episode.bn.vtt" },
      ],
      approvedBy: adminId,
      publishedAt: now,
      reviewedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const fetched = await episodeRepo.getPublishedEpisodeById(episodeId);
    expect(fetched?.status).toBe("published");
    expect(fetched?.researchItemId).toBe(contentId);
    expect(fetched?.accessLevel).toBe("free");
    expect(fetched?.captionTracks).toHaveLength(2);
    expect(fetched?.captionTracks.map((track) => track.language).sort()).toEqual(["bn", "en"]);

    const catalog = await episodeRepo.listPublishedEpisodes({ limit: 50 });
    expect(catalog.episodes.some((episode) => episode.id === episodeId)).toBe(true);

    await episodeRepo.setPublishingPreference(adminId, true, adminId);
    expect(await episodeRepo.getPublishingPreference(adminId)).toBe(true);
    expect((await episodeRepo.getPublishingPreferenceRecord(adminId))?.holdForReview).toBe(true);
  });

  it("round-trips a session family and a bound device", async () => {
    const repository = getPostgresAuthRepository();
    const now = new Date().toISOString();
    await repository.createUser({
      id: "pg-user-1",
      email: "pg-family@example.com",
      displayName: "PG Family",
      passwordUpdatedAt: now,
      passwordHash: "x",
      roles: ["learner"],
      accountKind: "member",
      locale: "bn-BD",
      createdAt: now,
      updatedAt: now,
    });

    await repository.createDevice({
      id: "pg-device-1",
      userId: "pg-user-1",
      deviceHash: "pg-hash-1",
      createdAt: now,
      lastSeenAt: now,
    });

    await repository.createSession({
      id: "pg-session-1",
      userId: "pg-user-1",
      familyId: "pg-family-1",
      audience: "member",
      deviceId: "pg-device-1",
      refreshTokenHash: "pg-token-hash",
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const loaded = await repository.getSessionById("pg-session-1");
    expect(loaded?.familyId).toBe("pg-family-1");
    expect(loaded?.deviceId).toBe("pg-device-1");

    const live = (await repository.getSessionById("pg-session-1"))!;
    live.rotatedAt = new Date().toISOString();
    await expect(repository.rotateSession(live)).resolves.toBe(true);
    await expect(repository.rotateSession(live)).resolves.toBe(false);

    await repository.createSession({
      id: "pg-session-2",
      userId: "pg-user-1",
      familyId: "pg-family-1",
      audience: "member",
      parentSessionId: "pg-session-1",
      refreshTokenHash: "pg-token-hash-2",
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    await repository.revokeSessionsByFamilyId("pg-family-1", "family_reuse");
    expect((await repository.getSessionById("pg-session-2"))?.revokeReason).toBe("family_reuse");

    expect(await repository.getDeviceByUserAndHash("pg-user-1", "pg-hash-1")).toBeDefined();
    await repository.deleteDevice("pg-device-1");
    expect(await repository.getDeviceById("pg-device-1")).toBeUndefined();
  });

  it("caps the episode, announcement, and review-queue list reads at 200, while the authoring content read stays whole", async () => {
    const contentRepo = getPostgresContentRepository();
    const episodeRepo = getPostgresEpisodeRepository();
    const announcementRepo = getPostgresAnnouncementRepository();
    const pool = getSharedPostgresPool();

    // One row per minute, newest first: row 1 is the newest and row 201 the oldest, so an unbounded
    // read keeps every row while a 200-row ceiling would drop row 201.
    await pool.query(
      `
        INSERT INTO content_items (id, title, abstract, summary_bn, status, author_id, created_at, updated_at)
        SELECT $1 || 'item-' || g, 'Capped item ' || g, 'Abstract ' || g, 'সারসংক্ষেপ ' || g,
               'draft', $2, now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval
        FROM generate_series(1, $3::int) AS g
      `,
      [capIdPrefix, capAuthorId, CAP_ROWS],
    );

    // One older submission, in a status of its own, kept older than every draft above. Bounding the
    // newest rows *before* the status filter would hide it (audit D7) — the SQL filter must run first.
    const olderSubmissionId = `${capIdPrefix}older-submission`;
    await pool.query(
      `
        INSERT INTO content_items (id, title, abstract, summary_bn, status, author_id, created_at, updated_at)
        VALUES ($1, 'Older submission', 'Abstract', 'সারসংক্ষেপ', 'submitted', $2,
                now() - interval '1000 minutes', now() - interval '1000 minutes')
      `,
      [olderSubmissionId, capAuthorId],
    );

    const newestContentId = `${capIdPrefix}item-1`;
    const oldestContentId = `${capIdPrefix}item-${CAP_ROWS}`;

    await pool.query(
      `
        INSERT INTO episodes (id, research_item_id, title, narration_language, status, created_at, updated_at)
        SELECT gen_random_uuid(), $1, 'Capped episode ' || g, 'en', 'draft',
               now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval
        FROM generate_series(1, $2::int) AS g
      `,
      [newestContentId, CAP_ROWS],
    );

    await pool.query(
      `
        INSERT INTO announcements (id, title, body, segment, channel, status, created_by, created_at, updated_at)
        SELECT $1 || 'ann-' || g, 'Capped announcement ' || g, 'Body ' || g, 'all', 'in_app', 'sent', $2,
               now() - (g || ' minutes')::interval, now() - (g || ' minutes')::interval
        FROM generate_series(1, $3::int) AS g
      `,
      [capIdPrefix, capAuthorId, CAP_ROWS],
    );

    // The authoring read is deliberately unbounded: the author's own list and the Scholar OS
    // analytics view need every row, and the search index reads the `all` scope whole.
    const authorItems = await contentRepo.listItems({ kind: "author", authorId: capAuthorId });
    expect(authorItems).toHaveLength(CAP_ROWS + 1);
    expect(authorItems[0]?.id).toBe(newestContentId);
    expect(authorItems[authorItems.length - 1]?.id).toBe(olderSubmissionId);

    const adminItems = await contentRepo.listItems({ kind: "all" });
    expect(adminItems.some((item) => item.id === oldestContentId)).toBe(true);

    // The review queue is bounded on top of the exact `countItemsByStatus` aggregate, so the
    // unfiltered read collapses to the newest 200 rows and drops the oldest seeded draft.
    const queue = await contentRepo.listItemsByStatus(undefined, { limit: 200 });
    expect(queue).toHaveLength(200);
    expect(queue.some((item) => item.id === oldestContentId)).toBe(false);
    expect(queue.some((item) => item.id === olderSubmissionId)).toBe(false);

    // ... but the status filter runs in SQL ahead of the cap, so the older submission still surfaces.
    const submissions = await contentRepo.listItemsByStatus("submitted", { limit: 200 });
    expect(submissions.every((item) => item.status === "submitted")).toBe(true);
    expect(submissions.some((item) => item.id === olderSubmissionId)).toBe(true);

    // The suite's other episode is also in the table, so exactly 200 is only reachable when bounded.
    expect(await episodeRepo.listEpisodes()).toHaveLength(200);

    // Likewise for announcements: anything at or above 201 rows proves no bound is in force.
    expect(await announcementRepo.listAnnouncements()).toHaveLength(200);
  });
});
