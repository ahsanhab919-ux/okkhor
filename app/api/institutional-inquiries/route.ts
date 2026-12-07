import type { NextRequest } from "next/server";

import {
  institutionalInquiryErrorResponse,
  institutionalInquiryJson,
} from "@/src/modules/institutional-inquiry/api/institutional-inquiry-http";
import { submitInstitutionalInquiry } from "@/src/modules/institutional-inquiry/application/institutional-inquiry-service";

export const runtime = "nodejs";

/**
 * Records a public institutional briefing request from the marketing landing page. No authentication
 * is required; the visitor supplies only an institutional email, and the response echoes the stored
 * id so the form can confirm the write.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const inquiry = await submitInstitutionalInquiry(body);

    return institutionalInquiryJson({ inquiry: { id: inquiry.id } }, { status: 201 });
  } catch (error) {
    return institutionalInquiryErrorResponse(error, request);
  }
}
