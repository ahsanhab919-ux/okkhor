/**
 * The surrogate-key vocabulary (`cacheable-public-surface.md` §4.2). Keys are namespaced and
 * hierarchical so a purge can be issued at any altitude without enumerating URLs. Phase 3 only
 * *stamps* these; the purge map that consumes them is Phase 5.
 */
export const SURROGATE_KEY_BUILDERS = {
  item: (contentId: string) => `item:${contentId}`,
  listArchive: () => "list:archive",
  listArchiveTag: (tag: string) => `list:archive:tag:${tag}`,
  listArchiveLang: (locale: string) => `list:archive:lang:${locale}`,
  taxonomyTag: (tag: string) => `taxonomy:tag:${tag}`,
  taxonomyCategory: (category: string) => `taxonomy:category:${category}`,
  taxonomyTopic: (topic: string) => `taxonomy:topic:${topic}`,
  author: (scholarId: string) => `author:${scholarId}`,
  home: (locale: string) => `home:${locale}`,
  media: (assetId: string) => `media:${assetId}`,
  chrome: (locale: string) => `chrome:${locale}`,
  global: () => "global",
} as const;

export type SurrogateKey = string;

/** Dedupes and sorts a response's keys, so the stamped set is canonical and comparable. */
export function canonicalSurrogateKeys(keys: readonly SurrogateKey[]): SurrogateKey[] {
  return [...new Set(keys)].sort();
}
