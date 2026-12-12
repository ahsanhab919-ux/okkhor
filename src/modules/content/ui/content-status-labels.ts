import type { ResearchItemStatus } from "@/src/modules/content/domain/content-types";
import type { Locale } from "@/src/modules/platform/domain/locale";

/**
 * The human label for each lifecycle status, per locale. An exhaustive map, so adding a status to
 * the union is a compile error here until it is labelled. It lives in its own leaf module so both
 * the server views and the client authoring form can share one definition.
 */
export const CONTENT_STATUS_LABELS: Record<Locale, Record<ResearchItemStatus, string>> = {
  en: {
    draft: "Draft",
    submitted: "Submitted",
    under_review: "In review",
    published: "Published",
    changes_requested: "Changes requested",
    removed: "Removed",
  },
  bn: {
    draft: "খসড়া",
    submitted: "জমা দেওয়া হয়েছে",
    under_review: "পর্যালোচনায়",
    published: "প্রকাশিত",
    changes_requested: "পরিবর্তন অনুরোধ করা হয়েছে",
    removed: "অপসারিত",
  },
};

/** The human label for a research item's lifecycle status in the requested locale. */
export function contentStatusLabel(status: ResearchItemStatus, locale: Locale): string {
  return CONTENT_STATUS_LABELS[locale][status];
}
