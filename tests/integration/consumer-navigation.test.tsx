import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OkkhorConsumerShell } from "@/src/modules/experience/ui/consumer/consumer-shell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/archive",
}));

function renderShell() {
  return render(
    <OkkhorConsumerShell
      viewer={{ id: "u-1", name: "Samira Karim", initials: "SK", roles: ["member"] }}
      unreadCount={0}
      theme="dark"
    >
      <p>body</p>
    </OkkhorConsumerShell>,
  );
}

describe("consumer navigation", () => {
  it("offers Watch instead of a second Episodes entry", () => {
    renderShell();

    expect(screen.queryByRole("link", { name: /^episodes$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /all episodes/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^watch$/i })[0]).toHaveAttribute(
      "href",
      "/archive",
    );
  });

  it("keeps the six remaining destinations", () => {
    renderShell();

    for (const [label, href] of [
      ["Home", "/home"],
      ["Watch", "/archive"],
      ["Scholars", "/scholars"],
      ["Community", "/community"],
      ["Sessions", "/sessions"],
      ["Library", "/library"],
    ] as const) {
      expect(screen.getAllByRole("link", { name: new RegExp(`^${label}$`, "i") })[0]).toHaveAttribute(
        "href",
        href,
      );
    }
  });

  it("renders localized nav labels when the composition root supplies them", () => {
    render(
      <OkkhorConsumerShell
        viewer={{ id: "u-1", name: "Samira Karim", initials: "SK", roles: ["member"] }}
        unreadCount={0}
        theme="dark"
        labels={{ home: "হোম", watch: "দেখুন" }}
      >
        <p>body</p>
      </OkkhorConsumerShell>,
    );

    expect(screen.getAllByRole("link", { name: "হোম" })[0]).toHaveAttribute("href", "/home");
    expect(screen.getAllByRole("link", { name: "দেখুন" })[0]).toHaveAttribute("href", "/archive");
  });
});
