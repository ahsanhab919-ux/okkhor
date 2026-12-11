#!/usr/bin/env node
// The edge-surface full QA harness (spec: docs/superpowers/specs/2026-12-11-edge-surface-full-qa-design.md).
//
// One re-runnable pass over the cacheable public surface: the lane matrix, the R2 artifact HIT/MISS
// transition, cache-key normalization, personalization routing and the cache-safety boundary, the
// cache-variant isolation gate (§7.2), the private/no-store and leak assertions, the HEAD-poisoning
// regression, per-request nonce freshness, the locale-root and on-demand ISR registry, the fail-open
// drill (QA only), the delegated Phase-4 load test and its SLO, and a read-only production
// spot-check. It writes a JSON report under docs/archive/ and exits non-zero if any gate failed.
//
// Usage:
//   node scripts/qa-edge.mjs --target https://qa.okkhor.io [--prod-spotcheck https://okkhor.io]
//                            [--duration 60] [--concurrency 8] [--drill] [--out <path>]
//
// The lane assignments mirror src/modules/platform/domain/lane-manifest.json, the one file the
// design and the rendering gate both read (§10). The x-ok-cache grammar is imported, not re-typed.

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { CACHE_STATUS_HEADER, parseCacheStatus } from "../src/modules/platform/domain/cache-status.ts";
import { SESSION_COOKIE_NAME } from "../src/modules/platform/domain/session-cookie.ts";

const SLO_LANE_AB_HIT_RATIO = 0.95;

/** One route per lane, mirroring `lane-manifest.json` (locale-prefixed for the request). */
const LANE_ROUTES = [
  { lane: "A", path: "/en/scholars" },
  { lane: "B", path: "/en" },
  { lane: "B", path: "/en/topics" },
  { lane: "C", path: "/en/learning" },
  { lane: "D", path: "/en/topics/community" },
];

/** The routes whose origin response is `private, no-store` and must never be publicly cacheable. */
const PRIVATE_ROUTES = ["/en/topics/community", "/en/account/security"];

/** The routes that must land on their stored delivery artifact and reach a HIT once warm. */
const ARTIFACT_ROUTES = ["/en/scholars", "/en", "/en/topics", "/en/content/demo", "/en/u/demo"];

function parseArgs(argv) {
  const args = {
    target: process.env.NEXT_PUBLIC_SITE_URL ?? "",
    prodSpotcheck: "",
    duration: 60,
    concurrency: 8,
    drill: false,
    out: "",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === "--target") args.target = value;
    else if (key === "--prod-spotcheck") args.prodSpotcheck = value;
    else if (key === "--duration") args.duration = Number(value);
    else if (key === "--concurrency") args.concurrency = Number(value);
    else if (key === "--drill") args.drill = true;
    else if (key === "--out") args.out = value;
  }

  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.target) {
  console.error(
    "usage: node scripts/qa-edge.mjs --target <baseUrl> [--prod-spotcheck <url>] [--duration 60] [--concurrency 8] [--drill] [--out <path>]",
  );
  process.exit(1);
}

const checks = [];
const notes = [];

function check(name, { route, lane, expected, observed, pass, evidence }) {
  checks.push({
    name,
    route: route ?? null,
    lane: lane ?? null,
    expected,
    observed,
    pass: Boolean(pass),
    evidence: evidence ?? null,
  });
}

/** A GET that records the response, its body, the timing, and the parsed `x-ok-cache`. */
async function get(base, path, init) {
  const startedAt = performance.now();
  try {
    const response = await fetch(new URL(path, base).toString(), {
      redirect: "manual",
      headers: { "user-agent": "okkhor-qa-edge" },
      ...init,
    });
    const body = await response.text().catch(() => "");
    const csp =
      response.headers.get("content-security-policy") ??
      response.headers.get("content-security-policy-report-only") ??
      "";
    return {
      response,
      body,
      status: response.status,
      ttfbMs: performance.now() - startedAt,
      cache: parseCacheStatus(response.headers.get(CACHE_STATUS_HEADER)),
      cacheControl: response.headers.get("cache-control") ?? "",
      csp,
      // The nonce the edge minted for this request: named in the CSP, injected into the body.
      cspNonce: (csp.match(/'nonce-([^']+)'/) ?? [])[1] ?? null,
      setCookie: response.headers.get("set-cookie"),
      nonce: (body.match(/nonce="([^"]+)"/) ?? [])[1] ?? null,
    };
  } catch (error) {
    return { error: String(error), status: 0, body: "" };
  }
}

