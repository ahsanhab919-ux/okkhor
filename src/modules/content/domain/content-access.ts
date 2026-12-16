import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

/** Who may read an authoring item: everything (admin) or one author's own items. */
export type ContentScope = { kind: "all" } | { kind: "author"; authorId: string };

/**
 * The single authorization choke point for authoring reads. A holder of `content-review` sees every
 * item; every other actor sees only the items they authored, which resolves another author's id to
 * not-found rather than forbidden (spec §5.4, decision D3).
 */
export function resolveContentScope(actor: ContentAuthor): ContentScope {
  return hasScope(actor.claims, "content-review")
    ? { kind: "all" }
    : { kind: "author", authorId: actor.id };
}

/** Whether `item` is readable under `scope`. */
export function isWithinScope(scope: ContentScope, item: ResearchItem): boolean {
  return scope.kind === "all" ? true : item.authorId === scope.authorId;
}
