"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";

import type {
  DiscoveryOrganization,
  WatchDiscoveryCatalog,
} from "@/src/modules/discovery/domain/discovery-types";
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

/** Brand-styled 16:9 tile palette for Inside Big Tech (matches ChatGPT visual reference). */
const COMPANY_TILE_STYLE: Record<string, { bg: string; text: string; accent: string }> = {
  google: { bg: "bg-[#1a1c20]", text: "text-white", accent: "text-[#4285F4]" },
  nvidia: { bg: "bg-[#0a0f0a]", text: "text-[#76B900]", accent: "text-[#76B900]" },
  deepseek: { bg: "bg-[#f8fafc]", text: "text-[#1d4ed8]", accent: "text-[#2563eb]" },
  microsoft: { bg: "bg-[#111318]", text: "text-white", accent: "text-[#00A4EF]" },
  meta: { bg: "bg-[#161e2e]", text: "text-[#60a5fa]", accent: "text-[#0668E1]" },
  openai: { bg: "bg-[#0b0d10]", text: "text-white", accent: "text-emerald-400" },
  netflix: { bg: "bg-[#140a0b]", text: "text-[#E50914]", accent: "text-[#E50914]" },
  amazon: { bg: "bg-[#131921]", text: "text-white", accent: "text-[#FF9900]" },
};

/** Visual 16:9 cover artwork for University Research cards. */
const UNIVERSITY_COVER: Record<string, string> = {
  mit: "/images/scholar-os-cover.webp",
  oxford: "/images/archive-vellum.webp",
  cambridge: "/images/archive-hero.webp",
  stanford: "/images/archive-neural.webp",
  harvard: "/images/archive-biotech.webp",
  "eth-zurich": "/images/scholar-os-cover.webp",
  buet: "/images/archive-neural.webp",
  "university-of-dhaka": "/images/archive-vellum.webp",
};

const SERIES_POSTER_FALLBACK: Record<string, string> = {
  "understanding-llms": "/images/archive-neural.webp",
  "lost-bengal": "/images/archive-vellum.webp",
  "future-earth": "/images/archive-ocean.webp",
};

function CompanyBrandTile({ org, locale }: { org: DiscoveryOrganization; locale: Locale }) {
  const style = COMPANY_TILE_STYLE[org.slug] ?? {
    bg: "bg-[#111827]",
    text: "text-white",
    accent: "text-primary",
  };
  return (
    <Link
      href={localizePath(locale, `/archive/org/${org.slug}`)}
      aria-label={`${org.name} research`}
      className={`group relative aspect-[16/9] rounded-xl overflow-hidden border border-outline-variant/25 ${style.bg} flex items-center justify-center p-4 hover:border-primary/60 hover:scale-[1.02] transition-all`}
    >
      <span
        className={`font-headline text-lg sm:text-xl font-black tracking-tight ${style.text} group-hover:opacity-95`}
      >
        {org.name}
      </span>
      <span
        aria-hidden
        className={`absolute bottom-2 right-2.5 text-[10px] font-bold uppercase tracking-widest opacity-55 ${style.accent}`}
      >
        Lab
      </span>
    </Link>
  );
}

