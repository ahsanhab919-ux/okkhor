import { NextRequest } from "next/server";

import { notifyPasswordResetRequested } from "@/app/api/security/notify-producers";
import { authErrorResponse, authJson, getClientIdentifier } from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { getUserIdByEmail, requestPasswordReset } from "@/src/modules/identity/application/auth-service";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await enforceAuthRateLimit("passwordResetRequest", getClientIdentifier(request));

    const body = await request.json();
    const result = await requestPasswordReset(body);

    const email = typeof body?.email === "string" ? body.email : undefined;

    if (email) {
      const userId = await getUserIdByEmail(email);

      if (userId) {
        await notifyPasswordResetRequested(userId);
      }
    }

    return authJson(result);
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
