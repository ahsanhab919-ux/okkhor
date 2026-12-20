import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { getSeriesDetailBySlug } from "@/src/modules/discovery/infrastructure/discovery-store";
import { HeroFrame } from "@/src/modules/experience/ui/consumer/primitives";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

import { ConsumerShellServer } from "../../../../../consumer-shell-server";
import { getLocaleFromParams } from "../../../../../i18n";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getSeriesDetailBySlug(slug);
  if (!detail) {
    return { title: "Series | Okkhor" };
  }
  return {
    title: `${detail.series.titleEn} | Okkhor`,
    description: detail.series.descriptionEn || `Structured learning series on Okkhor.`,
  };
}

export default async function SeriesLandingPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getLocaleFromParams(params);
  const detail = await getSeriesDetailBySlug(slug);

  if (!detail) {
    notFound();
  }

  const { series, episodes } = detail;
  const itemIds = episodes.map((e) => e.researchItemId);
  const items = itemIds.length > 0 ? await getPublishedItemsByIds(itemIds) : [];
  const itemById = new Map(items.map((i) => [i.id, i]));

  const title = locale === "bn" ? series.titleBn || series.titleEn : series.titleEn;
  const description = locale === "bn" ? series.descriptionBn || series.descriptionEn : series.descriptionEn;

  return (
    <ConsumerShellServer locale={locale}>
      <div className="mx-auto w-full max-w-[1188px] space-y-6 pb-16">
        <div>
          <Link
            href={localizePath(locale, "/archive")}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            Back to Watch
          </Link>
        </div>

        <HeroFrame
          eyebrow={
            series.isOriginal
              ? "OKKHOR ORIGINAL SERIES"
              : series.isExclusive
                ? "OKKHOR EXCLUSIVE SERIES"
                : "LEARNING SERIES"
          }
          title={title}
          lead={description}
        />

        {episodes.length === 0 ? (
          <div className="rounded-2xl border border-outline-variant/30 bg-surface-container p-8 text-center text-sm text-on-surface-variant">
            Episodes for this series are being prepared.
          </div>
        ) : (
          <div className="space-y-6">
            {(series.seasons.length > 0
              ? series.seasons
              : [{ id: "default", seriesId: series.id, seasonNumber: 1, titleEn: "Season 01", titleBn: "সিজন ০১" }]
            ).map((season) => {
              const seasonEpisodes = episodes.filter((ep) =>
                series.seasons.length > 0 ? ep.seasonId === season.id : true,
              );
              if (seasonEpisodes.length === 0) return null;

              return (
                <section
                  key={season.id}
                  className="rounded-2xl border border-outline-variant/25 bg-surface-container p-5 space-y-3"
                >
                  <div className="space-y-1">
                    <h2 className="font-headline text-base sm:text-lg font-bold text-on-surface">
                      {title}
                    </h2>
                    <p className="text-xs sm:text-sm text-on-surface-variant">
                      {locale === "bn" ? season.titleBn || season.titleEn : season.titleEn} ·{" "}
                      {seasonEpisodes.length}{" "}
                      {seasonEpisodes.length === 1 ? "Episode" : "Episodes"}
                    </p>
                  </div>

                  <ol className="divide-y divide-outline-variant/20">
                    {seasonEpisodes.map((ep, idx) => {
                      const item = itemById.get(ep.researchItemId);
                      const epNum = ep.episodeNumber ?? idx + 1;
                      const padded = String(epNum).padStart(2, "0");
                      return (
                        <li key={ep.episodeId}>
                          <Link
                            href={localizePath(locale, `/archive/${ep.researchItemId}`)}
                            className="group flex items-center justify-between gap-3.5 py-3.5 transition-colors hover:opacity-95"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-container-highest font-mono text-xs font-semibold tabular-nums text-on-surface">
                                {padded}
                              </span>
                              <div className="min-w-0">
                                <div className="font-headline text-sm font-bold text-on-surface group-hover:text-primary transition-colors truncate">
                                  {item?.title ?? `Episode ${epNum}`}
                                </div>
                                <div className="text-xs text-on-surface-variant">
                                  Episode {epNum}
                                </div>
                              </div>
                            </div>
                            <span className="material-symbols-outlined text-xl text-on-surface-variant group-hover:text-primary transition-colors shrink-0">
                              play_circle
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </ConsumerShellServer>
  );
}
