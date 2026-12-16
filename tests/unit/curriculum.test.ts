import { beforeEach, describe, expect, it } from "vitest";

import {
  createCurriculumUnit,
  listCurriculumUnits,
  parseCreateCurriculumUnitInput,
  parseUpdateCurriculumUnitInput,
  setCurriculumUnitStatus,
} from "@/src/modules/curriculum/application/curriculum-service";
import { CurriculumError } from "@/src/modules/curriculum/domain/curriculum-errors";
import type { CurriculumActor } from "@/src/modules/curriculum/domain/curriculum-types";
import {
  getCurriculumStore,
  getMemoryCurriculumRepository,
  resetCurriculumStoreForTesting,
} from "@/src/modules/curriculum/infrastructure/curriculum-store";
import type { AccessClaims, MemberRole, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function memberClaims(sub: string, roles: MemberRole[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "member", roles, type: "access" };
}

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: CurriculumActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["curriculum-editor"]),
};
const member: CurriculumActor = {
  id: "u-member",
  roles: ["learner"],
  claims: memberClaims("u-member", ["learner"]),
};

describe("curriculum domain rules", () => {
  it("requires a title and a subject", () => {
    expect(() => parseCreateCurriculumUnitInput({ title: "", level: "class-9", subject: "Science" })).toThrow();
    expect(() => parseCreateCurriculumUnitInput({ title: "Unit", level: "class-9", subject: "   " })).toThrow();
  });

  it("accepts only the supported class levels", () => {
    expect(parseCreateCurriculumUnitInput({ title: "Unit", level: "class-9", subject: "Science" }).level).toBe("class-9");
    expect(() => parseCreateCurriculumUnitInput({ title: "Unit", level: "class-13", subject: "Science" })).toThrow();
  });

  it("treats a blank summary as absent and keeps a real one", () => {
    expect(
      parseCreateCurriculumUnitInput({ title: "Unit", level: "hsc", subject: "Physics", summary: "   " }).summary,
    ).toBeUndefined();
    expect(
      parseCreateCurriculumUnitInput({ title: "Unit", level: "hsc", subject: "Physics", summary: "Waves" }).summary,
    ).toBe("Waves");
  });

  it("caps the title length", () => {
    expect(() =>
      parseCreateCurriculumUnitInput({ title: "x".repeat(161), level: "class-9", subject: "Science" }),
    ).toThrow();
    expect(parseCreateCurriculumUnitInput({ title: "x".repeat(160), level: "class-9", subject: "Science" }).title).toHaveLength(
      160,
    );
  });

  it("accepts only draft or published as a status", () => {
    expect(parseUpdateCurriculumUnitInput({ id: "u-1", status: "published" }).status).toBe("published");
    expect(() => parseUpdateCurriculumUnitInput({ id: "u-1", status: "archived" })).toThrow();
  });

  it("surfaces a schema failure as a 400 CURRICULUM_VALIDATION_FAILED", () => {
    try {
      parseCreateCurriculumUnitInput({ title: "", level: "class-9", subject: "Science" });
      throw new Error("expected a validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(CurriculumError);
      expect((error as CurriculumError).code).toBe("CURRICULUM_VALIDATION_FAILED");
      expect((error as CurriculumError).status).toBe(400);
    }
  });
});

describe("curriculum service", () => {
  beforeEach(() => {
    resetCurriculumStoreForTesting();
  });

  it("stamps a new unit with its curator, a fresh id, the draft status, and the create time", async () => {
    const unit = await createCurriculumUnit(admin, { title: "Force and Motion", level: "class-9", subject: "Science" });

    expect(unit.id).toHaveLength(36);
    expect(unit.createdBy).toBe("u-admin");
    expect(unit.status).toBe("draft");
    expect(unit.createdAt).toBe(unit.updatedAt);
    expect(getCurriculumStore().units).toHaveLength(1);
  });

  it("leaves the summary absent when the curator leaves it blank", async () => {
    const unit = await createCurriculumUnit(admin, {
      title: "Waves",
      level: "hsc",
      subject: "Physics",
      summary: "   ",
    });

    expect(unit.summary).toBeUndefined();
  });

  it("refuses curation by a non-administrator and stores nothing", async () => {
    await expect(
      createCurriculumUnit(member, { title: "Unit", level: "class-9", subject: "Science" }),
    ).rejects.toMatchObject({ code: "CURRICULUM_FORBIDDEN", status: 403 });
    await expect(listCurriculumUnits(member)).rejects.toMatchObject({ code: "CURRICULUM_FORBIDDEN" });

    expect(getCurriculumStore().units).toHaveLength(0);
  });

  it("rejects an empty title with 400 and stores nothing", async () => {
    await expect(
      createCurriculumUnit(admin, { title: "", level: "class-9", subject: "Science" }),
    ).rejects.toMatchObject({ code: "CURRICULUM_VALIDATION_FAILED", status: 400 });

    expect(getCurriculumStore().units).toHaveLength(0);
  });

  it("advances a unit from draft to published", async () => {
    const unit = await createCurriculumUnit(admin, { title: "Force and Motion", level: "class-9", subject: "Science" });
    const updated = await setCurriculumUnitStatus(admin, { id: unit.id, status: "published" });

    expect(updated.status).toBe("published");
    expect(updated.updatedAt >= unit.createdAt).toBe(true);
    expect(getCurriculumStore().units[0]?.status).toBe("published");
  });

  it("lists the curated units", async () => {
    await createCurriculumUnit(admin, { title: "A", level: "class-6", subject: "Math" });
    await createCurriculumUnit(admin, { title: "B", level: "class-7", subject: "Math" });

    expect(await listCurriculumUnits(admin)).toHaveLength(2);
  });

  it("fails a status change for an unknown unit with 404", async () => {
    await expect(setCurriculumUnitStatus(admin, { id: "missing", status: "published" })).rejects.toMatchObject({
      code: "CURRICULUM_NOT_FOUND",
      status: 404,
    });
  });
});

describe("curriculum memory repository", () => {
  beforeEach(() => {
    resetCurriculumStoreForTesting();
  });

  it("persists a unit, reads it back, and reports an unknown status change", async () => {
    const repository = getMemoryCurriculumRepository();
    const unit = {
      id: "u-1",
      title: "T",
      level: "class-8" as const,
      subject: "S",
      status: "draft" as const,
      createdBy: "u-admin",
      createdAt: "2026-11-29T00:00:00.000Z",
      updatedAt: "2026-11-29T00:00:00.000Z",
    };

    await repository.createUnit(unit);

    expect(await repository.listUnits()).toEqual([unit]);
    await expect(repository.updateUnitStatus("missing", "published", "2026-11-29T00:00:00.000Z")).resolves.toBeUndefined();
  });
});
