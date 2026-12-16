import { NextRequest, NextResponse } from "next/server";

import { AuditError } from "@/src/modules/audit/domain/audit-errors";
import { apiErrorResponse } from "@/src/shared/http/api-error";

export function auditJson(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function auditErrorResponse(error: unknown, request?: NextRequest) {
  return apiErrorResponse(error, request, {
    label: "audit",
    isDomainError: (candidate): candidate is AuditError => candidate instanceof AuditError,
    validationCode: "AUDIT_VALIDATION_FAILED",
    unknownCode: "AUDIT_UNKNOWN",
    unknownMessage: "Unexpected content-audit service failure.",
  });
}
