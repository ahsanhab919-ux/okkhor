import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { confirmLoginCode } from "@/src/modules/identity/application/auth-service";
import { countMemberProfiles } from "@/src/modules/identity/application/member-profiles-service";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import {
  hasActiveAccess,
  resolveDeviceLimitForUser,
} from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Confirms a passwordless 6-digit sign-in code, births a session family, sets auth + device
 * cookies (respecting `rememberMe`), and returns the authenticated member + `profileCount`.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("loginCodeConfirm", getClientIdentifier(request));

    const body = (await request.json()) as {
      identifier?: unknown;
      code?: unknown;
      rememberMe?: unknown;
    };
    const rememberMe = body?.rememberMe === false ? false : true;
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    const result = await confirmLoginCode(body as Parameters<typeof confirmLoginCode>[0], {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
      deviceContext: {
        userAgent: request.headers.get("user-agent"),
        lastIp: getClientIdentifier(request),
      },
      resolveDeviceLimit: resolveDeviceLimitForUser,
      resolveHasActivePlan: hasActiveAccess,
    });

    const profileCount = await countMemberProfiles(result.user.id);
    const response = authJson({
      status: "authenticated",
      user: result.user,
      ...(result.nextAction ? { nextAction: result.nextAction } : {}),
      profileCount,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens, { rememberMe });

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
    return authErrorResponse(error, request);
  }
}
