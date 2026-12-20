import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  OkkhorConsumerShell,
  type ConsumerShellLabels,
} from "@/src/modules/experience/ui/consumer/consumer-shell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/archive",
}));

const PLAN_LABELS = { member: "Member", free: "Free", premium: "Go Premium" };

/**
 * Stubs the viewer island's single `/api/viewer` read: `null` for a guest, a member when given. The
 * header's `requiresAuth` links are gated on that island resolving a session, so the stub is what
 * flips the shell between its guest and member nav sets.
 */
function stubViewer(viewer: { id: string; name: string; initials: string; roles: string[] } | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ viewer, unread: 0, membershipActive: false }), { status: 200 }),
    ),
  );
}

function renderShell(labels?: Partial<ConsumerShellLabels>) {
  return render(
    <OkkhorConsumerShell planLabels={PLAN_LABELS} labels={labels}>
      <p>body</p>
    </OkkhorConsumerShell>,
  );
}

describe("consumer navigation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers Watch instead of a second Episodes entry", async () => {
    stubViewer(null);
    renderShell();

    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /^watch$/i })[0]).toHaveAttribute(
        "href",
        "/archive",
      ),
    );
    expect(screen.queryByRole("link", { name: /^episodes$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /all episodes/i })).not.toBeInTheDocument();
  });

  it("shows a guest only the public destinations, never the Scholar directory", async () => {
    stubViewer(null);
    renderShell();

    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /^community$/i })[0]).toHaveAttribute(
        "href",
        "/community",
      ),
    );
    expect(screen.getAllByRole("link", { name: /^watch$/i })[0]).toHaveAttribute("href", "/archive");

    // The member-only links stay hidden until a session resolves, and Scholars is not a header entry.
    for (const label of ["Home", "Sessions", "Library", "Scholars"]) {
      expect(
        screen.queryByRole("link", { name: new RegExp(`^${label}$`, "i") }),
      ).not.toBeInTheDocument();
    }

    // The guest affordances: the premium call-to-action and the sign-in switch.
    expect(screen.getByRole("link", { name: "Go Premium" })).toHaveAttribute("href", "/account/plan");
    expect(screen.getByRole("link", { name: "Sign In" })).toHaveAttribute("href", "/auth?next=%2Fhome");
  });

  it("reveals the member destinations once the viewer island resolves a session", async () => {
    stubViewer({ id: "u1", name: "Ahsan Habib", initials: "AH", roles: ["learner"] });
    renderShell();

    for (const [label, href] of [
      ["Home", "/home"],
      ["Library", "/library"],
    ] as const) {
      await waitFor(() =>
        expect(screen.getAllByRole("link", { name: new RegExp(`^${label}$`, "i") })[0]).toHaveAttribute(
          "href",
          href,
        ),
      );
    }

    // Watch and Community stay public in both states.
    expect(screen.getAllByRole("link", { name: /^watch$/i })[0]).toHaveAttribute("href", "/archive");
    expect(screen.getAllByRole("link", { name: /^community$/i })[0]).toHaveAttribute(
      "href",
      "/community",
    );
    // Sessions and Scholars are deferred to Phase 2 and never appear in the header.
    expect(screen.queryByRole("link", { name: /^sessions$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^scholars$/i })).not.toBeInTheDocument();
  });

  it("renders localized nav labels when the composition root supplies them", async () => {
    stubViewer({ id: "u1", name: "Ahsan Habib", initials: "AH", roles: ["learner"] });
    renderShell({ home: "হোম", watch: "দেখুন" });

    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: "হোম" })[0]).toHaveAttribute("href", "/home"),
    );
    expect(screen.getAllByRole("link", { name: "দেখুন" })[0]).toHaveAttribute("href", "/archive");
  });
});
