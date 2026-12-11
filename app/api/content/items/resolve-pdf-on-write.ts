import type { ContentAuthor } from "@/src/modules/content/domain/content-types";
import { resolveLinkableAsset } from "@/src/modules/media/application/media-service";

/**
 * Composition-root helper (lives in `app/**`): it owns the ordering of the media-asset resolution
 * versus the content write, the same parent-then-child sequencing `resolve-video-on-write.ts` uses
 * for episodes. The content module never imports media, and media never imports content; they meet
 * only here, per `ADR-001` and module-boundaries §6 rule 4.
 *
 * A client's only PDF input is `paperPdfAssetId`. This helper resolves that asset through media's
 * ownership gate — an administrator reaches any asset, everyone else only the assets whose owning
 * batch they own — so a scholar can never attach another scholar's PDF to their research item. The
 * server-canonical asset id is written back into the payload, so no unchecked client value enters
 * the store.
 */
function readPaperPdfAssetId(body: unknown): string | undefined {
  if (!body || typeof body !== "object") {
    return undefined;
  }

  const value = (body as Record<string, unknown>).paperPdfAssetId;

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Resolves the payload's optional `paperPdfAssetId` into an ownership-checked asset id and returns
 * the payload with that canonical id, or the payload unchanged when it names no asset (which also
 * covers a deliberate clear with an empty string). Throws a `MediaError` (403 for a foreign asset,
 * 404 for an unknown one, 409 for an unfinished upload, 400 for a non-document asset) when the link
 * cannot be validated.
 */
export async function resolvePaperPdfOnWrite(
  actor: ContentAuthor,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const paperPdfAssetId = readPaperPdfAssetId(body);

  if (!paperPdfAssetId) {
    return body;
  }

  const asset = await resolveLinkableAsset(actor, paperPdfAssetId, "document");

  return { ...body, paperPdfAssetId: asset.id };
}
