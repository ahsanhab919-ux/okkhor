import Link from "next/link";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TitleRail } from "@/src/modules/experience/ui/consumer/primitives/rail";

describe("TitleRail", () => {
  it("wraps an h2 shelf heading and its items in one section", () => {
    const { container } = render(
      <TitleRail title="Continue Watching" titleHref="/archive" titleHrefLabel="View all">
        <Link href="/archive/one">First monograph</Link>
      </TitleRail>,
    );

    const heading = screen.getByRole("heading", { level: 2, name: "Continue Watching" });
    expect(heading.closest("section")).not.toBeNull();

    const section = container.querySelector("section") as HTMLElement;
    expect(section.querySelector('a[href="/archive/one"]')).not.toBeNull();
    expect(screen.getByRole("link", { name: "View all" }).getAttribute("href")).toBe("/archive");
  });
});
