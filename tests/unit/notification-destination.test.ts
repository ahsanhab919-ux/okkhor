import { afterEach, describe, expect, it, vi } from "vitest";

import type { NotificationDestination } from "@/src/modules/platform/domain/notification-types";
import {
  createLogNotificationChannel,
  getLastNotificationMessageForTesting,
  resetLogNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/log-notification-channel";
import {
  createSmsNotificationChannel,
  resetSmsNotificationChannelForTesting,
} from "@/src/modules/platform/infrastructure/sms-notification-channel";

const emailOnly: NotificationDestination = { email: "member@example.com" };
const phoneOnly: NotificationDestination = { phoneNumber: "+8801712345678" };

describe("notification destination", () => {
  afterEach(() => {
    resetLogNotificationChannelForTesting();
    resetSmsNotificationChannelForTesting();
    vi.restoreAllMocks();
  });

  it("accepts an email-only destination and a phone-only destination", () => {
    expect(emailOnly).toEqual({ email: "member@example.com" });
    expect(phoneOnly).toEqual({ phoneNumber: "+8801712345678" });
  });

  it("records and renders an email-only message through the log channel", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});

    await createLogNotificationChannel().send({ destination: emailOnly, subject: "Verify", body: "123456" });

    expect(getLastNotificationMessageForTesting()?.destination).toEqual(emailOnly);
    expect(info).toHaveBeenCalledWith(expect.stringContaining("member@example.com"));
  });

  it("skips the SMS channel silently when the destination carries no phone number", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    await createSmsNotificationChannel().send({ destination: emailOnly, subject: "Verify", body: "123456" });

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
