import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PublicProfile } from "@/src/modules/identity/domain/auth-types";
import { ProfileHero, type ProfileHeroLabels } from "@/src/modules/identity/ui/profile-hero";
import { ProfileStats } from "@/src/modules/identity/ui/profile-stats";

const labels: ProfileHeroLabels = {
  memberSince: "Member since {date}",
  bioEmpty: "Add a short bio so members know who you are.",
  verificationBadge: "Verified scholar",
  degreesLabel: "Degrees",
  localeLabel: "Language",
};

function buildProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    id: "u-1",
    displayName: "Ahsan Habib",
    roles: ["learner"],
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("ProfileHero", () => {
  it("renders the name, role line, bio, and member-since date", () => {
    render(
      <ProfileHero isOwner={false} labels={labels} locale={null} profile={buildProfile({ bio: "Soil scientist." })} />,
    );

    expect(screen.getByRole("heading", { name: "Ahsan Habib" })).toBeInTheDocument();
    expect(screen.getByText("Learner")).toBeInTheDocument();
    expect(screen.getByText("Soil scientist.")).toBeInTheDocument();
    expect(screen.getByText("Member since 2026-01-01")).toBeInTheDocument();
  });

  it("renders the deterministic initials avatar mark", () => {
    const { container } = render(
      <ProfileHero isOwner={false} labels={labels} locale={null} profile={buildProfile()} />,
    );

    const avatar = container.querySelector(".profile-hero__avatar");

    expect(avatar).not.toBeNull();
    expect(avatar?.textContent).toBe("AH");
    expect(avatar?.getAttribute("aria-hidden")).toBe("true");
    expect(avatar?.getAttribute("style")).toContain("linear-gradient(135deg");
  });

  it("shows the verification badge and degrees for an approved scholar", () => {
    render(
      <ProfileHero
        isOwner={false}
        labels={labels}
        locale={null}
        profile={buildProfile({
          scholar: { degrees: [{ degreeType: "PhD", institution: "BUET", year: "2019" }] },
        })}
      />,
    );

    expect(screen.getByText("Verified scholar")).toBeInTheDocument();
    expect(screen.getByText("Degrees")).toBeInTheDocument();
    expect(screen.getByText("PhD · BUET · 2019")).toBeInTheDocument();
  });

  it("never shows the badge for a member without an approved verification", () => {
    render(<ProfileHero isOwner={false} labels={labels} locale={null} profile={buildProfile()} />);

    expect(screen.queryByText("Verified scholar")).not.toBeInTheDocument();
  });

  it("hides the locale from a public viewer but shows it to the owner", () => {
    const { unmount } = render(
      <ProfileHero isOwner={false} labels={labels} locale="bn-BD" profile={buildProfile()} />,
    );

    expect(screen.queryByText(/Language:/)).not.toBeInTheDocument();
    unmount();

    render(<ProfileHero isOwner labels={labels} locale="bn-BD" profile={buildProfile()} />);

    expect(screen.getByText("Language: bn-BD")).toBeInTheDocument();
  });

  it("shows the empty-bio hint only to the owner", () => {
    const { unmount } = render(<ProfileHero isOwner={false} labels={labels} locale={null} profile={buildProfile()} />);

    expect(screen.queryByText(labels.bioEmpty)).not.toBeInTheDocument();
    unmount();

    render(<ProfileHero isOwner labels={labels} locale={null} profile={buildProfile()} />);

    expect(screen.getByText(labels.bioEmpty)).toBeInTheDocument();
  });
});

describe("ProfileStats", () => {
  it("renders the saved, authored, and thread counts", () => {
    render(
      <ProfileStats
        authored={7}
        labels={{ saved: "Saved", authored: "Research items", threads: "Threads" }}
        saved={3}
        threads={2}
      />,
    );

    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Research items")).toBeInTheDocument();
    expect(screen.getByText("Threads")).toBeInTheDocument();
  });

  it("omits the saved cell on the public profile", () => {
    render(
      <ProfileStats
        authored={7}
        labels={{ saved: "Saved", authored: "Research items", threads: "Threads" }}
        threads={2}
      />,
    );

    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
    expect(screen.getByText("Research items")).toBeInTheDocument();
  });
});
