# Plan: Netflix-style Page Conversion — Wave 4 (Detail, workbench, community & form family)

**Source:** docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
**Created:** 2026-12-14
**Status:** draft

## Summary

Wave 1 landed the seven shared primitives; Wave 2 rebuilt the immersive tail; Wave 3 rebuilt the
Browse family. Wave 4 rebuilds the **Detail, workbench, community and form family** named by the
spec's §8 wave roadmap and §6.1 family table: the community family (`/community`, `/community/new`,
`/community/[id]`, `/categories/[category]`, `/tags/[tag]`), the people surfaces (`/scholars`,
`/u/[id]`), the account workbench (`/account/profile`, `/account/preferences`, `/account/security`,
`/account/devices`, `/account/notifications`, `/inbox`), the journal-club family (`/sessions`,
`/sessions/[id]`), and the two form surfaces (`/scholar-verify`, `/feedback`).

**Every Wave 4 surface is dense** (spec §4.2/§6.1) — none is immersive, so `app/theme.css` is
untouched and no page takes the black-and-blue canvas. Each surface adopts the Netflix *structure*
(§3.1): a compressed hero band from the shared `HeroFrame` in place of the page's ad-hoc `<header>`
or gradient `<section>`, echoed content shapes, at most one blue primary, and progressive disclosure.

Presentation only: no route, data, service, gating, dependency or migration change. Every island
keeps its fetch, state machine, handler, aria role and link targets; only the hero band, the surface
tones and the primitive composition change. `/inbox` needs no edit at all — its island
(`NotificationCenterScreen`) owns the header, so banding the island bands the route.

The plan resolves six questions the reconnaissance raised:

1. **Every eyebrow can be sourced from keys that already exist in both locales, so no new i18n key
   is introduced anywhere in this wave** and `tests/unit/i18n.test.ts` stays green untouched. The
   reusable chrome keys are `layout.community.eyebrow` ("SCHOLARLY DISCOURSE"),
   `layout.settings.eyebrow` ("YOUR SETTINGS"), `layout.notifications.eyebrow` ("YOUR INBOX"),
   `layout.categories.eyebrow` ("COMMUNITY CATEGORIES"), `layout.profile.eyebrow`
   ("YOUR PROFILE"), `layout.sessions.eyebrow` ("LIVE READING"), `layout.scholarVerify.eyebrow`
   ("SCHOLAR VERIFICATION"); plus `community.hero.eyebrow` ("Discussions"), `community.new.title` /
   `community.new.lead` (present but unused), `marketing.tags.eyebrow` ("Research Topic") and
   `settings.feedback.eyebrow` ("Feedback").
