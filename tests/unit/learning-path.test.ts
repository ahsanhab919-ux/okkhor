import { beforeEach, describe, expect, it } from "vitest";

import {
  createCurriculumUnit,
  listPublishedCurriculumUnits,
  setCurriculumUnitStatus,
} from "@/src/modules/curriculum/application/curriculum-service";
import type { CurriculumActor } from "@/src/modules/curriculum/domain/curriculum-types";
import { resetCurriculumStoreForTesting } from "@/src/modules/curriculum/infrastructure/curriculum-store";
import type { AccessClaims, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: CurriculumActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["curriculum-editor"]),
};

describe("listPublishedCurriculumUnits", () => {
  beforeEach(() => {
    resetCurriculumStoreForTesting();
  });

  it("returns only published units, ordered by class level then title", async () => {
    const hsc = await createCurriculumUnit(admin, { title: "Waves", level: "hsc", subject: "Physics" });
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });
    const geometry = await createCurriculumUnit(admin, { title: "Geometry", level: "class-9", subject: "Math" });
    const algebra = await createCurriculumUnit(admin, { title: "Algebra", level: "class-9", subject: "Math" });

    await setCurriculumUnitStatus(admin, { id: hsc.id, status: "published" });
    await setCurriculumUnitStatus(admin, { id: geometry.id, status: "published" });
    await setCurriculumUnitStatus(admin, { id: algebra.id, status: "published" });
    // "Fractions" (class-6) is deliberately left as a draft.

    const published = await listPublishedCurriculumUnits();

    expect(published.map((unit) => unit.title)).toEqual(["Algebra", "Geometry", "Waves"]);
    expect(published.every((unit) => unit.status === "published")).toBe(true);
  });

  it("is ungated — a learner's read needs no actor", async () => {
    const unit = await createCurriculumUnit(admin, { title: "Waves", level: "hsc", subject: "Physics" });
    await setCurriculumUnitStatus(admin, { id: unit.id, status: "published" });

    await expect(listPublishedCurriculumUnits()).resolves.toHaveLength(1);
  });

  it("returns nothing while every unit is still a draft", async () => {
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });

    await expect(listPublishedCurriculumUnits()).resolves.toHaveLength(0);
  });

  it("drops a unit from the path when it is moved back to draft", async () => {
    const unit = await createCurriculumUnit(admin, { title: "Algebra", level: "class-9", subject: "Math" });

    await setCurriculumUnitStatus(admin, { id: unit.id, status: "published" });
    await expect(listPublishedCurriculumUnits()).resolves.toHaveLength(1);

    await setCurriculumUnitStatus(admin, { id: unit.id, status: "draft" });
    await expect(listPublishedCurriculumUnits()).resolves.toHaveLength(0);
  });
});
