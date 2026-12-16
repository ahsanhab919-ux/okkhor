import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  clearOwnerTotpCookie,
  getClientIdentifier,
  setDeviceCookie,
  setOwnerAuthCookies,
} from "@/src/modules/identity/api/auth-http";
import {
  assertTotpHandleNotBurned,
  enforceAuthRateLimit,
  recordAdminTotpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { confirmOwnerTotp } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE, OWNER_TOTP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Confirms the owner's authenticator code behind `POST /api/auth/owner/totp` (§4.4). The account is
 * bound by the signed `okkhor_owner_totp` handle, never the body. On success the handle is cleared
 * and the owner cookie class is set; on the fifth wrong code the handle is burned. The burn reuses
 * `recordAdminTotpFailure` because the handle is the same signed `admin_totp` JWT — the failure
 * counter is per-handle, so the shared budget is correct, not a leak.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("ownerTotpConfirm", getClientIdentifier(request));

    const ownerToken = request.cookies.get(OWNER_TOTP_TOKEN_COOKIE)?.value;

    if (!ownerToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    // A handle that already burned its five misses is refused up front — clearing the response cookie
    // is not enough, since a retained handle would otherwise stay redeemable from any address.
    await assertTotpHandleNotBurned(ownerToken);

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmOwnerTotp(
        ownerToken,
        body as Parameters<typeof confirmOwnerTotp>[1],
        {
          deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
          deviceContext: {
            userAgent: request.headers.get("user-agent"),
            lastIp: getClientIdentifier(request),
          },
          resolveDeviceLimit: resolveDeviceLimitForUser,
        },
      );

      const response = authJson({
        status: "authenticated",
        user: result.user,
        tokenMeta: {
          accessExpiresAt: result.tokens.accessExpiresAt,
          refreshExpiresAt: result.tokens.refreshExpiresAt,
        },
      });

      setOwnerAuthCookies(response, result.tokens);
      clearOwnerTotpCookie(response);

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
        const burned = await recordAdminTotpFailure(ownerToken);

        if (burned) {
          const response = authErrorResponse(error, request);
          clearOwnerTotpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
