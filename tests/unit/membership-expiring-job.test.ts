import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deliverMembershipExpiryReminders } from "@/app/api/membership/notify-producers";
import {
  getMemoryMembershipRepository,
  resetMembershipStoreForTesting,
} from "@/src/modules/membership/infrastructure/membership-store";
import {
  getMemoryNotificationRepository,
  resetNotificationStoreForTesting,
} from "@/src/modules/notifications/infrastructure/notification-store";

const NOW = new Date("2026-12-05T00:00:00.000Z");

function daysFromNow(days: number): string {
  return new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function seedMembership(userId: string, endsInDays: number, revoked = false) {
  await getMemoryMembershipRepository().upsertMembership({
    userId,
    accessStartsAt: daysFromNow(-10),
    accessEndsAt: daysFromNow(endsInDays),
    updatedAt: NOW.toISOString(),
    ...(revoked ? { revokedAt: NOW.toISOString() } : {}),
  });
}

describe("membership expiry reminders", () => {
  beforeEach(() => {
    resetMembershipStoreForTesting();
    resetNotificationStoreForTesting();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("selects only active memberships expiring within the window", async () => {
    await seedMembership("soon", 2);
    await seedMembership("later", 10);
    await seedMembership("revoked", 1, true);

    const expiring = await getMemoryMembershipRepository().listExpiringMemberships(3, NOW);

    expect(expiring.map((membership) => membership.userId)).toEqual(["soon"]);
  });

  it("delivers one reminder and is idempotent on a second run", async () => {
    await seedMembership("soon", 2);
    await seedMembership("later", 10);

    const first = await deliverMembershipExpiryReminders(NOW);
    expect(first.notified).toBe(1);

    const rows = await getMemoryNotificationRepository().listNotifications("soon", { limit: 10 });
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe("membership_expiring");
    expect(rows[0].category).toBe("membership");

    await deliverMembershipExpiryReminders(NOW);

    const after = await getMemoryNotificationRepository().listNotifications("soon", { limit: 10 });
    expect(after).toHaveLength(1);
  });
});
