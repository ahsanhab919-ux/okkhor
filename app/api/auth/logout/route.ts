import { NextRequest, NextResponse } from "next/server";

import {
  authErrorResponse,
  authJson,
  clearAuthCookies,
  clearAuthHopCookie,
} from "@/src/modules/identity/api/auth-http";
import { logoutUser } from "@/src/modules/identity/application/auth-service";
import { REFRESH_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { MEDIA_VIEWER_COOKIE } from "@/src/modules/media/application/media-viewer-binding";
import { resolveMediaViewerCookieDomain } from "@/src/modules/media/domain/media-config";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  let response: NextResponse = authJson({ success: true });

  try {
    await logoutUser(refreshToken);
  } catch (error) {
    response = authErrorResponse(error, request);
  } finally {
    // Clear the full member cookie class unconditionally: a failed server-side revoke must not
    // leave the member signed in or leak viewer/profile cookies to the next user on a shared device.
    clearAuthCookies(response);
    clearAuthHopCookie(response);
    const secure = process.env.NODE_ENV === "production";
    const mediaCookieDomain = resolveMediaViewerCookieDomain();
    response.cookies.set(MEDIA_VIEWER_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      ...(mediaCookieDomain ? { domain: mediaCookieDomain } : {}),
      maxAge: 0,
    });
    response.cookies.set("okkhor_profile", "", {
      httpOnly: false,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}
