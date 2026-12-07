import { describe, expect, it } from "vitest";

import {
  buildBackupObjectKey,
  isBackupObjectKey,
} from "@/src/modules/platform/infrastructure/backup-object-key";

describe("buildBackupObjectKey", () => {
  it("builds a dated, database-scoped key", () => {
    expect(
      buildBackupObjectKey({ database: "okkhor-prod", at: new Date("2026-12-05T03:00:00.000Z") }),
    ).toBe("db-backups/okkhor-prod/2026/12/okkhor-prod-20261205T030000Z.dump");
  });

  it("zero-pads single-digit months", () => {
    expect(
      buildBackupObjectKey({ database: "okkhor-prod", at: new Date("2026-01-09T00:00:00.000Z") }),
    ).toBe("db-backups/okkhor-prod/2026/01/okkhor-prod-20260109T000000Z.dump");
  });
});

describe("isBackupObjectKey", () => {
  it("accepts a well-formed key and rejects others", () => {
    expect(
      isBackupObjectKey("db-backups/okkhor-prod/2026/12/okkhor-prod-20261205T030000Z.dump"),
    ).toBe(true);
    expect(isBackupObjectKey("media/thumb.png")).toBe(false);
  });
});
