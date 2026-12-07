import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { resolveCdnAssetUrl } from "@/src/modules/experience/ui/consumer/cover-art";

import { getLocale } from "./i18n";

import "./globals.css";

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

const siteDescription =
  "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.";

// Icons, favicon, and the manifest are wired by the Next.js file conventions (app/icon.svg,
// app/icon.png, app/apple-icon.png, app/favicon.ico, app/manifest.ts), so only the Open Graph /
// Twitter card needs an explicit declaration; `metadataBase` resolves its relative image URL.
const ogImageUrl = resolveCdnAssetUrl("/brand/og-default.png");

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "Okkhor | Learn Create Impact",
  description: siteDescription,
  applicationName: "Okkhor",
  openGraph: {
    type: "website",
    siteName: "Okkhor",
    title: "Okkhor | Learn Create Impact",
    description: siteDescription,
    images: [
      {
        url: ogImageUrl,
        width: 1200,
        height: 630,
        alt: "Okkhor — Learn Create Impact",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Okkhor | Learn Create Impact",
    description: siteDescription,
    images: [ogImageUrl],
  },
};

type RootLayoutProps = {
  children: ReactNode;
};

export default async function RootLayout({ children }: RootLayoutProps) {
  const locale = await getLocale();

  return (
    <html
      className={`${manrope.variable} ${inter.variable} ${hindSiliguri.variable}`}
      data-scroll-behavior="smooth"
      lang={locale}
    >
      <body>{children}</body>
    </html>
  );
}
