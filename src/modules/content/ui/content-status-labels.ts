import type { ResearchItemStatus } from "@/src/modules/content/domain/content-types";

/**
 * The human label for each lifecycle status. An exhaustive map, so adding a status to the union is
 * a compile error here until it is labelled. It lives in its own leaf module so both the server
 * views and the client authoring form can share one definition.
 */
export const CONTENT_STATUS_LABELS: Record<ResearchItemStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "In review",
  published: "Published",
  changes_requested: "Changes requested",
};
