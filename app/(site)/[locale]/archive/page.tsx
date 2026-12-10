import { getLocaleFromParams } from "../../../i18n";

import { ArchiveContent, resolveSort, type ArchiveSearchParams } from "./archive-content";

// Lane C: the base list keeps `q`/`cursor`/`sort` genuinely per-query, so a first page is a
// per-query render — left dynamic and cached under a normalized key at the edge (`ADR-012` 2b).
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Watch · Okkhor",
  description:
    "Research-paper-backed video explainers, with bilingual Bangla notes and the original study linked on every page.",
};

/**
 * The Watch catalogue. The facet params (`tag`/`discipline`) moved into the path
 * (`/archive/tag/<tag>`, `/archive/discipline/<discipline>`) and the legacy query URLs are
 * redirected at the edge; what stays in the query here (`q`, `cursor`, `sort`) is genuinely
 * per-query, which is why this base route stays dynamic Lane C (`ADR-012` 2b).
 */
export default async function ArchivePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<ArchiveSearchParams>;
}) {
  const locale = await getLocaleFromParams(params);
  const search = (await (searchParams ?? Promise.resolve({}))) as ArchiveSearchParams;

  return (
    <ArchiveContent
      cursor={search.cursor?.trim() || undefined}
      locale={locale}
      query={search.q?.trim() || undefined}
      sort={resolveSort(search.sort)}
    />
  );
}
