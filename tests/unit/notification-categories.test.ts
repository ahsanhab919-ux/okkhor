import type { NotificationType } from "@/src/modules/notifications/domain/notification-types";
import {
  categoryForType,
  isNotificationType,
} from "@/src/modules/notifications/domain/notification-types";

const ALL_TYPES: NotificationType[] = [
  "content_hidden",
  "report_resolved",
  "report_dismissed",
  "reply_posted",
  "content_approved",
  "content_changes_requested",
  "verification_approved",
  "verification_rejected",
  "session_confirmed",
  "session_updated",
  "session_cancelled",
  "announcement",
  "weekly_roundup",
  "security_new_device",
  "security_password_changed",
  "security_reset_requested",
  "membership_activated",
  "membership_expiring",
];

describe("categoryForType", () => {
  it("maps every NotificationType (exhaustiveness)", () => {
    for (const type of ALL_TYPES) {
      expect(categoryForType(type)).toBeTruthy();
    }
  });

  it("groups the types into the six categories", () => {
    expect(categoryForType("security_new_device")).toBe("security");
    expect(categoryForType("security_password_changed")).toBe("security");
    expect(categoryForType("security_reset_requested")).toBe("security");
    expect(categoryForType("membership_activated")).toBe("membership");
    expect(categoryForType("membership_expiring")).toBe("membership");
    expect(categoryForType("content_approved")).toBe("content");
    expect(categoryForType("content_changes_requested")).toBe("content");
    expect(categoryForType("verification_approved")).toBe("content");
    expect(categoryForType("verification_rejected")).toBe("content");
    expect(categoryForType("weekly_roundup")).toBe("content");
    expect(categoryForType("content_hidden")).toBe("community");
    expect(categoryForType("report_resolved")).toBe("community");
    expect(categoryForType("report_dismissed")).toBe("community");
    expect(categoryForType("reply_posted")).toBe("community");
    expect(categoryForType("session_confirmed")).toBe("sessions");
    expect(categoryForType("session_updated")).toBe("sessions");
    expect(categoryForType("session_cancelled")).toBe("sessions");
    expect(categoryForType("announcement")).toBe("announcement");
  });

  it("recognises a NotificationType by value", () => {
    expect(isNotificationType("security_new_device")).toBe(true);
    expect(isNotificationType("not_a_type")).toBe(false);
  });
});
