import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { t } from "@/src/modules/experience/i18n";
import { BrandSignInSting } from "@/src/modules/experience/ui/consumer/brand-sign-in-sting";
import { FailureCopyProvider } from "@/src/modules/experience/ui/consumer/failure-copy";
import { ServiceWorkerRegistrar } from "@/src/modules/experience/ui/consumer/service-worker-registrar";
import { ThemeScript } from "@/src/modules/experience/ui/consumer/theme-script";
import {
  CONTEXT7_ASK_META_NAME,
  CONTEXT7_ASK_SITE_KEY,
} from "@/src/modules/platform/domain/context7-ask";
import { LOCALES, localeDirection } from "@/src/modules/platform/domain/locale";
import { Context7AskNote } from "@/src/shared/context7-ask-note";
import {
  DEFAULT_OG_IMAGE,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
} from "@/src/shared/site-metadata";

import { getSiteOrigin } from "@/src/shared/site-url";
import { getLocaleFromParams } from "../../i18n";

import "../../theme.css";

// Stitch design system typography: Manrope for headlines, Inter for body/label, Hind Siliguri for Bangla.
const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali"],
  weight: ["300", "400", "600"],
  variable: "--font-bangla-family",
  display: "swap",
});

// Icons, favicon, and the manifest are wired by the Next.js file conventions (app/icon.svg,
// app/icon.png, app/apple-icon.png, app/favicon.ico, app/manifest.ts), so only the Open Graph /
// Twitter card needs an explicit declaration; `metadataBase` resolves its relative image URL.
export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // Context7 Ask verification (`context7-ask.ts`). Next deep-merges `other` from this layout into
  // every descendant route's metadata, so the tag reaches the shared <head> of every page.
  other: { [CONTEXT7_ASK_META_NAME]: CONTEXT7_ASK_SITE_KEY },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: DEFAULT_OG_IMAGE.url,
        width: DEFAULT_OG_IMAGE.width,
        height: DEFAULT_OG_IMAGE.height,
        alt: DEFAULT_OG_IMAGE.alt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE.url],
  },
};

/**
 * Prerenders one site shell per supported locale (`cacheable-public-surface.md` §7.1). The locale set
 * is closed and build-known, so every public route under `[locale]` can be statically generated — and
 * then ISR-revalidated by the route's own `revalidate` — instead of rendered per request. Without this
 * the whole `(site)` subtree stays dynamic and no Lane A/B route can be served from the edge.
 */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

/**
 * The public root layout (`cacheable-public-surface.md` §7.1). `<html>` is only valid in a root
 * layout and the root must know the locale, so the locale comes from the path parameter — never a
 * cookie — which is what makes every public response byte-identical per (path, locale) pair.
 *
 * This route group is also the only place Tailwind 4 is loaded: `theme.css` imports `tailwindcss`
 * (theme + preflight + utilities), so the reset is scoped to the shell subtree.
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await getLocaleFromParams(params);

  const failureCopy = {
    notFoundEyebrow: t(locale, "failure.notFound.eyebrow"),
    notFoundTitle: t(locale, "failure.notFound.title"),
    notFoundLead: t(locale, "failure.notFound.lead"),
    notFoundWatch: t(locale, "failure.notFound.watch"),
    notFoundHome: t(locale, "failure.notFound.home"),
    errorEyebrow: t(locale, "failure.error.eyebrow"),
    errorTitle: t(locale, "failure.error.title"),
    errorLead: t(locale, "failure.error.lead"),
    errorRetry: t(locale, "failure.error.retry"),
    errorWatch: t(locale, "failure.error.watch"),
  };

  // The pre-paint theme script adds `dark` to <html> before React hydrates, so the server and client
  // class lists legitimately differ there (`frontend-audit` F1); `suppressHydrationWarning` is the
  // documented escape hatch for exactly that pattern. `dir` is declared from the locale (`F11`).
  return (
    <html
      className={`${manrope.variable} ${inter.variable} ${hindSiliguri.variable}`}
      data-scroll-behavior="smooth"
      lang={locale}
      dir={localeDirection(locale)}
      suppressHydrationWarning
    >
      <body>
        {/* Context7 Ask: the hidden, server-rendered note at the top of <body> (`context7-ask.ts`). */}
        <Context7AskNote className="sr-only" />
        <ThemeScript />
        {/* Material Symbols Outlined — the icon font every okhor-new screen relies on. `display=block` prevents raw ligature text (e.g. "se", "loc") from flashing over badges before the icon font loads. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font, @next/next/google-font-display -- next/font has no Material Symbols entry, and icon ligatures must block rather than swap to serif text. */}
        <link
          rel="stylesheet"
          precedence="default"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
        />
        <FailureCopyProvider copy={failureCopy}>
          <div className="okhor-shell-root min-h-screen font-body antialiased">
            <ServiceWorkerRegistrar />
            {children}
            <BrandSignInSting
              skipLabel={t(locale, "brand.stingSkip")}
              tagline={t(locale, "brand.tagline")}
            />
          </div>
        </FailureCopyProvider>
      </body>
    </html>
  );
}
