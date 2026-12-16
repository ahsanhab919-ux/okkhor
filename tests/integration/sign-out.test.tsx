import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountMenu } from "@/src/modules/experience/ui/consumer/account/account-menu";
import type { AccountMenuLabels } from "@/src/modules/experience/ui/consumer/account/account-labels";
import {
  SignedOutScreen,
  type SignedOutLabels,
} from "@/src/modules/experience/ui/consumer/signed-out-screen";

/**
 * The sign-out adaptation to Netflix's "Leaving So Soon?" farewell (task: "adapt the Netflix
 * sign-out gap"). Two locks: the account menu must land the member on the localized `/signed-out`
 * page rather than silently dropping to `/`, and that page must confirm the exit, offer the two
 * ways on, and return on its own after the countdown.
 */

// `usePathname` is mutable so the menu's locale resolution is actually exercised (a `/bn/...`
// session must yield `/bn/signed-out`, not the default locale's path).
const nav = vi.hoisted(() => ({
  pathname: "/en/library",
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: nav.push, refresh: nav.refresh }),
}));

const MENU_LABELS: AccountMenuLabels = {
  ariaLabel: "Account menu",
  signOut: "Sign out",
  signingOut: "Signing out…",
  profile: "Profile",
  plan: "Plan & billing",
  membership: "Membership",
  devices: "Devices",
  security: "Security",
  notifications: "Notifications",
  preferences: "Preferences",
};

const SIGNED_OUT_LABELS: SignedOutLabels = {
  title: "You're signed out.",
  lead: "Your research desk is closed for now.",
  reassure: "You only need to sign out on a shared or public device.",
  redirect: "Returning you to the archive in {seconds}s.",
  goNow: "Go now",
  signIn: "Sign in again",
};

describe("account menu sign-out", () => {
  const assign = vi.fn();

  beforeEach(() => {
    nav.pathname = "/en/library";
    assign.mockClear();
    // `window.location` is unforgeable in jsdom; redefining the whole object is the documented way
    // to intercept the hard navigation the sign-out performs after the cookie is cleared.
    Object.defineProperty(window, "location", {
      configurable: true,
      writable: true,
      value: { assign },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderMenu() {
    return render(
      <AccountMenu name="Ahsan Habib" initials="AH" planLabel="Member" labels={MENU_LABELS} />,
    );
  }

  it("clears the session then lands on the localized farewell page", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true })),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/en/signed-out"));

    const [url, init] = fetchMock.mock.calls[0] ?? [];

    expect(url).toBe("/api/auth/logout");
    expect(init).toMatchObject({ method: "POST" });
  });

  it("keeps the member in the locale they were browsing", async () => {
    nav.pathname = "/bn/library";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: true }))));

    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /sign out/i }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/bn/signed-out"));
  });
});

describe("SignedOutScreen", () => {
  beforeEach(() => {
    nav.replace.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function renderScreen(seconds: number) {
    return render(
      <SignedOutScreen
        labels={SIGNED_OUT_LABELS}
        homeHref="/bn"
        signInHref="/auth"
        seconds={seconds}
      />,
    );
  }

  it("confirms the exit and offers the two ways on", () => {
    renderScreen(10);

    expect(screen.getByRole("heading", { name: "You're signed out." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go now" })).toHaveAttribute("href", "/bn");
    expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/auth");
  });

  it("counts down and then returns to the archive on its own", () => {
    renderScreen(3);

    expect(screen.getByRole("status")).toHaveTextContent("Returning you to the archive in 3s.");

    // Each tick is its own `act`: React re-renders and re-arms the next timer at the flush, so the
    // chain only advances one second per block.
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Returning you to the archive in 2s.");
    expect(nav.replace).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(nav.replace).toHaveBeenCalledWith("/bn");
  });
});
