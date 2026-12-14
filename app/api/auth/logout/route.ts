import { NextRequest } from "next/server";

import { authJson, clearAuthCookies } from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;

  const response = authJson({
    success: true,
  });

  try {
    await logoutUser(refreshToken);
  } finally {
    // Clear the cookies unconditionally: a failed server-side revoke must not leave the client
    // signed in after a "logout" (audit F-6 / backend-audit F-8).
    clearAuthCookies(response);
  }

  return response;
}
