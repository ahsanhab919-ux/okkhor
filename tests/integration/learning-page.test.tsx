import React from "react";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

import LearningLevelPage from "@/app/(site)/[locale]/learning/[level]/page";
import LearningPathPage from "@/app/(site)/[locale]/learning/page";
import {
  createCurriculumUnit,
  setCurriculumUnitStatus,
} from "@/src/modules/curriculum/application/curriculum-service";
import type {
  CurriculumActor,
  CurriculumLevel,
} from "@/src/modules/curriculum/domain/curriculum-types";
import { resetCurriculumStoreForTesting } from "@/src/modules/curriculum/infrastructure/curriculum-store";
import type { AccessClaims, StaffTier } from "@/src/modules/identity/domain/auth-types";
import type { StaffScope } from "@/src/modules/identity/domain/staff-scopes";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/learning",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function staffClaims(sub: string, staffTier: StaffTier, scopes: StaffScope[]): AccessClaims {
  return { sub, sessionId: `s-${sub}`, emailVerified: true, aud: "staff", staffTier, scopes, type: "access" };
}

const admin: CurriculumActor = {
  id: "u-admin",
  roles: [],
  claims: staffClaims("u-admin", "admin", ["curriculum-editor"]),
};

/** Curates then publishes a unit, so the page has a published row to read. */
async function publish(title: string, level: CurriculumLevel, subject: string, summary?: string) {
  const unit = await createCurriculumUnit(admin, { title, level, subject, summary });
  await setCurriculumUnitStatus(admin, { id: unit.id, status: "published" });

  return unit;
}

describe("learning path page", () => {
  beforeEach(() => {
    resetCurriculumStoreForTesting();
  });

  it("renders only published units, grouped by class level", async () => {
    await publish("Algebra", "class-9", "Math");
    await publish("Waves", "hsc", "Physics", "An introduction to wave motion.");
    // A draft must never reach the learner surface.
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });

    await renderServer(LearningPathPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("heading", { name: "Learning Path" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Class 9" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "HSC" })).toBeInTheDocument();
    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.getByText("Waves")).toBeInTheDocument();
    expect(screen.getByText("An introduction to wave motion.")).toBeInTheDocument();
    expect(screen.queryByText("Fractions")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Class 6" })).toBeNull();
  });

  it("counts only the published units in the hero", async () => {
    await publish("Algebra", "class-9", "Math");
    await publish("Waves", "hsc", "Physics");
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });

    await renderServer(LearningPathPage({ params: Promise.resolve({ locale: "en" }) }));

    const hero = screen.getByText("Published units").parentElement;

    expect(hero?.querySelector("strong")?.textContent).toBe("2");
  });

  it("shows an empty state when nothing is published", async () => {
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });

    await renderServer(LearningPathPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByText(/No published units yet/i)).toBeInTheDocument();
  });
});

/**
 * The class-level facet moved out of `?level=` and into the path so the page can prerender
 * (`cacheable-public-surface.md` §7.1, ADR-012 2b); the base `/learning` now reads no `searchParams`.
 */
describe("learning path level page", () => {
  beforeEach(() => {
    resetCurriculumStoreForTesting();
  });

  it("narrows the path to one class level", async () => {
    await publish("Algebra", "class-9", "Math");
    await publish("Waves", "hsc", "Physics");

    await renderServer(
      LearningLevelPage({ params: Promise.resolve({ locale: "en", level: "class-9" }) }),
    );

    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.queryByText("Waves")).toBeNull();
    expect(screen.queryByRole("heading", { name: "HSC" })).toBeNull();
  });

  it("not-founds an unknown level, because the level set is closed and build-known", async () => {
    await publish("Algebra", "class-9", "Math");

    await expect(
      renderServer(LearningLevelPage({ params: Promise.resolve({ locale: "en", level: "class-13" }) })),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