2. **Two `h1`s are not possible.** Three surfaces currently render more than one `h1` and are fixed
   here: `/scholar-verify` renders the page `h1` plus `VerificationForm`'s own `h1` (and
   `FrozenApplication`'s `h1`); `/account/notifications` renders a page `h1` above the island that
   already renders one; `/account/profile` renders a page `h1` above `ProfileHero`'s `h1`. The fix in
   each case is to keep exactly one `HeroFrame`/`ProfileHero` `h1` and demote or delete the others.
   The `scholar-verify` form and frozen titles are **different text** from the page title
   (`identity.scholarVerify.title` = "Scholar Verification" vs the form's own "Credentials"), so the
   existing `scholar-verify-page.test.tsx` single-match assertion survives when those `h1`s become
   `h2`s.
3. **One blue primary, per branch.** The community hub carries two filled gradient CTAs today
   (`startThread` in the hero and `applyNow` in the rail card); the hero's `startThread` becomes the
   single `PrimaryAction` and the rail's `applyNow` is demoted to `SecondaryAction`. Every submit
   button that is not the screen's primary is demoted to the outline recipe.
4. **The `/scholars` directory is hardcoded English with no i18n label type.** It keeps its English
   strings verbatim — `tests/integration/consumer-archive-screens.test.tsx` pins
   `"Scholars & Experts Directory"` and `"1 published monographs"` — and only the header is swapped
   for `HeroFrame`. No label type is invented, so no catalog is touched.
5. **`ProfileHero` is the profile surfaces' single `h1`.** It gains an optional `eyebrow` prop and a
   dense band wash; `/account/profile` drops its redundant page `<header>` and passes
   `layout.profile.eyebrow`, while `/u/[id]` passes no eyebrow (a public visit is not "your profile").
6. **The sessions restricted panel keeps its `role="alert"`.** The guest branch wraps `HeroFrame` in
   the alert container rather than replacing it, so the `sessions-pages.test.tsx` restricted-state
   contract is unchanged.

Two contracts must survive untouched:

- `tests/integration/community-page.test.tsx` — the hub still heads with a level-1 heading reading
  `Community Hub`, still links `Start a Thread` to `/community/new`, still shows `Knowledge Domains`,
  still links `Apply Now` to `/scholar-verify`, and the thread view still heads with the thread title
  and keeps its reply/sign-in affordances.
- `tests/integration/sessions-pages.test.tsx` — the list still heads with the session title, still
  links `View session` to `/sessions/s1`, and the restricted state still heads with
  `Sign in to view sessions`.

Wave 5 is sequenced after this wave's green gate and browser walk; see *Wave roadmap* at the end.

## Files

**Create**
- `tests/unit/experience/community-band-dense.test.tsx`
- `tests/unit/experience/people-band-dense.test.tsx`
- `tests/unit/experience/account-workbench-dense.test.tsx`
- `tests/unit/experience/notification-band-dense.test.tsx`
- `tests/unit/experience/sessions-band-dense.test.tsx`
- `tests/unit/experience/scholar-verify-band-dense.test.tsx`

**Modify**
- `src/modules/experience/ui/consumer/community/community-hub-screen.tsx`
- `src/modules/experience/ui/consumer/community/community-composer-screen.tsx`
- `src/modules/experience/ui/consumer/community/community-thread-screen.tsx`
- `app/(site)/[locale]/community/new/page.tsx`
- `app/(site)/[locale]/categories/[category]/page.tsx`
- `app/(site)/[locale]/tags/[tag]/page.tsx`
- `src/modules/experience/ui/consumer/scholars-directory-screen.tsx`
- `src/modules/identity/ui/profile-hero.tsx`
- `app/(site)/[locale]/u/[id]/page.tsx`
- `app/(site)/[locale]/account/profile/page.tsx`
- `app/(site)/[locale]/account/preferences/page.tsx`
- `app/(site)/[locale]/account/security/page.tsx`
- `app/(site)/[locale]/account/devices/page.tsx`
- `app/(site)/[locale]/account/notifications/page.tsx`
- `src/modules/experience/ui/consumer/notification-center-screen.tsx`
- `src/modules/experience/ui/consumer/sessions/sessions-list-screen.tsx`
- `src/modules/experience/ui/consumer/sessions/session-detail-screen.tsx`
- `app/(site)/[locale]/scholar-verify/page.tsx`
- `src/modules/verification/ui/verification-form.tsx`
- `app/(site)/[locale]/feedback/page.tsx`
- `tests/integration/topic-browse-pages.test.tsx`
- `tests/integration/feedback-pages.test.tsx`
- `tests/integration/scholar-verify-page.test.tsx`

**Test** — every created/modified file above is exercised by the gate commands
`npm run typecheck`, `npm run lint`, `npm test`, `npm run docs:check`.

---

## Task 1: Band the community family with the shared dense hero

Owner: frontend-implementer
Estimated: ~15 min

### Files
- Modify: `src/modules/experience/ui/consumer/community/community-hub-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/community/community-composer-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/community/community-thread-screen.tsx`
- Modify: `app/(site)/[locale]/community/new/page.tsx`
- Create: `tests/unit/experience/community-band-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/community-band-dense.test.tsx`

```tsx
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
          locked: false,
          moderationState: "visible",
          score: 0,
        }}
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Indus Valley thread");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
  });
});
```

Why: the hub and the thread view are the two community surfaces with an `h1` today; the test pins the
single-headline, `border-b` dense band the primitives produce, the eyebrow, and the two CTA targets.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/community-band-dense.test.tsx
```

Expected: fails — the hub's `h1` sits inside a gradient `rounded-3xl` `<section>` (no `border-b`) and
the hub renders two filled gradients, and the thread `h1` is inside a bare `<header>`.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/community/community-hub-screen.tsx`:

1. Add the primitive import after the `next/link` import:

```tsx
import { HeroFrame, PrimaryAction, SecondaryAction } from "../primitives";
```

2. Replace the gradient hero `<section>` (lines 482–498) with the shared dense band, moving the
   `startThread` link into the band as the screen's single `PrimaryAction`:

```tsx
      <HeroFrame
        eyebrow={labels.eyebrow}
        lead={labels.heroLead}
        title={labels.heroTitle}
        actions={<PrimaryAction href="/community/new">{labels.startThread}</PrimaryAction>}
      />
```

3. Replace the rail CTA card's filled `applyNow` link (lines 615–620) with the outline
   `SecondaryAction` so the screen keeps exactly one blue primary:

```tsx
            <SecondaryAction href="/scholar-verify" className="mt-4">
              {labels.applyNow}
            </SecondaryAction>
```

In `src/modules/experience/ui/consumer/community/community-composer-screen.tsx`:

4. Add the primitive import:

```tsx
import { HeroFrame } from "../primitives";
```

5. Add three props to the component signature and render the band above the back link:

```tsx
export function CommunityComposerScreen({
  backLabel,
  suggestedCategories,
  heroEyebrow,
  heroTitle,
  heroLead,
  labels,
}: {
  backLabel: string;
  suggestedCategories: string[];
  heroEyebrow: string;
  heroTitle: string;
  heroLead: string;
  labels: CommunityComposerFormLabels;
}) {
```

```tsx
  return (
    <div className="max-w-3xl mx-auto">
      <HeroFrame eyebrow={heroEyebrow} title={heroTitle} lead={heroLead} />
      <Link
        href="/community"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline my-4"
      >
        <span className="material-symbols-outlined text-base">arrow_back</span>
        {backLabel}
      </Link>
```

6. Replace the submit button's gradient class with the shared primary recipe (the single blue
   primary on this screen):

```tsx
          <button
            className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? labels.posting : labels.post}
          </button>
```

