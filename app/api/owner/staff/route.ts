import { NextRequest } from "next/server";

import { authErrorResponse, authJson } from "@/src/modules/identity/api/auth-http";
import {
  inviteStaffAccount,
  listStaffDirectory,
} from "@/src/modules/identity/application/auth-service";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";

export const runtime = "nodejs";

/** The scoped staff directory — owner only (§6.1: staff management is deliberately not assignable). */
export async function GET(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);

    return authJson({ staff: await listStaffDirectory(actor) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}

/** Creates a scoped staff account. The body carries a fresh second factor (`freshTotp`). */
export async function POST(request: NextRequest) {
  try {
    const { actor } = await resolveOwnerActor(request);
    const body = await request.json();

    return authJson({ staff: await inviteStaffAccount(actor, body) });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
