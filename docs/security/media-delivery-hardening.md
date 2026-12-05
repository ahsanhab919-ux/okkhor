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
