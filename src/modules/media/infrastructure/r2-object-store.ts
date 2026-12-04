import { type R2Config } from "@/src/modules/media/domain/media-config";
import type { ObjectStore, PresignedUploadInput, PresignedUrl } from "@/src/modules/media/domain/media-types";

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
      const response = await fetch(presign("GET", key, OPERATION_URL_TTL_SECONDS), { method: "GET" });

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
    async putObject(key, bytes, contentType) {
      const response = await fetch(presign("PUT", key, OPERATION_URL_TTL_SECONDS, contentType), {
        method: "PUT",
        headers: { "content-type": contentType },
        // `Uint8Array` is accepted at runtime (Node/undici); the DOM `BodyInit` type is narrower.
        body: bytes as unknown as BodyInit,
      });

      if (!response.ok) {
        throw new Error(`R2 could not write the object (status ${response.status}).`);
      }
    },
    async head(key) {
      const response = await fetch(presign("HEAD", key, OPERATION_URL_TTL_SECONDS), { method: "HEAD" });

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
      const response = await fetch(presign("DELETE", key, OPERATION_URL_TTL_SECONDS), { method: "DELETE" });

      if (!response.ok && response.status !== 404) {
        throw new Error(`R2 could not remove the object (status ${response.status}).`);
      }
    },
    publicUrl(key) {
      return config.publicBaseUrl ? `${config.publicBaseUrl}/${key}` : undefined;
    },
  };
}
