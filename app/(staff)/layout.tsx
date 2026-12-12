import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { localeDirection } from "@/src/modules/platform/domain/locale";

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
};

/**
 * The staff root layout (`cacheable-public-surface.md` §7.1). Staff surfaces are Lane D and carry no
 * locale in their path, so they keep the request cookie as their locale source — the composition
 * root (`app/**`) is the only place that reads it (`ADR-001`).
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  return (
    <html
      className={`${manrope.variable} ${inter.variable} ${hindSiliguri.variable}`}
      data-scroll-behavior="smooth"
      lang={locale}
      dir={localeDirection(locale)}
    >
      <body>{children}</body>
    </html>
  );
}
