import { describe, expect, it } from "vitest";

import { isWithinScope, resolveContentScope } from "@/src/modules/content/domain/content-access";
import type { ContentAuthor, ResearchItem } from "@/src/modules/content/domain/content-types";

function item(authorId?: string): ResearchItem {
  return {
    id: "i-1",
    title: "T",
    abstract: "A",
    summaryBn: "স",
    sourceLanguage: "en",
    tags: [],
    status: "draft",
    authorId,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const scholar: ContentAuthor = { id: "u-scholar", roles: ["scholar"] };
const admin: ContentAuthor = { id: "u-admin", roles: ["admin"] };

describe("resolveContentScope", () => {
  it("gives an administrator the all-items scope", () => {
    expect(resolveContentScope(admin)).toEqual({ kind: "all" });
  });

  it("scopes a non-admin actor to their own authorship", () => {
    expect(resolveContentScope(scholar)).toEqual({ kind: "author", authorId: "u-scholar" });
  });
});

describe("isWithinScope", () => {
  it("admits everything under the all scope", () => {
    expect(isWithinScope({ kind: "all" }, item("someone-else"))).toBe(true);
  });

  it("admits only the actor's own items under the author scope", () => {
    const scope = { kind: "author", authorId: "u-scholar" } as const;

    expect(isWithinScope(scope, item("u-scholar"))).toBe(true);
    expect(isWithinScope(scope, item("u-other"))).toBe(false);
    expect(isWithinScope(scope, item(undefined))).toBe(false);
  });
});
