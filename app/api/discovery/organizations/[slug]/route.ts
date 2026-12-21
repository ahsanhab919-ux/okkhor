import { NextResponse } from "next/server";

import { getOrganizationDetailBySlug } from "@/src/modules/discovery/infrastructure/discovery-store";

export const runtime = "nodejs";

/** Public Company or University research landing payload (includes non-affiliation disclaimer). */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const detail = await getOrganizationDetailBySlug(slug);
  if (!detail) {
    return NextResponse.json(
      { error: { code: "ORGANIZATION_NOT_FOUND", message: "Organization not found." } },
      { status: 404 },
    );
  }
  return NextResponse.json(detail, {
    status: 200,
    headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" },
  });
}
