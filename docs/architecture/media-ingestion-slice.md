# Media Ingestion Slice

- Status: `Implemented` (nineteenth product slice; decisions recorded in §13)
- Related ADRs: `ADR-001`, `ADR-002`, `ADR-003`, `ADR-004`
- Owner: `Engineering Lead`
- Handbook: `ENGINEERING_HANDBOOK.md` §7.2 (Definition of Ready), §7.3 (Definition of Done)
- Predecessors: [ADR-003](../adr/ADR-003-adopt-cloudflare-r2-for-assets.md) (the accepted object-storage
  decision this slice finally implements), the **content register slice** (which built
  `/admin/content` and recorded that the Stitch "Bulk Upload & Ingestion" screen had *no backing:
  no file storage, no upload endpoint, and no ingestion queue*), and the storage-driver pattern
  every module already uses ([data-models.md](data-models.md) §5)

## 1. Purpose

`ADR-003` accepted Cloudflare R2 as the default object-storage layer for product assets and recorded
a Rollout Plan whose first four items are an application-side storage boundary, environment-scoped
credentials, presigned upload/download flows, and a local/test strategy for object storage. Until
this slice those items were **accepted but unbuilt**: the platform had no object-storage boundary,
no upload endpoint, and no ingestion queue, and the `/admin/content` register explicitly said so —
its note records that the Stitch "Bulk Upload & Ingestion" screen "has no backing here (no file
storage, no upload endpoint, and no ingestion queue), so it uploads nothing and edits nothing."

The Stitch design (`design-screens/admin-bulk-upload.html`) meanwhile specifies a real workbench: a
drag-and-drop intake, a per-file progress panel, a metadata-mapping table (file name, kind, tags,
size, status, action), and a publish/discard footer. That screen cannot be honoured honestly without
an object-storage boundary, so this slice builds one.

This document is the design/architecture note and Definition of Ready for the **nineteenth product
slice — bulk upload & ingestion** — which implements `ADR-003`'s Rollout Plan items 2–4 and 7 as a
**new `media` module**:

- an **object-storage port** (`ObjectStore`) with two drivers — a **memory** driver for dev/test and
  an **R2** driver that signs URLs through R2's `S3-compatible` API (`ADR-003`);
- a **presigned-upload flow**: the browser uploads bytes **directly** to object storage; the
  application only issues signed URLs and verifies object metadata, so bytes never proxy through the
  monolith (`ADR-003`);
- a persisted **ingestion batch** and its **assets** — the module stores the object *key* and verified
  metadata, never the bytes;
- **asset tagging** and kind mapping, editable in the workbench's mapping table;
- the **workbench** at `/admin/upload` and its per-batch detail page, and the five `/api/media/**`
  endpoints behind them.

It is a **new-module slice**. It adds one module (`src/modules/media/**`), two tables, one migration,
five endpoints, two composition-root pages, two client-free server pages, and one client island — and
it introduces the platform's **first object-storage boundary** and its **first outbound-network
`infrastructure` driver** (R2). It does **not** add transcoding, thumbnails, CDN wiring, or a media
library; those remain deferred (§4, §10).

Everything is a proposal until §2 is accepted; the open questions are resolved in §13.

## 2. Definition of Ready (`§7.2`)

| Requirement | This slice |
| --- | --- |
| Clear business outcome | An administrator can ingest a batch of files — the bytes go straight to object storage through presigned URLs, each upload is verified against the stored object, the mapping (kind + tags) is corrected, and the batch is published or discarded — so `/admin/upload` is a working workbench rather than a register-era placeholder (§3) |
| Acceptance criteria | Enumerated in §3 |
| Dependencies identified | PostgreSQL (adopted, `ADR-004`); object storage (adopted, `ADR-003` — an R2 bucket plus scoped credentials, operator-supplied configuration, not code); the storage-driver pattern the other modules already use; the identity account (already built — its session resolves the acting administrator); the existing `/admin` console hub and `/admin/content` register |
| Risk level understood | **Medium** — the slice is additive, but it introduces the platform's first object-storage boundary and first outbound-network driver, an admin-only write path onto shared infrastructure, and it must never proxy bytes through the app, never leak R2 credentials to the browser, and never let a stalled upload corrupt a batch; each is a bounded, testable property (§7, §12) |
| Design/architecture note | This document |

Do not start implementation until this section is accepted.

## 3. Business Outcome and Acceptance Criteria

**Outcome.** An administrator opens `/admin/upload`, selects several files, and creates a batch. The
platform records each file's declared name, type, and size, mints an opaque, collision-free object key
per asset, and returns one presigned `PUT` per file. The browser uploads every file **directly** to R2
(the bytes never touch the application); each upload is then confirmed by reading the object back, and
the asset is marked `uploaded` with the size the object actually reports — or `failed` when the object
is absent. The administrator corrects each asset's kind and tags in the mapping table, sees the
verified count rise, and publishes the batch once every asset is verified (or discards it, which
best-effort removes the objects). The register and the detail page read every figure from the record.
A member who is not an administrator never reaches any of it.

Acceptance criteria:

- [ ] Only an **administrator** can create, read, edit, publish, or discard a batch; a learner (or a
      guest) gets `403` / the restricted screen, and the `/admin/upload/**` routes re-check the
      capability in the application layer, not only at the edge (§7).
- [ ] Creating a batch records the **declared metadata only** and returns **one presigned `PUT` per
      file**; bytes are **never** read by, or proxied through, the application (`ADR-003`).
- [ ] The object key is **opaque, collision-free, and unique**: `media/<batchId>/<assetId>/<sanitized>`
      — built from the ids, so two identical filenames cannot collide, and the unique index rejects a
      duplicate key (§5, §9).
- [ ] A file whose declared size exceeds the **per-file ceiling** (`MEDIA_MAX_UPLOAD_BYTES`, default
      2 GiB) is rejected with `MEDIA_VALIDATION_FAILED` (400); an empty batch and a batch of more than
      200 files are rejected the same way.
