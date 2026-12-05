import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import { buildChromeLabels } from "@/src/modules/experience/localize";
import { AppSidebar } from "@/src/modules/experience/ui";
import { MarkAllReadButton, MarkReadButton } from "@/src/modules/notifications/ui/notification-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/inbox",
}));

/**
 * The legacy `/notifications` page and its layout were retired in WP-L0 (the route now 308s to
 * `/account/notifications`). These tests keep covering the shared mark-read islands and the
 * sidebar's unread badge, which remain part of the `notifications` module's UI.
 */
describe("notification inbox islands", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("marks a notification read through the island", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    render(<MarkReadButton notificationId="n1" />);

    fireEvent.click(screen.getByRole("button", { name: /Mark read/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/notifications/n1/read",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("surfaces a server error from the mark-all-read island", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: { code: "AUTH_UNAUTHORIZED", message: "Access token is required." } }),
          { status: 401 },
        ),
      ),
    );

    render(<MarkAllReadButton />);

    fireEvent.click(screen.getByRole("button", { name: /Mark all read/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Access token is required.");
  });

  it("hides the sidebar badge at zero and shows the count on the notifications entry when unread", () => {
    const items = [{ label: "Notifications", href: "/account/notifications" }];

    const { rerender } = render(
      <AppSidebar items={items} activeHref="/community" unreadCount={0} labels={buildChromeLabels("en")} />,
    );

    expect(screen.queryByLabelText(/unread notifications/i)).toBeNull();

    rerender(
      <AppSidebar items={items} activeHref="/community" unreadCount={3} labels={buildChromeLabels("en")} />,
    );

    expect(screen.getByLabelText("3 unread notifications")).toHaveTextContent("3");
  });
});
