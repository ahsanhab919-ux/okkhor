import type { NextRequest } from "next/server";

import { contentErrorResponse, contentJson } from "@/src/modules/content/api/content-http";
import {
  getRecommendationsForItem,
  parseRecommendationQuery,
} from "@/src/modules/content/application/content-service";

export const runtime = "nodejs";

/**
 * Public similar-items read: the existing tag-affinity rail for one published item. **No auth** —
 * the ranker reads only the published surface, so every caller gets the same body, which makes it
 * safe to cache publicly. The body is a deliberate projection of `ResearchItem` so internal fields
 * (`status`, `reviewNote`, `reviewedBy`, …) can never ride along by accident.
 *
 * An unknown or unpublished id returns `{ items: [] }` with a 200, matching what the service already
 * returns, so the CDN caches the negative result too rather than repeating the work behind a 404.
 *
 * `Cache-Control: public, s-maxage=300, stale-while-revalidate=600` is the first `s-maxage` API
 * route in `app/api`: a JSON read with no page to hang a cache tag on is best served by a CDN
 * directive. No rate limit, consistent with the existing public `app/api/archive/search/route.ts`.
 */
export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const query = parseRecommendationQuery({
      itemId: params.get("itemId") ?? "",
      limit: params.get("limit") ?? undefined,
    });

    const items = await getRecommendationsForItem(query.itemId, { limit: query.limit });

    return contentJson(
      {
        items: items.map((item) => ({
          id: item.id,
          title: item.title,
          abstract: item.abstract,
          tags: item.tags,
          authorId: item.authorId,
          publishedAt: item.publishedAt,
        })),
      },
      { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (error) {
    return contentErrorResponse(error, request);
  }
}
