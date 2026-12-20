import { NextResponse } from "next/server";

import { getSeriesDetailBySlug } from "@/src/modules/discovery/infrastructure/discovery-store";

export const runtime = "nodejs";

/** Public Series detail payload with ordered seasons and episodes. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const detail = await getSeriesDetailBySlug(slug);
  if (!detail) {
    return NextResponse.json(
      { error: { code: "SERIES_NOT_FOUND", message: "Series not found." } },
      { status: 404 },
    );
  }
  return NextResponse.json(detail, {
    status: 200,
    headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" },
  });
}
