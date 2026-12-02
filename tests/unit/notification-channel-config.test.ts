import { vi } from "vitest";

import { assertNotificationDeliveryConfigured } from "@/src/modules/platform/domain/notification-channel-config";

/** Start every case from an explicit, fully-specified environment. */
function configure(env: Record<string, string>) {
  vi.stubEnv("NOTIFICATION_CHANNEL_DRIVER", env.NOTIFICATION_CHANNEL_DRIVER ?? "auto");
  vi.stubEnv("NOTIFICATION_SMS_WEBHOOK_URL", env.NOTIFICATION_SMS_WEBHOOK_URL ?? "");
  vi.stubEnv("NOTIFICATION_EMAIL_WEBHOOK_URL", env.NOTIFICATION_EMAIL_WEBHOOK_URL ?? "");
}

describe("notification delivery production guard", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is a no-op outside production even with nothing configured", () => {
    vi.stubEnv("NODE_ENV", "development");
    configure({});

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("throws in production when auto resolves to no channel", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({});

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/not configured for production/i);
  });

  it("passes in production once an email gateway is configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_EMAIL_WEBHOOK_URL: "https://mail.example/send" });

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("passes in production once an sms gateway is configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_SMS_WEBHOOK_URL: "https://sms.example/send" });

    expect(() => assertNotificationDeliveryConfigured()).not.toThrow();
  });

  it("throws when a forced channel has no gateway to reach", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_CHANNEL_DRIVER: "email" });

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/NOTIFICATION_EMAIL_WEBHOOK_URL/);
  });

  it("throws when the log channel is forced in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    configure({ NOTIFICATION_CHANNEL_DRIVER: "log" });

    expect(() => assertNotificationDeliveryConfigured()).toThrow(/not configured for production/i);
  });
});
