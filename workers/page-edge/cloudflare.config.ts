import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

import { SESSION_COOKIE_NAME } from "../../src/modules/platform/domain/session-cookie.ts";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * One codebase, two deployments (the `media-edge` pattern). The Worker rides the **same zone routes
 * as the site** — it is a route on `okkhor.io/*` in production and `qa.okkhor.io/*` in QA, not a
 * separate host — and answers every path it does not cache with a plain `fetch(request)` to origin,
 * so the route can be removed without taking the site down (§6.2, the row's graduation criterion).
 *
 * The QA route is `qa.okkhor.io/*`, the site's own QA host (release-process.md), so a `--mode qa`
 * deploy can never bind the production `okkhor.io` routes.
 */
export default defineConfig(({ mode }) => {
  // `qa` is the normal QA deployment; `qa-fault` is the same QA Worker with the §9b drill flag set so
  // the fail-open path can be exercised on demand. It is still QA-only — the fault flag is never "1"
  // for the production deployment, whatever the mode.
  const isFault = mode === "qa-fault";
  const isQa = mode === "qa" || isFault;

  return {
    worker: defineWorker({
      name: isQa ? "okkhor-page-edge-qa" : "okkhor-page-edge",
      compatibilityDate: "2026-12-08",
      entrypoint,
      triggers: isQa
        ? [triggers.fetch({ pattern: "qa.okkhor.io/*", zone: "okkhor.io" })]
        : [
            triggers.fetch({ pattern: "okkhor.io/*", zone: "okkhor.io" }),
            triggers.fetch({ pattern: "www.okkhor.io/*", zone: "okkhor.io" }),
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
        PAGE_BUCKET: bindings.r2({ name: isQa ? "okkhor-media-qa" : "okkhor-media" }),
        EDGE_CONFIG: bindings.kv({
          id: isQa ? "350daed77e7940dbb9fb80b9c687d121" : "799643be6bfc453eb88bb76c8fc7d31b",
        }),
        CSP_MODE: bindings.text(isQa ? "report-only" : "report-only"),
        CSP_ORIGINS: bindings.text(isQa ? "https://media-qa.okkhor.io" : "https://media.okkhor.io"),
        SESSION_COOKIE_NAME: bindings.text(SESSION_COOKIE_NAME),
        HOME_PATH: bindings.text("/home"),
        MEMBER_TOPICS_PATH: bindings.text("/topics/community"),
        OK_EDGE_FAULT_ARTIFACT: bindings.text(isFault ? "1" : "0"),
      },
    }),
  };
});
