# Media delivery hardening (operator contract)

`ADR-003` keeps the application out of the byte path: media bytes go browser ↔ object storage through
presigned URLs, and the application only signs URLs and verifies object metadata. Delivery of an
uploaded object is therefore governed by the object store and the CDN in front of it, not by the
application. This document records the response-header contract the Okkhor media host must be
configured with so a mislabelled upload cannot execute in the media origin (SP4 §6.8, L11).

## What the application already does (code)

- **`Content-Disposition` per object.** `contentDispositionFor(kind, filename)` in
  `src/modules/media/domain/media-state.ts` returns `inline; filename="…"` for `image`/`video` and
  `attachment; filename="…"` for `document`/`archive`/`other`. The value is bound into the
  SigV4-signed `PUT` (`content-disposition` joins the signed-header set), so the browser uploads it
  and the stored object carries it. A browser that fetches the object directly is therefore told to
  download a document/archive rather than render it.
- **Declared-type blocklist.** `createBatch` refuses `text/html`, `application/xhtml+xml`,
  `image/svg+xml`, `application/javascript`, and `text/javascript` (and the matching extensions) at
  ingestion, and the declared `Content-Type` is stored with the object.

## What the operator must configure (infrastructure)

The media host (`R2_PUBLIC_BASE_URL`, e.g. `https://media.okkhor.io`) is fronted by Cloudflare. On
that host, set these response headers so the browser never sniffs or renders active content:

- `X-Content-Type-Options: nosniff` — forbid MIME sniffing, so a mislabelled `Content-Type` cannot be
  reinterpreted as HTML/JS.
- `Content-Security-Policy: default-src 'none'; sandbox` — a maximally restrictive policy for the
  media origin: nothing loads, and `sandbox` places any accidentally-rendered document in an opaque
  origin with no scripting, forms, popups, or same-origin access.

`nosniff` is the media-host counterpart of the header the application's own document responses
already carry (`next.config.ts`). `Content-Disposition` is **not** set by the CDN; it is the object's
stored metadata, written through the presigned upload.

## Why not verify bytes in the application

Verifying magic bytes on completion would re-introduce the application into the upload byte path
that `ADR-003` deliberately keeps out (and was explicitly deferred — SP4 §3). Delivery hardening plus
the declared-type blocklist close the practical risk for an admin-only ingestion surface.

---

## Paid-video CDN delivery (operator contract)

