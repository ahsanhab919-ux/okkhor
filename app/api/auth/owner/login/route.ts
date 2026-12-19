import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
  setOwnerTotpCookie,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { beginOwnerSignIn } from "@/src/modules/identity/application/auth-service";

export const runtime = "nodejs";

/**
 * The owner's first factor behind `POST /api/auth/owner/login` (§4.4). The owner's TOTP is always
 * required, so this route never returns `authenticated`: its only success bodies are the code prompt
 * and the first-time enrolment (secret plus `otpauth://` URI), both carrying the handle in the
 * `okkhor_owner_totp` cookie. A cross-portal attempt answers the same 401 as a wrong password —
 * `beginOwnerSignIn` → `assertPortal("owner", …)` never names the portal.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("ownerLogin", getClientIdentifier(request));

    const body = (await request.json()) as { email?: unknown; password?: unknown };
    if (typeof body?.email === "string" && body.email.trim().length > 0) {
      await enforceAuthRateLimit("loginAccount", body.email.trim().toLowerCase());
    }
    const offer = await beginOwnerSignIn(body as Parameters<typeof beginOwnerSignIn>[0]);

    const response = authJson(
      offer.status === "totp_enroll_required"
        ? { status: offer.status, secret: offer.secret, otpAuthUri: offer.otpAuthUri }
        : { status: offer.status },
    );

    setOwnerTotpCookie(response, offer.totpHandle);

    return response;
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
