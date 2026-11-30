import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { getPostgresContentRepository } from "@/src/modules/content/infrastructure/postgres-content-repository";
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
  const taskId = `pg-task-${randomUUID()}`;
  const suffix = Date.now().toString().slice(-6);
  const scholarPhone = `+8801712${suffix}`;
  const adminPhone = `+8801812${suffix}`;

  afterAll(async () => {
    const pool = getSharedPostgresPool();
    await pool.query("DELETE FROM admin_tasks WHERE id = $1", [taskId]);
    await pool.query("DELETE FROM content_items WHERE id = $1", [contentId]);
    await pool.query("DELETE FROM auth_users WHERE id = ANY($1::text[])", [[scholarId, adminId]]);
    await closeSharedPostgresPool();
  });

  it("persists users and filters scholars via GIN-indexed JSONB roles query", async () => {
    const authRepo = getPostgresAuthRepository();
    const now = new Date().toISOString();

    await authRepo.createUser({
      id: scholarId,
      phoneNumber: scholarPhone,
      displayName: "Dr. Postgres Scholar",
      locale: "bn-BD",
      roles: ["learner", "scholar"],
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    await authRepo.createUser({
      id: adminId,
      phoneNumber: adminPhone,
      displayName: "Pure Admin Account",
      locale: "en-BD",
      roles: ["learner", "admin"],
      createdAt: now,
      updatedAt: now,
      passwordUpdatedAt: now,
      passwordHash: "$2a$04$testtesttesttesttesttesttesttesttesttesttesttesttestt",
    });

    const fetched = await authRepo.getUserByPhone(scholarPhone);
    expect(fetched?.id).toBe(scholarId);

    const scholars = await authRepo.listUsersByRole("scholar", { limit: 50 });
    expect(scholars.some((u) => u.id === scholarId)).toBe(true);
    expect(scholars.some((u) => u.id === adminId)).toBe(false);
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
});
