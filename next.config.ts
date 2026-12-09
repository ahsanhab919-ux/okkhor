import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Two root layouts (app/(site)/[locale] and app/(staff)) mean there is no single app/not-found.tsx
  // above every route; the unmatched-path case is app/global-not-found.tsx (cacheable-public-surface
  // §7.1). Without this flag the build has no root layout for /_not-found and fails in next-app-loader.
  experimental: { globalNotFound: true },
  images: {
    // Negotiate AVIF then WebP, and derive the `srcset` widths from the slots the covers render
    // into (the catalog cover is 245×153 CSS px, so 490 is its 2×-DPR need). See
    // docs/archive/plans/2026-12-02-video-experience-improvements.md (§S5).
    formats: ["image/avif", "image/webp"],
    deviceSizes: [384, 490, 640, 828, 1080, 1376],
    // Covers are served from the Cloudflare-fronted R2 custom domain in production
    // (`R2_PUBLIC_BASE_URL`). next/image refuses external hosts unless they are allow-listed here,
    // so the media host must be present or production cover rendering throws. See
    // docs/archive/plans/2026-12-02-selfhost-production-go-live.md (Task 10).
    remotePatterns: [
      { protocol: "https", hostname: "media.okkhor.io", pathname: "/**" },
      { protocol: "https", hostname: "media-qa.okkhor.io", pathname: "/**" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      { source: "/settings/security", destination: "/account/security", permanent: true },
      { source: "/settings/billing", destination: "/account/plan", permanent: true },
      { source: "/settings", destination: "/account/preferences", permanent: true },
      { source: "/profile", destination: "/account/profile", permanent: true },
      { source: "/notifications", destination: "/account/notifications", permanent: true },
    ];
  },
};

export default nextConfig;
