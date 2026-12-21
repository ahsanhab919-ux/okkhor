import { NextRequest } from "next/server";

import { notifyNewDeviceSignIn } from "@/app/api/security/notify-producers";
import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAdminTotpCookie,
  setAuthCookies,
  setDeviceCookie,
  setStepUpCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { loginUser } from "@/src/modules/identity/application/auth-service";
import { countMemberProfiles } from "@/src/modules/identity/application/member-profiles-service";
import { parseLoginIdentifier } from "@/src/modules/identity/domain/auth-schemas";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { classifyDevice } from "@/src/modules/identity/domain/device-classification";
import { resolveDeviceLimitForUser, hasActiveAccess } from "@/src/modules/membership/application/access-service";
import { enforceTurnstile } from "@/src/modules/platform/application/turnstile-verify";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("login", getClientIdentifier(request));

    const body = (await request.json()) as {
      email?: unknown;
      identifier?: unknown;
      portal?: unknown;
      rememberMe?: unknown;
      turnstileToken?: unknown;
      "cf-turnstile-response"?: unknown;
    };
    const turnstileDenied = await enforceTurnstile(request, body, "login");
    if (turnstileDenied) return turnstileDenied;
    const rawIdentifier =
      typeof body?.identifier === "string" && body.identifier.trim()
        ? body.identifier
        : typeof body?.email === "string" && body.email.trim()
          ? body.email
          : undefined;

    if (rawIdentifier) {
      // Normalized so `Foo@x.com` / `foo@x.com` and `017...` / `+88017...` share one account budget.
      const parsedId = parseLoginIdentifier(rawIdentifier);
      await enforceAuthRateLimit(
        "loginAccount",
        parsedId ? parsedId.value : rawIdentifier.trim().toLowerCase(),
      );
    }

    const rememberMe = body?.rememberMe === false ? false : true;

    // The portal the credential is being presented to (spec §4.1). `member` is the default so the
    // existing member screen needs no change; `/auth/admin` sends `admin`. A wrong-portal credential
    // answers the same generic failure as a wrong password, so neither portal is an oracle for the
    // other — `assertPortal` is where that guarantee lives.
    const portal = body.portal === "admin" ? "admin" : "member";

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    const result = await loginUser(body as Parameters<typeof loginUser>[0], {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
      deviceContext: {
        userAgent: request.headers.get("user-agent"),
        lastIp: getClientIdentifier(request),
      },
      resolveDeviceLimit: resolveDeviceLimitForUser,
      // Composition-root port for the post-sign-in plan nudge: a proven member with no active plan
      // is handed `nextAction: "choose_plan"` and the sign-in screen routes them to the plan
      // chooser instead of their destination.
      resolveHasActivePlan: hasActiveAccess,
    }, portal);

    // An unproven address still mints a session (the verification screen and its resend endpoint
    // need one), but no protected route opens until the code is confirmed, so the branch carries no
    // destination — only the state the sign-in screen must act on.
    if (result.status === "email_unverified") {
      const response = authJson({ status: result.status, user: result.user });

      setAuthCookies(response, result.tokens, { rememberMe });

      if (result.deviceToken) {
        setDeviceCookie(response, result.deviceToken);
      }

      return response;
    }

    if (result.status === "step_up_required") {
      // 2d §6.5, D-14: an unrecognised device gets a 200 body plus the short-lived `okkhor_stepup`
      // handle; no session is minted until the code is confirmed.
      const response = authJson({
        status: result.status,
        destinations: result.destinations,
      });

      setStepUpCookie(response, result.stepUpToken);

      return response;
    }

    if (result.status === "totp_required" || result.status === "totp_enroll_required") {
      // WP-C, C2/C3: an administrator gets the `admin_totp` handle (a distinct cookie) instead of an
      // email/SMS code. On a first sign-in the fresh secret and `otpauth://` URI travel in the body so
      // the client can show them; the handle itself stays in the HttpOnly cookie.
      const response = authJson(
        result.status === "totp_enroll_required"
          ? { status: result.status, secret: result.secret, otpAuthUri: result.otpAuthUri }
          : { status: result.status },
      );

      setAdminTotpCookie(response, result.adminToken);

      return response;
    }

    const profileCount = await countMemberProfiles(result.user.id);
    const response = authJson({
      status: result.status,
      user: result.user,
      nextAction: result.nextAction,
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
