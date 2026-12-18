import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  SearchScreen,
  type SearchScreenLabels,
} from "@/src/modules/experience/ui/consumer/search/search-screen";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const LABELS: SearchScreenLabels = {
  eyebrow: "DISCOVERY",
  title: "Deep Archive Explorer",
  lead: "Search published research and community threads across the Okkhor corpus.",
  form: {
    heading: "Refine your search",
    lead: "Combine a query with a tag, a category, or an author.",
    queryLabel: "Query",
    placeholder: "Search the archive...",
    kindLabel: "Kind",
    kindAll: "All",
    kindResearch: "Research",
    kindThread: "Thread",
    sortLabel: "Sort",
    sortRelevance: "Relevance",
    sortNewest: "Newest",
    tagLabel: "Research tag",
    categoryLabel: "Community category",
    authorLabel: "Author",
    anyAuthor: "Any author",
    submit: "Search",
  },
  resultsTitle: "Results",
  matchCount: "2 matches",
  query: 'for "climate"',
  empty: "No results matched your search.",
  prompt: "Enter a query to search the archive.",
  promptTitle: "Start exploring the archive",
  suggestionsTitle: "Popular topics",
  spotlightTitle: "Newly published",
  researchBadge: "Research",
  communityBadge: "Discussion",
  byline: "by {name}",
};

describe("search dense head", () => {
  it("renders the shared dense hero band above the explorer form", () => {
    render(
      <SearchScreen
        initial={{ q: "", kind: "all", tag: "", category: "", author: "", sort: "relevance" }}
        authors={[]}
        hits={[]}
        hasQuery={false}
        errorMessage=""
        labels={LABELS}
        suggestions={[]}
        spotlight={[]}
      />,
    );

    const hero = screen.getByRole("heading", { level: 1 }).closest("section");
    expect(hero?.className).toContain("border-b");
    expect(screen.getByText("DISCOVERY")).toBeInTheDocument();
  });
});
