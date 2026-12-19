import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { confirmPasswordReset } from "@/src/modules/identity/application/auth-service";
import { countMemberProfiles } from "@/src/modules/identity/application/member-profiles-service";
import { hasActiveAccess, resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("passwordResetConfirm", getClientIdentifier(request));

    const body = await request.json();

    const result = await confirmPasswordReset(body, {
      mintSession: true,
      deviceContext: {
        userAgent: request.headers.get("user-agent"),
        lastIp: getClientIdentifier(request),
      },
      resolveDeviceLimit: resolveDeviceLimitForUser,
      resolveHasActivePlan: hasActiveAccess,
    });

    if (result.status === "authenticated") {
      const profileCount = await countMemberProfiles(result.user.id);
      const response = authJson({
        success: true,
        status: "authenticated",
        message: "Password updated successfully.",
        user: result.user,
        profileCount,
        ...(result.nextAction ? { nextAction: result.nextAction } : {}),
      });

      setAuthCookies(response, result.tokens);

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      return response;
    }

    return authJson({
      success: true,
      status: "reset",
      message: "Password updated successfully.",
    });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
