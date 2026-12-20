import { NextResponse } from "next/server";

import { getWatchDiscoveryCatalog } from "@/src/modules/discovery/infrastructure/discovery-store";

export const runtime = "nodejs";

/** Public Watch discovery catalog: section ordering, collections, organizations, series, and assignments. */
export async function GET() {
  const catalog = await getWatchDiscoveryCatalog();
  return NextResponse.json(catalog, {
    status: 200,
    headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" },
  });
}
