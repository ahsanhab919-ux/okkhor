import { NextRequest, NextResponse } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import { ACCESS_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { renderMetrics } from "@/src/modules/platform/infrastructure/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * `GET /api/metrics` — the in-process counters and gauges as JSON, for a deploy smoke test and an
 * operator (`docs/archive/superpowers/specs/2026-12-07-transactional-outbox-design.md` §9).
 *
 * Administrator only: the numbers are operational (event names, backlog and job counts), so the
 * route resolves the actor from the access-token cookie and requires the `admin` role, exactly like
 * the other admin API surfaces (ADR-011 — application-layer authorization is authoritative).
 */
export async function GET(request: NextRequest): Promise<Response> {
  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  if (!token) {
    return NextResponse.json(
      { error: { code: "AUTH_UNAUTHORIZED", message: "Authentication is required." } },
      { status: 401 },
    );
  }

  let roles: string[];

  try {
    const session = await getSessionFromAccessToken(token);
    roles = session.user.roles;
  } catch {
    return NextResponse.json(
      { error: { code: "AUTH_UNAUTHORIZED", message: "Authentication is required." } },
      { status: 401 },
    );
  }

  if (!roles.includes("admin")) {
    return NextResponse.json(
      { error: { code: "AUTH_FORBIDDEN", message: "Administrator role is required." } },
      { status: 403 },
    );
  }

  const { counters, gauges } = renderMetrics();

  return NextResponse.json(
    { counters, gauges },
    { headers: { "Cache-Control": "no-store" } },
  );
}
