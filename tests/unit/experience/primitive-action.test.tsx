import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  PrimaryAction,
  SecondaryAction,
} from "@/src/modules/experience/ui/consumer/primitives/action";

describe("CTA hierarchy", () => {
  it("renders the primary action as one blue filled link", () => {
    render(<PrimaryAction href="/archive">Browse the archive</PrimaryAction>);
    const link = screen.getByRole("link", { name: "Browse the archive" });
    expect(link.getAttribute("href")).toBe("/archive");
    expect(link.className).toContain("bg-primary");
  });

  it("renders the immersive secondary as glass and the dense secondary as outline", () => {
    render(
      <>
        <SecondaryAction href="/scholars" variant="immersive">
          Meet the scholars
        </SecondaryAction>
        <SecondaryAction href="/community">Community</SecondaryAction>
      </>,
    );

    expect(screen.getByRole("link", { name: "Meet the scholars" }).className).toContain("bg-white/10");
    expect(screen.getByRole("link", { name: "Community" }).className).toContain(
      "border-outline-variant/40",
    );
  });

  it("uses Netflix's 4px radius on every action shape", () => {
    render(
      <>
        <PrimaryAction href="/archive">Browse the archive</PrimaryAction>
        <SecondaryAction href="/scholars" variant="immersive">
          Meet the scholars
        </SecondaryAction>
        <SecondaryAction href="/community">Community</SecondaryAction>
      </>,
    );

    for (const name of ["Browse the archive", "Meet the scholars", "Community"]) {
      const tokens = screen.getByRole("link", { name }).className.split(/\s+/);
      expect(tokens).toContain("rounded");
      expect(tokens).not.toContain("rounded-lg");
    }
  });
});
