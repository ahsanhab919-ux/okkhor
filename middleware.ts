import type { NextRequest } from "next/server";

import { EDGE_FILTERS } from "@/src/modules/gateway/application/edge-filters";
import { runEdgePipeline } from "@/src/modules/gateway/application/edge-pipeline";
import { toEdgeContext, toNextResponse } from "@/src/modules/gateway/infrastructure/next-edge-adapter";

export async function middleware(request: NextRequest) {
  const ctx = toEdgeContext(request);
  const outcome = await runEdgePipeline(ctx, EDGE_FILTERS);

  return toNextResponse(ctx, outcome);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|txt|woff|woff2|mp4|vtt|srt|wav|m4a)$).*)",
  ],
};