Paid HLS is served from the private R2 bucket **through the Cloudflare edge** (the `media.okkhor.io`
R2 custom domain), not from the R2 S3 origin and never from the application (ROADMAP §6 "Playback
hosting", decided 2026-12-08). The application stays out of the byte path: the HLS broker
(`app/api/media/hls/**`) keeps the membership gate, the per-rendition authorization, and the
admitted-stream check, then signs each variant/segment URI and hands it to the player.

### The token the broker issues (code)

Set both `MEDIA_CDN_BASE_URL` (e.g. `https://media.okkhor.io`) and `MEDIA_CDN_TOKEN_SECRET`. The
broker then rewrites each storage key into:

```
{MEDIA_CDN_BASE_URL}/{percent-encoded key}?expires={unix seconds}&signature={token}
```

where

```
token = base64url( HMAC-SHA256( MEDIA_CDN_TOKEN_SECRET, "{raw storage key}\n{expires}\n{viewer}" ) )
```

The signature is bound to exactly one key, one expiry, **and one viewer**, so a token cannot be
replayed against a different object, and a copied segment URL is worthless on another device
(`M8`). `viewer` is `""` for unbound (free) delivery and `"<userId>:<deviceId>"` for a members-only
title. `expires` is the broker's signed-URL TTL (currently 1 hour, `SIGNED_SEGMENT_TTL_SECONDS`) — the
player re-brokers on a `403`, so a tight window narrows the replay surface without disrupting
playback. Leave either variable unset and the broker falls back to a direct presigned R2 GET — the
default, and the only mode in local and CI, so the CDN seam is inert until the operator opts in.

#### Viewer binding (`M8`)

A members-only delivery is bound to the member and the device. On every bound playlist response the
broker also sets a signed viewer cookie, scoped to `MEDIA_VIEWER_COOKIE_DOMAIN` (e.g. `.okkhor.io`):

```
okkhor_media = "{expires}.{base64url(viewer)}.{signature}"
signature    = base64url( HMAC-SHA256( MEDIA_CDN_TOKEN_SECRET, "viewer\n{viewer}\n{expires}" ) )
```

The `viewer` prefix keeps this HMAC disjoint from the delivery token's form signed with the same
secret. The player fetches paid segments with credentials (`fetch`/XHR `withCredentials`, and the
`<video>` uses `crossOrigin="use-credentials"` for native HLS), so the cookie rides along and the edge
can recompute the bound token from the requester's own cookie. A free sample is delivered unbound and
sets no cookie, so a signed-in member watching a sample still plays.

### What the edge must do

A Cloudflare Worker bound to `media.okkhor.io/*` validates the token **before** it reads R2:

1. Parse `expires` and `signature`; reject (`403`) when `expires < now`.
2. Recompute the HMAC — first the unbound form over `"{raw key}\n{expires}\n"`, and, when the request
   carries a valid signed viewer cookie, also the bound form over `"{raw key}\n{expires}\n{viewer}"` —
   and accept the request if **either** matches in constant time; reject (`403`) otherwise. Accepting
   the unbound form never downgrades a bound token (neither is forgeable without the secret), and it
   lets a signed-in member watch an unbound free sample.
3. On success, fetch the object from the R2 bucket binding and return it with a **cache-friendly**
   `Cache-Control` plus the media-host hardening headers already required above (`X-Content-Type-Options:
   nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`).
4. **Normalize the cache key to the path only** — strip `expires`/`signature` from the cache key (e.g.
   `fetch(originUrl, { cf: { cacheKey: pathOnly } })`). Otherwise every viewer's token is a distinct
   cache entry and segments never hit the edge cache. With the query stripped, all viewers share one
   cached copy per segment and the CDN absorbs the bulk of paid bytes.
5. Answer the CORS preflight and the `GET` with an explicit `Access-Control-Allow-Origin` and
   `Access-Control-Allow-Credentials: true` (never `*`), so the player's credentialed fetch is readable.

Because the bytes are gated by the token and cached after validation, a copied playlist URL expires
with its token and fails on any device but the one it was bound to; a segment already cached is served
from the edge without re-touching R2.

### Deploying the edge

The edge is a tracked Worker under `workers/media-edge/` (one codebase, two deployments):
`okkhor-media-edge-qa` fronts `media-qa.okkhor.io/media/*` and `video-qa.okkhor.io` against the
`okkhor-media-qa` bucket; `okkhor-media-edge` fronts `media.okkhor.io/media/*` and `video.okkhor.io`
against `okkhor-media`. Each deployment carries its own `MEDIA_CDN_TOKEN_SECRET` — set as a Worker
secret (`wrangler secret put`, or `cf`), never in the config file — and it **must equal** the
application's `MEDIA_CDN_TOKEN_SECRET` for that environment or every request is refused (`403`). With
the secret unset the Worker denies every request (`503`), so an unconfigured deploy fails closed.

The route matches only the `media/*` object prefix, so the public brand and image assets keep being
served by the R2 custom domain, untouched. `page-edge` and `media-edge` are linted/type-checked
together (`npm run edge:typecheck:all`); Cloudflare credentials live in Doppler, so every command runs
through `doppler run`:

```powershell
# From the repo root — the cf commands run inside workers/media-edge via `npm --prefix`.
npm run media-edge:dev        # cf dev (local Worker)
npm run media-edge:build      # cf build
npm run media-edge:typecheck  # tsc --noEmit for the Worker
npm run edge:typecheck:all    # both Workers
npm run media-edge:deploy:qa  # doppler dev -> cf deploy --mode qa   (QA Worker + route only)
npm run media-edge:deploy:prod# doppler dev -> cf deploy            (production Worker + route)
npm run media-edge:status     # wrangler deployments status --name okkhor-media-edge
```

Then opt the application in by setting all three of `MEDIA_CDN_BASE_URL`,
`MEDIA_CDN_TOKEN_SECRET`, and `MEDIA_VIEWER_COOKIE_DOMAIN`. Until they are set the broker keeps
serving direct presigned R2 GETs (the default, and the only mode in local and CI), so the edge can be
deployed and verified before the switch. A post-deploy check: request a paid segment **without** a
token and expect `403`; with a valid token expect `200`/`206` and the hardening headers.

## R2 bucket operator configuration

Two bucket settings the application cannot set from code (they are R2 account configuration):

### CORS

The admin workbench uploads bytes **directly** to R2 with a presigned `PUT` that is signature-bound to
`Content-Type` and `Content-Disposition`, and the player fetches manifests/segments from the media host
(hls.js uses `fetch`/XHR, so a cross-origin media host must answer CORS). Configure the media bucket
CORS to allow the app origins:

```json
[
  {
    "AllowedOrigins": ["https://okkhor.io", "https://qa.okkhor.io"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Content-Disposition"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

`Content-Disposition` must be allowed as a request header or the signature-bound upload `PUT` is
rejected by the browser before it leaves. `ETag` is exposed so the workbench can verify the upload.

### Lifecycle / retention

Published media is permanent, so **do not** set a blanket age-expiry on `media/**` — it would delete
live HLS. Retention is enforced two ways:

- **Abort incomplete multipart uploads** after 7 days. This reclaims bytes from uploads that were
  started but never finished (a closed tab, a dropped connection) and is the only lifecycle rule the
  bucket needs.
- **Discarded batches are cascade-deleted by the application**, not by a lifecycle rule: `discardBatch`
  removes the source object and every object under `.../hls/**` (`ObjectStore.removePrefix`), so an
  abandoned batch leaves nothing behind. A crash mid-discard is the only gap, and it is bounded to a
  draft batch's own prefix.

If a staging/temp prefix is ever introduced, scope an explicit age rule to that prefix only — never to
`media/**`.
