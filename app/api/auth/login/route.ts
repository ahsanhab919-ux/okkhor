import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { loginUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("login", getClientIdentifier(request));

    const body = (await request.json()) as { email?: unknown };
    if (typeof body?.email === "string" && body.email.trim()) {
      await enforceAuthRateLimit("loginAccount", body.email.trim());
    }

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await loginUser(body as Parameters<typeof loginUser>[0], {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
      deviceContext: {
        userAgent: request.headers.get("user-agent"),
        lastIp: getClientIdentifier(request),
      },
      resolveDeviceLimit: resolveDeviceLimitForUser,
    });

    if (result.status === "step_up_required") {
      // 2d §6.5, D-14: an unrecognised device (or any admin) gets a 200 body plus the short-lived
      // `okkhor_stepup` handle; no session is minted until the code is confirmed.
      const response = authJson({
        status: result.status,
        destinations: result.destinations,
      });

      setStepUpCookie(response, result.stepUpToken);

      return response;
    }

    const response = authJson({
      status: result.status,
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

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
    return authErrorResponse(error);
  }
}
