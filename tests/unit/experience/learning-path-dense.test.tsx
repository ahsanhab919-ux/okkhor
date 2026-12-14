import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LearningPathScreen } from "@/src/modules/experience/ui/consumer/learning/learning-path-screen";

const LABELS = {
  eyebrow: "Learning Path",
  title: "Learning Path",
  lead: "The published syllabus, class by class.",
  publishedUnits: "Published units",
  filterAria: "Filter the learning path by class level",
  allLevels: "All Levels",
  empty: "No published units yet.",
};

const GROUPS = [
  { level: "class-9", label: "Class 9", units: [{ id: "u1", title: "Algebra", subject: "Math" }] },
];

const LEVELS = [{ value: "class-9", label: "Class 9" }];

describe("learning path dense head", () => {
  it("renders the shared dense hero band around the path", () => {
    render(<LearningPathScreen groups={GROUPS} unitCount={1} levels={LEVELS} labels={LABELS} />);

    const hero = screen.getByRole("heading", { name: "Learning Path" }).closest("section");
    expect(hero?.className).toContain("border-b");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
