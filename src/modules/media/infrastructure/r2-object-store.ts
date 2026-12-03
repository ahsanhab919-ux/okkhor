import { MediaError } from "@/src/modules/media/domain/media-errors";
import { type R2Config } from "@/src/modules/media/domain/media-config";
import type { ObjectStore, PresignedUploadInput, PresignedUrl } from "@/src/modules/media/domain/media-types";

import { logMediaEvent } from "./media-log";
import { presignS3Url } from "./sigv4";

/** How long the short-lived verification/delete presigns stay valid. */
const OPERATION_URL_TTL_SECONDS = 60;

/** R2's S3-compatible API signs against the `auto` region. */
const R2_REGION = "auto";

/** Bounded so a hung R2 connection can never pin a request until the platform kills it (`G3`). */
const R2_OPERATION_TIMEOUT_MS = 5000;
/** Idempotent reads retry once more; a second failure surfaces (`D5`). Writes never retry. */
const R2_MAX_RETRIES = 2;
/** Exponential backoff between retries: 200 ms, then 400 ms. */
const R2_RETRY_BASE_MS = 200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs one S3 call under an `AbortController` timeout. When `retry` is set (idempotent reads), a
 * network failure or a 5xx is retried up to `R2_MAX_RETRIES` with backoff, logging each attempt as
 * `r2_retry` (or `r2_timeout` when the abort fired). A timeout or an exhausted retry throws
 * `MediaError(MEDIA_DELIVERY_UNAVAILABLE)`, which the broker's fault boundary turns into a
 * controlled 503 (`§4.2`). Presigning stays local and synchronous — it needs no timeout.
 */
async function fetchWithBoundary(
  url: string,
  init: RequestInit,
  options: { operation: string; retry: boolean },
): Promise<Response> {
  const maxAttempts = options.retry ? R2_MAX_RETRIES : 1;

  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), R2_OPERATION_TIMEOUT_MS);
    const lastAttempt = attempt >= maxAttempts;

    try {
      const response = await fetch(url, { ...init, signal: controller.signal });

      if (!lastAttempt && response.status >= 500) {
        logMediaEvent("r2_retry", { operation: options.operation, attempt, status: response.status });
        await sleep(R2_RETRY_BASE_MS * 2 ** (attempt - 1));
        continue;
      }

      return response;
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";

      logMediaEvent(timedOut ? "r2_timeout" : "r2_retry", {
        operation: options.operation,
        attempt,
        level: lastAttempt ? "error" : "warn",
      });

      if (lastAttempt) {
        throw new MediaError(
          `R2 ${options.operation} failed: ${error instanceof Error ? error.message : String(error)}`,
          "MEDIA_DELIVERY_UNAVAILABLE",
          503,
        );
      }

      await sleep(R2_RETRY_BASE_MS * 2 ** (attempt - 1));
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * The R2 object store (`ADR-003`): bytes go browser ↔ R2 through presigned URLs; the application
 * only signs URLs and verifies object metadata. It reaches R2 through its S3-compatible API using
 * the hand-rolled SigV4 presigner, so no S3 SDK is pulled in.
 */
export function createR2ObjectStore(config: R2Config): ObjectStore {
  const endpoint = `https://${config.accountId}.r2.cloudflarestorage.com`;

  function presign(
    method: "GET" | "PUT" | "HEAD" | "DELETE",
    key: string,
    expiresInSeconds: number,
    contentType?: string,
  ): string {
    return presignS3Url({
      method,
      endpoint,
      bucket: config.bucket,
      key,
      region: R2_REGION,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      expiresInSeconds,
      contentType,
    });
  }

  return {
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return {
        url: presign("PUT", input.key, input.expiresInSeconds, input.contentType),
        expiresIn: input.expiresInSeconds,
      };
    },
    async presignGet(key, expiresInSeconds) {
      return { url: presign("GET", key, expiresInSeconds), expiresIn: expiresInSeconds };
    },
    async getObject(key) {
      const response = await fetchWithBoundary(
        presign("GET", key, OPERATION_URL_TTL_SECONDS),
        { method: "GET" },
        { operation: "getObject", retry: true },
      );

      if (response.status === 404) {
        return undefined;
      }

      if (!response.ok) {
        throw new Error(`R2 could not read the object (status ${response.status}).`);
      }

      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        contentType: response.headers.get("content-type") ?? "application/octet-stream",
      };
    },
    async putObject(key, bytes, contentType, cacheControl) {
      const headers: Record<string, string> = { "content-type": contentType };

      if (cacheControl) {
        headers["cache-control"] = cacheControl;
      }

      const response = await fetchWithBoundary(
        presign("PUT", key, OPERATION_URL_TTL_SECONDS, contentType),
        {
          method: "PUT",
          headers,
          // `Uint8Array` is accepted at runtime (Node/undici); the DOM `BodyInit` type is narrower.
          body: bytes as unknown as BodyInit,
        },
        { operation: "putObject", retry: false },
      );

      if (!response.ok) {
        throw new Error(`R2 could not write the object (status ${response.status}).`);
      }
    },
    async head(key) {
      const response = await fetchWithBoundary(
        presign("HEAD", key, OPERATION_URL_TTL_SECONDS),
        { method: "HEAD" },
        { operation: "head", retry: true },
      );

      if (response.status === 404) {
        return undefined;
      }

      if (!response.ok) {
        throw new Error(`R2 could not read the object metadata (status ${response.status}).`);
      }

      const length = Number.parseInt(response.headers.get("content-length") ?? "", 10);

      return { sizeBytes: Number.isFinite(length) ? length : 0 };
    },
    async remove(key) {
      const response = await fetchWithBoundary(
        presign("DELETE", key, OPERATION_URL_TTL_SECONDS),
        { method: "DELETE" },
        { operation: "remove", retry: false },
      );

      if (!response.ok && response.status !== 404) {
        throw new Error(`R2 could not remove the object (status ${response.status}).`);
      }
    },
  };
}
