import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setAuthCookies,
  setDeviceCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { registerUser } from "@/src/modules/identity/application/auth-service";
import { hashDeviceId } from "@/src/modules/identity/domain/auth-devices";
import { DEVICE_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import type { RegistrationInput } from "@/src/modules/identity/domain/auth-schemas";
import { enforceTurnstile } from "@/src/modules/platform/application/turnstile-verify";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("register", getClientIdentifier(request));

    const body = await request.json();
    const turnstileDenied = await enforceTurnstile(request, body, "signup");
    if (turnstileDenied) return turnstileDenied;

    const deviceToken = request.cookies.get(DEVICE_TOKEN_COOKIE)?.value;
    // Self-service registration is learner-only by construction (auth-schemas.ts); the previous
    // `roles: ["learner"]` override was removed in the M2 hardening (spec §6.2).
    const result = await registerUser(body as RegistrationInput, {
      deviceHash: deviceToken ? hashDeviceId(deviceToken) : undefined,
    });
    const response = authJson({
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

    return response;
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
