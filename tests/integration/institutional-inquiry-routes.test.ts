import { NextRequest } from "next/server";

import { POST as postInstitutionalInquiryRoute } from "@/app/api/institutional-inquiries/route";
import {
  getInstitutionalInquiryStore,
  resetInstitutionalInquiryStoreForTesting,
} from "@/src/modules/institutional-inquiry/infrastructure/institutional-inquiry-store";

const INQUIRY_URL = "http://localhost/api/institutional-inquiries";

type ErrorPayload = {
  error: { code: string };
};

function jsonRequest(body?: unknown) {
  return new NextRequest(INQUIRY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("institutional inquiry route", () => {
  beforeEach(() => {
    resetInstitutionalInquiryStoreForTesting();
  });

  it("records a public inquiry and returns its id with 201", async () => {
    const response = await postInstitutionalInquiryRoute(
      jsonRequest({ email: "Chair@University.edu" }),
    );
    const payload = (await response.json()) as { inquiry: { id: string } };

    expect(response.status).toBe(201);
    expect(payload.inquiry.id).toHaveLength(36);
    expect(getInstitutionalInquiryStore().inquiries).toHaveLength(1);
    expect(getInstitutionalInquiryStore().inquiries[0]?.email).toBe("chair@university.edu");
  });

  it("rejects an invalid email with 400 and stores nothing", async () => {
    const response = await postInstitutionalInquiryRoute(jsonRequest({ email: "nope" }));

    expect(response.status).toBe(400);
    expect(((await response.json()) as ErrorPayload).error.code).toBe(
      "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
    );
    expect(getInstitutionalInquiryStore().inquiries).toHaveLength(0);
  });

  it("returns 400 when the email field is missing", async () => {
    const response = await postInstitutionalInquiryRoute(jsonRequest({}));

    expect(response.status).toBe(400);
    expect(getInstitutionalInquiryStore().inquiries).toHaveLength(0);
  });
});
