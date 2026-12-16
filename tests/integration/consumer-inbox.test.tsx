import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import InboxPage from "@/app/(site)/[locale]/inbox/page";
import { inboxLabels, toInboxItems } from "@/app/(site)/[locale]/inbox/inbox-copy";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { createNotification } from "@/src/modules/notifications/application/notification-service";
import type { Notification, NotificationType } from "@/src/modules/notifications/domain/notification-types";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";
import type { ConsumerInboxItem } from "@/src/modules/experience/ui/consumer";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";
import { renderServer } from "@/tests/support/render-server";

const state = vi.hoisted(() => ({
  accessToken: undefined as string | undefined,
  pathname: "/inbox",
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.accessToken ? { name, value: state.accessToken } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push, refresh: state.refresh, replace: vi.fn() }),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
}));

async function signInAs(): Promise<string> {
  const result = await provisionUser({
    email: "member-01712345678@example.com",
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "bn-BD",
    roles: ["learner"],
  });

  state.accessToken = result.tokens.accessToken;

  return result.user.id;
}

/** A stored notification with an explicit instant, for the pure grouping assertions. */
function storedNotification(input: {
  id: string;
  type: NotificationType;
  createdAt: string;
  readAt?: string;
}): Notification {
  return {
    id: input.id,
    recipientId: "u1",
    type: input.type,
    title: "Title",
    body: "Body",
    href: "/home",
    dedupeKey: `${input.type}:${input.id}`,
    readAt: input.readAt,
    createdAt: input.createdAt,
  };
}

/** A resolved inbox row, as the server page (and the filtered GET) would hand it to the island. */
function inboxItem(input: {
  id: string;
  title: string;
  category: ConsumerInboxItem["category"];
  read: boolean;
}): ConsumerInboxItem {
  return {
    id: input.id,
    title: input.title,
    body: "Resolved body",
    href: "/home",
    read: input.read,
    timestamp: "Nov 30, 12:00 PM",
    icon: "check_circle",
    accent: "primary",
    group: "today",
    category: input.category,
  };
}

