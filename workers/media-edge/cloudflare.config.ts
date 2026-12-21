import { bindings, defineConfig, defineWorker, exports, triggers } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * One codebase, two deployments. `cf deploy` (production mode) publishes the paid-video edge for
 * okkhor.io against the `okkhor-media` bucket; `cf deploy --mode qa` publishes a separate Worker for
 * qa.okkhor.io against `okkhor-media-qa`. The token secret is a per-deployment secret and is never
 * read from this file.
 *
 * Placement (ROADMAP §6): a dedicated `video*.okkhor.io` host plus a path-scoped route on the shared
 * `media*.okkhor.io` host. The route matches only the `media/*` object prefix, so the public brand
 * and image assets continue to be served by the R2 custom domain, untouched.
 */
export default defineConfig(({ mode }) => {
  const isQa = mode === "qa";

  return {
    worker: defineWorker({
      name: isQa ? "okkhor-media-edge-qa" : "okkhor-media-edge",
      compatibilityDate: "2026-12-08",
      entrypoint,
      exports: {
        ViewerSessionDO: exports.durableObject({ storage: "sqlite" }),
      },
      domains: [isQa ? "video-qa.okkhor.io" : "video.okkhor.io"],
      triggers: [
        triggers.fetch({
          pattern: isQa ? "media-qa.okkhor.io/media/*" : "media.okkhor.io/media/*",
          zone: "okkhor.io",
        }),
        triggers.fetch({
          pattern: isQa ? "media-qa.okkhor.io/assets/*" : "media.okkhor.io/assets/*",
          zone: "okkhor.io",
        }),
      ],
      observability: {
        enabled: true,
        headSamplingRate: isQa ? 1 : 0.1,
        logs: {
          enabled: true,
          headSamplingRate: isQa ? 1 : 0.1,
          invocationLogs: true,
          persist: true,
        },
      },
      env: {
        MEDIA_BUCKET: bindings.r2({ name: isQa ? "okkhor-media-qa" : "okkhor-media" }),
        MEDIA_CDN_TOKEN_SECRET: bindings.secret(),
        MEDIA_METRICS: bindings.analyticsEngineDataset({
          name: isQa ? "okkhor_media_metrics_qa" : "okkhor_media_metrics",
        }),
        VIEWER_SESSIONS: bindings.durableObject({
          worker: isQa ? "okkhor-media-edge-qa" : "okkhor-media-edge",
          exportName: "ViewerSessionDO",
        }),
      },
    }),
  };
});
