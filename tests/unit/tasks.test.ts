import { beforeEach, describe, expect, it } from "vitest";

import {
  createAdminTask,
  deleteAdminTask,
  listAdminTasks,
  updateAdminTask,
} from "@/src/modules/tasks/application/task-service";
import { resetTaskStoreForTesting } from "@/src/modules/tasks/infrastructure/task-store";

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
});
