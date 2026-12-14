import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProfileHero } from "@/src/modules/identity/ui/profile-hero";
import { ScholarsDirectoryScreen } from "@/src/modules/experience/ui/consumer/scholars-directory-screen";

describe("people dense band", () => {
  it("bands the scholars directory with the shared dense hero", () => {
    render(<ScholarsDirectoryScreen scholars={[]} />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Scholars & Experts Directory");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
    expect(screen.getByRole("link", { name: "Apply as Scholar" })).toHaveAttribute(
      "href",
      "/scholar-verify",
    );
  });

  it("renders the profile hero as the profile's single headline, with an eyebrow when given one", () => {
    render(
      <ProfileHero
        isOwner
        labels={{
          memberSince: "Member since {date}",
          bioEmpty: "Add a bio.",
          verificationBadge: "Verified scholar",
          degreesLabel: "Degrees",
          localeLabel: "Language",
        }}
        locale="bn-BD"
        profile={{
          id: "u1",
          displayName: "Ahsan Habib",
          roles: ["learner"],
          createdAt: "2026-02-10T00:00:00.000Z",
        }}
        eyebrow="YOUR PROFILE"
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Ahsan Habib");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("YOUR PROFILE")).toBeInTheDocument();
  });
});
