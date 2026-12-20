"use client";

import Link from "next/link";
import { useMemo } from "react";

import type { WatchDiscoveryCatalog } from "@/src/modules/discovery/domain/discovery-types";
import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import {
  ArchiveShelfRow,
  ArchiveShowcaseCard,
  type ArchiveEpisode,
} from "./archive-rail";

const EDITORIAL_SECTION_KEYS = new Set([
  "okkhor-originals",
  "okkhor-exclusives",
  "inside-big-tech",
  "university-research",
  "forgotten-gems",
  "learning-series",
  "research-radar",
  "career-micro-skills",
  "scholar-spotlight",
]);

export interface WatchDiscoveryRailsProps {
  locale: Locale;
  catalog?: WatchDiscoveryCatalog;
  episodes: ArchiveEpisode[];
  watchProgress: Record<string, number>;
  savedIds: ReadonlySet<string>;
  offlineIds: readonly string[];
  helpfulIds: ReadonlySet<string>;
  realTrendingSet: ReadonlySet<string>;
  getPreviewSrc: (episodeId: string) => string | undefined;
  onPlay: (episodeId: string) => void;
  onPreview: (episode: ArchiveEpisode, list: ArchiveEpisode[], label: string) => void;
  onToggleSave: (episode: ArchiveEpisode) => void;
  onToggleHelpful: (episode: ArchiveEpisode) => void;
}

/**
 * Renders Okkhor's additive Editorial Discovery Zones in Admin-configured `watch_sections` order.
 * Implements "One Content, Multiple Discovery Zones" with zero episode duplication and strict
 * `autoHideEmpty` so no empty section ever appears on QA or Production.
 */
