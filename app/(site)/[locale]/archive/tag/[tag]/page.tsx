import type { Metadata } from "next";

import { normalizeLocale } from "@/src/modules/experience/i18n";
import { buildPageMetadata } from "@/src/shared/site-metadata";

import { ArchiveContent, resolveSort, type ArchiveSearchParams } from "../../archive-content";

// Lane C, ISR on the facet: the topic is in the path, so the page caches on it (`ADR-012` 2b).
export const revalidate = 60;

type ArchiveTagPageProps = {
  params: Promise<{ tag: string; locale: string }>;
  searchParams?: Promise<ArchiveSearchParams>;
};

/**
 * `params` carries the raw percent-encoded path segment, so a tag such as `Deep Learning` arrives
 * as `Deep%20Learning`. Decode it before it is queried or shown; a malformed escape (a hand-typed
 * URL) falls back to the raw value so the page still renders rather than throwing.
 */
function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params }: ArchiveTagPageProps): Promise<Metadata> {
  const { tag, locale } = await params;

  return buildPageMetadata({
    locale: normalizeLocale(locale),
    // `tag` is the raw percent-encoded path segment; the URL keeps it encoded.
    path: `/archive/tag/${tag}`,
    title: `Topic: ${decodeSegment(tag)} · Okkhor`,
  });
}

/**
 * The by-topic catalogue browse. The topic moved out of the query into the path (ADR-012 2b), so
 * the page caches on the facet; the genuinely per-query parameters (`q`, `cursor`, `sort`) stay in
 * the query.
 */
export default async function ArchiveTagPage({ params, searchParams }: ArchiveTagPageProps) {
  const { tag: rawTag, locale: rawLocale } = await params;
  const search = (await (searchParams ?? Promise.resolve({}))) as ArchiveSearchParams;

  return (
    <ArchiveContent
      cursor={search.cursor?.trim() || undefined}
      locale={normalizeLocale(rawLocale)}
      query={search.q?.trim() || undefined}
      sort={resolveSort(search.sort)}
      tag={decodeSegment(rawTag)}
    />
  );
}
