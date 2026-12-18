import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = {
  replace: vi.fn(),
  refresh: vi.fn(),
};

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

import type { MemberSubProfile } from "@/src/modules/identity/domain/member-profile-types";
import {
  ACTIVE_PROFILE_COOKIE,
  ACTIVE_PROFILE_STORAGE_KEY,
  ProfileSwitcher,
} from "@/src/modules/identity/ui/profile-switcher";

const PROFILES: MemberSubProfile[] = [
  {
    id: "prof-1",
    userId: "user-1",
    name: "Miriam Gault",
    avatarKey: "scholar",
    isKids: false,
    preferredDevices: ["web"],
    isDefault: true,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
  },
  {
    id: "prof-2",
    userId: "user-1",
    name: "Study Group",
    avatarKey: "emerald",
    isKids: false,
    preferredDevices: ["mobile", "tv"],
    isDefault: false,
    createdAt: "2026-12-02T00:00:00Z",
    updatedAt: "2026-12-02T00:00:00Z",
  },
];

describe("ProfileSwitcher", () => {
  beforeEach(() => {
    router.replace.mockReset();
    router.refresh.mockReset();
    window.localStorage.clear();
    document.cookie = `${ACTIVE_PROFILE_COOKIE}=; path=/; max-age=0`;
  });

  it("renders profiles, marks active profile, and switches to /archive on click", () => {
    render(
      <ProfileSwitcher
        profiles={PROFILES}
        maxProfiles={3}
        initialActiveProfileId="prof-1"
        locale="en"
      />,
    );

    expect(screen.getByRole("heading", { name: "Who's watching?" })).toBeInTheDocument();
    expect(screen.getByText("Primary")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Add Profile/i })).toHaveAttribute(
      "href",
      "/en/account/profile",
    );

    fireEvent.click(screen.getByRole("button", { name: /Study Group/i }));

    expect(document.cookie).toContain(`${ACTIVE_PROFILE_COOKIE}=prof-2`);
    expect(window.localStorage.getItem(ACTIVE_PROFILE_STORAGE_KEY)).toBe("prof-2");
    expect(router.replace).toHaveBeenCalledWith("/en/archive");
    expect(router.refresh).toHaveBeenCalled();
  });

  it("hides Add Profile tile when at maxProfiles", () => {
    render(
      <ProfileSwitcher
        profiles={PROFILES}
        maxProfiles={2}
        locale="en"
      />,
    );

    expect(screen.queryByRole("link", { name: /Add Profile/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage Profiles" })).toHaveAttribute(
      "href",
      "/en/account/profile",
    );
  });
});
