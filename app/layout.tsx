import type { Metadata } from "next";
import { Hind_Siliguri, Inter, Manrope } from "next/font/google";
import type { ReactNode } from "react";

import { getSiteUrl } from "@/src/shared/site-url";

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

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  title: "Okkhor | The Illuminated Archive",
  description:
    "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    title: "Okkhor | The Illuminated Archive",
    description:
      "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.",
    type: "website",
    siteName: "Okkhor",
  },
  twitter: {
    card: "summary_large_image",
    title: "Okkhor | The Illuminated Archive",
    description:
      "Bangla-first research learning platform with scholar onboarding, community discussion, and premium archive discovery.",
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
      lang={locale}
    >
      <body>{children}</body>
    </html>
  );
}
