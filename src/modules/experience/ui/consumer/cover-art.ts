const COVER_BY_KEYWORD: readonly [RegExp, string][] = [
  [/quantum|physics|math|compute/i, "/images/scholar-os-cover.jpg"],
  [/ai|agi|neural|ml|data|education/i, "/images/archive-neural.jpg"],
  [/ocean|atlantic|circulation|amoc|climate|glacial|marine|deep.?sea/i, "/images/archive-ocean.jpg"],
  [/bio|genet|neuro|med|health/i, "/images/archive-biotech.jpg"],
  [/history|archaeo|vellum|manuscript|ling|bangla|script/i, "/images/archive-vellum.jpg"],
];

const FALLBACK_COVERS = [
  "/images/archive-hero.jpg",
  "/images/scholar-os-cover.jpg",
  "/images/archive-vellum.jpg",
  "/images/archive-neural.jpg",
  "/images/archive-biotech.jpg",
] as const;

/** Picks a deterministic local cover image for a research item based on its tags/title/id. */
export function resolveResearchCover(input: {
  id: string;
  title: string;
  tags: readonly string[];
}): string {
  const haystack = `${input.title} ${input.tags.join(" ")}`;

  for (const [pattern, src] of COVER_BY_KEYWORD) {
    if (pattern.test(haystack)) {
      return src;
    }
  }

  let hash = 0;

  for (let i = 0; i < input.id.length; i += 1) {
    hash = (hash * 31 + input.id.charCodeAt(i)) >>> 0;
  }

  return FALLBACK_COVERS[hash % FALLBACK_COVERS.length];
}
