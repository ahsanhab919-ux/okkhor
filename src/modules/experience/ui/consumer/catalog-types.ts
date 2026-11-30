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
