export type ExportableResearchItem = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  authorName: string;
  tags: readonly string[];
  publishedAt: string;
  sourceUrl?: string;
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "okkhor-research"
  );
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** Builds a clean BibTeX entry for a research item (ported from okhor-new fileExports). */
export function buildResearchBibtex(item: ExportableResearchItem): string {
  const year = item.publishedAt.slice(0, 4) || "2026";
  const key = `${slugify(item.authorName).split("-")[0] || "okkhor"}${year}${slugify(item.title).split("-")[0] || "archive"}`;
  const lines = [
    `@article{${key},`,
    `  title = {${item.title.replace(/[{}]/g, "")}},`,
    `  author = {${item.authorName.replace(/[{}]/g, "")}},`,
    `  journal = {Journal Club Asia / Okkhor Illuminated Archive},`,
    `  year = {${year}},`,
    `  keywords = {${item.tags.join(", ")}},`,
    ...(item.sourceUrl ? [`  url = {${item.sourceUrl}},`] : []),
    `}`,
  ];

  return lines.join("\n");
}

export function downloadResearchBibtex(item: ExportableResearchItem) {
  triggerDownload(`${slugify(item.title)}.bib`, buildResearchBibtex(item), "application/x-bibtex;charset=utf-8");
}

export function downloadResearchMonographHtml(item: ExportableResearchItem) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(item.title)} — Okkhor Monograph</title>
<style>
  body { font-family: Georgia, "Hind Siliguri", serif; max-width: 760px; margin: 48px auto; padding: 0 24px; color: #0f172a; line-height: 1.7; }
  .meta { font-family: system-ui, sans-serif; color: #475569; font-size: 13px; margin-bottom: 24px; }
  .tag { display: inline-block; background: #e2e8f0; border-radius: 999px; padding: 2px 10px; font-size: 11px; margin-right: 6px; }
  section { margin-top: 28px; }
  h2 { font-family: system-ui, sans-serif; font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; color: #1d4ed8; }
</style>
</head>
<body>
  <h1>${escapeHtml(item.title)}</h1>
  <div class="meta">By ${escapeHtml(item.authorName)} · Published ${escapeHtml(item.publishedAt.slice(0, 10))} · Okkhor Archive</div>
  <div>${item.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join("")}</div>
  <section>
    <h2>English Abstract</h2>
    <p>${escapeHtml(item.abstract)}</p>
  </section>
  ${item.summaryBn ? `<section><h2>বাংলা সারসংক্ষেপ (Bangla Summary)</h2><p>${escapeHtml(item.summaryBn)}</p></section>` : ""}
  ${item.sourceUrl ? `<section><h2>Primary Source</h2><p>${escapeHtml(item.sourceUrl)}</p></section>` : ""}
</body>
</html>`;

  triggerDownload(`${slugify(item.title)}-monograph.html`, html, "text/html;charset=utf-8");
}

export function downloadResearchNotesMarkdown(
  item: ExportableResearchItem,
  notes: readonly { id: string; text: string; createdAt: string }[],
) {
  const header = [
    `# ${item.title}`,
    "",
    `- **Author:** ${item.authorName}`,
    `- **Published:** ${item.publishedAt.slice(0, 10)}`,
    `- **Tags:** ${item.tags.join(", ") || "General"}`,
    "",
    "## Study Notes",
    "",
    ...(notes.length > 0
      ? notes.map((note) => `- [${note.createdAt.slice(0, 16).replace("T", " ")}] ${note.text}`)
      : ["- No personal notes recorded yet."]),
    "",
  ];

  triggerDownload(`${slugify(item.title)}-notes.md`, header.join("\n"), "text/markdown;charset=utf-8");
}
