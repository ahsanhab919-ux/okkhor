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
  images: {
    // Negotiate AVIF then WebP, and derive the `srcset` widths from the slots the covers render
    // into (the catalog cover is 245×153 CSS px, so 490 is its 2×-DPR need). See
    // docs/plans/2026-12-02-video-experience-improvements.md (§S5).
    formats: ["image/avif", "image/webp"],
    deviceSizes: [384, 490, 640, 828, 1080, 1376],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
