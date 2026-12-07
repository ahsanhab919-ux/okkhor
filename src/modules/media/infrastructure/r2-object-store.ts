import { type R2Config } from "@/src/modules/media/domain/media-config";
import type { ObjectStore, PresignedUploadInput, PresignedUrl } from "@/src/modules/media/domain/media-types";
import { DEPENDENCY_POLICIES } from "@/src/modules/platform/resilience/application/policies";
import { withResilience } from "@/src/modules/platform/resilience/application/resilience";
import { DependencyRejected } from "@/src/modules/platform/resilience/domain/dependency-policy";

import { presignS3Url } from "./sigv4";

/** How long the short-lived verification/delete presigns stay valid. */
const OPERATION_URL_TTL_SECONDS = 60;

/** R2's S3-compatible API signs against the `auto` region. */
const R2_REGION = "auto";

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
    contentDisposition?: string,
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
      contentDisposition,
    });
  }

  return {
    async presignPut(input: PresignedUploadInput): Promise<PresignedUrl> {
      return {
        url: presign(
          "PUT",
          input.key,
          input.expiresInSeconds,
          input.contentType,
          input.contentDisposition,
        ),
        expiresIn: input.expiresInSeconds,
      };
    },
    async presignGet(key, expiresInSeconds) {
      return { url: presign("GET", key, expiresInSeconds), expiresIn: expiresInSeconds };
    },
    async getObject(key) {
      // A 404 is a domain outcome (the object is simply absent), not a failure, so the invoke
      // returns `undefined` rather than throwing — only a real non-2xx becomes `rejected`
      // (plan §1120). `withResilience` owns the timeout, breaker, and bulkhead.
      const outcome = await withResilience(DEPENDENCY_POLICIES.r2, async (signal) => {
        const response = await fetch(presign("GET", key, OPERATION_URL_TTL_SECONDS), {
          method: "GET",
          signal,
        });

        if (response.status === 404) {
          return undefined;
        }

        if (!response.ok) {
          throw new DependencyRejected(`R2 could not read the object (status ${response.status}).`);
        }

        return {
          bytes: new Uint8Array(await response.arrayBuffer()),
          contentType: response.headers.get("content-type") ?? "application/octet-stream",
        };
      });

      if (!outcome.ok) {
        throw new Error(outcome.detail ?? `R2 could not read the object (${outcome.reason}).`);
      }

      return outcome.value;
    },
    async putObject(key, bytes, contentType) {
      const outcome = await withResilience(DEPENDENCY_POLICIES.r2, async (signal) => {
        const response = await fetch(presign("PUT", key, OPERATION_URL_TTL_SECONDS, contentType), {
          method: "PUT",
          headers: { "content-type": contentType },
          signal,
          // `Uint8Array` is accepted at runtime (Node/undici); the DOM `BodyInit` type is narrower.
          body: bytes as unknown as BodyInit,
        });

        if (!response.ok) {
          throw new DependencyRejected(`R2 could not write the object (status ${response.status}).`);
        }
      });

      if (!outcome.ok) {
        throw new Error(outcome.detail ?? `R2 could not write the object (${outcome.reason}).`);
      }
    },
    async head(key) {
      const outcome = await withResilience(DEPENDENCY_POLICIES.r2, async (signal) => {
        const response = await fetch(presign("HEAD", key, OPERATION_URL_TTL_SECONDS), {
          method: "HEAD",
          signal,
        });

        if (response.status === 404) {
          return undefined;
        }

        if (!response.ok) {
          throw new DependencyRejected(`R2 could not read the object metadata (status ${response.status}).`);
        }

        const length = Number.parseInt(response.headers.get("content-length") ?? "", 10);

        return { sizeBytes: Number.isFinite(length) ? length : 0 };
      });

      if (!outcome.ok) {
        throw new Error(outcome.detail ?? `R2 could not read the object metadata (${outcome.reason}).`);
      }

      return outcome.value;
    },
    async remove(key) {
      const outcome = await withResilience(DEPENDENCY_POLICIES.r2, async (signal) => {
        const response = await fetch(presign("DELETE", key, OPERATION_URL_TTL_SECONDS), {
          method: "DELETE",
          signal,
        });

        if (!response.ok && response.status !== 404) {
          throw new DependencyRejected(`R2 could not remove the object (status ${response.status}).`);
        }
      });

      if (!outcome.ok) {
        throw new Error(outcome.detail ?? `R2 could not remove the object (${outcome.reason}).`);
      }
    },
    publicUrl(key) {
      return config.publicBaseUrl ? `${config.publicBaseUrl}/${key}` : undefined;
    },
  };
}
