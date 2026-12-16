import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  CommunityHubScreen,
  type CommunityHubCardLabels,
  type CommunityHubLabels,
} from "@/src/modules/experience/ui/consumer/community/community-hub-screen";
import { CommunityThreadScreen } from "@/src/modules/experience/ui/consumer/community/community-thread-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const CARD_LABELS: CommunityHubCardLabels = {
  hidden: "Hidden",
  locked: "Locked",
  postedBy: "Posted by",
  justNow: "just now",
  minutesAgo: "{count}m ago",
  hoursAgo: "{count}h ago",
  daysAgo: "{count}d ago",
  replyCountOne: "{count} reply",
  replyCountOther: "{count} replies",
  save: { save: "Save", saved: "Saved", signIn: "Sign in to save", error: "Save failed" },
  vote: { upvote: "Upvote", downvote: "Downvote", signIn: "Sign in to vote", error: "Vote failed" },
};

const HUB_LABELS: CommunityHubLabels = {
  eyebrow: "Discussions",
  heroTitle: "Community Hub",
  heroLead: "Discuss research with the community.",
  startThread: "Start a Thread",
  feedPopular: "Popular",
  feedSaved: "Saved",
  savedAria: "Saved threads",
  sortAria: "Sort threads",
  savedLink: "Saved",
  threadCount: "1 thread",
  sortTrending: "Trending",
  sortNewest: "Newest",
  sortTop: "Top",
  emptyMessage: "Nothing here yet.",
  railRecentComments: "Recent comments",
  railMember: "A member",
  railCommentIn: "commented in",
  railKnowledgeDomains: "Knowledge Domains",
  ctaEyebrow: "Scholar",
  ctaTitle: "Become a scholar",
  ctaBody: "Apply now.",
  applyNow: "Apply Now",
};

describe("community dense band", () => {
  it("bands the hub with the shared dense hero and one blue primary", () => {
    render(
      <CommunityHubScreen
        activeSort="newest"
        authors={{}}
        canSave={false}
        canVote={false}
        cardLabels={CARD_LABELS}
        categories={[]}
        labels={HUB_LABELS}
        recentReplies={[]}
        savedView={false}
        threads={[]}
        viewerSaves={undefined}
        viewerVotes={undefined}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Community Hub");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
    expect(screen.getByText("Discussions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a Thread" })).toHaveAttribute(
      "href",
      "/community/new",
    );
    expect(screen.getByRole("link", { name: "Apply Now" })).toHaveAttribute("href", "/scholar-verify");
  });

  it("bands the thread view with exactly one headline", () => {
    render(
      <CommunityThreadScreen
        labels={{
          eyebrow: "Discussions",
          back: "Back to community",
          startedTemplate: "Started {date}",
          locked: "Locked",
          lockedNotice: "This thread is locked.",
          repliesTitle: "Replies",
          noReplies: "No replies yet.",
          replySignIn: "Sign in to reply",
        }}
        moderationLabels={{
          title: "Moderation",
          hidden: "Hidden",
          visible: "Visible",
          note: "Note",
          restore: "Restore",
          hide: "Hide",
          unlock: "Unlock",
          lock: "Lock",
          error: "Failed",
        }}
        moderator={false}
        replies={[]}
        replyLabels={{
          title: "Post a reply",
          lead: "Share your perspective.",
          label: "Reply",
          posting: "Posting…",
          post: "Post reply",
          error: "Failed",
        }}
        reportLabels={{
          report: "Report",
          reason: "Reason",
          detail: "Detail",
          submit: "Submit",
          cancel: "Cancel",
          confirmed: "Reported",
          error: "Failed",
          reasons: {
            spam: "Spam",
            harassment: "Harassment",
            misinformation: "Misinformation",
            "off-topic": "Off-topic",
            other: "Other",
          },
        }}
        signedIn={false}
        thread={{
          id: "t1",
          authorId: "u1",
          category: "General",
          title: "Indus Valley thread",
          body: "Body",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          locked: false,
          moderationState: "visible",
        }}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Indus Valley thread");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
  });
});
