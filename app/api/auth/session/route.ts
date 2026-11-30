import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

function unauthenticatedSessionResponse(request: NextRequest) {
  const canRefresh = Boolean(request.cookies.get(REFRESH_TOKEN_COOKIE)?.value);
  return authJson({
    authenticated: false,
    user: null,
    sessionId: null,
    canRefresh,
  });
}

export async function GET(request: NextRequest) {
  try {
    const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

    if (!accessToken) {
      return unauthenticatedSessionResponse(request);
    }

    const session = await getSessionFromAccessToken(accessToken);

    return authJson({
      authenticated: true,
      ...session,
    });
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      return unauthenticatedSessionResponse(request);
    }

    return authErrorResponse(error);
  }
}