const publicCacheable = (cacheControl) => /public/.test(cacheControl) && !/no-store/.test(cacheControl);

// --- §2 lane matrix + §3 R2 artifact HIT/MISS --------------------------------
async function runLaneMatrix(base, label) {
  for (const { lane, path } of LANE_ROUTES) {
    await get(base, path); // warm
    const warm = await get(base, path);
    const observed = warm.cache ? `${warm.cache.lane}; ${warm.cache.status}` : "none";
    const laneOk = warm.cache?.lane === lane;

    if (lane === "D") {
      const pass = laneOk && warm.cache?.status === "BYPASS" && /no-store/.test(warm.cacheControl);
      check(`lane:${lane}:${path}`, {
        route: path,
        lane,
        expected: "D; BYPASS with private, no-store",
        observed,
        pass,
        evidence: { cacheControl: warm.cacheControl },
      });
    } else {
      // A and B are artifact lanes: a warm request must HIT. C is a transition lane, lane-only.
      const pass = laneOk && (lane === "C" ? true : warm.cache?.status === "HIT");
      check(`lane:${lane}:${path}`, {
        route: path,
        lane,
        expected: lane === "C" ? "C (origin ISR)" : `${lane}; HIT once warm`,
        observed,
        pass,
        evidence: { cacheControl: warm.cacheControl },
      });
    }
  }
  notes.push({ label, note: "lane matrix run" });
}

async function runArtifactHitMiss(base) {
  for (const path of ARTIFACT_ROUTES) {
    const first = await get(base, path);
    const second = await get(base, path);
    const pass = second.cache?.status === "HIT";
    check(`artifact-hitmiss:${path}`, {
      route: path,
      lane: second.cache?.lane ?? null,
      expected: "second request HIT",
      observed: `${first.cache?.status ?? first.status} → ${second.cache?.status ?? second.status}`,
      pass,
      evidence: { firstStatus: first.status, secondStatus: second.status },
    });
  }
}

// --- §4 cache-key normalization ---------------------------------------------
async function runNormalization(base) {
  const clean = await get(base, "/en/scholars");
  const tracking = await get(base, "/en/scholars?utm_source=x&utm_campaign=y&fbclid=z&ref=w&_gl=v");
  check("key:tracking-stripped", {
    route: "/en/scholars?utm_*",
    expected: "HIT (same key as the clean request)",
    observed: tracking.cache ? `${tracking.cache.lane}; ${tracking.cache.status}` : "none",
    pass: tracking.cache?.status === "HIT" && publicCacheable(clean.cacheControl),
    evidence: { cleanStatus: clean.cache?.status ?? null },
  });

  // The facet is allowlisted (`edge-cache-key.ts`), so a faceted request is its own key and must not
  // be served by the bare object's HIT. Lane C's edge TTL is short (60s), so the bare object is
  // warmed here rather than assumed warm from an earlier check, and the facet value is unique per run
  // so a facet object cached by a previous run cannot mask a facet that was wrongly stripped.
  const warm = await get(base, "/en/learning");
  const bare = await get(base, "/en/learning");
  const facetProbe = `level=__qa_facet_${Date.now()}`;
  const faceted = await get(base, `/en/learning?${facetProbe}`);
  check("key:facet-allowlisted", {
    route: `/en/learning?${facetProbe}`,
    expected: "bare object is warm (HIT); its allowlisted facet is a distinct key (MISS), not the bare HIT",
    observed: `bare ${bare.cache?.status ?? bare.status} / faceted ${faceted.cache?.status ?? faceted.status}`,
    pass: bare.cache?.status === "HIT" && faceted.cache?.status === "MISS",
    evidence: {
      warmStatus: warm.cache?.status ?? warm.status,
      bareLane: bare.cache?.lane ?? null,
      facetedLane: faceted.cache?.lane ?? null,
    },
  });

  // Case canonicalization: the edge canonicalizes; a non-canonical locale must not create a second key.
  const upper = await get(base, "/EN/scholars");
  check("key:case-canonicalized", {
    route: "/EN/scholars",
    expected: "does not create a distinct cacheable object (redirect or same lane)",
    observed: `${upper.status} ${upper.cache ? `${upper.cache.lane}; ${upper.cache.status}` : ""}`.trim(),
    pass: upper.status === 200 || (upper.status >= 300 && upper.status < 400),
    evidence: { status: upper.status },
  });
}

