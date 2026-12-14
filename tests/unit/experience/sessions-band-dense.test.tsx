import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  SessionsListScreen,
  type SessionsListLabels,
} from "@/src/modules/experience/ui/consumer/sessions/sessions-list-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: SessionsListLabels = {
  restrictedEyebrow: "Restricted",
  restrictedTitle: "Sign in to view sessions",
  restrictedLead: "Journal-club sessions are for members.",
  heroEyebrow: "LIVE READING",
  heroTitle: "Journal Club Sessions",
  heroLead: "Scheduled sessions on published research.",
  emptyLead: "No sessions scheduled.",
  emptyLink: "Browse the archive",
  emptyTrail: "to RSVP.",
  cancelled: "Cancelled",
  on: "On {title}",
  going: "{count} going",
  view: "View session",
};

describe("sessions dense band", () => {
  it("bands the member list with the shared dense hero", () => {
    render(<SessionsListScreen entries={[]} labels={LABELS} restricted={false} />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Journal Club Sessions");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
  });

  it("bands the restricted panel while keeping its alert role", () => {
    render(<SessionsListScreen entries={[]} labels={LABELS} restricted />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Sign in to view sessions");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
