import { NextRequest } from "next/server";

import { authJson, clearOwnerAuthCookies } from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { OWNER_REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

/** Revokes the owner's session and clears only the owner cookie class. */
export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(OWNER_REFRESH_TOKEN_COOKIE)?.value;

  const response = authJson({ success: true });

  try {
    await logoutUser(refreshToken);
  } finally {
    // Clear the owner cookie class unconditionally: a failed server-side revoke must not leave the
    // owner signed in after a "logout" (audit F-6 / backend-audit F-8).
    clearOwnerAuthCookies(response);
  }

  return response;
}
