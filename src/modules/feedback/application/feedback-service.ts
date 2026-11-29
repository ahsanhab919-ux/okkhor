import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { FeedbackError } from "@/src/modules/feedback/domain/feedback-errors";
import { createFeedbackSchema, type CreateFeedbackPayload } from "@/src/modules/feedback/domain/feedback-schemas";
import type { CreateFeedbackInput, FeedbackActor, FeedbackSubmission } from "@/src/modules/feedback/domain/feedback-types";
import { getFeedbackRepository } from "@/src/modules/feedback/infrastructure/feedback-repository";

function parseFeedbackSchema<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Feedback request failed validation.";
      throw new FeedbackError(detail, "FEEDBACK_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/** Validates a submit payload, converting a schema failure into a 400 `FEEDBACK_VALIDATION_FAILED`. */
export function parseCreateFeedbackInput(input: unknown): CreateFeedbackPayload {
  return parseFeedbackSchema(createFeedbackSchema, input);
}

/**
 * Records a member's feedback. The submission is stamped with its author, a fresh id, the resolved
 * category (defaulting to `general`), and the submit time, then persisted. It is private to the
 * member and no queue consumes it yet (`feedback-slice.md` §6).
 */
export async function submitFeedback(actor: FeedbackActor, input: CreateFeedbackInput): Promise<FeedbackSubmission> {
  const parsed = parseCreateFeedbackInput(input);
  const submission: FeedbackSubmission = {
    id: randomUUID(),
    authorId: actor.id,
    category: parsed.category,
    message: parsed.message,
    contactEmail: parsed.email,
    createdAt: new Date().toISOString(),
  };

  return getFeedbackRepository().createSubmission(submission);
}
