import { describe, expect, it } from "vitest";

import * as consumer from "@/src/modules/experience/ui/consumer";

describe("consumer barrel", () => {
  it("publishes the seven design primitives", () => {
    for (const name of [
      "ImmersiveSurface",
      "HeroFrame",
      "TitleRail",
      "PosterCard",
      "Badge",
      "MetadataRow",
      "PrimaryAction",
      "SecondaryAction",
      "ChromeBar",
    ] as const) {
      expect(consumer[name], name).toBeDefined();
    }
  });
});
