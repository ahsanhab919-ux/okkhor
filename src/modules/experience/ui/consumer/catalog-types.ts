/** A published monograph as the archive catalog presents it. */
export type ArchiveCardItem = {
  id: string;
  title: string;
  abstract: string;
  summaryBn: string;
  tags: string[];
  sourceLanguage: string;
  authorId?: string;
  authorName: string;
  publishedAt: string;
  sourceUrl?: string;
};

/** A discipline (the archive's topical index) with how many published monographs carry it. */
export type DisciplineFacet = {
  name: string;
  count: number;
};

/**
 * The real catalogue attributes of a published monograph — taken from the published episode that
 * explains it, never synthesized from the item id or its position in the list.
 */
export type ArchiveItemFacet = {
  /** `episode.discipline`; absent when the episode does not name one. */
  discipline?: string;
  /** `episode.accessLevel` — whether the video is free to watch or members-only. */
  accessLevel: "free" | "members_only";
  /** `episode.durationSeconds`; absent when the episode reports no runtime. */
  durationSeconds?: number;
};
