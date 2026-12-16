import type { NextRequest } from "next/server";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { libraryErrorResponse, libraryJson } from "@/src/modules/library/api/library-http";
import { countSavedItems, listSavedItems } from "@/src/modules/library/application/library-service";

import { resolveLibraryActor } from "./library-actor";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveLibraryActor(request);
    const limitParam = request.nextUrl.searchParams.get("limit");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    const saves = await listSavedItems(actor, { limit });
    const [items, total] = await Promise.all([
      getPublishedItemsByIds(saves.map((save) => save.itemId)),
      // The exact saved count, independent of the returned page — `total` is the size of the whole
      // collection, not the page length (`library-slice.md` §6.1).
      countSavedItems(actor),
    ]);
    const byId = new Map(items.map((item) => [item.id, item]));
    const entries = saves.flatMap((save) => {
      const item = byId.get(save.itemId);

      return item ? [{ item, savedAt: save.savedAt }] : [];
    });

    return libraryJson({ items: entries, total });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return libraryErrorResponse(error, request);
  }
}
