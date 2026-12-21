import { NextRequest } from "next/server";

import { communityErrorResponse, communityJson } from "@/src/modules/community/api/community-http";
import {
  createThread,
  listThreads,
  listThreadsByAuthor,
} from "@/src/modules/community/application/community-service";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { enforceApiRateLimit } from "@/src/modules/platform/application/api-rate-limit";
import { enforceTurnstile } from "@/src/modules/platform/application/turnstile-verify";

import { resolveCommunityActor } from "../community-actor";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await resolveCommunityActor(request);

    // `?author=` is the members-only profile thread list (`member-profile-slice.md` §7): a bounded,
    // uncached read the `/u/[id]` thread island drives. The bare list endpoint is unchanged.
    const authorId = request.nextUrl.searchParams.get("author");

    if (authorId) {
      const authorThreads = await listThreadsByAuthor(authorId, { limit: 20 });

      return Response.json({ threads: authorThreads }, { headers: { "cache-control": "no-store" } });
    }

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
    await enforceApiRateLimit("write", actor.id);
    const body = await request.json();
    const turnstileDenied = await enforceTurnstile(request, body, "community_post");
    if (turnstileDenied) return turnstileDenied;
    const thread = await createThread(actor, body);

    return communityJson({ thread }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communityErrorResponse(error, request);
  }
}
