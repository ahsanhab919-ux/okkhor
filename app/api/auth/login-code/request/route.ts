import { NextRequest } from "next/server";

import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { requestLoginCode } from "@/src/modules/identity/application/auth-service";
import { parseLoginIdentifier } from "@/src/modules/identity/domain/auth-schemas";

export const runtime = "nodejs";

/**
 * Issues a passwordless 6-digit sign-in code (`login_code`, 10-min TTL) for an email or verified
 * phone number. Always returns a neutral 200 shape for unknown accounts to prevent enumeration.
 */
export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("loginCodeRequest", getClientIdentifier(request));

    const body = (await request.json()) as { identifier?: unknown };
    if (typeof body?.identifier === "string" && body.identifier.trim()) {
      const parsedId = parseLoginIdentifier(body.identifier);
      await enforceAuthRateLimit(
        "loginCodeAccount",
        parsedId ? parsedId.value : body.identifier.trim().toLowerCase(),
      );
    }

    const result = await requestLoginCode(body as Parameters<typeof requestLoginCode>[0]);
    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
