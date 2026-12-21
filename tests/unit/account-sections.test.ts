import { ACCOUNT_SECTIONS } from "@/src/modules/experience/ui/consumer/account/account-sections";
import { buildAccountMenuLabels } from "@/src/modules/experience/localize";

describe("account hub sections", () => {
  it("lists the eight Hub routes in order", () => {
    expect(ACCOUNT_SECTIONS.map((section) => section.href)).toEqual([
      "/account/overview",
      "/account/profile",
      "/account/plan",
      "/account/membership",
      "/account/devices",
      "/account/security",
      "/account/notifications",
      "/account/preferences",
    ]);
  });

  it("resolves every account-menu label in both locales", () => {
    const en = buildAccountMenuLabels("en");
    const bn = buildAccountMenuLabels("bn");

    for (const key of [
      "ariaLabel",
      "overview",
      "profile",
      "plan",
      "membership",
      "devices",
      "security",
      "notifications",
      "preferences",
    ] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(bn[key].length).toBeGreaterThan(0);
    }

    expect(bn.profile).not.toBe(en.profile);
  });
});
