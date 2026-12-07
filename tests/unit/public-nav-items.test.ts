import { publicNavItems } from "@/src/modules/experience/localize";

/**
 * WP-L0 nav truth (D6): one canonical label per destination. The public nav previously carried a
 * stale `/` → "All Episodes" entry, a `/archive` → "Research" entry, and legacy `/notifications` +
 * `/profile` entries (both now redirect to the Account Hub).
 */
describe("public nav truth", () => {
  it("has exactly one /archive entry, canonically labelled Watch", () => {
    const archiveEntries = publicNavItems("en").filter((item) => item.href === "/archive");

    expect(archiveEntries).toHaveLength(1);
    expect(archiveEntries[0].label).toBe("Watch");
  });

  it("drops the retired /notifications and /profile destinations", () => {
    for (const locale of ["en", "bn"] as const) {
      const hrefs = publicNavItems(locale).map((item) => item.href);

      expect(hrefs).not.toContain("/notifications");
      expect(hrefs).not.toContain("/profile");
    }
  });

  it("mirrors the same routes across locales", () => {
    const en = publicNavItems("en").map((item) => item.href);
    const bn = publicNavItems("bn").map((item) => item.href);

    expect(bn).toEqual(en);
  });
});
