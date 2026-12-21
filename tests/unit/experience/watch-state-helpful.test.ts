import { beforeEach, describe, expect, it } from "vitest";

import {
  HELPFUL_KEY,
  readHelpful,
  writeHelpful,
} from "@/src/modules/experience/ui/consumer/watch-state";

describe("watch-state helpful reactions", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns an empty list when storage is empty or malformed", () => {
    expect(readHelpful()).toEqual([]);

    window.localStorage.setItem(HELPFUL_KEY, "{not-valid-json");
    expect(readHelpful()).toEqual([]);

    window.localStorage.setItem(HELPFUL_KEY, JSON.stringify(["ep-1", 42, null, "ep-2"]));
    expect(readHelpful()).toEqual(["ep-1", "ep-2"]);
  });

  it("persists and reads back helpful episode IDs", () => {
    writeHelpful(["ep-10", "ep-20"]);
    expect(readHelpful()).toEqual(["ep-10", "ep-20"]);

    writeHelpful(["ep-10"]);
    expect(readHelpful()).toEqual(["ep-10"]);
  });
});
