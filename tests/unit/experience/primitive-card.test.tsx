import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PosterCard } from "@/src/modules/experience/ui/consumer/primitives/card";

describe("PosterCard", () => {
  it("links to the item and renders its progress as one inline-width bar", () => {
    const { container } = render(
      <PosterCard
        href="/archive/one"
        title="First monograph"
        imageSrc="/images/archive-hero.webp"
        meta="Ahsan Habib"
        progress={50}
      />,
    );

    expect(screen.getByRole("link").getAttribute("href")).toBe("/archive/one");
    expect(screen.getByText("First monograph")).toBeTruthy();
    const bar = container.querySelector('div[style*="width"]') as HTMLElement;
    expect(bar).not.toBeNull();
    expect(bar.style.width).toBe("50%");
    expect(screen.queryByText("Resume")).toBeNull();
  });

  it("shows the fallback label instead of a bar when the runtime is unknown", () => {
    const { container } = render(
      <PosterCard
        href="/archive/two"
        title="Second monograph"
        imageSrc="/images/archive-hero.webp"
        fallbackLabel="Resume"
      />,
    );

    expect(screen.getByText("Resume")).toBeTruthy();
    expect(container.querySelector('div[style*="width"]')).toBeNull();
  });
});