export function WatchDiscoveryRails({
  locale,
  catalog,
  episodes,
  watchProgress,
  savedIds,
  offlineIds,
  helpfulIds,
  realTrendingSet,
  getPreviewSrc,
  onPlay,
  onPreview,
  onToggleSave,
  onToggleHelpful,
}: WatchDiscoveryRailsProps) {
  const episodeByItemId = useMemo(
    () => new Map(episodes.map((ep) => [ep.id, ep])),
    [episodes],
  );

  const orderedEditorialSections = useMemo(() => {
    if (!catalog) return [];
    return [...catalog.sections]
      .filter((s) => s.isEnabled && EDITORIAL_SECTION_KEYS.has(s.sectionKey))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [catalog]);

  if (!catalog || orderedEditorialSections.length === 0) {
    return null;
  }

  const collectionBySlug = new Map(catalog.collections.map((c) => [c.slug, c]));
  const companies = catalog.organizations.filter((o) => o.kind === "company" && o.isActive);
  const universities = catalog.organizations.filter((o) => o.kind === "university" && o.isActive);
  const companySlugs = new Set(companies.map((o) => o.slug));
  const universitySlugs = new Set(universities.map((o) => o.slug));

  function resolveZoneEpisodes(sectionKey: string): ArchiveEpisode[] {
    if (!catalog) return [];
    const matched: ArchiveEpisode[] = [];
    const seen = new Set<string>();

    for (const a of catalog.assignments) {
      const ep = episodeByItemId.get(a.researchItemId);
      if (!ep || seen.has(ep.id)) continue;

      const inZone =
        a.collectionSlugs.includes(sectionKey) ||
        (sectionKey === "okkhor-originals" && a.isOriginal) ||
        (sectionKey === "okkhor-exclusives" && a.isExclusive) ||
        (sectionKey === "inside-big-tech" && a.organizationSlugs.some((s) => companySlugs.has(s))) ||
        (sectionKey === "university-research" && a.organizationSlugs.some((s) => universitySlugs.has(s))) ||
        (sectionKey === "scholar-spotlight" && Boolean(a.scholarPersonaId));

      if (inZone) {
        seen.add(ep.id);
        matched.push(ep);
      }
    }
    return matched;
  }

  return (
    <>
      {orderedEditorialSections.map((section) => {
        const col = collectionBySlug.get(section.sectionKey);
        if (col && !col.isVisible) return null;

        const title = locale === "bn" ? (col?.titleBn || section.labelBn) : (col?.titleEn || section.labelEn);
        const subtitle =
          locale === "bn"
            ? col?.subtitleBn || ""
            : col?.subtitleEn || "";
        const badgeText = col?.badgeLabel;
        const autoHide = section.autoHideEmpty && (col?.autoHideEmpty ?? true);

        // Special Series Rail for Learning Series when published series exist
        if (section.sectionKey === "learning-series") {
          const learningSeries = catalog.series.filter(
            (s) => s.status === "published" && (!s.collectionSlug || s.collectionSlug === "learning-series"),
          );
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && learningSeries.length === 0 && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section key={section.sectionKey} className="space-y-4">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              {learningSeries.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {learningSeries.map((s) => {
                    const epCount = catalog.assignments.filter((a) => a.seriesId === s.id).length;
                    return (
                      <Link
                        key={s.id}
                        href={localizePath(locale, `/archive/series/${s.slug}`)}
                        className="group rounded-2xl border border-outline-variant/30 bg-surface-container p-4 hover:border-primary/50 transition-colors flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                            <span className="rounded bg-primary/15 px-2 py-0.5 text-primary uppercase tracking-wider">
                              Series
                            </span>
                            {s.seasons.length > 0 && (
                              <span className="text-on-surface-variant tabular-nums">
                                {s.seasons.length} {s.seasons.length === 1 ? "Season" : "Seasons"}
                              </span>
                            )}
                            {epCount > 0 && (
                              <span className="text-on-surface-variant tabular-nums">
                                · {epCount} {epCount === 1 ? "Episode" : "Episodes"}
                              </span>
                            )}
                          </div>
                          <h3 className="font-headline text-base font-extrabold text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                            {locale === "bn" ? s.titleBn || s.titleEn : s.titleEn}
                          </h3>
                          <p className="text-xs text-on-surface-variant line-clamp-2">
                            {locale === "bn" ? s.descriptionBn || s.descriptionEn : s.descriptionEn}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-primary">
                          Start Learning
                          <span className="material-symbols-outlined text-sm">arrow_forward</span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}

              {zoneEpisodes.length > 0 && (
                <ArchiveShelfRow
                  title={`${title} Episodes`}
                  subtitle=""
                  episodes={zoneEpisodes}
                  renderCard={(ep) => (
                    <ArchiveShowcaseCard
                      episode={ep}
                      previewSrc={getPreviewSrc(ep.id)}
                      badgeText={badgeText}
                      isTrending={realTrendingSet.has(ep.id)}
                      progressSeconds={watchProgress[ep.id]}
                      isSaved={savedIds.has(ep.id)}
                      isOfflineCached={offlineIds.includes(ep.id)}
                      onPlayClick={() => onPlay(ep.id)}
                      onPreviewClick={() => onPreview(ep, zoneEpisodes, title)}
                      onToggleSave={() => onToggleSave(ep)}
                      onToggleHelpful={() => onToggleHelpful(ep)}
                      isHelpful={helpfulIds.has(ep.id)}
                    />
                  )}
                />
              )}
            </section>
          );
        }

        // Special Scholar Spotlight section with transparent AI Scholar badges
        if (section.sectionKey === "scholar-spotlight") {
          const spotlightPersonas = catalog.scholarPersonas.filter((p) => p.isSpotlight);
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && spotlightPersonas.length === 0 && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section key={section.sectionKey} className="space-y-4">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              {spotlightPersonas.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {spotlightPersonas.map((persona) => (
                    <div
                      key={persona.id}
                      className="rounded-2xl border border-outline-variant/30 bg-surface-container p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-headline text-sm font-extrabold text-on-surface">
                          {persona.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            persona.identityType === "ai_virtual"
                              ? "bg-tertiary/15 text-tertiary"
                              : "bg-primary/15 text-primary"
                          }`}
                        >
                          {persona.identityType === "ai_virtual" ? "AI Scholar" : "Verified Scholar"}
                        </span>
                      </div>
                      {persona.roleTitle ? (
                        <p className="text-xs font-semibold text-primary">{persona.roleTitle}</p>
                      ) : null}
                      <p className="text-xs text-on-surface-variant line-clamp-2">
                        {locale === "bn" ? persona.bioBn || persona.bioEn : persona.bioEn}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {zoneEpisodes.length > 0 && (
                <ArchiveShelfRow
                  title="Featured by Scholars"
                  subtitle=""
                  episodes={zoneEpisodes}
                  renderCard={(ep) => (
                    <ArchiveShowcaseCard
                      episode={ep}
                      previewSrc={getPreviewSrc(ep.id)}
                      badgeText={badgeText}
                      isTrending={realTrendingSet.has(ep.id)}
                      progressSeconds={watchProgress[ep.id]}
                      isSaved={savedIds.has(ep.id)}
                      isOfflineCached={offlineIds.includes(ep.id)}
                      onPlayClick={() => onPlay(ep.id)}
                      onPreviewClick={() => onPreview(ep, zoneEpisodes, title)}
                      onToggleSave={() => onToggleSave(ep)}
                      onToggleHelpful={() => onToggleHelpful(ep)}
                      isHelpful={helpfulIds.has(ep.id)}
                    />
                  )}
                />
              )}
            </section>
          );
        }

        const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
        if (autoHide && zoneEpisodes.length === 0) {
          return null;
        }

        const orgChips =
          section.sectionKey === "inside-big-tech"
            ? companies
            : section.sectionKey === "university-research"
              ? universities
              : [];

        if (orgChips.length > 0) {
          return (
            <section key={section.sectionKey} className="space-y-3">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {orgChips.map((org) => (
                  <Link
                    key={org.id}
                    href={localizePath(locale, `/archive/org/${org.slug}`)}
                    className="shrink-0 rounded-full border border-outline-variant/35 bg-surface-container px-3 py-1 text-xs font-bold text-on-surface-variant hover:border-primary/60 hover:text-primary transition-colors"
                  >
                    {org.name}
                  </Link>
                ))}
              </div>
              <ArchiveShelfRow
                title={`${title} Monographs`}
                subtitle=""
                episodes={zoneEpisodes}
                renderCard={(ep) => (
                  <ArchiveShowcaseCard
                    episode={ep}
                    previewSrc={getPreviewSrc(ep.id)}
                    badgeText={badgeText}
                    isTrending={realTrendingSet.has(ep.id)}
                    progressSeconds={watchProgress[ep.id]}
                    isSaved={savedIds.has(ep.id)}
                    isOfflineCached={offlineIds.includes(ep.id)}
                    onPlayClick={() => onPlay(ep.id)}
                    onPreviewClick={() => onPreview(ep, zoneEpisodes, title)}
                    onToggleSave={() => onToggleSave(ep)}
                    onToggleHelpful={() => onToggleHelpful(ep)}
                    isHelpful={helpfulIds.has(ep.id)}
                  />
                )}
              />
            </section>
          );
        }

        return (
          <ArchiveShelfRow
            key={section.sectionKey}
            title={title}
            subtitle={subtitle}
            episodes={zoneEpisodes}
            renderCard={(ep) => (
              <ArchiveShowcaseCard
                episode={ep}
                previewSrc={getPreviewSrc(ep.id)}
                badgeText={badgeText}
                isTrending={realTrendingSet.has(ep.id)}
                progressSeconds={watchProgress[ep.id]}
                isSaved={savedIds.has(ep.id)}
                isOfflineCached={offlineIds.includes(ep.id)}
                onPlayClick={() => onPlay(ep.id)}
                onPreviewClick={() => onPreview(ep, zoneEpisodes, title)}
                onToggleSave={() => onToggleSave(ep)}
                onToggleHelpful={() => onToggleHelpful(ep)}
                isHelpful={helpfulIds.has(ep.id)}
              />
            )}
          />
        );
      })}
    </>
  );
}
