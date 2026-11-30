import { NextRequest } from "next/server";

import { authErrorResponse, authJson, getClientIdentifier, setAuthCookies } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { loginUser } from "@/src/modules/identity/application/auth-service";

import { normalizeBangladeshPhone } from "@/src/modules/identity/domain/phone-auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("login", getClientIdentifier(request));

    const body = (await request.json()) as { phoneNumber?: unknown };
    if (typeof body?.phoneNumber === "string" && body.phoneNumber.trim()) {
      await enforceAuthRateLimit("loginAccount", normalizeBangladeshPhone(body.phoneNumber));
    }

    const result = await loginUser(body as Parameters<typeof loginUser>[0]);
    const response = authJson({
      user: result.user,
      tokenMeta: {
        accessExpiresAt: result.tokens.accessExpiresAt,
        refreshExpiresAt: result.tokens.refreshExpiresAt,
      },
    });

    setAuthCookies(response, result.tokens);

    return response;
  } catch (error) {
    return authErrorResponse(error);
  }
}
