import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import {
  CONTEXT7_ASK_META_NAME,
  CONTEXT7_ASK_SITE_KEY,
} from "@/src/modules/platform/domain/context7-ask";
import { localeDirection } from "@/src/modules/platform/domain/locale";
import { Context7AskNote } from "@/src/shared/context7-ask-note";

import { getLocale } from "../i18n-cookie";

import "../theme.css";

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

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Okkhor Staff",
  robots: { index: false, follow: false },
  // Context7 Ask verification (`context7-ask.ts`): the tag in the shared <head> of every staff page.
  other: { [CONTEXT7_ASK_META_NAME]: CONTEXT7_ASK_SITE_KEY },
};

/**
 * The staff root layout (`cacheable-public-surface.md` §7.1). Staff surfaces are Lane D and carry no
 * locale in their path, so they keep the request cookie as their locale source — the composition
 * root (`app/**`) is the only place that reads it (`ADR-001`).
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  // `<html>` is outside the app's control: a browser extension (the IDE webview adds
  // `data-trae-theme`) can mutate its attributes before React hydrates, and React never patches an
  // attribute mismatch on `<html>`. `suppressHydrationWarning` is the documented escape hatch for
  // exactly that pattern — the same reason the public root layout suppresses it (`frontend-audit`
  // F1). Only this element's own attributes are affected; descendants still report mismatches.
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
        {/* Material Symbols Outlined — the icon font every okhor-new screen relies on. The staff
            shell renders the auth funnel, which is built from those screens, so it needs the same
            stylesheet the site layout links. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- next/font has no Material Symbols entry, so the stylesheet is linked directly; that rule only targets a Pages Router _document.js. */}
        <link
          rel="stylesheet"
          precedence="default"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0..1,0&display=swap"
        />
        {children}
      </body>
    </html>
  );
}
