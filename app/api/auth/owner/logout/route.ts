import { NextRequest } from "next/server";

import { authJson, clearOwnerAuthCookies } from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { OWNER_REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";

export const runtime = "nodejs";

/** Revokes the owner's session and clears only the owner cookie class. */
export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(OWNER_REFRESH_TOKEN_COOKIE)?.value;

  await logoutUser(refreshToken);

  const response = authJson({ success: true });

  clearOwnerAuthCookies(response);

  return response;
}
