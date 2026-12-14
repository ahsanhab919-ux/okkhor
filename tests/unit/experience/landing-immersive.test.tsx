import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildLandingLabels } from "@/src/modules/experience/localize";
import { ArchiveLandingScreen } from "@/src/modules/experience/ui/consumer/archive-landing-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

const item = {
  id: "m-1",
  title: "Neural Painting and the Vellum Archive",
  abstract: "A study of generative imaging on canonical paper.",
  summaryBn: "সারসংক্ষেপ।",
  tags: ["Computer Vision"],
  sourceLanguage: "en",
  authorId: "u-1",
  authorName: "Ahsan Habib",
  publishedAt: "2024-03-01T00:00:00.000Z",
};

describe("landing immersive head", () => {
  it("paints the black canvas, one h1 and exactly one blue primary", () => {
    const { container } = render(
      <ScholarOsChromeProvider showToast={() => {}}>
        <ArchiveLandingScreen
          items={[item]}
          labels={buildLandingLabels("en")}
          stats={{ episodeCount: 12, scholarCount: 4 }}
        />
      </ScholarOsChromeProvider>,
    );

    expect(container.querySelector(".bg-black")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();

    const primaries = container.querySelectorAll('a[class*="bg-primary"]');
    expect(primaries.length).toBe(1);
  });
});
