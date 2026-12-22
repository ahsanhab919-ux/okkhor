import Link from "next/link";

import type { Locale } from "@/src/modules/platform/domain/locale";
import { localizePath } from "@/src/modules/platform/domain/locale-path";

export type LegalSection = {
  heading: string;
  body: string[];
};

export type LegalDocumentProps = {
  locale: Locale;
  active: "privacy" | "terms" | "refund";
  title: string;
  updatedLabel: string;
  intro: string;
  sections: LegalSection[];
};

const NAV_ITEMS: Array<{ key: "privacy" | "terms" | "refund"; en: string; bn: string; path: string }> = [
  { key: "privacy", en: "Privacy Policy", bn: "গোপনীয়তা নীতি", path: "/privacy" },
  { key: "terms", en: "Terms of Service", bn: "ব্যবহারের শর্তাবলি", path: "/terms" },
  { key: "refund", en: "Refund & Cancellation", bn: "রিফান্ড ও বাতিল নীতি", path: "/refund" },
];

export function LegalDocumentPage({
  locale,
  active,
  title,
  updatedLabel,
  intro,
  sections,
}: LegalDocumentProps) {
  const isBn = locale === "bn";

  return (
    <main className="min-h-screen bg-surface text-on-surface">
      <header className="border-b border-white/10 px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <Link
            href={localizePath(locale, "/archive")}
            className="font-headline text-base font-bold tracking-tight text-on-surface hover:text-primary"
          >
            {isBn ? "অক্ষর · Okkhor" : "Okkhor"}
          </Link>
          <div className="flex items-center gap-4 text-xs text-on-surface-variant">
            <Link href={localizePath(locale, "/archive")} className="hover:text-on-surface">
              {isBn ? "আর্কাইভে ফিরুন" : "Back to Watch"}
            </Link>
            <Link
              href={localizePath(isBn ? "en" : "bn", `/${active}`)}
              className="rounded-full border border-white/15 px-3 py-1 font-medium text-on-surface hover:border-white/35"
            >
              {isBn ? "English" : "বাংলা"}
            </Link>
          </div>
        </div>
      </header>

      <article className="mx-auto max-w-4xl px-6 py-12">
        <nav aria-label="Legal navigation" className="mb-8 flex flex-wrap gap-2">
          {NAV_ITEMS.map((item) => {
            const isCurrent = item.key === active;
            return (
              <Link
                key={item.key}
                href={localizePath(locale, item.path)}
                aria-current={isCurrent ? "page" : undefined}
                className={
                  isCurrent
                    ? "rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary"
                    : "rounded-full border border-white/15 px-4 py-1.5 text-xs font-medium text-on-surface-variant hover:border-white/30 hover:text-on-surface"
                }
              >
                {isBn ? item.bn : item.en}
              </Link>
            );
          })}
        </nav>

        <header className="mb-10 space-y-3 border-b border-white/10 pb-8">
          <p className="text-xs font-medium uppercase tracking-widest text-on-surface-variant">
            {updatedLabel}
          </p>
          <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface sm:text-4xl">
            {title}
          </h1>
          <p className="max-w-2xl text-sm leading-7 text-on-surface-variant sm:text-base">{intro}</p>
        </header>

        <div className="space-y-8">
          {sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="font-headline text-lg font-semibold text-on-surface sm:text-xl">
                {section.heading}
              </h2>
              <div className="space-y-3 text-sm leading-7 text-on-surface-variant sm:text-[15px]">
                {section.body.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-14 border-t border-white/10 pt-6 text-xs text-on-surface-variant">
          <p>
            {isBn
              ? "যোগাযোগ ও সহায়তার জন্য ইমেইল করুন: "
              : "Questions or requests? Contact us at: "}
            <a href="mailto:support@okkhor.io" className="text-on-surface underline hover:text-primary">
              support@okkhor.io
            </a>
          </p>
        </footer>
      </article>
    </main>
  );
}
