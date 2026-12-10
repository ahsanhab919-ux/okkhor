import type { NextRequest } from "next/server";

import { getPublishedItemsByIds } from "@/src/modules/content/application/content-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { libraryErrorResponse, libraryJson } from "@/src/modules/library/api/library-http";
import {
  listSavedItems,
  parseSaveItemInput,
  saveItem,
} from "@/src/modules/library/application/library-service";
import { LibraryError } from "@/src/modules/library/domain/library-errors";

import { resolveLibraryActor } from "../library-actor";

export const runtime = "nodejs";

/**
 * The caller's saved item ids — the authorized, uncached read the `WatchScreen` island seeds itself
 * with (`cacheable-public-surface.md` §7.3). Anonymous callers get a 401, which the island reads as
 * "not signed in" rather than as an error.
 */
export async function GET(request: NextRequest) {
  try {
    const actor = await resolveLibraryActor(request);
    const saved = await listSavedItems(actor);

    return Response.json(
      { items: saved.map((row) => row.itemId) },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    throw error;
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveLibraryActor(request);
    const body = await request.json();
    const { itemId } = parseSaveItemInput(body);
    // The published check is a composition-root concern: validate the save target through content
    // before writing, so a draft or unknown item is never reachable through a save.
    const published = await getPublishedItemsByIds([itemId]);

    if (published.length === 0) {
      throw new LibraryError("The research item was not found.", "LIBRARY_ITEM_NOT_FOUND", 404);
    }

    const { item, created } = await saveItem(actor, { itemId });

    return libraryJson({ item }, { status: created ? 201 : 200 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return libraryErrorResponse(error, request);
  }
}
