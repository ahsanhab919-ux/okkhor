import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ImmersiveSurface } from "@/src/modules/experience/ui/consumer/primitives/surface-canvas";

describe("ImmersiveSurface", () => {
  it("paints the black canvas and repoints the primary role at the Netflix blue", () => {
    const { container } = render(
      <ImmersiveSurface backdrop={<div data-testid="backdrop" />}>
        <span>Canvas child</span>
      </ImmersiveSurface>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bg-black");
    expect(root.className).toContain("dark");
    expect(root.getAttribute("style") ?? "").toContain("#3b82f6");
    expect(screen.getByTestId("backdrop")).toBeTruthy();
    expect(screen.getByText("Canvas child")).toBeTruthy();
  });

  it("paints the Disney+ field and inherits the tokens when the product palette is requested", () => {
    const { container } = render(
      <ImmersiveSurface backdrop={<div data-testid="backdrop" />} palette="product">
        <span>Canvas child</span>
      </ImmersiveSurface>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className.split(/\s+/)).toContain("bg-surface");
    expect(root.className).not.toContain("bg-black");
    expect(root.className).toContain("dark");
    expect(root.getAttribute("style") ?? "").not.toContain("#3b82f6");
    expect(screen.getByText("Canvas child")).toBeTruthy();
  });
});