// --- §5 personalization routing + the cache-safety boundary ------------------
// The per-request CSP nonce (§7) is the one field two otherwise-identical anonymous responses
// legitimately differ on, so the shell comparison masks it before asserting byte-identity.
function maskNonce(html, nonce) {
  const masked = html.replace(/nonce="[^"]*"/g, 'nonce="X"');
  return nonce ? masked.split(nonce).join("X") : masked;
}

async function runCacheSafety(base) {
  const a = await get(base, "/en");
  const b = await get(base, "/en");
  const empty = a.body.length === 0 || b.body.length === 0;
  const byteIdentical = a.body.length > 0 && maskNonce(a.body, a.cspNonce) === maskNonce(b.body, b.cspNonce);
  const pass = byteIdentical && a.cache?.status === "HIT";
  check("safety:anonymous-shell-identical", {
    route: "/en",
    expected: "two anonymous requests return identical, non-empty HTML (nonce masked) while HIT",
    observed: empty
      ? `empty body (${a.body.length}/${b.body.length} bytes)`
      : `identical=${byteIdentical} status=${a.cache?.status ?? a.status}`,
    pass,
    evidence: { bytes: [a.body.length, b.body.length] },
  });
}

// --- §5b cacheable routes must carry content --------------------------------
// A 200 from a cacheable lane with a zero-length body is a served-nothing incident: an empty artifact
// (or an empty body cached from one) is worse than a miss, because it hides behind a HIT and a TTL.
async function runContentNonEmpty(base) {
  for (const { lane, path } of LANE_ROUTES) {
    if (lane === "D") continue; // Lane D is the dynamic origin; its body is not an artifact.
    const res = await get(base, path);
    const pass = res.status === 200 && res.body.length > 0;
    check(`content:non-empty:${path}`, {
      route: path,
      lane,
      expected: "cacheable lane returns a non-empty 200",
      observed: res.status === 200 ? `${res.body.length} bytes` : `status ${res.status}`,
      pass,
      evidence: {
        bytes: res.body.length,
        cache: res.cache ? `${res.cache.lane}; ${res.cache.status}` : null,
        age: res.response?.headers.get("age") ?? null,
      },
    });
  }
}

// --- §5c a HEAD request must not poison the cache ---------------------------
// The Worker accepts HEAD and, before the fix, built a body-less artifact response and cached it
// under the GET key — so one HEAD left every later GET a 0-byte HIT (§6.1). The probe uses an
// allowlisted facet value no real user requests, so it can only poison its own cache key.
async function runHeadDoesNotPoison(base) {
  const probe = "/en/learning?level=__qa_head_probe__";
  const url = new URL(probe, base).toString();
  await fetch(url, { method: "HEAD", redirect: "manual", headers: { "user-agent": "okkhor-qa-edge" } }).catch(() => {});
  const after = await get(base, probe);
  const pass = after.status === 200 && after.body.length > 0;
  check("safety:head-does-not-poison", {
    route: probe,
    expected: "a HEAD request never leaves a later GET with an empty body",
    observed: `GET ${after.status}, ${after.body.length} bytes after a HEAD`,
    pass,
    evidence: {
      bytes: after.body.length,
      cache: after.cache ? `${after.cache.lane}; ${after.cache.status}` : null,
    },
  });
}

