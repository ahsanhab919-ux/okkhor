// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  canonicalSurrogateKeys,
  SURROGATE_KEY_BUILDERS,
} from "@/src/modules/platform/domain/surrogate-keys";

describe("SURROGATE_KEY_BUILDERS", () => {
  it("stamps each vocabulary entry with its exact namespaced string", () => {
    expect(SURROGATE_KEY_BUILDERS.item("item-1")).toBe("item:item-1");
    expect(SURROGATE_KEY_BUILDERS.listArchive()).toBe("list:archive");
    expect(SURROGATE_KEY_BUILDERS.listArchiveTag("climate")).toBe("list:archive:tag:climate");
    expect(SURROGATE_KEY_BUILDERS.listArchiveLang("bn")).toBe("list:archive:lang:bn");
    expect(SURROGATE_KEY_BUILDERS.taxonomyTag("climate")).toBe("taxonomy:tag:climate");
    expect(SURROGATE_KEY_BUILDERS.taxonomyCategory("science")).toBe("taxonomy:category:science");
    expect(SURROGATE_KEY_BUILDERS.taxonomyTopic("oceans")).toBe("taxonomy:topic:oceans");
    expect(SURROGATE_KEY_BUILDERS.author("scholar-1")).toBe("author:scholar-1");
    expect(SURROGATE_KEY_BUILDERS.home("en")).toBe("home:en");
    expect(SURROGATE_KEY_BUILDERS.media("asset-1")).toBe("media:asset-1");
    expect(SURROGATE_KEY_BUILDERS.chrome("bn")).toBe("chrome:bn");
    expect(SURROGATE_KEY_BUILDERS.global()).toBe("global");
  });

  it("shares the list prefix across archive list keys so a purge can target any altitude", () => {
    expect(SURROGATE_KEY_BUILDERS.listArchiveTag("climate").startsWith("list:archive")).toBe(true);
    expect(SURROGATE_KEY_BUILDERS.listArchiveLang("en").startsWith("list:archive")).toBe(true);
  });
});

describe("canonicalSurrogateKeys", () => {
  it("dedupes and sorts, so the stamped set is canonical and comparable", () => {
    expect(
      canonicalSurrogateKeys(["list:archive", "item:2", "list:archive", "item:1"]),
    ).toEqual(["item:1", "item:2", "list:archive"]);
  });

  it("returns an empty array for no keys", () => {
    expect(canonicalSurrogateKeys([])).toEqual([]);
  });
});
