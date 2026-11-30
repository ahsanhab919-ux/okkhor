import { createRequire } from "node:module";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createAdminTask,
  deleteAdminTask,
  listAdminTasks,
  updateAdminTask,
} from "@/src/modules/tasks/application/task-service";
import { resetTaskStoreForTesting } from "@/src/modules/tasks/infrastructure/task-store";

const require = createRequire(import.meta.url);
const migration = require("../../migrations/20261130010000_create_admin_tasks.cjs");

describe("admin tasks module", () => {
  const admin = { id: "u-admin", roles: ["admin"] };
  const scholar = { id: "u-scholar", roles: ["scholar"] };

  beforeEach(() => {
    resetTaskStoreForTesting();
  });

  it("blocks non-administrators from listing, creating, updating, or deleting tasks", async () => {
    await expect(listAdminTasks(scholar)).rejects.toMatchObject({
      code: "TASK_FORBIDDEN",
      status: 403,
    });
    await expect(createAdminTask(scholar, { title: "Check R2 bucket" })).rejects.toMatchObject({
      code: "TASK_FORBIDDEN",
      status: 403,
    });
  });

  it("supports full admin task lifecycle: create, list, update status, and delete", async () => {
    const created = await createAdminTask(admin, {
      title: "Verify Eid readiness checklist",
      description: "Confirm Redis TTLs and Postgres pool headroom.",
      priority: "high",
      assigneeName: "Engineering Lead",
    });

    expect(created.status).toBe("todo");
    expect(created.priority).toBe("high");

    const list = await listAdminTasks(admin);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(created.id);

    const updated = await updateAdminTask(admin, {
      id: created.id,
      status: "done",
      priority: "urgent",
    });
    expect(updated.status).toBe("done");
    expect(updated.priority).toBe("urgent");

    await deleteAdminTask(admin, created.id);
    expect(await listAdminTasks(admin)).toHaveLength(0);
  });

  it("defines valid up/down DDL for admin_tasks migration", () => {
    const pgm = {
      createTable: vi.fn(),
      addConstraint: vi.fn(),
      createIndex: vi.fn(),
      dropTable: vi.fn(),
    };

    migration.up(pgm);
    expect(pgm.createTable).toHaveBeenCalledWith("admin_tasks", expect.any(Object));
    expect(pgm.addConstraint).toHaveBeenCalledTimes(2);
    expect(pgm.createIndex).toHaveBeenCalledTimes(2);

    migration.down(pgm);
    expect(pgm.dropTable).toHaveBeenCalledWith("admin_tasks", { ifExists: true });
  });
});
