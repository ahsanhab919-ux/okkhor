"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { SIGNUP_EMAIL_STORAGE_KEY } from "@/src/modules/identity/domain/auth-navigation";
import { AuthBackdrop } from "@/src/modules/identity/ui/auth-backdrop";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

import { resolveResearchCover } from "./cover-art";
import type { ArchiveCardItem, ArchiveItemFacet } from "./catalog-types";
import {
  Badge,
  HeroFrame,
  ImmersiveSurface,
  PosterCard,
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

/**
 * The landing copy, resolved to plain strings by the server page (`ADR-002`). `featuredMeta`,
 * `episodeLabel` and `cardMeta` keep their `{…}` placeholders: the values are per-item, so the
 * island interpolates them locally, as the other consumer islands do.
 */
export type LandingLabels = {
  badge: string;
  heroTitleLead: string;
  heroTitleAccent: string;
  /** The one-line guest price/plan anchor — the hero sub-headline (mirrors Netflix's "Starts at…"). */
  heroPriceAnchor: string;
  /** The hero prompt under the plan line — the Netflix-style short call to action. */
  heroPrompt: string;
  /** The hero email field's placeholder and accessible name. */
  heroEmailPlaceholder: string;
  /** The hero email form's submit label. */
  heroGetStarted: string;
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
  /** The numbered "Trending Now" rail heading (the Netflix-style ranked shelf). */
  trendingTitle: string;
  /** The heading of the second billboard under the ranked shelf (Netflix's repeated call to action). */
  ctaBandTitle: string;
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
  partnershipsTitle: string;
  partnershipsLead: string;
  talkToStrategist: string;
  browseCatalog: string;
  /** The "More Reasons to Join" benefit band — heading + four title/body pairs. */
  reasonsTitle: string;
  reason1Title: string;
  reason1Body: string;
  reason2Title: string;
  reason2Body: string;
  reason3Title: string;
  reason3Body: string;
  reason4Title: string;
  reason4Body: string;
  /** The "Frequently Asked Questions" accordion — heading + four question/answer pairs. */
  faqTitle: string;
  faq1Question: string;
  faq1Answer: string;
  faq2Question: string;
  faq2Answer: string;
  faq3Question: string;
  faq3Answer: string;
  faq4Question: string;
  faq4Answer: string;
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
  const router = useRouter();
  const signupEmailRef = useRef<HTMLInputElement>(null);
  const [signupReady, setSignupReady] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [strategistModalOpen, setStrategistModalOpen] = useState(false);
  const [strategistEmail, setStrategistEmail] = useState("");
  const [strategistSubmitting, setStrategistSubmitting] = useState(false);

  useEffect(() => setSignupReady(true), []);
  const numberFormat = new Intl.NumberFormat(labels.numberLocale);

  function handleHeroSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = signupEmailRef.current?.value.trim();
    // Keep the draft email out of the URL, browser history, and request logs.
    try {
      if (email) sessionStorage.setItem(SIGNUP_EMAIL_STORAGE_KEY, email);
    } catch {
      // The account form remains usable when the browser blocks storage.
    }
    router.push("/auth?mode=signup&next=%2Fhome");
  }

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

  // The ranked "Trending Now" row — Netflix's ten-deep top list, drawn from the public archive so a
  // signed-out visitor can browse real, clickable research without an account.
  const trendingCards = items.slice(0, 10);

  // "More Reasons to Join" — four benefit cards. The `icon` is a Material Symbols ligature.
  const reasons = [
    { icon: "translate", title: labels.reason1Title, body: labels.reason1Body },
    { icon: "download_for_offline", title: labels.reason2Title, body: labels.reason2Body },
    { icon: "verified", title: labels.reason3Title, body: labels.reason3Body },
    { icon: "rocket_launch", title: labels.reason4Title, body: labels.reason4Body },
  ];

  // The FAQ accordion rows, each opened/closed by its own index in `openFaq`.
  const faqs = [
    { question: labels.faq1Question, answer: labels.faq1Answer },
    { question: labels.faq2Question, answer: labels.faq2Answer },
    { question: labels.faq3Question, answer: labels.faq3Answer },
    { question: labels.faq4Question, answer: labels.faq4Answer },
  ];

  return (
    <ImmersiveSurface>
      {/* Billboard hero — the page's single `h1` and its single blue primary action. The tilted
          poster wall (the `/auth` composition) lives here and only here, so the artwork frames the
          billboard once instead of tiling the entire page behind every row. */}
      <HeroFrame
        variant="immersive"
        align="center"
        backdrop={<AuthBackdrop />}
        eyebrow={labels.badge}
        title={`${labels.heroTitleLead} ${labels.heroTitleAccent}`}
        lead={labels.heroPriceAnchor}
        prompt={labels.heroPrompt}
        actions={
          <div className="flex w-full flex-col items-center gap-4">
            <form
              onSubmit={handleHeroSubmit}
              className="flex w-full max-w-xl flex-col gap-3 sm:flex-row"
            >
              <input
                type="email"
                inputMode="email"
                ref={signupEmailRef}
                autoComplete="email"
                required
                placeholder={labels.heroEmailPlaceholder}
                aria-label={labels.heroEmailPlaceholder}
                className="w-full rounded-lg border border-white/25 bg-black/60 px-4 py-3.5 text-base text-on-surface placeholder:text-on-surface-variant backdrop-blur focus:border-primary focus:outline-none sm:flex-1"
              />
              <button
                type="submit"
                disabled={!signupReady}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-6 py-3.5 text-base font-bold text-on-primary transition-colors hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              >
                {labels.heroGetStarted}
                <span className="material-symbols-outlined text-xl">chevron_right</span>
              </button>
            </form>
            <SecondaryAction href="/archive" variant="immersive">
              {labels.exploreLibrary}
            </SecondaryAction>
          </div>
        }
      />

      {/* Live archive figures as a plain three-up band under the billboard. */}
      <section className="border-y border-white/10">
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
      </section>

      {/* Trending Now — Netflix's ranked shelf: the top of the public archive, each poster carrying
          its 1-based rank numeral in the outlined Top-10 style. */}
      {trendingCards.length > 0 ? (
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-14 lg:px-12">
          <TitleRail title={labels.trendingTitle}>
            {trendingCards.map((item, index) => {
              const facet = episodeFacetsByItemId.get(item.id);
              const accessLabel = accessBadgeLabel(facet, labels);

              return (
                <PosterCard
                  key={item.id}
                  href={`/archive/${item.id}`}
                  title={item.title}
                  imageSrc={resolveResearchCover(item)}
                  rank={index + 1}
                  meta={item.authorName}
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
        </div>
      ) : (
        <div className="mx-auto w-full max-w-[1400px] px-6 pt-14 lg:px-12">
          <div className="rounded-2xl border border-white/10 p-10 text-center">
            <span className="material-symbols-outlined text-4xl text-primary">auto_stories</span>
            <h3 className="mt-2 font-headline text-base font-bold text-on-surface">
              {labels.emptyTitle}
            </h3>
            <p className="mt-1 text-xs text-on-surface-variant">{labels.emptyLead}</p>
          </div>
        </div>
      )}

      {/* Second billboard — Netflix's repeated "Get Started", under the ranked shelf so a reader who
          scanned the rail can start their free archive without scrolling back. Cardless, as Netflix
          keeps its repeated call to action a plain centred block on black. The button is the
          solid-white counterpart to the hero's blue primary, so the one-blue-primary contract holds. */}
      <section className="px-6 pt-16">
        <div className="mx-auto flex w-full max-w-[720px] flex-col items-center gap-4 text-center">
          <h2 className="font-headline text-2xl font-extrabold text-on-surface sm:text-3xl">
            {labels.ctaBandTitle}
          </h2>
          <p className="max-w-xl text-sm text-on-surface-variant">{labels.heroPriceAnchor}</p>
          <Link
            href="/auth?mode=signup&next=%2Fhome"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-base font-bold text-neutral-900 transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {labels.heroGetStarted}
            <span className="material-symbols-outlined text-xl">chevron_right</span>
          </Link>
        </div>
      </section>

      {/* Scholarly Ecosystem + Bilingual Preservation — a single editorial column. Netflix never
          prices its plans on the landing page, so the membership tier cards live on
          `/account/plan` and this band keeps only the story + the scholar entry points. */}
      <section className="px-6 py-20">
        <div className="mx-auto w-full max-w-[720px] space-y-6">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
            {labels.ecosystemEyebrow}
          </span>
          <h2 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
            {labels.ecosystemTitle}
          </h2>
          <p className="leading-relaxed text-on-surface-variant">{labels.ecosystemLead}</p>
          <blockquote className="space-y-2 border-l-2 border-primary pl-5">
            <p className="font-bangla text-sm font-medium text-on-surface">
              “জ্ঞান ও গবেষণার চিরন্তন ধারাকে আধুনিক ডিজিটাল আর্কাইভে সংরক্ষণ করাই অক্ষরের মূল
              লক্ষ্য।”
            </p>
            <p className="text-xs text-on-surface-variant">{labels.pullQuoteAttribution}</p>
          </blockquote>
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
      </section>

      {/* More Reasons to Join — Netflix's four-up benefit band, restyled with Okkhor copy. */}
      <section className="px-6 pb-20">
        <div className="mx-auto w-full max-w-[1188px] space-y-8">
          <h2 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
            {labels.reasonsTitle}
          </h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {reasons.map((reason) => (
              <div
                key={reason.title}
                className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/10 to-transparent p-6 pb-16"
              >
                <h3 className="font-headline text-lg font-bold text-on-surface">{reason.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">{reason.body}</p>
                <span className="material-symbols-outlined absolute bottom-4 right-4 text-4xl text-primary/70">
                  {reason.icon}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions — Netflix's accordion, one row open at a time. */}
      <section className="px-6 pb-20">
        <div className="mx-auto w-full max-w-[960px] space-y-6">
          <h2 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
            {labels.faqTitle}
          </h2>
          <div className="divide-y divide-white/10 border-y border-white/10">
            {faqs.map((faq, index) => {
              const isOpen = openFaq === index;

              return (
                <div key={faq.question}>
                  <h3>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : index)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left font-headline text-lg font-bold text-on-surface transition-colors hover:text-primary"
                    >
                      {faq.question}
                      <span
                        className={`material-symbols-outlined shrink-0 text-2xl transition-transform duration-200 ${
                          isOpen ? "rotate-45" : ""
                        }`}
                        aria-hidden
                      >
                        add
                      </span>
                    </button>
                  </h3>
                  {isOpen ? (
                    <p className="pb-6 -mt-1 text-sm leading-relaxed text-on-surface-variant">
                      {faq.answer}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA Banner */}
      <section className="border-t border-white/10 px-6 py-20">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 md:flex-row">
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