describe("Consumer inbox (/inbox)", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    state.accessToken = undefined;
    state.pathname = "/inbox";
    state.push.mockReset();
    state.refresh.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the ported Notification Center inside the consumer shell with the member's inbox", async () => {
    const userId = await signInAs();
    // The shell's chrome (bell, account menu) is the viewer island's; it fetches `/api/viewer`.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            viewer: { id: userId, name: "Ahsan Habib", initials: "AH", roles: ["learner"] },
            unread: 1,
            membershipActive: false,
          }),
          { status: 200 },
        ),
      ),
    );

    await createNotification({
      recipientId: userId,
      type: "content_hidden",
      title: "Your thread was hidden",
      body: "An administrator hid your thread in the community.",
      href: "/community",
      dedupeKey: "content_hidden:t1",
    });

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByRole("heading", { name: "Notification Center" })).toBeInTheDocument();
    expect(screen.getByText("1 Unread Alerts")).toBeInTheDocument();
    // The stored row's copy is resolved to the active (default English) locale at render time.
    expect(screen.getByText("Your thread was hidden")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeEnabled();
    // The shell's bell is the viewer island's; it targets the consumer notification hub (`/inbox`).
    expect(await screen.findByRole("link", { name: "Notifications" })).toHaveAttribute("href", "/inbox");
  });

  it("shows the all-caught-up empty state and disables mark-all when the inbox is empty", async () => {
    await signInAs();

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByText("All Caught Up")).toBeInTheDocument();
    expect(screen.getByText("You are all caught up")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  });

  it("marks the whole inbox read and refreshes the server page", async () => {
    const userId = await signInAs();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    await createNotification({
      recipientId: userId,
      type: "content_approved",
      title: "Your submission was published",
      body: "An editor approved and published your research submission.",
      href: "/archive",
      dedupeKey: "content_approved:i1",
    });

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/notifications/read-all",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(state.refresh).toHaveBeenCalled());
  });

  it("marks a row read before following its destination", async () => {
    const userId = await signInAs();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    const created = await createNotification({
      recipientId: userId,
      type: "reply_posted",
      title: "New reply in a discussion you're part of",
      body: "Someone replied to a community thread you're part of.",
      href: "/community/thread-9",
      dedupeKey: "reply_posted:reply-1",
    });

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    fireEvent.click(screen.getByRole("button", { name: /New reply in a discussion/ }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/notifications/${created.notification.id}/read`,
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/community/thread-9"));
  });

  it("buckets notifications by recency and maps each type's glyph and accent", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    const items = toInboxItems(
      [
        storedNotification({ id: "a", type: "content_hidden", createdAt: "2026-11-30T12:00:00.000Z" }),
        storedNotification({ id: "b", type: "reply_posted", createdAt: "2026-11-27T12:00:00.000Z" }),
        storedNotification({ id: "c", type: "session_confirmed", createdAt: "2026-11-10T12:00:00.000Z" }),
      ],
      "en",
      now,
    );

    expect(items.map((item) => item.group)).toEqual(["today", "earlierThisWeek", "archiveUpdates"]);
    expect(items[0]).toMatchObject({ icon: "visibility_off", accent: "tertiary", read: false });
    expect(items[2]).toMatchObject({ icon: "event_available", accent: "primary" });
  });

  it("resolves the status line from the unread count", () => {
    expect(inboxLabels("en", 0).status).toBe("All Caught Up");
    expect(inboxLabels("en", 3).status).toBe("3 Unread Alerts");
  });

  it("filters the feed by unread and by category through the server and shows the empty-filter copy", async () => {
    const userId = await signInAs();

    const content = await createNotification({
      recipientId: userId,
      type: "content_approved",
      title: "Your submission was published",
      body: "An editor approved and published your research submission.",
      href: "/archive",
      dedupeKey: "content_approved:filter-1",
    });

    const community = await createNotification({
      recipientId: userId,
      type: "reply_posted",
      title: "New reply in a discussion you're part of",
      body: "Someone replied to a community thread you're part of.",
      href: "/community",
      dedupeKey: "reply_posted:filter-2",
    });

    // Mark the content row read so the Unread filter has something to hide.
    await getMemoryNotificationRepository().markNotificationRead(
      content.notification.id,
      new Date().toISOString(),
    );

    const contentItem = inboxItem({
      id: content.notification.id,
      title: "Your submission was published",
      category: "content",
      read: true,
    });
    const communityItem = inboxItem({
      id: community.notification.id,
      title: "New reply in a discussion you're part of",
      category: "community",
      read: false,
    });

    // The server drives filtering: each chip/toggle re-fetches `/api/notifications` with its params.
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === "string" ? input : input.toString(), "http://localhost");

      if (url.pathname === "/api/viewer") {
        return new Response(
          JSON.stringify({
            viewer: { id: userId, name: "Ahsan Habib", initials: "AH", roles: ["learner"] },
            unread: 1,
            membershipActive: false,
          }),
          { status: 200 },
        );
      }

      const unread = url.searchParams.get("unread") === "true";
      const category = url.searchParams.get("category");
      let rows = [contentItem, communityItem];

      if (unread) {
        rows = rows.filter((row) => !row.read);
      }

      if (category) {
        rows = rows.filter((row) => row.category === category);
      }

      return new Response(JSON.stringify({ items: rows, nextCursor: null }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    // The stored copy is resolved to the active (default English) locale catalog at render time.
    expect(screen.getByText("Your submission was published")).toBeInTheDocument();
    expect(screen.getByText("New reply in a discussion you're part of")).toBeInTheDocument();

    // The Unread toggle asks the server for unread rows only, hiding the read one.
    fireEvent.click(screen.getByRole("button", { name: "Unread" }));
    await waitFor(() =>
      expect(screen.queryByText("Your submission was published")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("New reply in a discussion you're part of")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications?locale=en&unread=true",
      expect.objectContaining({ credentials: "include" }),
    );

    // Back to All, then a category chip narrows the feed to that category only.
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.click(screen.getByRole("button", { name: "Membership" }));
    await waitFor(() =>
      expect(
        screen.queryByText("New reply in a discussion you're part of"),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByText("Your submission was published")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing in this filter yet.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/notifications?locale=en&category=membership",
      expect.objectContaining({ credentials: "include" }),
    );

    // Clicking the active chip again clears the category filter.
    fireEvent.click(screen.getByRole("button", { name: "Membership" }));
    await waitFor(() =>
      expect(screen.getByText("New reply in a discussion you're part of")).toBeInTheDocument(),
    );
  });

  it("dismisses a row optimistically through a hard DELETE", async () => {
    const userId = await signInAs();

    const created = await createNotification({
      recipientId: userId,
      type: "content_hidden",
      title: "Your thread was hidden",
      body: "An administrator hid your thread in the community.",
      href: "/community",
      dedupeKey: "content_hidden:dismiss-1",
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input.toString(), "http://localhost");

      if (url.pathname === "/api/viewer") {
        return new Response(
          JSON.stringify({
            viewer: { id: userId, name: "Ahsan Habib", initials: "AH", roles: ["learner"] },
            unread: 1,
            membershipActive: false,
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ removed: true }), { status: 200 });
    });

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    expect(screen.getByText("Your thread was hidden")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/notifications/${created.notification.id}`,
        expect.objectContaining({ method: "DELETE", credentials: "include" }),
      ),
    );
    // The row is dropped from the feed without a reload.
    await waitFor(() => expect(screen.queryByText("Your thread was hidden")).not.toBeInTheDocument());
  });

  it("loads and appends the next page when the first page hands the island a cursor", async () => {
    const userId = await signInAs();

    // A full first page (the island's page size) so the server hands in a non-null cursor.
    for (let index = 0; index < 21; index += 1) {
      await createNotification({
        recipientId: userId,
        type: "reply_posted",
        title: `Seeded notification ${index}`,
        body: "Someone replied to a community thread you're part of.",
        href: "/community",
        dedupeKey: `reply_posted:seed-${index}`,
      });
    }

    const nextPageItem = inboxItem({
      id: "next-page-row",
      title: "Loaded from the second page",
      category: "community",
      read: false,
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === "string" ? input : input.toString(), "http://localhost");

      if (url.pathname === "/api/viewer") {
        return new Response(
          JSON.stringify({
            viewer: { id: userId, name: "Ahsan Habib", initials: "AH", roles: ["learner"] },
            unread: 21,
            membershipActive: false,
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({ items: [nextPageItem], nextCursor: null }),
        { status: 200 },
      );
    });

    vi.stubGlobal("fetch", fetchMock);

    await renderServer(InboxPage({ params: Promise.resolve({ locale: "en" }) }));

    fireEvent.click(screen.getByRole("button", { name: /Load more/ }));

    await waitFor(() => expect(screen.getByText("Loaded from the second page")).toBeInTheDocument());
    // The fetch carried the keyset cursor the first page returned.
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("beforeId="),
      expect.objectContaining({ credentials: "include" }),
    );
  });
});
