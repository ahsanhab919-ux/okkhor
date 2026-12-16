import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives/hero";

describe("HeroFrame", () => {
  it("renders the immersive hero with a single h1 and its lead", () => {
    render(
      <HeroFrame
        variant="immersive"
        eyebrow="Open Archive"
        title="Preserve the stream of knowledge"
        lead="A bilingual research archive."
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Preserve the stream of knowledge" }),
    ).toBeTruthy();
    expect(screen.getByText("Open Archive")).toBeTruthy();
    expect(screen.getByText("A bilingual research archive.")).toBeTruthy();
  });

  it("renders the compressed dense band with the same heading contract", () => {
    const { container } = render(<HeroFrame eyebrow="Browse" title="The archive" />);

    expect(screen.getByRole("heading", { level: 1, name: "The archive" })).toBeTruthy();
    expect((container.firstElementChild as HTMLElement).className).toContain("border-b");
  });
});