In `src/modules/experience/ui/consumer/community/community-thread-screen.tsx`:

7. Add the primitive import:

```tsx
import { HeroFrame, PrimaryAction, SecondaryAction } from "../primitives";
```

8. Add `eyebrow` to `CommunityThreadLabels`:

```tsx
export type CommunityThreadLabels = {
  eyebrow: string;
  back: string;
  startedTemplate: string;
  locked: string;
  lockedNotice: string;
  repliesTitle: string;
  noReplies: string;
  replySignIn: string;
};
```

9. Replace the `<header>` (lines 412–437) with the dense band, keeping the category pill and locked
   badge as band actions beside the outline back link:

```tsx
      <HeroFrame
        eyebrow={labels.eyebrow}
        lead={started}
        title={thread.title}
        actions={
          <>
            <Link
              className="px-2.5 py-0.5 rounded bg-primary/15 text-primary text-[11px] font-bold uppercase tracking-wide"
              href={`/categories/${encodeURIComponent(thread.category)}`}
            >
              {thread.category}
            </Link>
            {thread.locked ? (
              <span className="px-2.5 py-0.5 rounded bg-surface-container-high text-[11px] font-bold text-on-surface-variant">
                {labels.locked}
              </span>
            ) : null}
            <SecondaryAction href="/community">{labels.back}</SecondaryAction>
          </>
        }
      />
```

10. Replace the reply form's gradient submit button (lines 255–261) with the shared primary recipe:

```tsx
        <button
          className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-container disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? labels.posting : labels.post}
        </button>
```

11. Replace the report panel's filled submit button (lines 156–162) with the outline recipe so the
    reply form stays the only blue primary:

```tsx
        <button
          className="px-4 py-2 rounded-xl border border-outline-variant/40 bg-surface-container/60 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-60"
          disabled={busy}
          onClick={() => void submit()}
          type="button"
        >
          {labels.submit}
        </button>
```

12. Replace the guest sign-in link (lines 508–514) with the shared primary action:

```tsx
          <PrimaryAction href={`/auth?next=${encodeURIComponent(`/community/${thread.id}`)}`}>
            <span className="material-symbols-outlined text-base">login</span>
            {labels.replySignIn}
          </PrimaryAction>
```

In `app/(site)/[locale]/community/[id]/page.tsx`:

13. Feed the new `eyebrow` field in `buildThreadLabels` from the key that already exists in both
    locales:

```tsx
  return {
    eyebrow: t(locale, "community.hero.eyebrow"),
    back: t(locale, "community.back"),
    startedTemplate: t(locale, "community.thread.started"),
    locked: t(locale, "community.card.locked"),
    lockedNotice: t(locale, "community.thread.lockedNotice"),
    repliesTitle: t(locale, "community.thread.repliesTitle"),
    noReplies: t(locale, "community.thread.noReplies"),
    replySignIn: t(locale, "community.reply.signIn"),
  };
```

In `app/(site)/[locale]/community/new/page.tsx`:

14. Feed the composer's new hero props from the unused-but-present `community.new.*` keys:

```tsx
        <CommunityComposerScreen
          backLabel={t(locale, "community.back")}
          heroEyebrow={t(locale, "layout.community.eyebrow")}
          heroLead={t(locale, "community.new.lead")}
          heroTitle={t(locale, "community.new.title")}
          labels={buildFormLabels(locale)}
          suggestedCategories={suggestedCategories}
        />
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/community-band-dense.test.tsx
npm test -- tests/integration/community-page.test.tsx
npm run typecheck
```

Expected:
```
✓ community dense band > bands the hub with the shared dense hero and one blue primary
✓ community dense band > bands the thread view with exactly one headline
Tests  2 passed
```
and the existing community contract (hub heading `Community Hub`, `Start a Thread` → `/community/new`,
`Knowledge Domains`, `Apply Now` → `/scholar-verify`, thread heading + `Post reply`, guest
`Sign in to reply` → `/auth?next=%2Fcommunity%2Ft1`) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/community/community-hub-screen.tsx src/modules/experience/ui/consumer/community/community-composer-screen.tsx src/modules/experience/ui/consumer/community/community-thread-screen.tsx "app/(site)/[locale]/community/new/page.tsx" "app/(site)/[locale]/community/[id]/page.tsx" tests/unit/experience/community-band-dense.test.tsx
git commit -m "feat(community): band the hub, composer and thread with the dense hero"
```

---

## Task 2: Band the category and tag indexes with the dense hero

Owner: frontend-implementer
Estimated: ~8 min

### Files
- Modify: `app/(site)/[locale]/categories/[category]/page.tsx`
- Modify: `app/(site)/[locale]/tags/[tag]/page.tsx`
- Modify: `tests/integration/topic-browse-pages.test.tsx`

### Step 1 — Write the failing test

Extend `tests/integration/topic-browse-pages.test.tsx`: in the `/categories/[category]` case, after
the existing `heading "General"` assertion, add:

```tsx
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent(category);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
```

and in the `/tags/[tag]` case, after the existing `heading "climate"` assertion, add the same
three-line block using the tag value.

Why: it pins the compressed `border-b` band and the single-headline invariant on both browse
surfaces, mirroring the Wave-3 `/topics` assertion.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/integration/topic-browse-pages.test.tsx
```

