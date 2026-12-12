"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem } from "./catalog-types";

/** Estimated reading time (minutes) for a monograph's title + abstract + Bangla summary. */
function readMinutes(item: ArchiveCardItem): number {
  const words = `${item.title} ${item.abstract} ${item.summaryBn}`
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * The landing copy, resolved to plain strings by the server page (`ADR-002`). `featuredMeta`,
 * `episodeLabel`, `cardMeta` and `fellowFeature1` keep their `{…}` placeholders: the values are
 * per-item or per-count, so the island interpolates them locally, as the other consumer islands do.
 */
export type LandingLabels = {
  badge: string;
  heroTitleLead: string;
  heroTitleAccent: string;
  heroLead: string;
  exploreLibrary: string;
  learnerDashboard: string;
  scholarOs: string;
  statEpisodes: string;
  statScholars: string;
  statBilingualPair: string;
  statBilingual: string;
  playPreviewAria: string;
  featuredMonograph: string;
  featuredFallbackTitle: string;
  featuredMeta: string;
  curatedTracks: string;
  featuredEpisodes: string;
  browseFullArchive: string;
  emptyTitle: string;
  emptyLead: string;
  episodeLabel: string;
  cardMeta: string;
  tagFallback: string;
  ecosystemEyebrow: string;
  ecosystemTitle: string;
  ecosystemLead: string;
  pullQuoteAttribution: string;
  meetScholars: string;
  joinScholar: string;
  applyToTeach: string;
  learnerAccess: string;
  openArchive: string;
  priceFree: string;
  perForever: string;
  freeFeature1: string;
  freeFeature2: string;
  freeFeature3: string;
  startYourArchive: string;
  scholarPro: string;
  researchFellow: string;
  pricePro: string;
  perMonth: string;
  fellowFeature1: string;
  fellowFeature2: string;
  fellowFeature3: string;
  startYourJourney: string;
  partnershipsTitle: string;
  partnershipsLead: string;
  talkToStrategist: string;
  browseCatalog: string;
  footerTagline: string;
  footerWatch: string;
  footerScholars: string;
  footerCommunity: string;
  footerAppearance: string;
  institutionalDesk: string;
  closeDeskAria: string;
  deskLead: string;
  deskPlaceholder: string;
  requestBriefing: string;
  sending: string;
  briefingReceived: string;
  briefingFailed: string;
  /** The `Intl` locale for the archive counters (`en-US` / `bn-BD`). */
  numberLocale: string;
};

/**
 * The public landing page (`/`) for signed-out visitors — a faithful port of the `okhor-new`
 * `LandingScreen`: cinematic hero with featured monograph, "Featured Research Episodes" grid,
 * the Scholarly Ecosystem + bilingual-preservation band, the institutional CTA banner, and the
 * site footer. Signed-in members are redirected to `/home` by the server page before this renders.
 *
 * `stats` carries the live archive figures the server composition root reads (`COUNT(*)` over
 * published items and verified scholars), so the hero band never shows a hardcoded number.
 */
export function ArchiveLandingScreen({
  items,
  stats,
  labels,
}: {
  items: ArchiveCardItem[];
  stats: { episodeCount: number; scholarCount: number };
  labels: LandingLabels;
}) {
  const { showToast } = useScholarOsChrome();
  const [strategistModalOpen, setStrategistModalOpen] = useState(false);
  const [strategistEmail, setStrategistEmail] = useState("");
  const [strategistSubmitting, setStrategistSubmitting] = useState(false);
  const numberFormat = new Intl.NumberFormat(labels.numberLocale);

  async function handleStrategistSubmit() {
    const email = strategistEmail.trim();

    if (!email || strategistSubmitting) {
      return;
    }

    setStrategistSubmitting(true);

    try {
      const response = await fetch("/api/institutional-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => undefined)) as
          | { error?: { message?: string } }
          | undefined;

        throw new Error(payload?.error?.message || labels.briefingFailed);
      }

      setStrategistModalOpen(false);
      setStrategistEmail("");
      showToast(labels.briefingReceived, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : labels.briefingFailed, "warning");
    } finally {
      setStrategistSubmitting(false);
    }
  }

  const featured = items[0];
  const featuredCover = featured ? resolveResearchCover(featured) : "/images/archive-hero.webp";
  const featuredMinutes = featured ? readMinutes(featured) : 12;
  const episodeCards = items.slice(0, 8);

  return (
    <div className="min-h-screen bg-surface text-on-surface selection:bg-primary selection:text-on-primary">
      {/* Hero Section */}
      <section className="relative pt-16 pb-20 md:pt-24 md:pb-28 px-6 overflow-hidden editorial-grid">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-7">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high border border-outline-variant/30 text-[11px] font-bold tracking-[0.2em] uppercase text-primary">
              <span className="w-2 h-2 rounded-full bg-tertiary" />
              {labels.badge}
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold font-headline tracking-tight leading-[1.06] text-on-surface">
              {labels.heroTitleLead}{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-tertiary">
                {labels.heroTitleAccent}
              </span>
            </h1>
            <p className="text-base sm:text-lg text-on-surface-variant max-w-xl leading-relaxed">
              {labels.heroLead}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/archive"
                className="px-7 py-3.5 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary font-bold text-sm shadow-xl shadow-primary/20 hover:opacity-95 transition-all flex items-center gap-2"
              >
                {labels.exploreLibrary}
                <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </Link>
              <Link
                href="/home"
                className="px-6 py-3.5 rounded-xl bg-surface-container-high border border-outline-variant/35 text-on-surface font-semibold text-sm hover:bg-surface-container-highest transition-colors flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg text-primary">school</span>
                {labels.learnerDashboard}
              </Link>
              <Link
                href="/scholar-os"
                className="px-5 py-3.5 rounded-xl bg-primary/15 border border-primary/30 text-primary font-bold text-sm hover:bg-primary/25 transition-colors flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-lg">terminal</span>
                {labels.scholarOs}
              </Link>
            </div>
            <div className="pt-4 flex flex-wrap items-center gap-8 border-t border-outline-variant/20">
              <div>
                <p className="text-2xl font-extrabold font-headline text-on-surface">
                  {numberFormat.format(stats.episodeCount)}
                </p>
                <p className="text-xs text-on-surface-variant">{labels.statEpisodes}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold font-headline text-on-surface">
                  {numberFormat.format(stats.scholarCount)}
                </p>
                <p className="text-xs text-on-surface-variant">{labels.statScholars}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold font-headline text-on-surface">
                  {labels.statBilingualPair}
                </p>
                <p className="text-xs text-on-surface-variant">{labels.statBilingual}</p>
              </div>
            </div>
          </div>

          {/* Hero Visual Card */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant/30 shadow-2xl">
              <div className="aspect-[16/11] relative">
                <Image
                  src={featuredCover}
                  alt=""
                  aria-hidden
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#10141a] via-[#10141a]/45 to-transparent" />
                <Link
                  href={featured ? `/archive/${featured.id}` : "/archive"}
                  aria-label={labels.playPreviewAria}
                  className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-primary/90 text-on-primary flex items-center justify-center shadow-2xl hover:scale-105 transition-transform"
                >
                  <span className="material-symbols-outlined text-3xl">play_arrow</span>
                </Link>
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div className="text-white">
                    <span className="inline-block px-2.5 py-0.5 rounded bg-tertiary text-[#391800] text-[10px] font-bold uppercase tracking-widest mb-2">
                      {labels.featuredMonograph}
                    </span>
                    <h2 className="font-headline font-bold text-lg sm:text-xl leading-snug">
                      {featured ? featured.title : labels.featuredFallbackTitle}
                    </h2>
                    <p className="text-xs text-slate-300 mt-1">
                      {labels.featuredMeta.replace("{minutes}", String(featuredMinutes))}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Knowledge Pillars */}
      <section className="py-20 px-6 bg-surface-container-low border-y border-outline-variant/20">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-tertiary">
                {labels.curatedTracks}
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold font-headline tracking-tight mt-2">
                {labels.featuredEpisodes}
              </h2>
            </div>
            <Link
              href="/archive"
              className="text-sm font-semibold text-primary hover:underline flex items-center gap-1 self-start md:self-auto"
            >
              {labels.browseFullArchive}
              <span className="material-symbols-outlined text-base">chevron_right</span>
            </Link>
          </div>

          {episodeCards.length === 0 ? (
            <div className="p-10 rounded-2xl bg-surface-container border border-outline-variant/25 text-center">
              <span className="material-symbols-outlined text-4xl text-primary">auto_stories</span>
              <h3 className="font-headline text-base font-bold text-on-surface mt-2">
                {labels.emptyTitle}
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">{labels.emptyLead}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {episodeCards.map((item, index) => (
                <Link
                  key={item.id}
                  href={`/archive/${item.id}`}
                  className="group rounded-2xl bg-surface-container border border-outline-variant/25 overflow-hidden hover:border-primary/50 transition-all shadow-lg flex flex-col"
                >
                  <div className="aspect-[16/10] overflow-hidden relative">
                    <Image
                      src={resolveResearchCover(item)}
                      alt=""
                      aria-hidden
                      fill
                      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-black/70 text-[10px] font-bold uppercase tracking-widest text-white">
                      {labels.episodeLabel.replace(
                        "{number}",
                        String(index + 1).padStart(2, "0"),
                      )}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
                        {labels.cardMeta
                          .replace("{tag}", item.tags[0] ?? labels.tagFallback)
                          .replace("{minutes}", String(readMinutes(item)))}
                      </span>
                      <h3 className="font-headline font-bold text-lg text-on-surface mt-1 group-hover:text-primary transition-colors line-clamp-2">
                        {item.title}
                      </h3>
                      <p className="text-xs text-on-surface-variant mt-2 line-clamp-2">
                        {item.summaryBn || item.abstract}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-outline-variant/20 flex items-center justify-between text-xs text-on-surface-variant">
                      <span className="truncate">{item.authorName}</span>
                      <span className="material-symbols-outlined text-base text-primary shrink-0">
                        arrow_forward
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Scholarly Ecosystem + Bilingual Preservation */}
      <section className="py-20 px-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-tertiary">
              {labels.ecosystemEyebrow}
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-headline tracking-tight">
              {labels.ecosystemTitle}
            </h2>
            <p className="text-on-surface-variant leading-relaxed">{labels.ecosystemLead}</p>
            <div className="p-5 rounded-xl bg-surface-container-low border border-outline-variant/30 space-y-2">
              <p className="text-sm font-bangla text-on-surface font-medium">
                “জ্ঞান ও গবেষণার চিরন্তন ধারাকে আধুনিক ডিজিটাল আর্কাইভে সংরক্ষণ করাই অক্ষরের মূল
                লক্ষ্য।”
              </p>
              <p className="text-xs text-on-surface-variant">{labels.pullQuoteAttribution}</p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/scholars"
                className="px-5 py-2.5 rounded-lg bg-surface-container-high border border-outline-variant/35 text-sm font-semibold hover:bg-surface-container-highest transition-colors"
              >
                {labels.meetScholars}
              </Link>
              <Link
                href="/auth?next=%2Fhome"
                className="px-5 py-2.5 rounded-lg bg-tertiary/15 border border-tertiary/30 text-tertiary text-sm font-semibold hover:bg-tertiary/25 transition-colors"
              >
                {labels.joinScholar}
              </Link>
              <Link
                href="/auth?next=%2Fhome"
                className="px-5 py-2.5 rounded-lg text-sm font-semibold text-on-surface-variant hover:text-on-surface transition-colors"
              >
                {labels.applyToTeach}
              </Link>
            </div>
          </div>

          {/* Pricing / Membership Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-surface-container border border-outline-variant/30 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                  {labels.learnerAccess}
                </span>
                <h3 className="text-2xl font-extrabold font-headline">{labels.openArchive}</h3>
                <p className="text-3xl font-extrabold font-headline text-primary">
                  {labels.priceFree}{" "}
                  <span className="text-xs font-normal text-on-surface-variant">
                    {labels.perForever}
                  </span>
                </p>
                <ul className="space-y-2 text-xs text-on-surface-variant pt-2">
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.freeFeature1}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.freeFeature2}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.freeFeature3}
                  </li>
                </ul>
              </div>
              <Link
                href="/auth?next=%2Fhome"
                className="w-full py-2.5 rounded-lg bg-surface-container-high border border-outline-variant/35 text-sm font-bold hover:bg-surface-container-highest transition-colors text-center"
              >
                {labels.startYourArchive}
              </Link>
            </div>

            <div className="p-6 rounded-2xl bg-gradient-to-b from-surface-container-high to-surface-container border border-primary/40 shadow-xl flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-tertiary">
                  {labels.scholarPro}
                </span>
                <h3 className="text-2xl font-extrabold font-headline">{labels.researchFellow}</h3>
                <p className="text-3xl font-extrabold font-headline text-on-surface">
                  {labels.pricePro}{" "}
                  <span className="text-xs font-normal text-on-surface-variant">
                    {labels.perMonth}
                  </span>
                </p>
                <ul className="space-y-2 text-xs text-on-surface-variant pt-2">
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-tertiary">check</span>
                    {labels.fellowFeature1.replace(
                      "{count}",
                      numberFormat.format(stats.episodeCount),
                    )}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-tertiary">check</span>
                    {labels.fellowFeature2}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-tertiary">check</span>
                    {labels.fellowFeature3}
                  </li>
                </ul>
              </div>
              <Link
                href="/auth?next=%2Fhome"
                className="w-full py-2.5 rounded-lg bg-gradient-to-br from-primary to-primary-container text-on-primary text-sm font-bold shadow-lg shadow-primary/20 hover:opacity-95 transition-opacity text-center"
              >
                {labels.startYourJourney}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="py-16 px-6 bg-surface-container-low border-t border-outline-variant/20">
        <div className="max-w-5xl mx-auto rounded-2xl p-8 sm:p-12 bg-surface-container border border-outline-variant/30 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <h2 className="text-2xl sm:text-3xl font-extrabold font-headline">
              {labels.partnershipsTitle}
            </h2>
            <p className="text-sm text-on-surface-variant max-w-xl">{labels.partnershipsLead}</p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0 justify-center">
            <button
              type="button"
              onClick={() => setStrategistModalOpen(true)}
              className="px-5 py-3 rounded-xl bg-surface-container-high border border-outline-variant/35 text-sm font-bold hover:bg-surface-container-highest transition-colors"
            >
              {labels.talkToStrategist}
            </button>
            <Link
              href="/archive"
              className="px-5 py-3 rounded-xl bg-primary text-on-primary text-sm font-bold hover:opacity-95 transition-opacity"
            >
              {labels.browseCatalog}
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-10 px-6 border-t border-outline-variant/20 text-xs text-on-surface-variant">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-headline font-bold text-on-surface">
            Okkhor{" "}
            <span className="font-normal text-on-surface-variant">{labels.footerTagline}</span>
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/archive" className="hover:text-on-surface">
              {labels.footerWatch}
            </Link>
            <Link href="/scholars" className="hover:text-on-surface">
              {labels.footerScholars}
            </Link>
            <Link href="/community" className="hover:text-on-surface">
              {labels.footerCommunity}
            </Link>
            <Link href="/settings" className="hover:text-on-surface">
              {labels.footerAppearance}
            </Link>
          </div>
        </div>
      </footer>

      {/* Strategist Inquiry Modal */}
      {strategistModalOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface-container border border-outline-variant/40 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg">{labels.institutionalDesk}</h3>
              <button
                type="button"
                onClick={() => setStrategistModalOpen(false)}
                aria-label={labels.closeDeskAria}
                className="p-1 text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">{labels.deskLead}</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleStrategistSubmit();
              }}
              className="space-y-3"
            >
              <input
                type="email"
                id="strategist-email"
                name="email"
                required
                value={strategistEmail}
                onChange={(event) => setStrategistEmail(event.target.value)}
                placeholder={labels.deskPlaceholder}
                className="w-full px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm text-on-surface focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={strategistSubmitting}
                className="w-full py-2.5 rounded-lg bg-primary text-on-primary text-sm font-bold disabled:opacity-60"
              >
                {strategistSubmitting ? labels.sending : labels.requestBriefing}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