function UniversityVisualCard({ org, locale }: { org: DiscoveryOrganization; locale: Locale }) {
  const cover = org.logoUrl || UNIVERSITY_COVER[org.slug] || "/images/archive-hero.webp";
  return (
    <Link
      href={localizePath(locale, `/archive/org/${org.slug}`)}
      className="group flex flex-col gap-1.5"
    >
      <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden bg-surface-container-low">
        <Image
          src={cover}
          alt={org.name}
          fill
          sizes="(max-width: 640px) 50vw, 33vw"
          className="object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
      </div>
      <span className="text-xs sm:text-sm font-semibold text-on-surface group-hover:text-primary transition-colors truncate">
        {org.name}
      </span>
    </Link>
  );
}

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
 * Renders Okkhor's additive Editorial Discovery Zones in Admin-configured `watch_sections` order,
 * following the Netflix/Apple TV+ visual blueprint:
 * - Okkhor Originals & Learning Series: tall 2:3 portrait poster cards (bold title below)
 * - Inside Big Tech: 16:9 visual brand tile grid (Google, NVIDIA, DeepSeek, Microsoft, Meta, OpenAI...)
 * - University Research: 16:9 visual university cards (MIT, Oxford, Cambridge, Stanford, Harvard, ETH...)
 * - Forgotten Gems: borderless 16:9 rounded artwork cards (clean title below)
 * - Subtle 1px dividers between zones; empty sections remain auto-hidden.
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
        const subtitle = locale === "bn" ? col?.subtitleBn || "" : col?.subtitleEn || "";
        const badgeText = col?.badgeLabel;
        const autoHide = section.autoHideEmpty && (col?.autoHideEmpty ?? true);

        // 1. Okkhor Originals — Tall 2:3 portrait poster cards (Netflix Originals style)
        if (section.sectionKey === "okkhor-originals") {
          const originalSeries = catalog.series.filter(
            (s) => s.status === "published" && (s.isOriginal || s.collectionSlug === "okkhor-originals"),
          );
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && originalSeries.length === 0 && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {originalSeries.map((s) => {
                  const cover = s.coverUrl || SERIES_POSTER_FALLBACK[s.slug] || "/images/archive-vellum.webp";
                  return (
                    <Link
                      key={s.id}
                      href={localizePath(locale, `/archive/series/${s.slug}`)}
                      className="group flex flex-col gap-2"
                    >
                      <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-surface-container-low shadow-md">
                        <Image
                          src={cover}
                          alt={locale === "bn" ? s.titleBn || s.titleEn : s.titleEn}
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15" />
                      </div>
                      <span className="font-headline text-sm font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                        {locale === "bn" ? s.titleBn || s.titleEn : s.titleEn}
                      </span>
                    </Link>
                  );
                })}

                {originalSeries.length === 0 &&
                  zoneEpisodes.map((ep) => (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => onPreview(ep, zoneEpisodes, title)}
                      className="group flex flex-col gap-2 text-left"
                    >
                      <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-surface-container-low shadow-md">
                        <Image
                          src={ep.image}
                          alt={ep.title}
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15" />
                      </div>
                      <span className="font-headline text-sm font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                        {ep.title}
                      </span>
                    </button>
                  ))}
              </div>
            </section>
          );
        }

        // 2. Inside Big Tech — Visual 16:9 Brand Logo Tile Grid (Google, NVIDIA, DeepSeek, Microsoft, Meta, OpenAI...)
        if (section.sectionKey === "inside-big-tech") {
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {companies.map((org) => (
                  <CompanyBrandTile key={org.id} org={org} locale={locale} />
                ))}
              </div>
            </section>
          );
        }

        // 3. University Research — Visual 16:9 Campus / University Photo Card Grid
        if (section.sectionKey === "university-research") {
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                {universities.map((org) => (
                  <UniversityVisualCard key={org.id} org={org} locale={locale} />
                ))}
              </div>
            </section>
          );
        }

        // 4. Forgotten Gems — Borderless 16:9 Rounded Cards with Clean Title Below
        if (section.sectionKey === "forgotten-gems") {
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {zoneEpisodes.map((ep) => (
                  <button
                    key={ep.id}
                    type="button"
                    onClick={() => onPreview(ep, zoneEpisodes, title)}
                    className="group flex flex-col gap-2 text-left"
                  >
                    <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden bg-surface-container-low">
                      <Image
                        src={ep.image}
                        alt={ep.title}
                        fill
                        sizes="(max-width: 640px) 50vw, 33vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    </div>
                    <span className="font-headline text-xs sm:text-sm font-semibold text-on-surface group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                      {ep.title}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        }

        // 5. Learning Series — Tall 2:3 Portrait Poster Cards linking to /archive/series/[slug]
        if (section.sectionKey === "learning-series") {
          const learningSeries = catalog.series.filter(
            (s) => s.status === "published" && (!s.collectionSlug || s.collectionSlug === "learning-series"),
          );
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && learningSeries.length === 0 && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              {learningSeries.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                  {learningSeries.map((s) => {
                    const cover = s.coverUrl || SERIES_POSTER_FALLBACK[s.slug] || "/images/archive-neural.webp";
                    return (
                      <Link
                        key={s.id}
                        href={localizePath(locale, `/archive/series/${s.slug}`)}
                        className="group flex flex-col gap-2"
                      >
                        <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-surface-container-low shadow-md">
                          <Image
                            src={cover}
                            alt={locale === "bn" ? s.titleBn || s.titleEn : s.titleEn}
                            fill
                            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                            className="object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15" />
                        </div>
                        <span className="font-headline text-sm font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2">
                          {locale === "bn" ? s.titleBn || s.titleEn : s.titleEn}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          );
        }

        // 6. Scholar Spotlight — Human & Explicitly Labeled AI Scholar Cards
        if (section.sectionKey === "scholar-spotlight") {
          const spotlightPersonas = catalog.scholarPersonas.filter((p) => p.isSpotlight);
          const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
          if (autoHide && spotlightPersonas.length === 0 && zoneEpisodes.length === 0) {
            return null;
          }

          return (
            <section
              key={section.sectionKey}
              className="space-y-4 border-t border-outline-variant/20 pt-6"
            >
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold font-headline tracking-tight text-on-surface">
                  {title}
                </h2>
                {subtitle ? <p className="text-xs text-on-surface-variant">{subtitle}</p> : null}
              </div>

              {spotlightPersonas.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {spotlightPersonas.map((persona) => (
                    <div
                      key={persona.id}
                      className="rounded-2xl border border-outline-variant/25 bg-surface-container p-4 space-y-2"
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

        // Default rail (Okkhor Exclusives, Research Radar, Career & Micro Skills)
        const zoneEpisodes = resolveZoneEpisodes(section.sectionKey);
        if (autoHide && zoneEpisodes.length === 0) {
          return null;
        }

        return (
          <div key={section.sectionKey} className="border-t border-outline-variant/20 pt-6">
            <ArchiveShelfRow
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
          </div>
        );
      })}
    </>
  );
}
