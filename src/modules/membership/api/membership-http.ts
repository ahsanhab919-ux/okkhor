import { NextResponse } from "next/server";

import { MembershipError } from "../domain/membership-errors";

export function membershipJson(body: unknown, init?: { status?: number }) {
  return NextResponse.json(body, { status: init?.status ?? 200 });
}

export function membershipErrorResponse(error: unknown) {
  if (error instanceof MembershipError) {
    return membershipJson(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return membershipJson(
      { error: { code: "MEMBERSHIP_VALIDATION_FAILED", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }

  return membershipJson(
    { error: { code: "MEMBERSHIP_UNKNOWN", message: "Unexpected membership service failure." } },
    { status: 500 },
  );
}
