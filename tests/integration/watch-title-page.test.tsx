import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { WatchTitleScreen } from "@/src/modules/experience/ui/consumer/watch-title-screen";
import { ScholarOsChromeProvider } from "@/src/modules/experience/ui/scholar-os/scholar-os-chrome";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const TITLE = {
  id: "item-1",
  title: "Why did the deep Atlantic circulation weaken 115,000 years ago?",
  discipline: "oceanography",
  durationSeconds: 420,
  publishedAt: "2026-03-12T00:00:00.000Z",
  accessLevel: "free" as const,
  posterSrc: "/images/archive-hero.webp",
  captions: [
    { language: "bn" as const, label: "বাংলা", src: "/captions/ep-1.bn.vtt" },
    { language: "en" as const, label: "English", src: "/captions/ep-1.en.vtt" },
  ],
  notesEn: "The reshuffled deep circulation helps explain the delayed CO2 drop.",
  notesBn: "গভীর স্রোতের পুনর্বিন্যাস কার্বন ডাই-অক্সাইড পতনের সময়সীমা ব্যাখ্যা করে।",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  authorName: "Okkhor Editorial Fellow",
  tags: ["oceanography", "climate"],
};

const PAPER = {
  title: "Abrupt weakening of deep Atlantic circulation at the last glacial inception",
  abstract: "Pa/Th records from three North Atlantic cores show an abrupt AMOC slowdown.",
  summaryBn: "উত্তর আটলান্টিকের তিনটি কোর AMOC-এর আকস্মিক দুর্বলতা দেখায়।",
  sourceUrl: "https://doi.org/10.1038/s41467-025-62960-y",
};

const LABELS = {
  backToWatch: "Back to Watch",
  toastSignInToSave: "Sign in to save this to your library.",
  toastSaved: "Saved to your library.",
  toastRemoved: "Removed from your library.",
  toastSaveFailed: "Could not update your library right now.",
  toastNoteSaved: "Study note saved on this device.",
  toastNoteDeleted: "Study note deleted.",
  toastExportedNotes: "Exported study notes as Markdown.",
  toastBibtex: "Downloaded BibTeX citation.",
  toastMonograph: "Downloaded printable monograph.",
  toastCitationCopied: "Citation copied to clipboard.",
  lockedTitle: "This video is for members",
  upgradeToWatch: "Upgrade to watch",
  signInToWatch: "Sign in to watch",
  badgeFree: "Free",
  badgeMembers: "Members",
  publishedByline: "{author} · Published {date}",
  savedInLibrary: "Saved in Library",
  save: "Save",
  detailsAria: "Title details",
  tabOverview: "Overview",
  tabNotes: "Notes",
  tabPaper: "Paper",
  synopsis: "Synopsis",
  sourcePaper: "Source paper",
  openOriginalPaper: "Open the original paper",
  paperLinkPending: "The official paper link is being verified.",
  studyNotes: "Study Notes",
  exportMd: "Export .md",
  addNoteAria: "Add a study note",
  notePlaceholder: "Capture a key takeaway, question, or citation note…",
  addNote: "Add Note",
  notesEmpty: "Notes are saved on this device and can be exported anytime as Markdown.",
  deleteNoteAria: "Delete study note",
  englishAbstract: "English abstract",
  citeAndExport: "Cite and export",
  exportBibtex: "BibTeX",
  exportHtml: "Export HTML",
  copyCite: "Copy Cite",
  moreLikeThis: "More like this",
};

function renderTitle(overrides: Partial<Parameters<typeof WatchTitleScreen>[0]> = {}) {
  return render(
    <ScholarOsChromeProvider showToast={vi.fn()}>
      <WatchTitleScreen
        title={TITLE}
        paper={PAPER}
        related={[]}
        initialSaved={false}
        isAuthenticated
        playback={{ kind: "file", src: "https://cdn.example.test/ep-1.mp4" }}
        labels={LABELS}
        {...overrides}
      />
    </ScholarOsChromeProvider>,
  );
}

describe("watch title page", () => {
  it("mounts the player, its captions and all three tabs", () => {
    const { container } = renderTitle();

    expect(container.querySelector("video")).toHaveAttribute(
      "src",
      "https://cdn.example.test/ep-1.mp4",
    );
    expect(container.querySelectorAll("track")).toHaveLength(2);

    for (const tab of ["Overview", "Notes", "Paper"]) {
      expect(screen.getByRole("tab", { name: tab })).toBeInTheDocument();
    }
  });

  it("offers no reading-only mode control", () => {
    renderTitle();

    expect(
      screen.queryByRole("button", { name: /Side-by-Side|বাংলা Summary|English Abstract/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Text size/i })).not.toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in instead of mounting a members-only video", () => {
    const { container } = renderTitle({
      isAuthenticated: false,
      title: { ...TITLE, accessLevel: "members_only" },
    });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/This video is for members/i)).toBeInTheDocument();
  });

  it("shows the poster state when no provider resolves to a playable source", () => {
    const { container } = renderTitle({ playback: { kind: "unavailable" } });

    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
  });

  it("shows neither an access badge nor a lock for a monograph with no published episode", () => {
    renderTitle({
      title: { ...TITLE, accessLevel: undefined },
      canWatch: undefined,
      playback: { kind: "unavailable" },
    });

    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/This video is for members/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Free$/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Members$/)).not.toBeInTheDocument();
  });

  it("carries the reader's exports into the Paper tab", () => {
    renderTitle();

    fireEvent.click(screen.getByRole("tab", { name: "Paper" }));

    expect(screen.getByRole("button", { name: /BibTeX/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export HTML/i })).toBeInTheDocument();
  });
});
