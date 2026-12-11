// @vitest-environment node
import { describe, expect, it } from "vitest";

import { surrogateKeysForPath } from "@/src/modules/platform/domain/surrogate-keys-for-path";

describe("surrogateKeysForPath", () => {
  it("returns the chrome and home keys for a locale root", () => {
    expect(surrogateKeysForPath("/bn/")).toEqual(["chrome:bn", "home:bn"]);
  });

  it("yields the archive, tag, taxonomy and language keys for a Bangla tag-facet archive path", () => {
    expect(surrogateKeysForPath("/bn/archive/tag/climate")).toEqual([
      "chrome:bn",
      "list:archive",
      "list:archive:lang:bn",
      "list:archive:tag:climate",
      "taxonomy:tag:climate",
    ]);
  });

  it("stamps the archive list and language keys for the bare locale archive", () => {
    expect(surrogateKeysForPath("/en/archive")).toEqual([
      "chrome:en",
      "list:archive",
      "list:archive:lang:en",
    ]);
  });

  it("derives taxonomy and author keys from their subtrees", () => {
    expect(surrogateKeysForPath("/en/tags/oceans")).toEqual(["chrome:en", "taxonomy:tag:oceans"]);
    expect(surrogateKeysForPath("/en/scholars/scholar-1")).toEqual([
      "author:scholar-1",
      "chrome:en",
    ]);
  });

  it("returns nothing for a path with no locale and no recognized subtree", () => {
    expect(surrogateKeysForPath("/settings")).toEqual([]);
  });
});
