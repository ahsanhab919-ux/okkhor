import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { buildSync } from "esbuild";
import type { NextConfig } from "next";

import { CONTEXT7_ASK_LINK_HEADER } from "@/src/modules/platform/domain/context7-ask";

/**
 * Next imports a custom incremental cache handler with a native `import()`
 * (`next/dist/server/next-server.js`), which resolves neither this project's `@/*` path aliases nor
 * extensionless TypeScript imports. The handler's graph reaches the media module's R2 object store
 * through both, so the raw `.ts` entry point cannot be imported the way Next imports it. Bundling it
 * to one CommonJS file while Next is loading this config gives Next a module its own loader can
 * import; `collect-build-traces` then copies the bundle into the standalone output like any other
 * server file.
 */
function buildCacheHandler(): string {
  const handlerDir = path.join("src", "modules", "platform", "infrastructure", "cache-handler");
  const outfile = path.join(process.cwd(), "build", "cache-handler", "incremental-cache-handler.cjs");
  const result = buildSync({
    entryPoints: [path.join(process.cwd(), handlerDir, "incremental-cache-handler.ts")],
    outfile,
    bundle: true,
    platform: "node",
    target: "node22",
    format: "cjs",
    // `redis` is a real dependency of the app and is traced into the standalone output; keeping it
    // external avoids inlining the client into the bundle.
    external: ["redis"],
    write: false,
    logLevel: "warning",
  });

  mkdirSync(path.dirname(outfile), { recursive: true });
  // Written to a process-unique temp path and renamed, so concurrent config loads (Next evaluates
  // the config in more than one process during a build) never observe a half-written file.
  const staging = `${outfile}.${process.pid}.tmp`;
  writeFileSync(staging, result.outputFiles[0].contents);
  renameSync(staging, outfile);

  return outfile;
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

/**
 * Context7 Ask (`context7-ask.ts`): the `Link: rel="search"` relation every page response carries, so
 * an agent can discover the site's search endpoint from the headers alone. The edge Worker sets the
 * same value on its artifact replies, which are rebuilt with fresh headers.
 */
const context7AskHeaders = [{ key: "Link", value: CONTEXT7_ASK_LINK_HEADER }];

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Two root layouts (app/(site)/[locale] and app/(staff)) mean there is no single app/not-found.tsx
  // above every route; the unmatched-path case is app/global-not-found.tsx (cacheable-public-surface
  // §7.1). Without this flag the build has no root layout for /_not-found and fails in next-app-loader.
  experimental: { globalNotFound: true },
  // The custom incremental cache handler (`cacheable-public-surface.md` §6.1), backed by R2 for
  // artifact bytes and Redis for tags/metadata — the shared cache the §9 Lane A/B hit-ratio SLOs
  // assume. It is a **top-level** option (Next reads `nextConfig.cacheHandler`, not
  // `experimental.cacheHandler`); `experimental.cacheHandlers` is the newer plural per-kind shape.
  // The value the bundler returns is an absolute path, so both `formatDynamicImportPath` (server)
  // and `require.resolve` (build trace) consume it directly.
  cacheHandler: buildCacheHandler(),
  images: {
    // When NEXT_PUBLIC_CF_IMAGE_TRANSFORMATIONS=1 is enabled in production/QA builds, offload
    // image resizing & AVIF/WebP negotiation to Cloudflare's edge (`/cdn-cgi/image`) so viral
    // traffic spikes never starve the origin VPS CPU.
    ...(process.env.NEXT_PUBLIC_CF_IMAGE_TRANSFORMATIONS === "1"
      ? {
          loader: "custom" as const,
          loaderFile: "./src/modules/platform/infrastructure/cloudflare-image-loader.ts",
        }
      : {}),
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
      // Stream thumbnails (a paid title's poster frame) optimize through next/image (hybrid spec §7).
      { protocol: "https", hostname: "*.cloudflarestream.com", pathname: "/**" },
      { protocol: "https", hostname: "*.videodelivery.net", pathname: "/**" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [...securityHeaders, ...context7AskHeaders],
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
  // The JWKS route lives at `/well-known/jwks.json` because Next does not route dot-prefixed
  // folders (`app/well-known/jwks.json/route.ts`). The canonical RFC 8615 path is
  // `/.well-known/jwks.json`, so expose the route there with a rewrite. Both prefixes are marked
  // non-localized in the lane manifest, so the edge's locale filter leaves the request path alone and
  // this rewrite is what the origin sees.
  async rewrites() {
    return [{ source: "/.well-known/jwks.json", destination: "/well-known/jwks.json" }];
  },
};

export default nextConfig;
