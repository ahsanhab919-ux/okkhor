import Image from "next/image";
import Link from "next/link";

import type { GuestHeroLabels } from "@/app/(okhor)/okhor-copy";

const DEFAULT_HERO_LABELS: GuestHeroLabels = {
  eyebrow: "The Illuminated Research Archive",
  headingStart: "Where Scholarly Depth Meets",
  headingAccent: "Living Inquiry",
  description:
    "Explore peer-curated research monographs, Bangla comprehension guides, and verified scholar fellowships crafted for researchers, educators, and lifelong learners.",
  getStarted: "Get Started",
  exploreArchive: "Explore Archive",
  meetScholars: "Meet Verified Scholars",
  statBilingualLabel: "Bilingual Preservation",
  statCuratedTitle: "Peer-Curated",
  statCuratedLabel: "Verified Scholar Review",
  statOpenAccess: "Open Access",
  statPublishedSuffix: "Published",
  statArchiveLabel: "Living Research Archive",
  cardBadge: "Illuminated Edition",
  cardTitle: "From Frontier Science to Bengali Vellum",
  cardSubtitle: "Synchronized English abstracts, Bangla comprehension guides & BibTeX citations",
};

/**
 * Server-rendered guest hero for `/` (`ADR-002` — ships zero client JavaScript).
 * Introduces Okkhor's scholarly mission, bilingual (`EN • বাংলা`) preservation framing,
 * single canonical `<h1>`, and primary entry points before the interactive archive catalog.
 */
export function GuestLandingHero({
  publishedCount = 0,
  labels = DEFAULT_HERO_LABELS,
}: {
  publishedCount?: number;
  labels?: GuestHeroLabels;
}) {
  return (
    <section
      aria-label="Okkhor platform overview"
      className="relative rounded-3xl overflow-hidden border border-outline-variant/20 bg-surface-container editorial-grid p-5 sm:p-8 lg:p-10 mb-8"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        <div className="lg:col-span-7 min-w-0 space-y-6 font-body">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-high border border-outline-variant/30 text-[11px] font-bold tracking-[0.18em] uppercase text-primary">
            <span className="w-2 h-2 rounded-full bg-tertiary shrink-0" aria-hidden="true" />
            <span>{labels.eyebrow}</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold font-headline tracking-tight leading-[1.08] text-on-surface">
            {labels.headingStart}{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-tertiary">
              {labels.headingAccent}
            </span>
          </h1>

          <p className="text-sm sm:text-base lg:text-lg text-on-surface-variant max-w-2xl leading-relaxed">
            {labels.description}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/auth?next=%2Fhome"
              className="px-6 py-3 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container font-bold text-xs sm:text-sm shadow-lg shadow-primary/20 hover:opacity-95 transition-all inline-flex items-center gap-2"
            >
              <span>{labels.getStarted}</span>
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                arrow_forward
              </span>
            </Link>

            <a
              href="#archive-catalog"
              className="px-5 py-3 rounded-xl bg-surface-container-high border border-outline-variant/30 text-on-surface font-semibold text-xs sm:text-sm hover:border-primary hover:text-primary transition-colors inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-base text-primary" aria-hidden="true">
                auto_stories
              </span>
              <span>{labels.exploreArchive}</span>
            </a>

            <Link
              href="/scholars"
              className="px-5 py-3 rounded-xl bg-primary/10 border border-primary/25 text-primary font-bold text-xs sm:text-sm hover:bg-primary/20 transition-colors inline-flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">
                school
              </span>
              <span>{labels.meetScholars}</span>
            </Link>
          </div>

          <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-outline-variant/20">
            <div>
              <p className="text-lg sm:text-xl font-extrabold font-headline text-on-surface">
                EN • বাংলা
              </p>
              <p className="text-xs text-on-surface-variant">{labels.statBilingualLabel}</p>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-extrabold font-headline text-on-surface">
                {labels.statCuratedTitle}
              </p>
              <p className="text-xs text-on-surface-variant">{labels.statCuratedLabel}</p>
            </div>
            <div>
              <p className="text-lg sm:text-xl font-extrabold font-headline text-on-surface">
                {publishedCount > 0 ? `${publishedCount} ${labels.statPublishedSuffix}` : labels.statOpenAccess}
              </p>
              <p className="text-xs text-on-surface-variant">{labels.statArchiveLabel}</p>
            </div>
          </div>

          <blockquote className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-1.5">
            <p className="text-sm font-bangla text-on-surface font-medium leading-relaxed">
              “জ্ঞান ও গবেষণার চিরন্তন ধারাকে আধুনিক ডিজিটাল আর্কাইভে সংরক্ষণ করাই অক্ষরের মূল লক্ষ্য।”
            </p>
            <footer className="text-[11px] text-on-surface-variant">
              — Okkhor Editorial Collective · Bilingual Knowledge Stewardship
            </footer>
          </blockquote>
        </div>

        <div className="lg:col-span-5 min-w-0">
          <div className="relative rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant/30 shadow-2xl">
            <div className="aspect-[16/11] relative">
              <Image
                src="/images/archive-hero.webp"
                alt="Okkhor Illuminated Research Archive Studio"
                width={1376}
                height={768}
                priority
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#10141a] via-[#10141a]/45 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 sm:bottom-5 sm:left-5 sm:right-5 text-white">
                <span className="inline-block px-2.5 py-0.5 rounded bg-tertiary text-[#391800] text-[10px] font-bold uppercase tracking-widest mb-2">
                  {labels.cardBadge}
                </span>
                <p className="font-headline font-bold text-base sm:text-xl leading-snug">
                  {labels.cardTitle}
                </p>
                <p className="text-xs text-slate-300 mt-1">{labels.cardSubtitle}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
