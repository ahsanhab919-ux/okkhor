import type { Metadata } from "next";

import { normalizeLocale } from "@/src/modules/experience/i18n";

import { ArchiveContent, resolveSort, type ArchiveSearchParams } from "../../archive-content";

// Lane C, ISR on the facet: the discipline is in the path, so the page caches on it (`ADR-012` 2b).
export const revalidate = 60;

type ArchiveDisciplinePageProps = {
  params: Promise<{ discipline: string; locale: string }>;
  searchParams?: Promise<ArchiveSearchParams>;
};

/**
 * `params` carries the raw percent-encoded path segment. Decode it before it is queried or shown;
 * a malformed escape (a hand-typed URL) falls back to the raw value so the page still renders.
 */
function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: ArchiveDisciplinePageProps): Promise<Metadata> {
  const { discipline } = await params;

  return { title: `${decodeSegment(discipline)} · Okkhor` };
}

/**
 * The by-discipline catalogue browse. The discipline moved out of the query into the path
 * (ADR-012 2b), so the page caches on the facet; the genuinely per-query parameters (`q`,
 * `cursor`, `sort`) stay in the query.
 */
export default async function ArchiveDisciplinePage({
  params,
  searchParams,
}: ArchiveDisciplinePageProps) {
  const { discipline: rawDiscipline, locale: rawLocale } = await params;
  const search = (await (searchParams ?? Promise.resolve({}))) as ArchiveSearchParams;

  return (
    <ArchiveContent
      cursor={search.cursor?.trim() || undefined}
      discipline={decodeSegment(rawDiscipline)}
      locale={normalizeLocale(rawLocale)}
      query={search.q?.trim() || undefined}
      sort={resolveSort(search.sort)}
    />
  );
}
