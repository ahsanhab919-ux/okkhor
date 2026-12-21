import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    hasPin: false,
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
    hasPin: false,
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

  it("gates a PIN-locked profile behind a 4-digit PIN modal before activating", async () => {
    const lockedProfiles: MemberSubProfile[] = [
      PROFILES[0],
      { ...PROFILES[1], hasPin: true },
    ];

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Incorrect PIN." } }), { status: 403 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ verified: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ProfileSwitcher
        profiles={lockedProfiles}
        maxProfiles={3}
        initialActiveProfileId="prof-1"
        locale="en"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Study Group/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Enter your PIN to access this profile.")).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();

    // Non-4-digit input shows inline validation error without calling the API.
    fireEvent.change(screen.getByLabelText("Profile PIN"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Your PIN must be 4 numbers.");
    expect(fetchMock).not.toHaveBeenCalled();

    // Wrong 4-digit PIN shows "Incorrect PIN."
    fireEvent.change(screen.getByLabelText("Profile PIN"), { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect PIN.");
    expect(router.replace).not.toHaveBeenCalled();

    // Correct 4-digit PIN verifies and activates the profile.
    fireEvent.change(screen.getByLabelText("Profile PIN"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith("/en/archive");
    });
    expect(document.cookie).toContain(`${ACTIVE_PROFILE_COOKIE}=prof-2`);
  });
});
