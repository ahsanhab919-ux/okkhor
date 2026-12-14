"use client";

import Link from "next/link";
import { useState } from "react";

import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem, ArchiveItemFacet } from "./catalog-types";
import {
  Badge,
  HeroFrame,
  ImmersiveSurface,
  PosterCard,
  PrimaryAction,
  SecondaryAction,
  TitleRail,
} from "./primitives";

/** Real per-item episode facets fallback, so the landing renders without a server-provided map. */
const EMPTY_EPISODE_FACETS: ReadonlyMap<string, ArchiveItemFacet> = new Map();

/** The access marker every landing episode carries (`US-1.1`): free or members-only. */
function accessBadgeLabel(
  facet: ArchiveItemFacet | undefined,
  labels: Pick<LandingLabels, "badgeFree" | "badgeMembers">,
): string | undefined {
  if (!facet) {
    return undefined;
  }

  return facet.accessLevel === "free" ? labels.badgeFree : labels.badgeMembers;
}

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
  /** The one-line guest price/plan anchor under the hero CTAs (mirrors Netflix's "Starts at…"). */
  heroPriceAnchor: string;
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
  /** The access marker on each landing episode (`US-1.1`): free. */
  badgeFree: string;
  /** The access marker on each landing episode (`US-1.1`): members-only. */
  badgeMembers: string;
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
  episodeFacetsByItemId = EMPTY_EPISODE_FACETS,
}: {
  items: ArchiveCardItem[];
  stats: { episodeCount: number; scholarCount: number };
  labels: LandingLabels;
  /**
   * The real per-item access level (free / members-only) from each monograph's published episode,
   * so every featured and curated episode carries its access marker (`US-1.1`). An item with no
   * published episode has no facet and shows no marker.
   */
  episodeFacetsByItemId?: ReadonlyMap<string, ArchiveItemFacet>;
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

  // The public shelf (Netflix's "Trending Now" analog): every published item the page fetched, so
  // a signed-out visitor can browse real, clickable research without an account.
  const episodeCards = items.slice(0, 12);

  return (
    <ImmersiveSurface backdrop={<AuthBackdrop />} className="-mx-4 sm:-mx-6 lg:-mx-8">
      {/* Billboard hero — the page's single `h1` and its single blue primary action. */}
      <HeroFrame
        variant="immersive"
        eyebrow={labels.badge}
        title={`${labels.heroTitleLead} ${labels.heroTitleAccent}`}
        lead={labels.heroLead}
        actions={
          <>
            <PrimaryAction href="/archive">{labels.exploreLibrary}</PrimaryAction>
            <SecondaryAction href="/scholars" variant="immersive">
              {labels.meetScholars}
            </SecondaryAction>
          </>
        }
      />

      {/* Live archive figures + the guest price anchor, as a plain three-up band under the billboard. */}
      <section className="border-y border-white/10 bg-white/5">
        <div className="mx-auto grid w-full max-w-[1188px] grid-cols-1 gap-6 px-6 py-8 sm:grid-cols-3 lg:px-12">
          <div>
            <p className="font-headline text-2xl font-extrabold text-on-surface">
              {numberFormat.format(stats.episodeCount)}
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.statEpisodes}</p>
          </div>
          <div>
            <p className="font-headline text-2xl font-extrabold text-on-surface">
              {numberFormat.format(stats.scholarCount)}
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.statScholars}</p>
          </div>
          <div>
            <p className="font-headline text-2xl font-extrabold text-on-surface">
              {labels.statBilingualPair}
            </p>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.statBilingual}</p>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[1188px] px-6 pb-8 lg:px-12">
          <p className="text-xs font-semibold text-on-surface-variant">{labels.heroPriceAnchor}</p>
        </div>
      </section>

      {/* Curated shelf — the landing's poster rail, replacing the old card grid. */}
      <div className="mx-auto w-full max-w-[1400px] px-6 py-14 lg:px-12">
        {episodeCards.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-10 text-center">
            <span className="material-symbols-outlined text-4xl text-primary">auto_stories</span>
            <h3 className="mt-2 font-headline text-base font-bold text-on-surface">
              {labels.emptyTitle}
            </h3>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.emptyLead}</p>
          </div>
        ) : (
          <TitleRail
            title={labels.curatedTracks}
            titleHref="/archive"
            titleHrefLabel={labels.browseFullArchive}
          >
            {episodeCards.map((item, index) => {
              const facet = episodeFacetsByItemId.get(item.id);
              const accessLabel = accessBadgeLabel(facet, labels);

              return (
                <PosterCard
                  key={item.id}
                  href={`/archive/${item.id}`}
                  title={item.title}
                  imageSrc={resolveResearchCover(item)}
                  eyebrow={labels.episodeLabel.replace("{number}", String(index + 1).padStart(2, "0"))}
                  meta={`${item.authorName} · ${labels.cardMeta
                    .replace("{tag}", item.tags[0] ?? labels.tagFallback)
                    .replace("{minutes}", String(readMinutes(item)))}`}
                  action={
                    accessLabel ? (
                      <Badge tone={facet?.accessLevel === "free" ? "accent" : "primary"}>
                        {accessLabel}
                      </Badge>
                    ) : undefined
                  }
                  className="w-[82vw] shrink-0 sm:w-[46vw] xl:w-[25vw]"
                />
              );
            })}
          </TitleRail>
        )}
      </div>

      {/* Scholarly Ecosystem + Bilingual Preservation */}
      <section className="px-6 pb-20">
        <div className="mx-auto grid w-full max-w-[1188px] grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:px-6">
          <div className="space-y-6">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
              {labels.ecosystemEyebrow}
            </span>
            <h2 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
              {labels.ecosystemTitle}
            </h2>
            <p className="leading-relaxed text-on-surface-variant">{labels.ecosystemLead}</p>
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-5">
              <p className="font-bangla text-sm font-medium text-on-surface">
                “জ্ঞান ও গবেষণার চিরন্তন ধারাকে আধুনিক ডিজিটাল আর্কাইভে সংরক্ষণ করাই অক্ষরের মূল
                লক্ষ্য।”
              </p>
              <p className="text-xs text-on-surface-variant">{labels.pullQuoteAttribution}</p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <SecondaryAction href="/scholars" variant="immersive">
                {labels.meetScholars}
              </SecondaryAction>
              <SecondaryAction
                href={`/auth?next=${encodeURIComponent("/home")}`}
                variant="immersive"
              >
                {labels.joinScholar}
              </SecondaryAction>
              <Link
                href={`/auth?next=${encodeURIComponent("/home")}`}
                className="px-5 py-2.5 text-sm font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
              >
                {labels.applyToTeach}
              </Link>
            </div>
          </div>

          {/* Pricing / Membership Cards */}
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="flex flex-col justify-between space-y-6 rounded-2xl border border-white/10 bg-white/5 p-6">
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-on-surface-variant">
                  {labels.learnerAccess}
                </span>
                <h3 className="font-headline text-2xl font-extrabold text-on-surface">
                  {labels.openArchive}
                </h3>
                <p className="font-headline text-3xl font-extrabold text-primary">
                  {labels.priceFree}{" "}
                  <span className="text-xs font-normal text-on-surface-variant">
                    {labels.perForever}
                  </span>
                </p>
                <ul className="space-y-2 pt-2 text-xs text-on-surface-variant">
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
              <SecondaryAction
                href={`/auth?next=${encodeURIComponent("/home")}`}
                variant="immersive"
                className="w-full"
              >
                {labels.startYourArchive}
              </SecondaryAction>
            </div>

            <div className="flex flex-col justify-between space-y-6 rounded-2xl border border-primary/40 bg-white/10 p-6 shadow-xl">
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
                  {labels.scholarPro}
                </span>
                <h3 className="font-headline text-2xl font-extrabold text-on-surface">
                  {labels.researchFellow}
                </h3>
                <p className="font-headline text-3xl font-extrabold text-on-surface">
                  {labels.pricePro}{" "}
                  <span className="text-xs font-normal text-on-surface-variant">
                    {labels.perMonth}
                  </span>
                </p>
                <ul className="space-y-2 pt-2 text-xs text-on-surface-variant">
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.fellowFeature1.replace(
                      "{count}",
                      numberFormat.format(stats.episodeCount),
                    )}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.fellowFeature2}
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-sm text-primary">check</span>
                    {labels.fellowFeature3}
                  </li>
                </ul>
              </div>
              <SecondaryAction
                href={`/auth?next=${encodeURIComponent("/home")}`}
                variant="immersive"
                className="w-full border-primary/50"
              >
                {labels.startYourJourney}
              </SecondaryAction>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="border-t border-white/10 bg-white/5 px-6 py-16">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 rounded-2xl border border-white/10 bg-white/5 p-8 sm:p-12 md:flex-row">
          <div className="space-y-2 text-center md:text-left">
            <h2 className="font-headline text-2xl font-extrabold text-on-surface sm:text-3xl">
              {labels.partnershipsTitle}
            </h2>
            <p className="max-w-xl text-sm text-on-surface-variant">{labels.partnershipsLead}</p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setStrategistModalOpen(true)}
              className="rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition-colors hover:border-white/50 hover:bg-white/20"
            >
              {labels.talkToStrategist}
            </button>
            <SecondaryAction href="/archive" variant="immersive">
              {labels.browseCatalog}
            </SecondaryAction>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 px-6 py-10 text-xs text-on-surface-variant">
        <div className="mx-auto flex max-w-[1400px] flex-col items-center justify-between gap-4 sm:flex-row">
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
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-neutral-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-lg font-bold text-on-surface">
                {labels.institutionalDesk}
              </h3>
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
                className="w-full rounded-lg border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={strategistSubmitting}
                className="w-full rounded-lg bg-primary py-2.5 text-sm font-bold text-on-primary disabled:opacity-60"
              >
                {strategistSubmitting ? labels.sending : labels.requestBriefing}
              </button>
            </form>
          </div>
        </div>
      )}
    </ImmersiveSurface>
  );
}
