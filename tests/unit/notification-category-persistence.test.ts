import { createNotification } from "@/src/modules/notifications/application/notification-service";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";

describe("notification category persistence", () => {
  it("stamps the derived category on a created row", async () => {
    resetNotificationStoreForTesting();
    const result = await createNotification({
      recipientId: "u1",
      type: "security_new_device",
      title: "New sign-in",
      body: "…",
      href: "/account/security",
      dedupeKey: "security_new_device:u1:abc",
    });

    expect(result.created).toBe(true);
    expect(result.notification.category).toBe("security");

    const stored = await getMemoryNotificationRepository().getNotificationById(result.notification.id);
    expect(stored?.category).toBe("security");
  });

  it("stamps a discretionary category too", async () => {
    resetNotificationStoreForTesting();
    const result = await createNotification({
      recipientId: "u2",
      type: "membership_activated",
      title: "Active",
      body: "…",
      href: "/account/plan",
      dedupeKey: "membership_activated:u2:active",
    });

    expect(result.notification.category).toBe("membership");
  });

  it("does not re-stamp a deduped row", async () => {
    resetNotificationStoreForTesting();
    const input = {
      recipientId: "u3",
      type: "content_approved" as const,
      title: "Approved",
      body: "…",
      href: "/content/1",
      dedupeKey: "content_approved:u3:1",
    };

    const first = await createNotification(input);
    const second = await createNotification(input);

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.notification.category).toBe("content");
  });
});
