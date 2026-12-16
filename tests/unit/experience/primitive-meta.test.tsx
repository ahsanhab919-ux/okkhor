import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Badge, MetadataRow } from "@/src/modules/experience/ui/consumer/primitives/meta";

describe("Badge", () => {
  it("renders its label with the neutral tone by default", () => {
    render(<Badge>New</Badge>);
    expect(screen.getByText("New").className).toContain("bg-black/75");
  });

  it("renders the primary tone when asked", () => {
    render(<Badge tone="primary">Top 10</Badge>);
    expect(screen.getByText("Top 10").className).toContain("bg-primary");
  });
});

describe("MetadataRow", () => {
  it("joins the real attributes into one line", () => {
    const { container } = render(
      <MetadataRow items={["Video", "42 min", "2024", "Open Access"]} />,
    );
    expect(container.textContent).toBe("Video·42 min·2024·Open Access");
  });

  it("renders nothing when every attribute is missing", () => {
    const { container } = render(<MetadataRow items={[null, undefined, "  "]} />);
    expect(container.firstElementChild).toBeNull();
  });
});
