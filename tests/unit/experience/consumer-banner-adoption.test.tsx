import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CommunityComposerScreen } from "@/src/modules/experience/ui/consumer/community/community-composer-screen";
import {
  NotificationCenterScreen,
  type ConsumerInboxItem,
  type ConsumerInboxLabels,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from "@/src/modules/notifications/domain/notification-types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const CATEGORY_LABELS = Object.fromEntries(
  NOTIFICATION_CATEGORIES.map((category) => [category, category]),
) as Record<NotificationCategory, string>;

const INBOX_LABELS: ConsumerInboxLabels = {
  title: "Notification Center",
  status: "1 Unread Alert",
  markAllRead: "Mark all as read",
  marking: "Marking…",
  error: "Something went wrong.",
  unreadDot: "Unread",
  groupToday: "Today",
  groupEarlierThisWeek: "Earlier this week",
  groupArchiveUpdates: "Archive updates",
  emptyTitle: "All Caught Up",
  emptyLead: "You are all caught up",
  filterAll: "All",
  filterUnread: "Unread",
  filterEmpty: "Nothing in this filter yet.",
  loadMore: "Load more",
  loadingMore: "Loading…",
  dismiss: "Dismiss",
  categoryLabels: CATEGORY_LABELS,
};

const UNREAD_ITEM: ConsumerInboxItem = {
  id: "n1",
  title: "A new reply",
  body: "Someone replied.",
  href: "/community",
  read: false,
  timestamp: "Nov 30, 12:00 PM",
  icon: "check_circle",
  accent: "primary",
  group: "today",
  category: "community",
};

const COMPOSER_LABELS = {
  title: "Discussion title",
  titlePlaceholder: "Give your discussion a name",
  category: "Category",
  categoryAria: "Category",
  suggestedAria: "Suggested categories",
  categoryPlaceholder: "General",
  body: "Body",
  bodyPlaceholder: "Share the details",
  cancel: "Cancel",
  posting: "Posting",
  post: "Post discussion",
  error: "Could not post.",
};

describe("shared account banner adoption", () => {
  it("surfaces an inbox write failure through the pinned banner", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));

    render(
      <NotificationCenterScreen items={[UNREAD_ITEM]} labels={INBOX_LABELS} cursor={null} locale="en" />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Something went wrong.");
    // The pinned `AccountBanner` is a `<div role="alert">` carrying the tone icon; the bare inline
    // `<p role="alert">` it replaced had neither.
    expect(alert.tagName).toBe("DIV");
    expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("error");
  });

  it("surfaces a composer submit failure through the pinned banner", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 500 })));

    const { container } = render(
      <CommunityComposerScreen
        backLabel="Back to community"
        suggestedCategories={["General"]}
        heroEyebrow="Community"
        heroTitle="Start a discussion"
        heroLead="Share a question with the community."
        labels={COMPOSER_LABELS}
      />,
    );

    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not post.");
    expect(alert.tagName).toBe("DIV");
    expect(alert.querySelector(".material-symbols-outlined")?.textContent).toBe("error");
  });
});
