import { NextRequest, NextResponse } from "next/server";

import { authErrorResponse, authJson, clearAuthCookies } from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  let response: NextResponse = authJson({ success: true });

  try {
    await logoutUser(refreshToken);
  } catch (error) {
    response = authErrorResponse(error, request);
  } finally {
    // Clear the member cookie class unconditionally: a failed server-side revoke must not leave the
    // member signed in after a "logout" (backend-audit F-8).
    clearAuthCookies(response);
  }

  return response;
}
