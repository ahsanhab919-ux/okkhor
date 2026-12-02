import React from "react";
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

import type { ResearchItem } from "@/src/modules/content/domain/content-types";
import {
  ContentItemDetail,
  formatPaperCitation,
  paperCanonicalUrl,
} from "@/src/modules/content/ui/content-views";
import { ItemEditorForm, type ItemEditorFormLabels } from "@/src/modules/content/ui/item-editor-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/studio",
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function paperItem(overrides: Partial<ResearchItem> & { id: string }): ResearchItem {
  return {
    title: "Sediment cores",
    abstract: "Abstract body",
    summaryBn: "বাংলা সারসংক্ষেপ",
    sourceLanguage: "en",
    tags: [],
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-02-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

const detailLabels = {
  categoryFallback: "General",
  unpublished: "Unpublished",
  readTime: "{minutes} min read",
  published: "Published {date}",
  viewSource: "View source",
  overview: "Overview",
  abstract: "Abstract",
  expertContext: "Expert",
  viewProfile: "View profile",
  related: "Related",
};

const editorLabels: ItemEditorFormLabels = {
  error: "Something went wrong",
  lockedTitle: "Locked",
  lockedLead: "This item is {status}.",
  reviewNote: "Note: {note}",
  backToStudio: "Back to studio",
  headingEdit: "Edit",
  headingNew: "New",
  lead: "Lead",
  fieldTitle: "Title",
  sourceLanguage: "Language",
  status: "Status",
  optionDraft: "Draft",
  optionSubmitted: "Submitted",
  tags: "Tags",
  sourceUrl: "Source URL",
  abstract: "Abstract",
  summaryBn: "Bangla summary",
  saving: "Saving",
  saveChanges: "Save",
  create: "Create",
  previewTitle: "Preview",
  previewLead: "Preview lead",
  continueToStudio: "Continue",
};

describe("paper citation", () => {
  it("formats authors, venue and year, dropping the missing parts", () => {
    expect(
      formatPaperCitation(paperItem({ id: "a", paperAuthors: ["Ada", "Alan"], paperVenue: "Nature", paperYear: 2024 })),
    ).toBe("Ada, Alan · Nature · 2024");
    expect(formatPaperCitation(paperItem({ id: "b", paperYear: 2024 }))).toBe("2024");
    expect(formatPaperCitation(paperItem({ id: "c" }))).toBe("");
  });

  it("prefers the DOI URL over the stored source URL", () => {
    expect(paperCanonicalUrl(paperItem({ id: "a", paperDoi: "10.1/x", sourceUrl: "https://example.com" }))).toBe(
      "https://doi.org/10.1/x",
    );
    expect(paperCanonicalUrl(paperItem({ id: "b", sourceUrl: "https://example.com" }))).toBe("https://example.com");
  });

  it("shows the citation and a PDF download when redistribution is allowed", () => {
    render(
      <ContentItemDetail
        item={paperItem({
          id: "a",
          paperAuthors: ["Ada"],
          paperVenue: "Nature",
          paperYear: 2024,
          paperDoi: "10.1/x",
          paperPdfAssetId: "asset-1",
          paperPdfRedistributionAllowed: true,
        })}
        labels={detailLabels}
      />,
    );

    expect(screen.getByText("Ada · Nature · 2024")).toBeInTheDocument();
    expect(screen.getByText("Download PDF")).toBeInTheDocument();
  });

  it("shows the restricted note instead of a download when redistribution is not allowed", () => {
    render(
      <ContentItemDetail
        item={paperItem({
          id: "b",
          sourceUrl: "https://example.com/paper",
          paperPdfAssetId: "asset-2",
          paperPdfRedistributionAllowed: false,
        })}
        labels={detailLabels}
      />,
    );

    expect(screen.queryByText("Download PDF")).not.toBeInTheDocument();
    expect(screen.getByText(/redistribution not permitted/i)).toBeInTheDocument();
  });

  it("renders the paper fields in the authoring form", () => {
    render(<ItemEditorForm labels={editorLabels} />);

    expect(screen.getByText("DOI")).toBeInTheDocument();
    expect(screen.getByText("Paper authors")).toBeInTheDocument();
    expect(screen.getByText("Paper year")).toBeInTheDocument();
    expect(screen.getByText("Editorial notes (EN)")).toBeInTheDocument();
  });
});
