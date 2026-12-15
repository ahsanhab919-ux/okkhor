import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  clearAdminTotpCookie,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import {
  assertTotpHandleNotBurned,
  enforceAuthRateLimit,
  recordAdminTotpFailure,
} from "@/src/modules/identity/application/auth-rate-limit";
import { confirmAdminRecovery, isOwnerTotpHandle } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { ADMIN_TOTP_TOKEN_COOKIE, DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser } from "@/src/modules/membership/application/access-service";

export const runtime = "nodejs";

/**
 * Redeems a single-use recovery code behind `POST /api/auth/admin/recovery` (WP-C, C6). The account
 * is bound by the signed `okkhor_admin_totp` handle; on success the code is consumed, the handle
 * cleared, and the session cookies set; on the fifth wrong code the handle is burned.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("adminRecoveryConfirm", getClientIdentifier(request));

    const adminToken = request.cookies.get(ADMIN_TOTP_TOKEN_COOKIE)?.value;

    if (!adminToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    // A handle that already burned its five misses is refused up front — clearing the response cookie
    // is not enough, since a retained handle would otherwise stay redeemable from any address.
    await assertTotpHandleNotBurned(adminToken);

    if (await isOwnerTotpHandle(adminToken)) {
      // The owner never signs in through the admin portal (§4.4); refusing *before* the recovery code
      // is consumed keeps it single-use for the owner's own portal and no session family is born.
      throw new AuthError("Administrator access required.", "AUTH_FORBIDDEN", 403);
    }

    const body = await request.json();
    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;

    try {
      const result = await confirmAdminRecovery(
        adminToken,
        body as Parameters<typeof confirmAdminRecovery>[1],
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

      setAuthCookies(response, result.tokens);
      clearAdminTotpCookie(response);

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
        const burned = await recordAdminTotpFailure(adminToken);

        if (burned) {
          const response = authErrorResponse(error, request);
          clearAdminTotpCookie(response);
          return response;
        }
      }

      throw error;
    }
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