Expected: fails — both `h1`s sit inside a gradient `rounded-3xl` `<header>` whose closest `<section>`
is the page wrapper, not the band.

### Step 3 — Implement the complete code

In `app/(site)/[locale]/categories/[category]/page.tsx`:

1. Add the primitive import beside the other `@/src` imports:

```tsx
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
```

2. Replace the gradient `<header>` (lines 95–112) with the dense band:

```tsx
        <HeroFrame
          eyebrow={t(locale, "layout.categories.eyebrow")}
          lead={t(locale, "community.category.lead")}
          title={category}
          actions={<SecondaryAction href="/topics">{t(locale, "community.category.back")}</SecondaryAction>}
        />
```

3. Drop the now-unused `import Link from "next/link";` if no other `Link` remains in the file.

In `app/(site)/[locale]/tags/[tag]/page.tsx`:

4. Add the primitive import:

```tsx
import { HeroFrame, SecondaryAction } from "@/src/modules/experience/ui/consumer/primitives";
```

5. Replace the gradient `<header>` (lines 76–93) with the dense band:

```tsx
        <HeroFrame
          eyebrow={t(locale, "marketing.tags.eyebrow")}
          lead={t(locale, "marketing.tags.lead")}
          title={tag}
          actions={<SecondaryAction href="/topics">{t(locale, "marketing.tags.backToTopics")}</SecondaryAction>}
        />
```

6. Drop the now-unused `import Link from "next/link";` if no other `Link` remains in the file.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/integration/topic-browse-pages.test.tsx
npm run typecheck
```

Expected: the topic-browse suite passes, with the new band assertions green and the existing
`/topics`, `/categories/[category]` (`Visible thread` → `/community/t1`) and empty-state contracts
unchanged.

### Step 5 — Commit

```
git add "app/(site)/[locale]/categories/[category]/page.tsx" "app/(site)/[locale]/tags/[tag]/page.tsx" tests/integration/topic-browse-pages.test.tsx
git commit -m "feat(topics): band the category and tag indexes with the dense hero"
```

---

## Task 3: Band the people surfaces with the dense hero

Owner: frontend-implementer
Estimated: ~12 min

### Files
- Modify: `src/modules/experience/ui/consumer/scholars-directory-screen.tsx`
- Modify: `src/modules/identity/ui/profile-hero.tsx`
- Modify: `app/(site)/[locale]/u/[id]/page.tsx`
- Modify: `app/(site)/[locale]/account/profile/page.tsx`
- Create: `tests/unit/experience/people-band-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/people-band-dense.test.tsx`

```tsx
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
          bio: null,
          roles: ["learner"],
          createdAt: "2026-02-10T00:00:00.000Z",
          scholar: null,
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
```

Why: it pins the directory band, the directory's single headline, its `Apply as Scholar` target, and
`ProfileHero`'s new `eyebrow` plus its status as the profile's one headline.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/people-band-dense.test.tsx
```

Expected: fails — the directory `h1` sits in a bare `div`, and `ProfileHero` takes no `eyebrow` prop
(TypeScript error) and renders no eyebrow text.

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/scholars-directory-screen.tsx`:

1. Add the primitive import beside `ScholarAvatar`:

```tsx
import { HeroFrame, PrimaryAction } from "./primitives";
```

2. Replace the directory header block (lines 58–78) with the dense band, keeping the hardcoded
   English strings verbatim:

```tsx
      <HeroFrame
        className="mb-6"
        eyebrow="Verified Researchers & Editorial Fellows"
        lead="Discover verified contributors authoring Bangla research comprehension guides across South Asia."
        title="Scholars & Experts Directory"
        actions={<PrimaryAction href="/scholar-verify">Apply as Scholar</PrimaryAction>}
      />