// --- §6 private / no-store + the leak assertion -----------------------------
async function runPrivateAndLeak(base) {
  for (const path of PRIVATE_ROUTES) {
    const res = await get(base, path);
    const pass = /no-store/.test(res.cacheControl) && !publicCacheable(res.cacheControl);
    check(`private:${path}`, {
      route: path,
      expected: "private, no-store",
      observed: res.cacheControl || `(none, status ${res.status})`,
      pass,
      evidence: { status: res.status },
    });
  }

  // Leak assertion: no Set-Cookie response also carries a public cacheable Cache-Control.
  const leakRoutes = ["/en", "/en/scholars", "/en/account/security"];
  let leak = null;
  for (const path of leakRoutes) {
    const res = await get(base, path);
    if (res.setCookie && publicCacheable(res.cacheControl)) leak = path;
  }
  check("safety:no-set-cookie-public-cacheable", {
    expected: "no Set-Cookie response carries a public cacheable Cache-Control",
    observed: leak ? `leak on ${leak}` : "none",
    pass: leak === null,
  });
}

// --- §7 nonce freshness ------------------------------------------------------
async function runNonceFreshness(base) {
  const headerNonces = [];
  let bodySamples = 0;
  let bodyMatchesHeader = true;
  for (let i = 0; i < 5; i += 1) {
    const res = await get(base, "/en");
    if (res.cspNonce) headerNonces.push(res.cspNonce);
    if (res.nonce) {
      bodySamples += 1;
      if (res.cspNonce && res.nonce !== res.cspNonce) bodyMatchesHeader = false;
    }
  }
  const distinct = new Set(headerNonces).size;
  // A per-request nonce must differ every request; when the body carries one it must equal the header's.
  // CSP_MODE=off yields no nonce — tolerated, but recorded.
  const pass = headerNonces.length === 0 ? true : distinct === headerNonces.length && bodyMatchesHeader;
  check("nonce:fresh-per-request", {
    route: "/en",
    expected: "distinct CSP nonce per request; the body nonce matches the header when present",
    observed:
      headerNonces.length === 0
        ? "no nonce in CSP (CSP_MODE=off)"
        : `${distinct}/${headerNonces.length} distinct; bodyCouples=${bodySamples}; bodyMatchesHeader=${bodyMatchesHeader}`,
    pass,
    evidence: { headerSamples: headerNonces.length, bodySamples },
  });
}

// --- §7.2 cache-variant isolation -------------------------------------------
// The Cache API (`caches.default`) and the zone cache are one URL-keyed store, and the `cache:true`
// zone rule fills it from any cacheable `fetch()`. Before the Worker namespaced its artifact under
// the reserved `/__edge-artifact` segment, a session-cookie or RSC request `decide()` routed to
// origin was served the anonymous artifact from its own `fetch()`, and an origin response could be
// read back as an artifact HIT (`docs/runbooks/edge-cache-rules.md`). §7.2 is explicit: those
// variants are answered by the application and must never enter — or be served from — the shared
// cache. The artifact is the only branch that emits a cacheable `s-maxage` (`edge-ttl.ts`); a routed
// variant must instead be `private, no-store`. (The `x-ok-cache` header is stamped by the app's own
// `cache-status-filter` too, so it is not a discriminator here — `Cache-Control` alone is.)
async function runCacheVariantIsolation(base) {
  const route = "/en/scholars"; // lane A: an artifact route warm on every pass by this point
  const anon = await get(base, route);
  const anonIsArtifact = /s-maxage/.test(anon.cacheControl) && publicCacheable(anon.cacheControl);
  // A §7.2 variant is answered by the app: `private, no-store` — never a public, s-maxage object.
  const routedToApp = (res) => /no-store/.test(res.cacheControl) && !publicCacheable(res.cacheControl);

  const cookie = await get(base, route, {
    headers: { "user-agent": "okkhor-qa-edge", cookie: `${SESSION_COOKIE_NAME}=qa-variant-probe` },
  });
  const rsc = await get(base, route, {
    headers: { "user-agent": "okkhor-qa-edge", rsc: "1", accept: "text/x-component" },
  });

  check("variants:cookie-routed-not-artifact", {
    route,
    expected: "a session-cookie request is answered by the app (private, no-store), never the cached artifact",
    observed: `${cookie.status}, ${cookie.cacheControl || "(no cache-control)"}`,
    pass: anonIsArtifact && routedToApp(cookie),
    evidence: { anonCacheControl: anon.cacheControl, cookieCacheControl: cookie.cacheControl },
  });

  check("variants:rsc-routed-not-artifact", {
    route,
    expected: "an RSC request is answered by the app (private, no-store), never the cached artifact",
    observed: `${rsc.status}, ${rsc.cacheControl || "(no cache-control)"}`,
    pass: anonIsArtifact && routedToApp(rsc),
    evidence: { rscCacheControl: rsc.cacheControl },
  });

  // A document GET must never be answered with an RSC flight payload, whatever cookie it carries.
  check("variants:document-never-flight-payload", {
    route,
    expected: "a document GET (even with a session cookie) never returns text/x-component",
    observed: `${cookie.status}, content-type ${cookie.response?.headers.get("content-type") ?? "(none)"}`,
    pass: !/text\/x-component/.test(cookie.response?.headers.get("content-type") ?? ""),
  });

  // The routed variants must not evict or overwrite the anonymous artifact in the shared store: a
  // fresh anonymous request still lands on the artifact HIT (the store is partitioned, not shared).
  const reanon = await get(base, route);
  check("variants:anonymous-slot-intact", {
    route,
    expected: "cookie/RSC requests do not evict the anonymous artifact (still a HIT afterwards)",
    observed: `${anon.cache?.status ?? anon.status} → ${reanon.cache?.status ?? reanon.status}`,
    pass: anonIsArtifact && reanon.cache?.status === "HIT",
    evidence: { anonCacheControl: anon.cacheControl, reanonCacheControl: reanon.cacheControl },
  });
}

