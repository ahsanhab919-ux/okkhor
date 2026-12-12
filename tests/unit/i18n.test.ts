import {
  catalogs,
  LOCALES,
  normalizeLocale,
  t,
  tDefault,
  type MessageKey,
} from "@/src/modules/experience/i18n";
import { buildChromeLabels, buildShellLabels, publicNavItems } from "@/src/modules/experience/localize";
import { localeDirection } from "@/src/modules/platform/domain/locale";
import { formatTaka, revenueSourceLabel } from "@/src/modules/payments/ui/payment-format";
import { resolveNotificationCopy } from "@/app/notification-copy";
import type { Notification } from "@/src/modules/notifications/domain/notification-types";

function storedNotification(overrides: Partial<Notification> & { type: Notification["type"] }): Notification {
  return {
    id: "n1",
    recipientId: "u1",
    title: "Stored English title",
    body: "Stored English body",
    href: "/community/t1",
    dedupeKey: "k1",
    createdAt: "2026-07-18T00:00:00.000Z",
    ...overrides,
  };
}

describe("i18n catalog", () => {
  it("is exhaustive: every message key resolves in every locale", () => {
    const keys = Object.keys(catalogs.en) as MessageKey[];

    for (const locale of LOCALES) {
      for (const key of keys) {
        const value = t(locale, key);

        expect(typeof value).toBe("string");
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the same key set in every locale", () => {
    const en = Object.keys(catalogs.en).sort();

    for (const locale of LOCALES) {
      expect(Object.keys(catalogs[locale]).sort()).toEqual(en);
    }
  });

  it("no longer ships the removed phone-OTP demo copy", () => {
    expect(Object.keys(catalogs.en).some((key) => key.startsWith("identity.phone."))).toBe(false);
  });

  it("ships the phone-enrollment island copy in both locales", () => {
    expect(t("en", "identity.phoneForm.fieldPhone").length).toBeGreaterThan(0);
    expect(t("en", "identity.phoneForm.confirm").length).toBeGreaterThan(0);
    expect(t("bn", "identity.phoneForm.fieldPhone").length).toBeGreaterThan(0);
  });

  it("ships the email-verification screen copy", () => {
    expect(t("en", "identity.verify.title").length).toBeGreaterThan(0);
    expect(t("en", "identity.verify.fieldCode").length).toBeGreaterThan(0);
  });

  it("ships the new-device step-up screen copy in both locales", () => {
    expect(t("en", "identity.stepUp.title").length).toBeGreaterThan(0);
    expect(t("en", "identity.stepUp.fieldCode").length).toBeGreaterThan(0);
    expect(t("bn", "identity.stepUp.fieldCode").length).toBeGreaterThan(0);
  });

  it("interpolates {name} placeholders from params", () => {
    expect(t("en", "shell.signedInAs", { name: "Ahsan" })).toBe("Signed in as Ahsan");
    expect(t("en", "chrome.unreadNotifications", { count: 3 })).toBe("3 unread notifications");
  });

  it("leaves an unmatched placeholder in place when no param is supplied", () => {
    expect(t("en", "shell.signedInAs")).toContain("{name}");
  });

  it("fails loudly for an unknown key", () => {
    expect(() => t("en", "does.not.exist" as MessageKey)).toThrow(/Missing message/);
  });

  it("resolves the default locale through tDefault", () => {
    expect(tDefault("brand.name")).toBe(t("en", "brand.name"));
  });

  it("normalizes a missing or unsupported locale to the default", () => {
    expect(normalizeLocale(undefined)).toBe("en");
    expect(normalizeLocale("fr")).toBe("en");
    expect(normalizeLocale("bn")).toBe("bn");
  });

  it("mentions the breach check in the change-password hint in both locales", () => {
    expect(t("en", "identity.securityWorkbench.passwordHint")).toContain("breached");
    expect(t("bn", "identity.securityWorkbench.passwordHint")).toContain("ফাঁস");
  });
});

describe("shared chrome copy", () => {
  it("resolves the chrome copy per locale", () => {
    expect(buildChromeLabels("en").brandName).toBe(t("en", "brand.name"));
    expect(buildChromeLabels("bn").brandName).toBe(t("bn", "brand.name"));
  });

  it("keeps the same nav routes but localizes their labels", () => {
    const en = publicNavItems("en");
    const bn = publicNavItems("bn");

    expect(bn.map((item) => item.href)).toEqual(en.map((item) => item.href));
    expect(bn.some((item, index) => item.label !== en[index].label)).toBe(true);
  });

  it("localizes the consumer shell nav per locale", () => {
    const en = buildShellLabels("en");
    const bn = buildShellLabels("bn");

    expect(en.scholars).toBe(t("en", "nav.scholars"));
    expect(bn.scholars).toBe(t("bn", "nav.scholars"));
    expect(bn.home).not.toBe(en.home);
  });

  it("declares an explicit text direction for every supported locale", () => {
    expect(localeDirection("en")).toBe("ltr");
    expect(localeDirection("bn")).toBe("ltr");
  });
});

describe("locale-aware formatting", () => {
  it("leaves the en taka output unchanged", () => {
    expect(formatTaka(1234, "en")).toBe("৳1,234");
  });

  it("formats taka for bn with Bangla numerals", () => {
    expect(formatTaka(1234, "bn")).toBe("৳১,২৩৪");
  });

  it("localizes the revenue-source label per locale", () => {
    expect(revenueSourceLabel("subscription", "en")).toBe("Subscription");
    expect(revenueSourceLabel("subscription", "bn")).toBe("সাবস্ক্রিপশন");
  });
});

describe("persisted copy resolves at render time", () => {
  it("localizes a system-authored row without rewriting the stored copy", () => {
    const row = storedNotification({ type: "reply_posted" });

    const resolved = resolveNotificationCopy("bn", row);

    expect(resolved.title).toBe(t("bn", "notification.reply_posted.title"));
    expect(resolved.body).toBe(t("bn", "notification.reply_posted.body"));
    // The stored row is untouched — resolution happens at render time.
    expect(row.title).toBe("Stored English title");
    expect(row.body).toBe("Stored English body");
  });

  it("interpolates a stored row's params into the localized copy", () => {
    const row = storedNotification({
      type: "session_updated",
      params: { title: "Reading the Lothal record", scheduledAt: "2030-01-01 09:00" },
    });

    const resolved = resolveNotificationCopy("bn", row);

    expect(resolved.body).toBe(
      t("bn", "notification.session_updated.body", {
        title: "Reading the Lothal record",
        scheduledAt: "2030-01-01 09:00",
      }),
    );
  });

  it("returns a human-authored announcement verbatim", () => {
    const row = storedNotification({
      type: "announcement",
      title: "Community update",
      body: "The weekly reading moves to Friday.",
    });

    expect(resolveNotificationCopy("bn", row)).toEqual({
      title: "Community update",
      body: "The weekly reading moves to Friday.",
    });
  });
});
