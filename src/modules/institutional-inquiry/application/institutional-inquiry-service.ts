import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { InstitutionalInquiryError } from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-errors";
import {
  createInstitutionalInquirySchema,
  type CreateInstitutionalInquiryPayload,
} from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-schemas";
import type {
  CreateInstitutionalInquiryInput,
  InstitutionalInquiry,
} from "@/src/modules/institutional-inquiry/domain/institutional-inquiry-types";
import { getInstitutionalInquiryRepository } from "@/src/modules/institutional-inquiry/infrastructure/institutional-inquiry-repository";

function parseSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Institutional inquiry failed validation.";
      throw new InstitutionalInquiryError(
        detail,
        "INSTITUTIONAL_INQUIRY_VALIDATION_FAILED",
        400,
      );
    }

    throw error;
  }
}

/** Validates a public inquiry payload, converting a schema failure into a 400. */
export function parseCreateInstitutionalInquiryInput(
  input: unknown,
): CreateInstitutionalInquiryPayload {
  return parseSchema(createInstitutionalInquirySchema, input);
}

/**
 * Records an institutional briefing request from the public landing page. The submission is stamped
 * with a fresh id and the submit time, then persisted. No account is created and no queue consumes
 * it yet.
 */
export async function submitInstitutionalInquiry(
  input: CreateInstitutionalInquiryInput,
): Promise<InstitutionalInquiry> {
  const parsed = parseCreateInstitutionalInquiryInput(input);
  const inquiry: InstitutionalInquiry = {
    id: randomUUID(),
    email: parsed.email,
    createdAt: new Date().toISOString(),
  };

  return getInstitutionalInquiryRepository().createInquiry(inquiry);
}