```

In `src/modules/identity/ui/profile-hero.tsx`:

3. Add `eyebrow` to `ProfileHeroLabels`' sibling prop set — a top-level optional prop, not a label:

```tsx
export function ProfileHero({
  profile,
  locale,
  labels,
  isOwner,
  eyebrow,
}: {
  profile: PublicProfile;
  locale: string | null;
  labels: ProfileHeroLabels;
  isOwner: boolean;
  eyebrow?: string;
}) {
```

4. Render the eyebrow above the name and give the header the dense band wash:

```tsx
    <header className="profile-hero flex items-start gap-4 border-b border-outline-variant/25 pb-6">
```

```tsx
      <div className="profile-hero__body">
        {eyebrow ? (
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary mb-1">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="profile-hero__name">{profile.displayName}</h1>
```

In `app/(site)/[locale]/u/[id]/page.tsx`:

5. Leave the `ProfileHero` call unchanged (no `eyebrow` for a public visit); it already renders the
   profile's single `h1`.

In `app/(site)/[locale]/account/profile/page.tsx`:

6. Delete the redundant page `<header>` (lines 65–72) and pass the eyebrow to `ProfileHero`:

```tsx
    <section className="max-w-4xl flex flex-col gap-6">
      <ProfileHero
        eyebrow={t(locale, "layout.profile.eyebrow")}
        isOwner
        labels={{
          memberSince: t(locale, "identity.profileCard.memberSince"),
          bioEmpty: t(locale, "account.profile.bioEmpty"),
          verificationBadge: t(locale, "account.profile.verificationBadge"),
          degreesLabel: t(locale, "account.profile.degreesLabel"),
          localeLabel: t(locale, "account.profile.localeLabel"),
        }}
        locale={viewer.user.locale}
        profile={profile}
      />
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/people-band-dense.test.tsx
npm test -- tests/integration/consumer-archive-screens.test.tsx
npm test -- tests/integration/member-profile-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ people dense band > bands the scholars directory with the shared dense hero
✓ people dense band > renders the profile hero as the profile's single headline, with an eyebrow when given one
Tests  2 passed
```
and the archive-screens contract (`Scholars & Experts Directory`, `Prof. Nabila Chowdhury`,
`1 published monographs`) plus the member-profile contract (owner `Ahsan Habib`, `Member since`,
`Language: bn-BD`, public `/u/[id]` `Read the summary` → `/content/published`, bn-locale heading,
`Verified scholar` badge) still pass.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/scholars-directory-screen.tsx src/modules/identity/ui/profile-hero.tsx "app/(site)/[locale]/u/[id]/page.tsx" "app/(site)/[locale]/account/profile/page.tsx" tests/unit/experience/people-band-dense.test.tsx
git commit -m "feat(profile): band the scholars directory and profile hero with the dense hero"
```

---

## Task 4: Band the account workbench tabs with the dense hero

Owner: frontend-implementer
Estimated: ~10 min

### Files
- Modify: `app/(site)/[locale]/account/preferences/page.tsx`
- Modify: `app/(site)/[locale]/account/security/page.tsx`
- Modify: `app/(site)/[locale]/account/devices/page.tsx`
- Create: `tests/unit/experience/account-workbench-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/account-workbench-dense.test.tsx` — render the three pages through the
server renderer with the same cookie mock the member-profile suite uses:

```tsx
import React from "react";
import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AccountDevicesPage from "@/app/(site)/[locale]/account/devices/page";
import AccountPreferencesPage from "@/app/(site)/[locale]/account/preferences/page";
import AccountSecurityPage from "@/app/(site)/[locale]/account/security/page";
import { renderServer } from "@/tests/support/render-server";
import { provisionUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";
import { resetLibraryStoreForTesting } from "@/src/modules/library/infrastructure/library-store";
import { resetNotificationStoreForTesting } from "@/src/modules/notifications/infrastructure/notification-store";
import { resetSettingsStoreForTesting } from "@/src/modules/settings/infrastructure/settings-store";

const cookieState = vi.hoisted(() => ({ accessToken: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieState.accessToken ? { name, value: cookieState.accessToken } : undefined,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/account/preferences",
}));

async function signIn() {
  const result = await provisionUser({
    phoneNumber: "01712345678",
    displayName: "Ahsan Habib",
    password: "Okkhor2026",
    locale: "en",
    roles: ["learner"],
    email: "ahsan.habib@example.com",
  });

  cookieState.accessToken = result.tokens.accessToken;
}

async function assertDenseBand(page: React.ReactElement, title: string) {
  await renderServer(page);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading).toHaveTextContent(title);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(heading.closest("section")?.className).toContain("border-b");
}

describe("account workbench dense band", () => {
  beforeEach(() => {
    resetAuthStoreForTesting();
    resetLibraryStoreForTesting();
    resetNotificationStoreForTesting();
    resetSettingsStoreForTesting();
    cookieState.accessToken = undefined;
  });

  it("bands preferences, security and devices with the dense hero", async () => {
    await signIn();

    await assertDenseBand(
      AccountPreferencesPage({ params: Promise.resolve({ locale: "en" }) }),
      "Preferences",
    );
    await assertDenseBand(
      AccountSecurityPage({ params: Promise.resolve({ locale: "en" }) }),
      "Security",
    );
    await assertDenseBand(
      AccountDevicesPage({ params: Promise.resolve({ locale: "en" }) }),
      "Manage access & devices",
    );
  });
});
```

Why: it pins the one-headline, `border-b` band on each workbench tab while the island bodies stay
untouched.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/account-workbench-dense.test.tsx
```

Expected: fails — each `h1` sits inside a bare `<header className="mb-6">` whose closest `<section>`
is the page wrapper, not the band.

### Step 3 — Implement the complete code

In each of the three page files (`preferences`, `security`, `devices`):

1. Add the primitive import beside the other `@/src` imports:

```tsx
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
```

2. Replace the page `<header className="mb-6">` block with the dense band, keeping the section wrapper
   as a plain `div` so the band's `<section>` is the outermost band:

In `account/preferences/page.tsx`:

```tsx
    <div className="max-w-3xl space-y-6">
      <HeroFrame
        eyebrow={t(locale, "layout.settings.eyebrow")}
        lead={t(locale, "account.page.preferences.lead")}
        title={t(locale, "account.page.preferences.title")}
      />
```

In `account/security/page.tsx`:

```tsx
    <div className="max-w-3xl space-y-6">
      <HeroFrame
        eyebrow={t(locale, "layout.settings.eyebrow")}
        lead={t(locale, "account.page.security.lead")}
        title={t(locale, "account.page.security.title")}
      />
```

In `account/devices/page.tsx`:

```tsx
    <div className="max-w-3xl space-y-6">
      <HeroFrame
        eyebrow={t(locale, "layout.settings.eyebrow")}
        lead={t(locale, "account.page.devices.lead")}
        title={t(locale, "account.page.devices.title")}
      />
```

3. Change each file's closing `</section>` to `</div>`.

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/account-workbench-dense.test.tsx
npm test -- tests/integration/member-profile-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ account workbench dense band > bands preferences, security and devices with the dense hero
Tests  1 passed
```
and the member-profile security contract (`Active sessions`, `Email & phone`, `Sign-in & contact`,
`getByLabelText(/Email address/i)`, `getByLabelText(/Mobile number/i)`, the `/account/security`
redirect) still passes.

### Step 5 — Commit

```
git add "app/(site)/[locale]/account/preferences/page.tsx" "app/(site)/[locale]/account/security/page.tsx" "app/(site)/[locale]/account/devices/page.tsx" tests/unit/experience/account-workbench-dense.test.tsx
git commit -m "feat(account): band the workbench tabs with the dense hero"
```

---

## Task 5: Band the notification centre and inbox with the dense hero

Owner: frontend-implementer
Estimated: ~8 min

### Files
- Modify: `src/modules/experience/ui/consumer/notification-center-screen.tsx`
- Modify: `app/(site)/[locale]/account/notifications/page.tsx`
- Create: `tests/unit/experience/notification-band-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/notification-band-dense.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  NotificationCenterScreen,
  type NotificationCenterLabels,
} from "@/src/modules/experience/ui/consumer/notification-center-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: NotificationCenterLabels = {
  status: "1 Unread Alert",
  title: "Notification Center",
  markAllRead: "Mark all as read",
  marking: "Marking…",
  filterAll: "All",
  filterUnread: "Unread",
  emptyTitle: "All Caught Up",
  emptyLead: "You are all caught up.",
  loadMore: "Load more",
  loading: "Loading…",
  error: "Failed",
  dismiss: "Dismiss",
  markRead: "Mark read",
  groupToday: "Today",
  groupEarlier: "Earlier",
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
```

Why: it pins the island's single-headline dense band, the status eyebrow, and the preserved
mark-all-read control.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/notification-band-dense.test.tsx
```

Expected: fails — the island `h1` sits in a bare `div` (no `border-b` on any closest `<section>`).

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/notification-center-screen.tsx`:

1. Add the primitive import beside the other relative imports:

```tsx
import { HeroFrame } from "./primitives";
```

2. Replace the header block (lines 293–308) with the dense band, moving the mark-all-read control into
   the band's `actions` slot:

```tsx
      <HeroFrame
        eyebrow={labels.status}
        title={labels.title}
        actions={
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0 || pending}
            className="px-4 py-2 rounded-xl border border-outline-variant/40 bg-surface-container/60 text-xs font-bold text-on-surface hover:border-primary/60 hover:text-primary disabled:opacity-50"
          >
            {pending ? labels.marking : labels.markAllRead}
          </button>
        }
      />
```

In `app/(site)/[locale]/account/notifications/page.tsx`:

3. Delete the redundant page `<header>` (lines 42–49) and unwrap the section so the island's band is
   the page's only `h1`:

```tsx
  return (
    <NotificationCenterScreen
      items={items}
      labels={inboxLabels(locale, unreadCount)}
      cursor={cursor}
      locale={locale}
    />
  );
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/notification-band-dense.test.tsx
npm test -- tests/integration/consumer-inbox.test.tsx
npm run typecheck
```

Expected:
```
✓ notification dense band > bands the notification centre with exactly one headline
Tests  1 passed
```
and the inbox contract (`/inbox` heading `Notification Center`, `1 Unread Alerts`,
`Your thread was hidden`, `Today`, `Mark all as read`; empty `All Caught Up` + `You are all caught
up`) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/notification-center-screen.tsx "app/(site)/[locale]/account/notifications/page.tsx" tests/unit/experience/notification-band-dense.test.tsx
git commit -m "feat(inbox): band the notification centre with the dense hero"
```

---

## Task 6: Band the journal-club surfaces with the dense hero

Owner: frontend-implementer
Estimated: ~10 min

### Files
- Modify: `src/modules/experience/ui/consumer/sessions/sessions-list-screen.tsx`
- Modify: `src/modules/experience/ui/consumer/sessions/session-detail-screen.tsx`
- Create: `tests/unit/experience/sessions-band-dense.test.tsx`

### Step 1 — Write the failing test

File: `tests/unit/experience/sessions-band-dense.test.tsx`

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  SessionsListScreen,
  type SessionsListLabels,
} from "@/src/modules/experience/ui/consumer/sessions/sessions-list-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: SessionsListLabels = {
  restrictedEyebrow: "Restricted",
  restrictedTitle: "Sign in to view sessions",
  restrictedLead: "Journal-club sessions are for members.",
  heroEyebrow: "LIVE READING",
  heroTitle: "Journal Club Sessions",
  heroLead: "Scheduled sessions on published research.",
  emptyLead: "No sessions scheduled.",
  emptyLink: "Browse the archive",
  emptyTrail: "to RSVP.",
  cancelled: "Cancelled",
  on: "On {title}",
  going: "{count} going",
  view: "View session",
};

describe("sessions dense band", () => {
  it("bands the member list with the shared dense hero", () => {
    render(<SessionsListScreen entries={[]} labels={LABELS} restricted={false} />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Journal Club Sessions");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
  });

  it("bands the restricted panel while keeping its alert role", () => {
    render(<SessionsListScreen entries={[]} labels={LABELS} restricted />);

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Sign in to view sessions");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
```

Why: it pins the list band, the single-headline invariant, and the preserved `role="alert"` on the
restricted state.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/sessions-band-dense.test.tsx
```

Expected: fails — the list `h1` sits inside a gradient `rounded-3xl` `<section>` (no `border-b`).

### Step 3 — Implement the complete code

In `src/modules/experience/ui/consumer/sessions/sessions-list-screen.tsx`:

1. Add the primitive import:

```tsx
import { HeroFrame } from "../primitives";
```

2. Replace the restricted branch (lines 52–67) — wrap the band in the alert container so the role
   survives:

```tsx
  if (restricted) {
    return (
      <div role="alert">
        <HeroFrame
          eyebrow={labels.restrictedEyebrow}
          lead={labels.restrictedLead}
          title={labels.restrictedTitle}
        />
      </div>
    );
  }
```

3. Replace the member hero (lines 71–79) with the dense band:

```tsx
      <HeroFrame
        eyebrow={labels.heroEyebrow}
        lead={labels.heroLead}
        title={labels.heroTitle}
      />
```

In `src/modules/experience/ui/consumer/sessions/session-detail-screen.tsx`:

4. Add the primitive import:

```tsx
import { HeroFrame, SecondaryAction } from "../primitives";
```

5. Replace the gradient hero `<section>` (lines 183–199) with the dense band, moving the status pill
   into the band and the back link into the actions slot:

```tsx
      <HeroFrame
        eyebrow={cancelled ? labels.statusCancelled : labels.statusScheduled}
        lead={labels.scheduledAt.replace("{date}", session.scheduledAt.slice(0, 10))}
        title={session.title}
        actions={<SecondaryAction href="/sessions">{labels.back}</SecondaryAction>}
      />
```

6. Replace the guest RSVP sign-in link (lines 238–244) with the shared primary action:

```tsx
          <SecondaryAction href={`/auth?next=${encodeURIComponent(`/sessions/${session.id}`)}`}>
            <span className="material-symbols-outlined text-base">login</span>
            {labels.signInToRsvpCta}
          </SecondaryAction>
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/sessions-band-dense.test.tsx
npm test -- tests/integration/sessions-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ sessions dense band > bands the member list with the shared dense hero
✓ sessions dense band > bands the restricted panel while keeping its alert role
Tests  2 passed
```
and the sessions contract (restricted `Sign in to view sessions`, list heading
`Reading the Lothal record`, `View session` → `/sessions/s1`, `On …`, `Going` `aria-pressed=true`,
`1 member`, `Sessions` link + `calendar` icon) still passes.

### Step 5 — Commit

```
git add src/modules/experience/ui/consumer/sessions/sessions-list-screen.tsx src/modules/experience/ui/consumer/sessions/session-detail-screen.tsx tests/unit/experience/sessions-band-dense.test.tsx
git commit -m "feat(sessions): band the journal-club surfaces with the dense hero"
```

---

## Task 7: Band the form surfaces and collapse the scholar-verify headlines

Owner: frontend-implementer
Estimated: ~12 min

### Files
- Modify: `app/(site)/[locale]/scholar-verify/page.tsx`
- Modify: `src/modules/verification/ui/verification-form.tsx`
- Modify: `app/(site)/[locale]/feedback/page.tsx`
- Modify: `tests/integration/scholar-verify-page.test.tsx`
- Modify: `tests/integration/feedback-pages.test.tsx`
- Create: `tests/unit/experience/scholar-verify-band-dense.test.tsx`

### Step 1 — Write the failing test

Create `tests/unit/experience/scholar-verify-band-dense.test.tsx` asserting the form island no longer
owns an `h1`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { VerificationForm } from "@/src/modules/verification/ui/verification-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

describe("scholar-verify band", () => {
  it("demotes the form title so the page owns the only headline", () => {
    render(<VerificationForm application={null} defaultDisplayName="Dr. Nadia Islam" />);

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Credentials" })).toBeInTheDocument();
  });
});
```

Extend `tests/integration/scholar-verify-page.test.tsx`: after the existing bn-locale heading
assertion, add:

```tsx
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("section")?.className,
    ).toContain("border-b");
```

Extend `tests/integration/feedback-pages.test.tsx`: after the existing `heading "Share Your
Thoughts"` assertion, add:

```tsx
    const heading = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading.closest("section")?.className).toContain("border-b");
```

Why: it pins the collapsed headline count on `/scholar-verify` (page `h1` only, form title demoted)
and the dense band on `/feedback`.

### Step 2 — Run the test to confirm it fails

```
npm test -- tests/unit/experience/scholar-verify-band-dense.test.tsx
npm test -- tests/integration/scholar-verify-page.test.tsx
npm test -- tests/integration/feedback-pages.test.tsx
```

Expected: fails — `VerificationForm` still renders a level-1 `h1`, `/scholar-verify` has more than
one `h1`, and the `/feedback` `h1` sits in a bare `<header>`.

### Step 3 — Implement the complete code

In `app/(site)/[locale]/scholar-verify/page.tsx`:

1. Add the primitive import:

```tsx
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
```

2. Replace the page `<header>` (lines 322–329) with the dense band:

```tsx
        <HeroFrame
          eyebrow={t(locale, "identity.scholarVerify.eyebrow")}
          title={t(locale, "identity.scholarVerify.title")}
        />
```

3. Demote `FrozenApplication`'s `h1` (line 221) to `h2`:

```tsx
        <h2 className="font-headline text-2xl font-extrabold text-on-surface">
          {t(locale, approved ? "identity.scholarVerify.completeTitle" : "identity.scholarVerify.submittedTitle")}
        </h2>
```

In `src/modules/verification/ui/verification-form.tsx`:

4. Demote the form's `h1` (line 210) to `h2`:

```tsx
          <h2 className="font-headline text-2xl font-extrabold text-on-surface">{labels.title}</h2>
```

In `app/(site)/[locale]/feedback/page.tsx`:

5. Add the primitive import:

```tsx
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
```

6. Replace the `<header className="space-y-3">` block (lines 29–39) with the dense band:

```tsx
      <HeroFrame
        eyebrow={t(locale, "settings.feedback.eyebrow")}
        lead={t(locale, "settings.feedback.lead")}
        title={t(locale, "settings.feedback.title")}
      />
```

### Step 4 — Run the test to confirm it passes

```
npm test -- tests/unit/experience/scholar-verify-band-dense.test.tsx
npm test -- tests/integration/scholar-verify-page.test.tsx
npm test -- tests/integration/feedback-pages.test.tsx
npm run typecheck
```

Expected:
```
✓ scholar-verify band > demotes the form title so the page owns the only headline
Tests  1 passed
```
and the scholar-verify contract (bn-locale heading = the page title, `Faculty Privileges`,
`Application submitted`, wired submit endpoint) plus the feedback contract (`Share Your Thoughts`,
`Visit the community` → `/community`, `Browse the archive` → `/archive`, POST `/api/feedback`)
still pass.

### Step 5 — Commit

```
git add "app/(site)/[locale]/scholar-verify/page.tsx" src/modules/verification/ui/verification-form.tsx "app/(site)/[locale]/feedback/page.tsx" tests/integration/scholar-verify-page.test.tsx tests/integration/feedback-pages.test.tsx tests/unit/experience/scholar-verify-band-dense.test.tsx
git commit -m "feat(forms): band scholar-verify and feedback, collapsing duplicate headlines"
```

---

## Wave acceptance

Run the full gate once every task above has landed:

```
npm run typecheck
npm run lint
npm test
npm run docs:check
```

Then walk `/community`, `/community/new`, `/community/[id]`, `/categories/[category]`,
`/tags/[tag]`, `/scholars`, `/u/[id]`, `/account/profile`, `/account/preferences`,
`/account/security`, `/account/devices`, `/account/notifications`, `/inbox`, `/sessions`,
`/sessions/[id]`, `/scholar-verify` and `/feedback` with chrome-devtools against the local dev
server and confirm, per the spec's acceptance rule: every surface renders on the Okkhor token
treatment with the compressed hero band, every surface carries exactly one `h1` and at most one blue
primary, and every surface composes only the shared primitives. The auth-gated routes (`/community/new`
write branch, `/categories`, `/tags`, `/scholars`, `/u/[id]`, `/account/*`, `/inbox`, `/sessions*`,
`/scholar-verify`, `/feedback`) require the local step-up sign-in (`docs/qa/credentials.md`).

## Wave roadmap (Wave 5)

Each later wave gets its own plan document, written after its predecessor's green gate and browser
walk.

| Wave | Surfaces | Notes |
|---|---|---|
| 5 | `/admin-console/*`, `/scholar-os/*`, `/studio/*`, `/owner/*`, staff `/auth/*` | Console — shells stay, inner presentations change. |

<!--
Source spec: docs/superpowers/specs/2026-12-14-netflix-style-page-conversion-design.md
Guardrails: green gate after every wave; no new runtime dependency; no new token family; no
migrations; i18n parity en/bn in the same change; each task's ### Files list is the diff boundary.
-->

<!--
Wave-executor hand-off: run the 7 tasks above as one wave. All seven are file-disjoint and can run in
parallel; no task depends on another, because the primitives they consume already shipped in Wave 1.
Every eyebrow key the wave wires into a component (`layout.community.eyebrow`,
`layout.categories.eyebrow`, `layout.settings.eyebrow`, `layout.notifications.eyebrow`,
`layout.profile.eyebrow`, `community.hero.eyebrow`, `community.new.title`, `community.new.lead`,
`marketing.tags.eyebrow`, `identity.scholarVerify.eyebrow`, `settings.feedback.eyebrow`) already
exists in `en` and `bn`, so no locale file is edited and the i18n parity test is untouched.
-->
