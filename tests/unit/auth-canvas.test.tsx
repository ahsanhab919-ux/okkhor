import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AuthCanvas } from "@/src/modules/identity/ui/auth-canvas";

describe("AuthCanvas", () => {
  it("inherits the Disney+ tokens instead of pinning its own blue", () => {
    const { container } = render(
      <AuthCanvas>
        <span>Panel</span>
      </AuthCanvas>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("okhor-shell");
    expect(root.className).toContain("dark");
    expect(root.className.split(/\s+/)).not.toContain("bg-black");
    expect(root.className).toContain("bg-surface");
    expect(root.getAttribute("style") ?? "").not.toContain("#3b82f6");
  });
});
