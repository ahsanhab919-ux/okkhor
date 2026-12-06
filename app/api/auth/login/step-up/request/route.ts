import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import { requestLoginStepUp } from "@/src/modules/identity/application/auth-service";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { verifyStepUpToken } from "@/src/modules/identity/domain/auth-jwt";
import { STEPUP_TOKEN_COOKIE } from "@/src/modules/identity/domain/auth-config";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

export const runtime = "nodejs";

/**
 * Re-issues and re-delivers the pending `login_stepup` code (2d §6.5). The account is taken from the
 * signed handle, not the body. The `loginStepUpRequest` budget is keyed by the handle's `userId`
 * (one key per account) with the resend cooldown as its window.
 */
export async function POST(request: NextRequest) {
  try {
    const stepUpToken = request.cookies.get(STEPUP_TOKEN_COOKIE)?.value;

    if (!stepUpToken) {
      throw new AuthError(
        "The sign-in cannot be completed. Please sign in again.",
        "AUTH_UNAUTHORIZED",
        401,
      );
    }

    const { userId } = await verifyStepUpToken(stepUpToken);
    await enforceAuthRateLimit("loginStepUpRequest", userId);

    const result = await requestLoginStepUp(stepUpToken);

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
