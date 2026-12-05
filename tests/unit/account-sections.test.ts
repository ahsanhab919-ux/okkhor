import { ACCOUNT_SECTIONS } from "@/src/modules/experience/ui/consumer/account/account-sections";
import { buildAccountNavLabels } from "@/src/modules/experience/localize";

describe("account hub sections", () => {
  it("lists the six Hub routes in order", () => {
    expect(ACCOUNT_SECTIONS.map((section) => section.href)).toEqual([
      "/account/profile",
      "/account/plan",
      "/account/devices",
      "/account/security",
      "/account/notifications",
      "/account/preferences",
    ]);
  });

  it("resolves every nav label in both locales", () => {
    const en = buildAccountNavLabels("en");
    const bn = buildAccountNavLabels("bn");

    for (const key of ["ariaLabel", "profile", "plan", "devices", "security", "notifications", "preferences"] as const) {
      expect(en[key].length).toBeGreaterThan(0);
      expect(bn[key].length).toBeGreaterThan(0);
    }

    expect(bn.profile).not.toBe(en.profile);
  });
});
