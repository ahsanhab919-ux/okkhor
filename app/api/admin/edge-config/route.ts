import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { hasScope, isOwner, isStaff } from "@/src/modules/identity/domain/staff-authorization";
import {
  purgeCloudflareEdgeCache,
  readEdgeConfig,
  writeEdgeConfig,
  type EdgeFeatureFlags,
} from "@/src/modules/platform/infrastructure/cloudflare-edge-config";

export const runtime = "nodejs";

async function requireSettingsAdmin(request: NextRequest) {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!ownerToken && !accessToken) {
    throw new AuthError("Authentication is required.", "AUTH_UNAUTHORIZED", 401);
  }
  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      if (isStaff(session.claims) && hasScope(session.claims, "settings-admin")) {
        return session;
      }
    } catch {
      // try next cookie
    }
  }
  throw new AuthError("You do not have permission to manage edge configuration.", "AUTH_FORBIDDEN", 403);
}

/** Read live Cloudflare Workers KV (`OKKHOR_EDGE_CONFIG`) maintenance mode and feature flags. */
export async function GET(request: NextRequest) {
  try {
    await requireSettingsAdmin(request);
    const config = await readEdgeConfig();
    return NextResponse.json({ config }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return NextResponse.json(
      { error: { code: "EDGE_CONFIG_READ_FAILED", message: "Could not read edge configuration." } },
      { status: 502 },
    );
  }
}

/** Update Cloudflare Workers KV (`OKKHOR_EDGE_CONFIG`). Maintenance mode requires Owner privileges. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireSettingsAdmin(request);
    const body = (await request.json().catch(() => null)) as {
      maintenanceMode?: boolean;
      featureFlags?: Partial<EdgeFeatureFlags>;
    } | null;

    if (!body || (typeof body.maintenanceMode !== "boolean" && !body.featureFlags)) {
      return NextResponse.json(
        { error: { code: "VALIDATION_FAILED", message: "Provide maintenanceMode or featureFlags." } },
        { status: 400 },
      );
    }

    if (typeof body.maintenanceMode === "boolean" && !isOwner(session.claims)) {
      throw new AuthError(
        "Only the platform owner can toggle edge maintenance mode.",
        "AUTH_FORBIDDEN",
        403,
      );
    }

    const config = await writeEdgeConfig({
      maintenanceMode: body.maintenanceMode,
      featureFlags: body.featureFlags,
    });

    return NextResponse.json({ config }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    const message = error instanceof Error ? error.message : "Could not update edge configuration.";
    return NextResponse.json(
      { error: { code: "EDGE_CONFIG_WRITE_FAILED", message } },
      { status: 502 },
    );
  }
}

/** Flush Cloudflare zone edge cache immediately after publishing major Watch updates. */
export async function POST(request: NextRequest) {
  try {
    await requireSettingsAdmin(request);
    await purgeCloudflareEdgeCache();
    return NextResponse.json(
      { ok: true, purgedAt: new Date().toISOString() },
      { status: 200, headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    const message = error instanceof Error ? error.message : "Could not purge Cloudflare edge cache.";
    return NextResponse.json(
      { error: { code: "EDGE_CACHE_PURGE_FAILED", message } },
      { status: 502 },
    );
  }
}
