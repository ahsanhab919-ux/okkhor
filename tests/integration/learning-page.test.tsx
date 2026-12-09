import React from "react";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderServer } from "@/tests/support/render-server";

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

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/learning",
}));

const admin: CurriculumActor = { id: "u-admin", roles: ["admin"] };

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

    await renderServer(
      LearningPathPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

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

    await renderServer(
      LearningPathPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    const hero = screen.getByText("Published units").parentElement;

    expect(hero?.querySelector("strong")?.textContent).toBe("2");
  });

  it("narrows the path to one class level", async () => {
    await publish("Algebra", "class-9", "Math");
    await publish("Waves", "hsc", "Physics");

    await renderServer(
      LearningPathPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ level: "class-9" }),
      }),
    );

    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.queryByText("Waves")).toBeNull();
    expect(screen.queryByRole("heading", { name: "HSC" })).toBeNull();
  });

  it("ignores an unsupported level filter and shows the whole path", async () => {
    await publish("Algebra", "class-9", "Math");

    await renderServer(
      LearningPathPage({
        params: Promise.resolve({ locale: "en" }),
        searchParams: Promise.resolve({ level: "class-13" }),
      }),
    );

    expect(screen.getByText("Algebra")).toBeInTheDocument();
  });

  it("shows an empty state when nothing is published", async () => {
    await createCurriculumUnit(admin, { title: "Fractions", level: "class-6", subject: "Math" });

    await renderServer(
      LearningPathPage({ params: Promise.resolve({ locale: "en" }), searchParams: Promise.resolve({}) }),
    );

    expect(screen.getByText(/No published units yet/i)).toBeInTheDocument();
  });
});