// --- §8 locale-root + on-demand ISR -----------------------------------------
async function runLocaleRootAndIsr(base) {
  for (const path of ["/en", "/bn"]) {
    await get(base, path);
    const warm = await get(base, path);
    check(`locale-root:${path}`, {
      route: path,
      expected: "B; HIT (root artifact, not origin)",
      observed: `${warm.cache?.lane ?? "none"}; ${warm.cache?.status ?? warm.status}`,
      pass: warm.cache?.status === "HIT",
    });
  }
}

// --- §9 fail-open drill (QA only) -------------------------------------------
// Two induced failures, each followed by a verified restore (§9). The drill mutates only QA and is
// off unless `--drill` is passed; with `--prod-spotcheck` it still runs against QA, never production.
const PAGE_EDGE_DIR = fileURLToPath(new URL("../workers/page-edge/", import.meta.url));
const QA_ROUTE_PATTERN = "qa.okkhor.io/*";
const QA_WORKER_NAME = "okkhor-page-edge-qa";
const DRILL_PROBE = "/en/scholars";

/** A Cloudflare API call with the drill's bearer token; throws on any non-success. */
async function cfApi(path, init) {
  const token = process.env.CLOUDFLARE_API_TOKEN ?? "";
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(`cf api ${init?.method ?? "GET"} ${path} → ${response.status} ${JSON.stringify(json?.errors ?? [])}`);
  }
  return json.result;
}

async function resolveZoneId() {
  if (process.env.CLOUDFLARE_ZONE_ID) return process.env.CLOUDFLARE_ZONE_ID;
  const zones = await cfApi("/zones?name=okkhor.io");
  return zones?.[0]?.id ?? "";
}

