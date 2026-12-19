import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  clearStepUpCookie,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { confirmLoginStepUp } from "@/src/modules/identity/application/auth-service";
import { countMemberProfiles } from "@/src/modules/identity/application/member-profiles-service";
import {
  enforceAuthRateLimit,
  recordLoginStepUpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, STEPUP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser, hasActiveAccess } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Confirms the emailed/SMS `login_stepup` code behind `POST /api/auth/login/step-up` (2d §6.5). The
 * account is bound by the signed `okkhor_stepup` handle, never the body, so a caller can only finish
 * the sign-in they started. The confirmed device is trusted and cookie-bound; on the fifth wrong code
 * the handle is burned (`okkhor_stepup` cleared), forcing a fresh sign-in.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("loginStepUpConfirm", getClientIdentifier(request));

    const stepUpToken = request.cookies.get(STEPUP_TOKEN_COOKIE)?.value;

    if (!stepUpToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const body = (await request.json()) as { code?: unknown; rememberMe?: unknown };
    const rememberMe = body?.rememberMe === false ? false : true;
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmLoginStepUp(
        stepUpToken,
        body as Parameters<typeof confirmLoginStepUp>[1],
        {
          deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
          deviceContext: {
            userAgent: request.headers.get("user-agent"),
            lastIp: getClientIdentifier(request),
          },
          resolveDeviceLimit: resolveDeviceLimitForUser,
          resolveHasActivePlan: hasActiveAccess,
        },
      );

      const profileCount = await countMemberProfiles(result.user.id);
      const response = authJson({
        status: "authenticated",
        user: result.user,
        nextAction: result.nextAction,
        profileCount,
        tokenMeta: {
          accessExpiresAt: result.tokens.accessExpiresAt,
          refreshExpiresAt: result.tokens.refreshExpiresAt,
        },
      });

      setAuthCookies(response, result.tokens, { rememberMe });
      clearStepUpCookie(response);

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      if (result.deviceCreated && result.user) {
        await notifyNewDeviceSignIn(result.user.id, {
          deviceId: result.deviceId ?? "",
          deviceName: classifyDevice(request.headers.get("user-agent")).suggestedName,
        });
      }

      return response;
    } catch (error) {
      if (error instanceof AuthError && error.code === "AUTH_VERIFICATION_INVALID") {
        const burned = await recordLoginStepUpFailure(stepUpToken);

        if (burned) {
          const response = authErrorResponse(error, request);
          clearStepUpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
