import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  NotificationCenterScreen,
  type ConsumerInboxLabels,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: ConsumerInboxLabels = {
  title: "Notification Center",
  status: "1 Unread Alert",
  markAllRead: "Mark all as read",
  marking: "Marking…",
  error: "Failed",
  unreadDot: "Unread",
  groupToday: "Today",
  groupEarlierThisWeek: "Earlier this week",
  groupArchiveUpdates: "Archive updates",
  emptyTitle: "All Caught Up",
  emptyLead: "You are all caught up.",
  filterAll: "All",
  filterUnread: "Unread",
  filterEmpty: "Nothing in this filter yet.",
  loadMore: "Load more",
  loadingMore: "Loading…",
  dismiss: "Dismiss",
  categoryLabels: {
    security: "Security",
    membership: "Membership",
    content: "Content",
    community: "Community",
    sessions: "Sessions",
    announcement: "Announcement",
  },
};

describe("notification dense band", () => {
  it("bands the notification centre with exactly one headline", () => {
    render(<NotificationCenterScreen items={[]} labels={LABELS} cursor={null} locale="en" />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Notification Center");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
    expect(screen.getByText("1 Unread Alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeInTheDocument();
  });
});