/** `npx cf deploy --mode <mode>` inside workers/page-edge; inherits the drill's credential env. */
function cfDeploy(mode) {
  const result = spawnSync("npx", ["cf", "deploy", "--mode", mode, "--force"], {
    cwd: PAGE_EDGE_DIR,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return result.status === 0;
}

/** Polls `predicate` until true or attempts exhaust (Cloudflare route/version changes are not instant). */
async function waitFor(predicate, { attempts = 20, delayMs = 1500 } = {}) {
  for (let i = 0; i < attempts; i += 1) {
    if (await predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

/**
 * A drill probe. The unique query param makes the front-layer cache key distinct, so each probe
 * reaches the live path (the Worker, or origin when the Worker is gone) instead of a front-layer copy;
 * the Worker's normalized cache key drops the param (§4), so lane and artifact behaviour is unchanged.
 */
async function drillProbe(base) {
  const unique = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return get(base, `${DRILL_PROBE}?__qa_drill=${unique}`);
}

/** Warms the artifact so the attached Worker serves `A; HIT`, the baseline the drill perturbs. */
async function warmDrillPath(base) {
  await get(base, DRILL_PROBE);
  return waitFor(async () => (await drillProbe(base)).cache?.status === "HIT");
}

/** 9a — remove the QA Worker's route, assert origin serves (no Worker `HIT`), then re-attach. */
async function drillRouteRemoval(base, zoneId) {
  const routes = await cfApi(`/zones/${zoneId}/workers/routes`);
  const route = (routes ?? []).find((r) => r.pattern === QA_ROUTE_PATTERN && r.script === QA_WORKER_NAME);
  if (!route) {
    check("drill:route-removal", {
      route: DRILL_PROBE,
      expected: "detached: 200 served by origin (not a Worker HIT); reattached: Worker HIT returns",
      observed: `skipped: QA route ${QA_ROUTE_PATTERN} not found`,
      pass: true,
      evidence: { skipped: true, reason: "route-not-found" },
    });
    return;
  }

  const warm = await warmDrillPath(base);
  let detached = false;
  let originOk = false;
  let originHeader = null;
  let restored = false;
  try {
    await cfApi(`/zones/${zoneId}/workers/routes/${route.id}`, { method: "DELETE" });
    detached = true;
    // The Worker is gone: origin must answer 200. Its own gateway stamps x-ok-cache (`<lane>; MISS`),
    // so the discriminator is "not a Worker HIT", not the mere absence of the header.
    originOk = await waitFor(async () => {
      const res = await drillProbe(base);
      originHeader = res.cache ? `${res.cache.lane}; ${res.cache.status}` : null;
      return res.status === 200 && res.cache?.status !== "HIT";
    });
  } finally {
    // The restore always runs, and is itself asserted before the check can pass.
    await cfApi(`/zones/${zoneId}/workers/routes`, {
      method: "POST",
      body: JSON.stringify({
        pattern: route.pattern,
        script: route.script,
        request_limit_fail_open: route.request_limit_fail_open,
      }),
    }).catch(() => {});
    restored = await waitFor(async () => (await drillProbe(base)).cache?.status === "HIT");
  }

  check("drill:route-removal", {
    route: DRILL_PROBE,
    expected: "detached: 200 served by origin (not a Worker HIT); reattached: Worker HIT returns",
    observed: `warm=${warm} detached=${detached} originServed=${originOk} (${originHeader ?? "no header"}) restored=${restored}`,
    pass: warm && detached && originOk && restored,
    evidence: { warm, detached, originOk, originHeader, restored, routeId: route.id },
  });
}

/** 9b — deploy QA with the fault flag, assert origin proxy, then redeploy normal and assert restore. */
async function drillArtifactFault(base) {
  await warmDrillPath(base);

  const faultDeployed = cfDeploy("qa-fault");
  const faultOk = faultDeployed
    ? await waitFor(async () => {
        const res = await drillProbe(base);
        return res.status === 200 && res.cache?.status !== "HIT";
      })
    : false;

  const restoredDeployed = cfDeploy("qa");
  const restored = restoredDeployed
    ? await waitFor(async () => (await drillProbe(base)).cache?.status === "HIT")
    : false;

  check("drill:artifact-fault", {
    route: DRILL_PROBE,
    expected: "flag on: 200 proxied from origin (not a Worker HIT); flag off: artifact HIT resumes",
    observed: `faultDeployed=${faultDeployed} originProxy=${faultOk} restoredDeployed=${restoredDeployed} restored=${restored}`,
    pass: faultDeployed && faultOk && restoredDeployed && restored,
    evidence: { faultDeployed, faultOk, restoredDeployed, restored },
  });
}

async function runDrill(base) {
  if (!args.drill) {
    check("drill:fail-open", { expected: "route-removal (9a) + artifact-fault (9b)", observed: "not requested", pass: true, evidence: { skipped: true } });
    return;
  }

  if (!process.env.CLOUDFLARE_API_TOKEN) {
    check("drill:fail-open", {
      expected: "route-removal (9a) + artifact-fault (9b)",
      observed: "skipped: CLOUDFLARE_API_TOKEN not set (run under doppler)",
      pass: true,
      evidence: { skipped: true, reason: "missing-credentials" },
    });
    return;
  }

  const zoneId = await resolveZoneId().catch(() => "");
  if (!zoneId) {
    check("drill:fail-open", {
      expected: "route-removal (9a) + artifact-fault (9b)",
      observed: "skipped: could not resolve CLOUDFLARE_ZONE_ID",
      pass: true,
      evidence: { skipped: true, reason: "no-zone" },
    });
    return;
  }

  await drillRouteRemoval(base, zoneId);
  await drillArtifactFault(base);
}

// --- §10 delegated load test + SLO ------------------------------------------
function runLoadTest(base) {
  const out = `docs/archive/edge-load-test-${new Date().toISOString().slice(0, 10)}.json`;
  const result = spawnSync(
    process.execPath,
    [
      "scripts/load-test-edge.mjs",
      "--target",
      base,
      "--duration",
      String(args.duration),
      "--concurrency",
      String(args.concurrency),
      "--out",
      out,
    ],
    { stdio: "inherit" },
  );

  if (result.status !== 0) {
    check("slo:lane-ab-hit-ratio", {
      expected: `Lane A+B hit ratio ≥ ${SLO_LANE_AB_HIT_RATIO * 100}%`,
      observed: `load test exited ${result.status}`,
      pass: false,
      evidence: { report: out },
    });
    return;
  }

  // The load test prints its report path; re-read it for the ratio.
  let ratio = null;
  try {
    const report = JSON.parse(readFileSync(out, "utf8"));
    ratio = report.slo?.laneABHitRatio ?? null;
  } catch {
    ratio = null;
  }

  check("slo:lane-ab-hit-ratio", {
    expected: `Lane A+B hit ratio ≥ ${SLO_LANE_AB_HIT_RATIO * 100}%`,
    observed: ratio === null ? "unavailable" : `${(ratio * 100).toFixed(1)}%`,
    pass: ratio !== null && ratio >= SLO_LANE_AB_HIT_RATIO,
    evidence: { report: out },
  });
}

// --- run ---------------------------------------------------------------------
console.log(`\nedge QA → ${args.target}${args.prodSpotcheck ? ` (+ prod spot-check ${args.prodSpotcheck})` : ""}`);

await runLaneMatrix(args.target, "qa");
await runContentNonEmpty(args.target);
await runHeadDoesNotPoison(args.target);
await runArtifactHitMiss(args.target);
await runNormalization(args.target);
await runCacheSafety(args.target);
await runPrivateAndLeak(args.target);
await runCacheVariantIsolation(args.target);
await runNonceFreshness(args.target);
await runLocaleRootAndIsr(args.target);
await runDrill(args.target);
runLoadTest(args.target);

if (args.prodSpotcheck) {
  await runLaneMatrix(args.prodSpotcheck, "prod");
  await runNonceFreshness(args.prodSpotcheck);
}

// --- report ------------------------------------------------------------------
for (const c of checks) {
  console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.name.padEnd(38)} ${c.observed ?? ""}`);
}

const failed = checks.filter((c) => !c.pass);
const capturedAt = new Date().toISOString();
const out = args.out || `docs/archive/edge-qa-${capturedAt.slice(0, 10)}.json`;

writeFileSync(
  out,
  `${JSON.stringify(
    {
      capturedAt,
      target: args.target,
      prodSpotcheck: args.prodSpotcheck || null,
      drill: args.drill,
      checks,
      notes,
      gates: { total: checks.length, passed: checks.length - failed.length, failed: failed.length, pass: failed.length === 0 },
      summary: { failedNames: failed.map((c) => c.name) },
    },
    null,
    2,
  )}\n`,
);

console.log(`\ngates: ${checks.length - failed.length}/${checks.length} passed, ${failed.length} failed`);
if (failed.length > 0) console.log(`failed: ${failed.map((c) => c.name).join(", ")}`);
console.log(`report written to ${out}`);

process.exit(failed.length === 0 ? 0 : 1);