- [ ] Confirming an upload reads the object back via `head`: present → the asset becomes `uploaded`
      with the **stored** size (the source of truth, not the client's declared size); absent → the
      asset becomes `failed` and the caller gets `MEDIA_OBJECT_MISSING` (404) so the client can retry
      within the URL's lifetime.
- [ ] A stalled or failed upload can be **retried in place** through a re-issued presigned `PUT`
      (`POST /api/media/assets/[id]/upload-url`) without starting a new batch.
- [ ] The mapping (kind + tags) is editable while the batch is a **draft**; a `published` or
      `discarded` batch is **terminal** and refuses further edits with `MEDIA_CONFLICT` (409).
- [ ] A batch is **publishable only when it has at least one asset and every asset is `uploaded`**;
      publishing an incomplete batch returns `MEDIA_UPLOAD_INCOMPLETE` (409).
- [ ] Publish and discard are **optimistic**: the write carries the client's last-read `updatedAt`,
      and a batch changed elsewhere is refused with `MEDIA_CONFLICT` (409) rather than silently
      overwriting (§9).
- [ ] Discarding a draft batch best-effort removes its objects from storage **after** the lifecycle
      write succeeds; a missing object is not an error (`remove` is idempotent).
- [ ] The R2 driver signs URLs with the platform's own SigV4 implementation — **no `@aws-sdk/*`
      dependency** — and the credentials are read **only** in `infrastructure`, never returned to the
      browser (§7, §8).
- [ ] The object-store driver is selected by `MEDIA_OBJECT_DRIVER` (`auto | memory | r2`): `auto` uses
      memory in tests and whenever R2 is unconfigured, and R2 only when a **complete** R2
      configuration is present; forcing `r2` without a complete configuration fails fast rather than
      at request time (§9.3).
- [ ] The metadata repository is selected by `MEDIA_STORAGE_DRIVER` (`auto | memory | postgres`),
      exactly like the other modules' storage drivers.
- [ ] The memory object store keeps **only metadata** (never bytes) and offers a `simulateUpload`
      stand-in, so the verify-then-publish flow is exercised end to end without a real bucket.
- [ ] The workbench states plainly when object storage is unconfigured (the memory driver's URL is not
      a real `http(s)` URL) rather than pretending an upload happened.
- [ ] The migration creates `media_batches` and `media_assets` with a working `down`; `size_bytes` is
      `bigint` (the 2 GiB ceiling overflows `integer`), `tags` is `jsonb`, and `object_key` is unique.
- [ ] Unit tests cover the classifier, the state helpers, the schemas, the config resolvers, the
      driver selection, the SigV4 presigner, and the full service flow; integration tests cover the
      five routes, the two pages, and the migration.

## 4. Scope

**In scope:**

- a new `media` module (domain → application → infrastructure → api → ui)
- an **`ObjectStore` port** (`ADR-003`) with a **memory** driver (dev/test) and an **R2** driver
  (S3-compatible presigning through the platform's own SigV4 implementation)
- a persisted **`MediaBatch`** and its **`MediaAsset`**s, with kinds, tags, and per-asset upload status
- the use cases: `createBatch`, `reissueAssetUpload`, `completeAssetUpload`, `updateAssetMapping`,
  `listBatches`, `getBatchDetail`, `publishBatch`, `discardBatch`
- five endpoints under `/api/media/**`, an admin-only gate, and the `/admin/upload` workbench + detail
  pages
- one additive migration creating `media_batches` and `media_assets`, and the media + R2 environment
  variables

**Explicitly out of scope (deferred):**

- **transcoding, thumbnails, renditions, or a media-processing pipeline** — `ADR-003` names an
  `FFmpeg`-based pipeline; nothing here processes bytes. The slice stores and verifies an uploaded
  object and stops there
- **CDN delivery and Workers-based edge signing** — `ADR-003` Rollout items 6 and the public-delivery
  path. The R2 driver exposes a `publicUrl` only when `R2_PUBLIC_BASE_URL` is set, but the platform
  does not yet front a bucket with the CDN or sign `GET`s at the edge for product surfaces
- **a media library / asset browser** — assets belong to a batch; browsing, searching, or reusing a
  published asset elsewhere is a follow-up
- **attaching an asset to a research item or a session** — the mapping table tags an asset; wiring a
  published asset to `content` or `sessions` is a follow-up, and this slice adds no such edge
- **resumable/multipart uploads, chunking, or resumability across reloads** — each file is one
  presigned `PUT`; a large-file multipart flow is deferred
- **virus/malware scanning or content moderation of uploaded bytes** — the platform validates the
  declared type and size and verifies the object exists; it does not inspect the bytes
- **server-side image/video metadata extraction (dimensions, duration, codecs)** — the only verified
  fact is the stored size (`head` returns `content-length`); richer metadata is a pipeline concern
- **a signed **download** flow for members** — the port exposes `presignGet`, but no product surface
  consumes it yet
- **object lifecycle, retention, or pruning jobs** — `ADR-003` names this; discarded batches remove
  their objects best-effort, but a retention job is deferred
- **deletion of published assets** — a `published` batch is terminal; unpublishing or reclaiming an
  object is a follow-up

Keeping the slice to one module, two tables, and one object-storage boundary keeps it on `ADR-004`
plus the object-storage decision `ADR-003` already accepted, and triggers none of the other deferred
infrastructure ADRs (§10).

## 5. Core Entities and Domain Changes

New module types in `src/modules/media/domain/media-types.ts`:

| Type | Fields |
| --- | --- |
| `MediaAssetKind` | `"video" \| "document" \| "image" \| "archive" \| "other"` — derived from the content type at batch time and editable afterwards |
| `MediaAssetStatus` | `"pending" \| "uploaded" \| "failed"` — a presigned `PUT` is issued (`pending`), then the object is verified (`uploaded`) or its verification failed (`failed`) |
| `MediaBatchStatus` | `"draft" \| "published" \| "discarded"` — `published` and `discarded` are terminal |
| `MediaAsset` | `{ id; batchId; filename; contentType; sizeBytes; objectKey; kind; tags; status; createdAt; uploadedAt? }` |
| `MediaBatch` | `{ id; ownerId; label; status; createdAt; updatedAt; publishedAt? }` |
| `MediaBatchSummary` | `MediaBatch & { assetCount; uploadedCount }` — the register entry |
| `MediaBatchDetail` | `{ batch; assets }` — the workbench detail read |
| `MediaActor` | `{ id; roles }` — resolved from identity at the composition root, opaque to the module |
| `MediaFileInput` | `{ filename; contentType; sizeBytes }` — the declared metadata; the bytes go direct to storage |
| `CreateBatchInput` | `{ label?; files: MediaFileInput[] }` |
| `UpdateAssetInput` | `{ kind?; tags? }` — the editable mapping |
| `MediaUploadTicket` | `{ assetId; objectKey; uploadUrl; expiresIn }` — the per-asset presigned `PUT` instruction handed to the browser |
| `CreateBatchResult` | `{ batch; assets; uploads }` |
| `ObjectStore` | the object-storage port (§5.2) |
| `MediaRepository` | the metadata persistence port (§5.3) |
| `MediaStore` | `{ batches: Map<string, MediaBatch>; assets: Map<string, MediaAsset> }` |

Pure helpers in `src/modules/media/domain/media-state.ts`:

| Function | Contract |
| --- | --- |
| `classifyContentType(contentType, filename)` | `MediaAssetKind` — classifies from the declared MIME type, falling back to the filename extension (video/image/archive/document, else `other`); pre-fills the mapping table |
| `countUploadedAssets(assets)` | How many of a batch's assets are `uploaded` |
| `isBatchPublishable(assets)` | `true` only when there is at least one asset and every asset is `uploaded` |
| `buildObjectKey(batchId, assetId, filename)` | `` `media/${batchId}/${assetId}/${sanitized \|\| "file"}` `` — the filename is reduced to a readable, sanitized suffix (non-alphanumerics collapse to `-`, trimmed, capped at 120 chars) |

### 5.1 Schemas (`media-schemas.ts`)

- `createBatchSchema` — `label` optional (≤ 200); `files` an array of `{ filename (1–255),
  contentType (1–255), sizeBytes (positive int) }`, **1–200** entries. The per-file size **ceiling** is
  enforced by the service against `MEDIA_MAX_UPLOAD_BYTES`, so the schema only bounds count and shape.
- `updateAssetSchema` — `{ kind?: <asset kind>; tags?: string[] (each non-empty, ≤ 20) }`, refined to
  require at least one field.

### 5.2 The object-storage port (`ObjectStore`, `ADR-003`)

| Method | Contract |
| --- | --- |
| `presignPut(input)` | A presigned `PUT` the browser uploads bytes to directly — `{ key, contentType, expiresInSeconds } → { url, expiresIn }` |
| `presignGet(key, expiresInSeconds)` | A presigned `GET` for reading an object back |
| `head(key)` | Reads an object's metadata (`{ sizeBytes }`), or `undefined` when absent — the upload-verification read |
| `remove(key)` | Removes an object; **best-effort** (a missing object is not an error) |
| `publicUrl(key)` | The public delivery URL for a key when the driver fronts a public bucket, else `undefined` |

Two drivers satisfy it:

- **`memory-object-store.ts`** — a process-global `Map` of object metadata (never bytes), a
  `memory://object-store/<key>` URL, `publicUrl()` `undefined`, and a `simulateUpload(key, size)` /
  `has(key)` test stand-in for the browser's `PUT`.
- **`r2-object-store.ts`** — `createR2ObjectStore(config)` signs URLs through R2's S3-compatible API
  in the `auto` region and performs only two network calls: a signed `HEAD` (verify) and a signed
  `DELETE` (remove). `presignPut`/`presignGet` are pure URL construction. No S3 SDK is pulled in.

### 5.3 The metadata repository (`MediaRepository`)

| Method | Contract |
| --- | --- |
| `createBatch(batch, assets)` | Creates the batch and its pending assets in one write (a transaction in PostgreSQL) |
| `getBatchById(id)` | The batch, or `undefined` |
| `listBatches()` | Every batch, newest-created first, each with its **derived** counts (`assetCount`, `uploadedCount`) |
| `listAssetsByBatchId(batchId)` | A batch's assets in upload order (`createdAt` asc, then `id` asc) |
| `getAssetById(id)` | The asset, or `undefined` |
| `updateAsset(asset)` | Persists an asset's current state |
| `updateBatchIfUnchanged(batch, expectedUpdatedAt)` | Writes the batch **only** when the stored `updatedAt` still equals `expectedUpdatedAt`; returns `false` on a lost race — the optimistic-concurrency guard (§9) |

Notes:

- **The module stores the object *key*, never the bytes.** `MediaAsset` carries `objectKey` and
  verified metadata; the bytes live in object storage and are never read back by the application
  (`ADR-003`).
- **`sizeBytes` is reconciled against the object.** The client declares a size for the presign; the
  verified size written on `uploaded` is the one `head` reports (falling back to the declared size
  only when the stored object reports `0`), so the record reflects storage rather than the client.
- **`ownerId` is a bare id with no foreign key**, exactly as `author_id`/`recipient_id` are stored:
  the module stores member ids as `text` and never joins into identity.
- **`assets` are a batch's children.** The batch is the unit the workbench operates on; an asset's
  edits are guarded by its **batch's** status, so a `published` batch is immutable wholesale.

## 6. API Contracts

Endpoints follow [api-contracts.md](api-contracts.md) conventions (Node runtime, JSON, the standard
error envelope). All five require an authenticated session **holding the `admin` role** — ingestion
writes to shared object storage, so it is an administrative capability (`canManageMedia`, §7).

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/media/batches` | The batch register, with each batch's counts | admin |
| `POST` | `/api/media/batches` | Create a batch; returns a presigned `PUT` per file | admin |
| `GET` | `/api/media/batches/[id]` | One batch with its assets — the workbench detail read | admin |
| `PATCH` | `/api/media/batches/[id]` | The lifecycle decision: `published` \| `discarded` | admin |
| `PATCH` | `/api/media/assets/[id]` | Correct an asset's mapping (kind + tags) | admin |
| `POST` | `/api/media/assets/[id]/complete` | Verify an uploaded object and mark the asset `uploaded`/`failed` | admin |
| `POST` | `/api/media/assets/[id]/upload-url` | Re-issue a presigned `PUT` for a stalled/failed upload | admin |

### 6.1 `GET /api/media/batches`

- **Success** `200`: `{ "batches": [ { "…MediaBatchSummary…" } ] }` — newest-created first, each with
  `assetCount` and `uploadedCount`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_UNKNOWN` (500).

### 6.2 `POST /api/media/batches`

- **Request**

  ```json
  {
    "label": "Week 2 clips",
    "files": [
      { "filename": "clip.mp4", "contentType": "video/mp4", "sizeBytes": 4096 },
      { "filename": "scan.png", "contentType": "image/png", "sizeBytes": 2048 }
    ]
  }
  ```

  `label` is optional (defaults to `Ingestion · <n> files`); `files` is 1–200 entries of declared
  metadata. **The bytes are not sent here** — the response's tickets are the upload instructions.

- **Success** `201`: `{ "batch": { "…MediaBatch…" }, "assets": [ { "…MediaAsset…" } ], "uploads": [ { "…MediaUploadTicket…" } ] }`
  — one ticket per asset, in the same order as `files`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 —
  an empty batch, more than 200 files, or a file over the size ceiling), `MEDIA_UNKNOWN` (500).

### 6.3 `GET /api/media/batches/[id]`

- **Success** `200`: `{ "batch": { "…MediaBatch…" }, "assets": [ { "…MediaAsset…" } ] }`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_BATCH_NOT_FOUND` (404),
  `MEDIA_UNKNOWN` (500).

### 6.4 `PATCH /api/media/batches/[id]`

- **Request**

  ```json
  { "status": "published", "updatedAt": "2026-11-29T10:00:00.000Z" }
  ```

  `status` is `published` (accept the uploaded assets) or `discarded` (abandon the batch);
  `updatedAt` is the client's last-read value and is **required** — it is the concurrency token.

- **Success** `200`: `{ "batch": { "…MediaBatch…" } }`. `published` stamps `publishedAt`; `discarded`
  best-effort removes the batch's objects after the write.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 — a
  missing `updatedAt` or a status other than `published`/`discarded`), `MEDIA_BATCH_NOT_FOUND` (404),
  `MEDIA_UPLOAD_INCOMPLETE` (409 — a publish while an asset is unverified), `MEDIA_CONFLICT` (409 — a
  non-draft batch or a stale `updatedAt`), `MEDIA_UNKNOWN` (500).

### 6.5 `PATCH /api/media/assets/[id]`

- **Request:** `{ "kind": "video", "tags": ["week-2", "intro"] }` — at least one of `kind`/`tags`.
- **Success** `200`: `{ "asset": { "…MediaAsset…" } }` — the asset with the merged mapping.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_VALIDATION_FAILED` (400 —
  neither field present, or an unknown kind), `MEDIA_ASSET_NOT_FOUND` (404), `MEDIA_CONFLICT` (409 —
  the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 6.6 `POST /api/media/assets/[id]/complete`

- **Request:** no body. The object is read back via `head`.
- **Success** `200`: `{ "asset": { "…MediaAsset…" } }` — the asset marked `uploaded` with the stored
  size.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_ASSET_NOT_FOUND` (404),
  `MEDIA_OBJECT_MISSING` (404 — the object is absent; the asset is marked `failed` first),
  `MEDIA_CONFLICT` (409 — the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 6.7 `POST /api/media/assets/[id]/upload-url`

- **Request:** no body.
- **Success** `200`: `{ "upload": { "…MediaUploadTicket…" } }` — a fresh presigned `PUT`.
- **Errors:** `AUTH_UNAUTHORIZED` (401), `MEDIA_FORBIDDEN` (403), `MEDIA_ASSET_NOT_FOUND` (404),
  `MEDIA_CONFLICT` (409 — the batch is no longer a draft), `MEDIA_UNKNOWN` (500).

### 6.8 Error codes

New codes, whose executable source of truth is
`src/modules/media/domain/media-errors.ts`:

| Code | Status | Meaning |
| --- | --- | --- |
| `MEDIA_BATCH_NOT_FOUND` | 404 | The batch id is unknown |
| `MEDIA_ASSET_NOT_FOUND` | 404 | The asset id is unknown |
| `MEDIA_FORBIDDEN` | 403 | The caller does not hold the `admin` role |
| `MEDIA_VALIDATION_FAILED` | 400 | The request failed schema validation, exceeded the size ceiling, or carried an invalid status |
| `MEDIA_CONFLICT` | 409 | A non-draft batch was changed, or the `updatedAt` was stale |
| `MEDIA_UPLOAD_INCOMPLETE` | 409 | A publish was attempted while an asset had not finished uploading |
| `MEDIA_OBJECT_MISSING` | 404 | The uploaded object was not found in storage |

`AUTH_UNAUTHORIZED` is the reused envelope code for an unauthenticated request; `MEDIA_UNKNOWN` (500)
is the module's fallback.

## 7. Authorization Model

- **Ingestion is admin-only.** `canManageMedia(roles)` returns `true` only for the `admin` role, and
  every use case asserts it first (`assertCanManage`), so a learner (or a guest) receives
  `MEDIA_FORBIDDEN` (403) regardless of which route they reach. This mirrors `canReviewContent` and
  `canModerate`: ingestion writes to shared infrastructure and publishes assets for the whole
  platform, so it is an administrative capability (§5, §8).
- **Defence in depth.** The edge middleware already covers `/admin/:path*`, so `/admin/upload/**` is
  edge-authenticated; the route **layout** additionally resolves the viewer server-side and renders
  the restricted screen unless `canManageMedia` passes; and the **application** re-checks the rule, so
  the API is safe even if the edge or the layout were bypassed (`ADR-001`).
- **Credentials never leave `infrastructure`.** The R2 account id, keys, bucket, and public base URL
  are read through `resolveR2Config()` **only** inside the R2 driver and the object-store selector. No
  route, page, or client receives a credential; the browser receives only a short-lived presigned URL.
- **Bytes never pass through the application.** The presigned `PUT` sends bytes browser → R2 directly
  (`ADR-003`); the app's only object-storage calls are a signed `HEAD` (verify) and a signed `DELETE`
  (discard). This bounds the app's bandwidth and keeps it stateless with respect to binaries.
- **Presigned URLs are short-lived and single-purpose.** An upload URL expires after
  `MEDIA_UPLOAD_URL_TTL_SECONDS` (default 900 s); the driver's internal verify/delete presigns use a
  60 s window. A URL is scoped to one object key, so it cannot be reused to read another member's or
  another batch's object.
- **Composition root.** The routes resolve the actor with the new
  `app/api/media/media-actor.ts` (reading the access-token cookie through identity's
  `getSessionFromAccessToken`, mirroring `app/api/library/library-actor.ts`), and the pages resolve
  the viewer with the existing `app/community-session.ts`. The `media` module imports identity
  **types only** (`UserRole`) and never a repository.

## 8. Module Placement and Dependencies

```
src/modules/media/
  domain/         media-types.ts        (new: kinds/statuses/entities, the ObjectStore and
                                         MediaRepository ports, MediaStore, actor + input types)
                  media-errors.ts        (new: MEDIA_* codes + MediaError)
                  media-schemas.ts       (new: createBatchSchema, updateAssetSchema)
                  media-config.ts        (new: driver + policy resolvers, resolveR2Config)
                  media-state.ts         (new: classifyContentType, countUploadedAssets,
                                         isBatchPublishable, buildObjectKey)
                  media-authorization.ts (new: canManageMedia — the admin-only gate)
  application/    media-service.ts       (new: createBatch, reissueAssetUpload,
                                         completeAssetUpload, updateAssetMapping, listBatches,
                                         getBatchDetail, publishBatch, discardBatch)
  infrastructure/ media-repository.ts    (new: metadata-repository driver selector)
                  media-store.ts          (new: in-memory metadata repository)
                  postgres-media-repository.ts (new: SQL metadata repository)
                  object-store.ts         (new: object-store driver selector)
                  memory-object-store.ts  (new: in-memory object store + simulateUpload)
                  r2-object-store.ts      (new: R2 driver — presign + verify + remove)
                  sigv4.ts                (new: the hand-rolled SigV4 query-string presigner)
  api/            media-http.ts          (new: response + error shaping)
  ui/             media-status-labels.ts (new: batch/asset/kind label maps)
                  bulk-upload-workbench.tsx (new: the "use client" ingestion island)
app/
  api/media/media-actor.ts               (new: composition-root actor helper)
  api/media/batches/route.ts             (new: GET the register, POST create a batch)
  api/media/batches/[id]/route.ts        (new: GET the detail, PATCH publish/discard)
  api/media/assets/[id]/route.ts         (new: PATCH the mapping)
  api/media/assets/[id]/complete/route.ts    (new: POST verify the upload)
  api/media/assets/[id]/upload-url/route.ts  (new: POST re-issue the presigned PUT)
  admin/upload/layout.tsx                (new: the server-side admin gate)
  admin/upload/page.tsx                  (new: the workbench + register)
  admin/upload/[id]/page.tsx             (new: the per-batch workbench)
  admin/page.tsx                         (change: + an "Ingestion queue" card and a "Bulk Upload" link)
migrations/20261129100000_create_media_tables.cjs   (new: media_batches + media_assets)
```

- **One new module, one new edge.** `media` owns a product concern (binary-asset ingestion), so it is
  a module of its own. Its only dependency is `platform` (the shared Postgres pool config — the same
  single edge every storage module has), so it adds no module-to-module behaviour edge
  ([module-boundaries.md](module-boundaries.md) §5.12, §6).
- **The first outbound-network `infrastructure` driver.** `r2-object-store.ts` is the platform's first
  driver that calls an external service directly (R2's S3-compatible API). It reads its credential
  only in `infrastructure` and satisfies the `ObjectStore` port declared in `domain`, so the layer
  rule holds — `domain` declares the port, `infrastructure` implements it, and `application` depends
  only on the port (`ADR-001` §3).
- **A hand-rolled SigV4 presigner, not an SDK.** `sigv4.ts` is a pure function with an injectable
  `now`, so R2 support adds **no** `@aws-sdk/*` dependency and the presigner is unit-testable against
  a fixed clock. The R2 `S3-compatible` API is what keeps the module vendor-portable (`ADR-003`).
- **The admin pages are composition-root.** `/admin/upload/**` resolves the viewer and calls the
  `media` use cases in `app/**`, exactly as the other console surfaces do; the module never reaches
  into `identity`, `content`, or the console chrome.
- **One client island.** `bulk-upload-workbench.tsx` is the `"use client"` leaf that performs the
  direct `PUT`s and the mapping edits; the two pages stay server components that resolve the viewer and
  the batch and pass serializable props down
  ([server-vs-client-components.md](server-vs-client-components.md) §5).

## 9. Persistence and Migration

New migration `migrations/20261129100000_create_media_tables.cjs` (kebab-case config,
`single-transaction: true`, with a working `down`).

### 9.1 `media_batches` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `owner_id` | `text` | not null (bare id, no foreign key) |
| `label` | `text` | not null |
| `status` | `text` | not null, default `draft` (`draft` \| `published` \| `discarded`) |
| `created_at` | `text` | not null |
| `updated_at` | `text` | not null |
| `published_at` | `text` | nullable (set on publish) |

Index `media_batches_created_at_idx` on `(created_at, id)` to support the register read
(`ORDER BY created_at DESC, id DESC`).

### 9.2 `media_assets` — new table

| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `text` | primary key |
| `batch_id` | `text` | not null, FK → `media_batches(id)` `ON DELETE CASCADE` |
| `filename` | `text` | not null |
| `content_type` | `text` | not null |
| `size_bytes` | `bigint` | not null — the 2 GiB ceiling overflows `integer` |
| `object_key` | `text` | not null |
| `kind` | `text` | not null, default `other` |
| `tags` | `jsonb` | not null, default `[]` |
| `status` | `text` | not null, default `pending` (`pending` \| `uploaded` \| `failed`) |
| `created_at` | `text` | not null |
| `uploaded_at` | `text` | nullable (set on verification) |

**Indexes:**

- `media_assets_batch_id_idx` on `(batch_id, created_at, id)` — the workbench reads a batch's assets in
  upload order (`WHERE batch_id = $1 ORDER BY created_at ASC, id ASC`).
- `media_assets_object_key_uidx` — **unique** on `object_key`: an object key resolves to exactly one
  asset, so a re-run cannot double-register a key (§3, §5).

### 9.3 Persistence and configuration

- **Queries.** `createBatch` inserts the batch and its assets in one transaction (`BEGIN`/`COMMIT`,
  `ROLLBACK` on error). `listBatches` derives the counts in SQL — `count(a.id)` and
  `count(a.id) FILTER (WHERE a.status = 'uploaded')` over a `LEFT JOIN media_assets a ON a.batch_id =
  b.id`, `GROUP BY b.id`, ordered `created_at DESC, id DESC`. `updateBatchIfUnchanged` issues
  `UPDATE media_batches SET … WHERE id = $1 AND updated_at = $8` and reports the write via
  `rowCount` — the optimistic-concurrency guard (§5.3).
- **The in-memory path mirrors the table.** `MediaStore` holds two maps (`batches`, `assets`);
  `createBatch`/`updateAsset` are map writes; `listBatches` sorts newest-created first and attaches
  the derived counts; `listAssetsByBatchId` sorts oldest-first; `updateBatchIfUnchanged` compares the
  stored `updatedAt` before writing. It is cached on `globalThis`
  (`__okkhorMediaStore` / `__okkhorMemoryMediaRepository`) and replaced between tests by
  `resetMediaStoreForTesting()`.
- **The migration rewrites no existing row and adds no table-wide lock beyond the two
  `create table`s** — both are brand-new tables.
- `owner_id` stores a bare member id as `text` with **no cross-table foreign key**, matching
  `author_id`/`recipient_id`; `batch_id` **is** a real foreign key with `ON DELETE CASCADE`, because an
  asset has no meaning without its batch.

**Configuration** (`docs/configuration.md`, `.env.example`):

| Variable | Meaning | Default |
| --- | --- | --- |
| `MEDIA_STORAGE_DRIVER` | `auto \| memory \| postgres` — selects the `media` metadata repository, exactly like the other modules' storage drivers | `auto` |
| `MEDIA_OBJECT_DRIVER` | `auto \| memory \| r2` — selects the object store. `auto` uses memory in tests and whenever R2 is unconfigured, and R2 only when a **complete** R2 configuration is present | `auto` |
| `MEDIA_MAX_UPLOAD_BYTES` | The per-file size ceiling, in bytes; a positive integer, else the default | `2147483648` (2 GiB) |
| `MEDIA_UPLOAD_URL_TTL_SECONDS` | How long a presigned upload URL stays valid, in seconds | `900` |
| `R2_ACCOUNT_ID` | The Cloudflare account id — the S3 endpoint is `https://<id>.r2.cloudflarestorage.com` | — |
| `R2_ACCESS_KEY_ID` | The scoped R2 access key id | — |
| `R2_SECRET_ACCESS_KEY` | The scoped R2 secret | — |
| `R2_BUCKET` | The bucket name | — |
| `R2_PUBLIC_BASE_URL` | Optional CDN base URL for public delivery; trailing slashes are trimmed | — |

- The R2 driver is selected only when `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and
  `R2_BUCKET` are all present (`resolveR2Config()` returns `undefined` otherwise), so an incomplete
  configuration leaves the driver **unselected** rather than failing at request time. Forcing
  `MEDIA_OBJECT_DRIVER=r2` without that complete set fails **fast** with a misconfiguration error.

## 10. What This Does Not Trigger

- **`ADR-005` (Redis)** — no caching or rate limiting; the batch/asset metadata is durable PostgreSQL
  (and an in-memory map in tests) and nothing new is ephemeral.
- **`ADR-006` (Qdrant)** — no semantic search; the register is a recency scan.
- **`ADR-007` (offline)** — ingestion is online-only.
- **`ADR-008`** — no calendar or scheduled behaviour; every transition is operator-driven.
- **`ADR-002` (server-first)** — the workbench is a single client island for the direct-upload flow,
  the minimum the browser must own; the pages stay server components.

Uses only `ADR-004` (PostgreSQL — two new tables) and the object-storage decision `ADR-003` already
accepted (Rollout items 2–4 and 7), plus the already-built identity session.

## 11. Testing Plan (`§7.3`)

- **Unit (domain state):** `classifyContentType` by MIME and by extension fallback (video, image,
  archive, document, `other`); `countUploadedAssets`; `isBatchPublishable`; and `buildObjectKey` — the
  sanitized, collision-free key for two identical filenames and for an all-punctuation name.
- **Unit (schemas):** `createBatchSchema` rejects an empty `files`, an empty filename, a negative
  size, and 201 files; `updateAssetSchema` requires a change and rejects an unknown kind.
- **Unit (config):** the driver resolvers default to `auto` and honour `MEDIA_STORAGE_DRIVER` /
  `MEDIA_OBJECT_DRIVER`; `resolveMediaMaxUploadBytes()` and `resolveMediaUploadUrlTtlSeconds()` return
  their defaults and honour the overrides; `resolveR2Config()` is `undefined` when incomplete and
  trailing-slash-trimmed when complete.
- **Unit (driver selection):** `getObjectStore()` returns the memory store by default (its
  `simulateUpload` present, `publicUrl()` `undefined`); forcing `MEDIA_OBJECT_DRIVER=r2` with an empty
  R2 environment throws a `R2_*` misconfiguration error; `getMediaRepository().listBatches()` starts
  empty.
- **Unit (SigV4):** `presignS3Url` produces the standard R2 query parameters against a fixed `now`
  (`X-Amz-Credential=…/<date>/auto/s3/aws4_request`, `X-Amz-Expires`, `X-Amz-Security-Token` absent)
  and a 64-hex `X-Amz-Signature`, deterministically.
- **Unit (service):** a learner is refused (`MEDIA_FORBIDDEN`, 403); `createBatch` returns a draft
  batch with one ticket per file and `memory://` URLs; an oversized file (`MEDIA_MAX_UPLOAD_BYTES`) and
  an empty batch fail `MEDIA_VALIDATION_FAILED`; `completeAssetUpload` marks an asset `uploaded` with
  the stored size after `simulateUpload`, and `MEDIA_OBJECT_MISSING` (404, marking the asset `failed`)
  when the object is absent; `reissueAssetUpload` returns a ticket; `updateAssetMapping` merges
  kind/tags; `listBatches` reports the derived counts; `publishBatch` refuses an incomplete batch
  (`MEDIA_UPLOAD_INCOMPLETE`, 409) and then publishes, and both `publishBatch` and `discardBatch`
  refuse a stale `updatedAt` (`MEDIA_CONFLICT`, 409); `discardBatch` removes the objects;
  `getBatchDetail`/`updateAssetMapping` on an unknown id raise `MEDIA_BATCH_NOT_FOUND` /
  `MEDIA_ASSET_NOT_FOUND`.
- **Integration (routes):** `401` unauthenticated and `403` for a learner on every endpoint; `201`
  create with one ticket per file; `400` on an empty batch; list + read-by-id + `404` on an unknown
  batch; verify → edit the mapping → re-issue a ticket; `MEDIA_OBJECT_MISSING` (404); the
  publish-unverified (`409`) then publish happy path; `400` when `updatedAt` is missing and `400` for
  a status other than `published`/`discarded`.
- **Integration (pages):** the `/admin/upload` layout is gated for a learner (no workbench, a
  restricted notice); the register lists batches with status chips and `verified/total` counts and the
  five figures; the empty-register message renders; the detail page resumes the workbench
  (`clip.mp4` "Ready", `scan.png` "Failed" with an "Upload file" retry, "Review and Publish"
  disabled) and `notFound()`s an unknown batch.
- **Integration (migration):** the `up`/`down` sequence against a stub `pgm` — both tables, the three
  indexes, the `bigint` size column, the `jsonb` tags column with a `[]` default, and the unique
  `object_key` index with its `down`.
- **Manual:** run with `MEDIA_STORAGE_DRIVER=memory` and `MEDIA_OBJECT_DRIVER=memory`; as an admin
  create a batch, confirm the workbench states that object storage is unconfigured (the memory URL is
  not storable), edit the mapping, publish what verifies, and discard the rest; then configure a real
  R2 bucket and confirm a batch uploads, verifies, and publishes through presigned URLs without the
  bytes passing through the app.

## 12. Risks and Mitigations

| Risk | Level | Mitigation |
| --- | --- | --- |
| **R2 credentials leak** to the browser or a response | **High** | Credentials are read only through `resolveR2Config()` inside the R2 driver and the object-store selector; the browser receives only a short-lived presigned URL, and no route or page returns a credential (§7); a test asserts the selectors' behaviour |
| The application ends up **proxying binary bytes** | **High** | The upload is a presigned `PUT` the browser sends **directly** to R2 (`ADR-003`); the app's only object calls are signed `HEAD`/`DELETE`. No route accepts a file body, so a byte-proxy is structurally impossible (§7, §8) |
| A **stalled or lost upload** corrupts a batch | Medium | An asset that fails verification is marked `failed` (not left ambiguous) and can be retried in place with a re-issued presigned `PUT`; a batch is publishable only when **every** asset is `uploaded` (`MEDIA_UPLOAD_INCOMPLETE`, 409) (§3, §5) |
| A **stale write** silently overwrites a batch changed elsewhere | Medium | `updateBatchIfUnchanged` compares the client's last-read `updatedAt` and returns `false` on a race, surfacing `MEDIA_CONFLICT` (409) — the same optimistic-concurrency contract the content and sessions modules use (§5.3, §9.3) |
| A **non-admin** reaches ingestion | **High** | Three layers: the edge middleware (`/admin/:path*`), the route layout's server-side `canManageMedia` gate, and the application's `assertCanManage` in every use case; the API returns `MEDIA_FORBIDDEN` (403) even if the outer two were bypassed (§7) |
| **Two assets collide** on one object key | Low | The key is built from `<batchId>/<assetId>`, which are UUIDs, so filenames cannot collide, and the unique index on `object_key` rejects a duplicate outright (§5, §9.2) |
| A **2 GiB file overflows** `integer` | Low | `size_bytes` is `bigint`; the migration test asserts the column type (§9.2, §11) |
| A **large file** is uploaded in one `PUT` with no resume | Medium | Accepted this slice (§4): each file is one presigned `PUT`; a multipart/resumable flow is a documented follow-up. The per-file ceiling (`MEDIA_MAX_UPLOAD_BYTES`) bounds a single request |
| A **discarded batch leaks** its objects in storage | Medium | `discardBatch` best-effort removes every object **after** the lifecycle write commits (a missing object is not an error); a full retention/pruning job is deferred (§4, §9) |
| **Uploaded bytes are never inspected** | Medium | Accepted this slice (§4): the platform validates the declared type/size and verifies the object exists; antivirus/content scanning and server-side metadata extraction are documented follow-ups |
| A new module adds cross-module coupling or a cycle | Low | `media` depends only on `platform` (the leaf) and imports identity **types only**; the admin pages are composition-root, so no module reaches into another (§8; [module-boundaries.md](module-boundaries.md) §8) |
| The **R2 driver is a new outbound dependency** that can fail | Medium | The driver is selected only when fully configured; a `HEAD`/`DELETE` failure surfaces as a bounded error rather than corrupting the batch; `auto` degrades to the memory driver when R2 is unconfigured, so the slice is usable (and testable) without a bucket (§9.3) |

## 13. Resolved Decisions

> The product decisions below were confirmed with the owner before this note was merged; this is the
> resolved form of the Definition of Ready.

1. **Full media ingestion, storage-backed — the Stitch workbench made real.** The slice builds the
   object-storage boundary `ADR-003` accepted plus the `/admin/upload` workbench, so the Stitch "Bulk
   Upload & Ingestion" screen is honoured rather than approximated (§1).
2. **A new `media` module owns ingestion.** Asset ingestion is a product concern, so it is its own
   module (domain → application → infrastructure → api → ui) with `platform` as its only dependency,
   rather than widening `platform` (which stays the domain-free leaf) or an existing domain (§8).
3. **Bytes go direct to storage through presigned URLs.** The application issues presigned `PUT`s and
   verifies objects; it never proxies bytes (`ADR-003`). This is the decision that keeps the monolith
   stateless with respect to binaries (§7, §8).
4. **The R2 driver signs URLs with the platform's own SigV4 implementation.** No `@aws-sdk/*`
   dependency is added; `sigv4.ts` is a pure, clock-injectable function, and the R2 `S3-compatible`
   API keeps the module vendor-portable (`ADR-003`) (§8, §9.3).
5. **A memory object driver is the dev/test strategy.** `ADR-003` Rollout item 7 (a local/test
   strategy so development does not depend on production buckets): the memory driver keeps only
   metadata and offers `simulateUpload`, so the full flow is tested without a bucket, and the
   workbench states plainly when storage is unconfigured rather than pretending (§3, §5.2, §9.3).
6. **Assets are batch-scoped; a batch is publishable only when fully verified.** The unit the operator
   works on is the batch; publishing requires at least one asset and **every** asset `uploaded`, and
   `published`/`discarded` are terminal (§3, §5.3).
7. **Mapping (kind + tags) is editable while the batch is a draft.** The classifier pre-fills the kind;
   the operator corrects it and adds tags; the edits are guarded by the batch's status and refused
   once the batch is no longer a draft (§3, §5.1).
8. **Publish and discard are optimistic.** Both carry the client's last-read `updatedAt`, and a stale
   write is refused with `MEDIA_CONFLICT` (409) — the platform's established concurrency contract
   (§5.3, §9.3).
9. **Ingestion is admin-only.** `canManageMedia` mirrors `canReviewContent`/`canModerate`, enforced at
   the edge, the layout, and the application (§7).
10. **Transcoding, CDN delivery, a media library, and retention stay deferred.** `ADR-003` names an
    `FFmpeg` pipeline and CDN/Workers edge signing; this slice implements the storage boundary and the
    upload flow only, and records the follow-ups (§4, §10).

## 14. Definition of Done (`§7.3`)

This slice is done only when: the acceptance criteria in §3 all pass; code is merged via PR;
unit/integration/component tests are added; [api-contracts.md](api-contracts.md) (the seven
`/api/media/**` endpoints and the new `MEDIA_*` codes), [data-models.md](data-models.md) (the `media`
types, the `media_batches`/`media_assets` tables, the repository/store, the two driver selectors, and
the media + R2 variables), [module-boundaries.md](module-boundaries.md) (the new module §5.12, its
single `platform` edge, and the new dependency-edge bullet),
[system-overview.md](system-overview.md) (the module map, the `/admin/upload` surface, the runtime
topology's object-storage boundary, and `ADR-003` now realised),
[server-vs-client-components.md](server-vs-client-components.md) (the `bulk-upload-workbench.tsx`
island), [configuration.md](../configuration.md) and [.env.example](../../.env.example) (the media +
R2 variables), `ADR-003` (its Rollout items 2–4 and 7 annotated as realised by this slice), and the
[index](README.md) entry are updated; the `/admin` hub carries the ingestion entry; the migration is
added with a working `down`; and the slice status plus the index entry are flipped to `Implemented`.

## 15. Recommended Implementation Order

On acceptance: migration (create `media_batches` and `media_assets`) → media domain (the
kinds/statuses/entities and the `ObjectStore`/`MediaRepository` ports → `MediaError` and the `MEDIA_*`
codes → `media-state.ts` → `media-schemas.ts` → `media-config.ts` → `media-authorization.ts`) →
infrastructure (the memory object store → `sigv4.ts` → the R2 object store → the object-store
selector → the in-memory metadata repository → the PostgreSQL repository → the metadata-repository
selector) → application (`createBatch` with the presign fan-out → `completeAssetUpload` →
`reissueAssetUpload` → `updateAssetMapping` → `listBatches`/`getBatchDetail` → `publishBatch` and
`discardBatch` with the optimistic guard) → the routes (`/api/media/batches`,
`/api/media/batches/[id]`, `/api/media/assets/[id]`, `/api/media/assets/[id]/complete`,
`/api/media/assets/[id]/upload-url`) with the actor helper → `/admin/upload` (the layout gate, the
register + workbench, and the detail page) → the `/admin` entry → tests → docs update. Follow the
order used by the content-authoring and journal-club-sessions slices
([content-authoring-slice.md](content-authoring-slice.md) §15,
[journal-club-sessions-slice.md](journal-club-sessions-slice.md) §15).
