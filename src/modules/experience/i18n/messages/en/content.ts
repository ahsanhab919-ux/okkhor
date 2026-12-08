/**
 * The `content` message area: research browsing (`app/content`, `app/search`) and the content
 * islands. Filled by the content localization wave.
 *
 * Every value must keep its current English wording byte-identical (it is what the default-locale
 * visitor sees today). `{name}` placeholders are filled by `t()` and, for per-item values, by the
 * island itself (the catalog carries the template, never a per-item string).
 */
export const contentMessages = {
  // app/content — the public archive index.
  "content.hero.eyebrow": "Discovery Engine",
  "content.hero.title": "The Knowledge",
  "content.hero.titleAccent": "Ecosystem.",
  "content.hero.lead":
    "Every item pairs a source-language abstract with a Bangla summary, so research is understandable without translation tools.",
  "content.hero.sort": "Sort: Latest",
  "content.filters.aria": "Filter research by tag",
  "content.filters.all": "All Research",
  "content.showing.one": "Showing {count} research item",
  "content.showing.other": "Showing {count} research items",
  "content.loadMore": "Load More Archives",
  "content.footer.privacy": "Privacy Policy",
  "content.footer.terms": "Terms of Service",
  "content.footer.ethics": "Research Ethics",
  "content.footer.support": "Scholar Support",
  "content.footer.copyright": "© 2024 Okkhor. Learn Create Impact. All Rights Reserved.",

  // Shared content-views copy (the archive grid and the item detail).
  "content.categoryFallback": "Research",
  "content.new": "New",
  "content.unpublished": "Unpublished",
  "content.readAria": "Read the summary of {title}",
  "content.readSummary": "Read the summary",
  "content.openInStudio": "Open in Studio",
  "content.empty": "No published research items are available yet.",

  "content.detail.readTime": "{minutes} min read",
  "content.detail.published": "Published {date}",
  "content.detail.viewSource": "View the original source",
  "content.detail.overview": "Research Overview",
  "content.detail.abstract": "Source Abstract",
  "content.detail.expertContext": "Expert Context",
  "content.detail.viewProfile": "View full profile",
  "content.detail.related": "Expand Your Horizons",

  // app/content/[id] — the item detail page and its author role labels.
  "content.role.member": "Member",
  "content.role.scholar": "Scholar",
  "content.role.admin": "Admin",
  "content.role.super_admin": "Super Admin",
  "content.backToArchive": "Back to the archive",

  // app/content/[id]/not-found.
  "content.notFound.eyebrow": "Not Found",
  "content.notFound.title": "This research item is unavailable",
  "content.notFound.lead": "It may have been removed, or it is not published yet.",

  // item-editor-form.tsx.
  "content.editor.error": "The research item could not be saved.",
  "content.editor.lockedTitle": "This item is locked",
  "content.editor.lockedLead":
    "An item with the status {status} cannot be edited while it is with the review team. It becomes editable again if changes are requested.",
  "content.editor.reviewNote": "Review note: {note}",
  "content.editor.backToStudio": "Back to the studio",
  "content.editor.headingEdit": "Edit research item",
  "content.editor.headingNew": "New research item",
  "content.editor.lead": "Drafts stay private until you submit them to the review team.",
  "content.editor.title": "Title",
  "content.editor.sourceLanguage": "Source language",
  "content.editor.status": "Status",
  "content.editor.optionDraft": "Draft",
  "content.editor.optionSubmitted": "Submit for review",
  "content.editor.tags": "Tags (comma separated)",
  "content.editor.sourceUrl": "Source URL",
  "content.editor.abstract": "Abstract",
  "content.editor.summaryBn": "Bangla summary (auto-generated on submit if left blank)",
  "content.editor.saving": "Saving...",
  "content.editor.saveChanges": "Save changes",
  "content.editor.create": "Create item",
  "content.editor.previewTitle": "AI English summary (preview, not saved)",
  "content.editor.previewLead": "The Bangla summary was generated and saved with the submitted item.",
  "content.editor.continueToStudio": "Continue to studio",

  // content-review.tsx — the reviewer decision island.
  "content.review.error": "The decision could not be saved.",
  "content.review.decided": "This submission has already been decided.",
  "content.review.noteLabel": "Review note (shared with the author on request changes)",
  "content.review.start": "Start review",
  "content.review.requestChanges": "Request changes",
  "content.review.publish": "Publish",
  "content.review.saving": "Saving...",

  // app/search — the discovery page and its form/results islands.
  "search.hero.title": "Deep Archive Explorer",
  "search.hero.lead": "Search published research and community threads across the Okkhor corpus.",
  "search.form.heading": "Search the corpus",
  "search.form.lead": "Search published research and community threads, then narrow by kind, tag, or author.",
  "search.form.queryLabel": "Query",
  "search.form.placeholder": "Deep search manuscripts, phonetics, or era…",
  "search.form.kindLabel": "Kind",
  "search.form.kindAll": "Research and community",
  "search.form.kindResearch": "Research only",
  "search.form.kindThread": "Community only",
  "search.form.sortLabel": "Sort",
  "search.form.sortRelevance": "Most relevant",
  "search.form.sortNewest": "Newest first",
  "search.form.tagLabel": "Research tag",
  "search.form.categoryLabel": "Thread category",
  "search.form.authorLabel": "Author",
  "search.form.anyAuthor": "Any author",
  "search.form.submit": "Search",
  "search.results.title": "Results",
  "search.results.matchOne": "{count} match",
  "search.results.matchOther": "{count} matches",
  "search.results.query": "for “{query}”",
  "search.results.empty": "No results matched your search.",
  "search.results.researchBadge": "Research",
  "search.results.communityBadge": "Community",
  "search.results.byline": "by {name}",
  "search.results.prompt": "Enter a query to search published research and community threads.",
  "search.unknownAuthor": "Unknown author",
} as const;
