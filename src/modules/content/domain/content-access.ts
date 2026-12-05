import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";

/** Who may read an authoring item: everything (admin) or one author's own items. */
export type ContentScope = { kind: "all" } | { kind: "author"; authorId: string };

/**
 * The single authorization choke point for authoring reads. An administrator sees every item;
 * every other actor sees only the items they authored (spec §6.1, decision D3).
 */
export function resolveContentScope(actor: ContentAuthor): ContentScope {
  return actor.roles.includes("admin") ? { kind: "all" } : { kind: "author", authorId: actor.id };
}

/** Whether `item` is readable under `scope`. */
export function isWithinScope(scope: ContentScope, item: ResearchItem): boolean {
  return scope.kind === "all" ? true : item.authorId === scope.authorId;
}
