import { NextRequest } from "next/server";

import { searchErrorResponse, searchJson } from "@/src/modules/search/api/search-http";
import { search } from "@/src/modules/search/application/search-service";

export const runtime = "nodejs";

/** Reads a query parameter, treating a blank value as absent. */
function readParam(params: URLSearchParams, key: string): string | undefined {
  const value = params.get(key);

  return value && value.trim() ? value : undefined;
}

/**
 * Public read-only archive search endpoint for unauthenticated visitors on `/`, `/archive`, and
 * `/scholars`. Always forces `kind: "research"` so only published monographs are searched (never
 * community threads, drafts, or private member data).
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const result = await search({
      q: readParam(params, "q"),
      kind: "research",
      tag: readParam(params, "tag"),
      author: readParam(params, "author"),
      sort: readParam(params, "sort"),
      limit: readParam(params, "limit"),
    });

    return searchJson(result);
  } catch (error) {
    return searchErrorResponse(error, request);
  }
}
