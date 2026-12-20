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
                <section key={season.id} className="space-y-3">
                  <h2 className="font-headline text-lg font-extrabold text-on-surface">
                    {locale === "bn" ? season.titleBn || season.titleEn : season.titleEn}
                  </h2>
                  <ol className="space-y-2.5">
                    {seasonEpisodes.map((ep, idx) => {
                      const item = itemById.get(ep.researchItemId);
                      const num = String(ep.episodeNumber ?? idx + 1).padStart(2, "0");
                      return (
                        <li key={ep.episodeId}>
                          <Link
                            href={localizePath(locale, `/archive/${ep.researchItemId}`)}
                            className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant/30 bg-surface-container px-4 py-3.5 hover:border-primary/50 transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span className="font-mono text-sm font-black text-primary tabular-nums shrink-0">
                                {num}
                              </span>
                              <div className="min-w-0">
                                <div className="font-headline text-sm font-bold text-on-surface truncate">
                                  {item?.title ?? `Episode ${num}`}
                                </div>
                                {item?.abstract ? (
                                  <p className="text-xs text-on-surface-variant line-clamp-1">
                                    {item.abstract}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                            <span className="material-symbols-outlined text-xl text-primary shrink-0">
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
