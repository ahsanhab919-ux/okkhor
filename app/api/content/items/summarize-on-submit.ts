import { createContentItem, getContentItem, updateContentItem } from "@/src/modules/content/application/content-service";
import { canAuthor } from "@/src/modules/content/domain/content-authorization";
import { ContentError } from "@/src/modules/content/domain/content-errors";
import { createItemSchema, updateItemSchema } from "@/src/modules/content/domain/content-schemas";
import { canAuthorEdit } from "@/src/modules/content/domain/content-state";
import type {
  ContentAuthor,
  CreateItemInput,
  ResearchItem,
  UpdateItemInput,
} from "@/src/modules/content/domain/content-types";
import { summarizeResearchItem } from "@/src/modules/summarization/application/summarization-service";
import type { SummaryResult } from "@/src/modules/summarization/domain/summarization-types";
import { ZodError } from "zod";

import { resolvePaperPdfOnWrite } from "./resolve-pdf-on-write";

/**
 * Composition-root helper (lives in `app/**`): it owns the ordering of the AI summarization call
 * versus the content write. The content module never imports summarization, and vice versa; the
 * two are joined only here, per `ADR-001` and module-boundaries §6 rule 4.
 *
 * On a **submit** transition the summary is generated **first** (so the English preview is always
 * available) and its Bangla summary is injected only when the author left the summary blank — the
 * author's own text wins. On provider failure the content write is not attempted, so the item stays
 * as it was (draft). An administrator's later publish decision never regenerates it: the item
 * arrives at review already carrying the Bangla summary the publish invariant requires.
 */
export type AuthoringBody = Record<string, unknown>;

export type AuthoringResult = {
  item: ResearchItem;
  /** Present whenever the write submitted the item; the English summary is never persisted. */
  summary?: SummaryResult;
};

function assertCanAuthor(actor: ContentAuthor) {
  if (!canAuthor(actor.roles)) {
    throw new ContentError("You do not have permission to author research items.", "CONTENT_FORBIDDEN", 403);
  }
}

function validateBeforeSummarize<T>(schema: { parse: (value: unknown) => T }, body: AuthoringBody): T {
  try {
    return schema.parse(body);
  } catch (error) {
    if (error instanceof ZodError) {
      const detail = error.issues[0]?.message || "Content request failed validation.";
      throw new ContentError(detail, "CONTENT_VALIDATION_FAILED", 400);
    }

    throw error;
  }
}

/**
 * Runs the provider on a submit transition, returning the transient summary, or `undefined` when
 * the write is not a submission (a draft save, or an edit to an item already in review).
 */
async function summarizeOnSubmit(
  isSubmitTransition: boolean,
  input: { title: string; abstract: string; sourceLanguage: string },
): Promise<SummaryResult | undefined> {
  if (!isSubmitTransition || !input.title || !input.abstract) {
    return undefined;
  }

  return summarizeResearchItem(input);
}

/** POST `/api/content/items`: create, generating the summary first when the new item is submitted. */
export async function createItemWithSummary(actor: ContentAuthor, body: AuthoringBody): Promise<AuthoringResult> {
  assertCanAuthor(actor);

  // Resolve the PDF asset through media's ownership gate before anything is written, so a scholar
  // can never attach another scholar's PDF to their own item.
  const resolvedBody = await resolvePaperPdfOnWrite(actor, body);
  const validated = validateBeforeSummarize(createItemSchema, resolvedBody);
  const isSubmitTransition = validated.status === "submitted";
  const providedSummaryBn = validated.summaryBn.trim();
  const summary = await summarizeOnSubmit(isSubmitTransition, {
    title: validated.title,
    abstract: validated.abstract,
    sourceLanguage: validated.sourceLanguage,
  });

  // The author's summary wins; the AI's Bangla summary is used only to fill a blank one.
  const payload =
    summary && !providedSummaryBn ? { ...resolvedBody, summaryBn: summary.summaryBn } : resolvedBody;
  const item = await createContentItem(actor, payload as CreateItemInput);

  return { item, summary };
}

/**
 * PATCH `/api/content/items/[id]`: read and authorize the item first so the effective status and
 * summary are known, then generate-and-inject on the draft → submitted transition.
 */
export async function updateItemWithSummary(
  actor: ContentAuthor,
  id: string,
  body: AuthoringBody,
): Promise<AuthoringResult> {
  assertCanAuthor(actor);

  // Resolve the PDF asset through media's ownership gate before anything is written (see
  // `resolvePaperPdfOnWrite`); a foreign or unknown asset never reaches the content store.
  const resolvedBody = await resolvePaperPdfOnWrite(actor, body);
  const validated = validateBeforeSummarize(updateItemSchema, resolvedBody);
  const existing = await getContentItem(actor, id);

  if (!actor.roles.includes("admin") && existing.authorId !== actor.id) {
    throw new ContentError(
      "You can only edit research items that you authored.",
      "CONTENT_FORBIDDEN",
      403,
    );
  }

  if (!canAuthorEdit(existing.status)) {
    throw new ContentError(
      "An item that is in review or published cannot be edited.",
      "CONTENT_CONFLICT",
      409,
    );
  }

  const nextStatus = validated.status ?? existing.status;
  const isSubmitTransition = nextStatus === "submitted" && existing.status !== "submitted";
  const providedSummaryBn = validated.summaryBn?.trim();
  const effectiveSummaryBn = providedSummaryBn !== undefined ? providedSummaryBn : existing.summaryBn;
  const summary = await summarizeOnSubmit(isSubmitTransition, {
    title: validated.title ?? existing.title,
    abstract: validated.abstract ?? existing.abstract,
    sourceLanguage: validated.sourceLanguage ?? existing.sourceLanguage,
  });

  const payload =
    summary && !effectiveSummaryBn ? { ...resolvedBody, summaryBn: summary.summaryBn } : resolvedBody;
  const item = await updateContentItem(actor, id, payload as UpdateItemInput);

  return { item, summary };
}
