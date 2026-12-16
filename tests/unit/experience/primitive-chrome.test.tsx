import Link from "next/link";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChromeBar } from "@/src/modules/experience/ui/consumer/primitives/chrome";

describe("ChromeBar", () => {
  it("renders a banner landmark carrying the brand, nav and actions", () => {
    render(
      <ChromeBar
        brand={<Link href="/">Okkhor</Link>}
        nav={<Link href="/home">Home</Link>}
        actions={<button type="button">Search</button>}
      />,
    );

    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Okkhor" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
  });

  it("goes transparent when it overlays a hero", () => {
    render(<ChromeBar overlay brand={<span>Okkhor</span>} />);
    const bar = screen.getByRole("banner");
    expect(bar.className).toContain("bg-transparent");
    expect(bar.className).toContain("h-16");
  });
});
