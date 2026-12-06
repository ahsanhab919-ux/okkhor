import { NextRequest } from "next/server";

import { communityErrorResponse, communityJson } from "@/src/modules/community/api/community-http";
import { createThread, listThreads } from "@/src/modules/community/application/community-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { resolveCommunityActor } from "../community-actor";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await resolveCommunityActor(request);

    const limitParam = request.nextUrl.searchParams.get("limit");
    const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;
    const sortParam = request.nextUrl.searchParams.get("sort");
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined;
    // An unrecognised `sort` falls back to the service default (`newest`) rather than erroring.
    const sort =
      sortParam === "newest" || sortParam === "top" || sortParam === "trending" ? sortParam : undefined;
    const result = await listThreads({ limit, cursor, sort });

    return communityJson(result);
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communityErrorResponse(error, request);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveCommunityActor(request);
    const body = await request.json();
    const thread = await createThread(actor, body);

    return communityJson({ thread }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communityErrorResponse(error, request);
  }
}
