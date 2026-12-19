const UPPERCASE_WORDS = new Set(["ai", "agi", "iot", "nlp", "ml", "dl", "cnn", "cnns", "llm", "llms"]);
const SPECIAL_LABELS: Record<string, string> = {
  ai: "AI",
  agi: "AGI",
  iot: "IoT",
  llms: "LLMs",
  cnns: "CNNs",
  nlp: "NLP",
};

/** Canonical grouping key so `climate` and `Climate` or `data_science` and `Data Science` merge. */
export function normalizeDisciplineKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
}

/** Human-readable Title Case display label for a discipline slug or tag. */
export function formatDisciplineLabel(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "General";
  }

  const key = normalizeDisciplineKey(trimmed);
  if (SPECIAL_LABELS[key]) {
    return SPECIAL_LABELS[key];
  }

  return trimmed
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (SPECIAL_LABELS[lower]) return SPECIAL_LABELS[lower];
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}
