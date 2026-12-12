import { beforeEach, describe, expect, it } from "vitest";

import {
  createAdminTask,
  deleteAdminTask,
  listAdminTasks,
  updateAdminTask,
} from "@/src/modules/tasks/application/task-service";
import { resetTaskStoreForTesting } from "@/src/modules/tasks/infrastructure/task-store";
import type { TaskActor } from "@/src/modules/tasks/domain/task-types";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

describe("admin tasks module", () => {
  const admin: TaskActor = { id: "u-admin", roles: [], claims: staffClaims("u-admin", "admin", ["task-manager"]) };
  const scholar: TaskActor = {
    id: "u-scholar",
    roles: ["scholar"],
    claims: memberClaims("u-scholar", ["scholar"]),
  };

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
