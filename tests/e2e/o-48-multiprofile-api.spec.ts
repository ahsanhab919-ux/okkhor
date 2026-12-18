import {
  maxProfilesForTier,
  type MemberSubProfile,
} from "../../src/modules/identity/domain/member-profiles";
import {
  BASE_URL,
  MEMBER_DEVICE_TOKEN,
  MEMBER_SKIP_REASON,
  expect,
  test,
} from "./support/member";

/**
 * TestFarm case O-48 — Multi-profile API enforces tier limits (1/3/5) and protects the primary
 * profile from deletion.
 *
 * Run with: `npm run test:e2e:member`.
 */
test.describe("O-48 · Multi-profile API enforces tier limits (1/3/5) and protects primary profile @member", () => {
  test.skip(!MEMBER_DEVICE_TOKEN, MEMBER_SKIP_REASON);

  test("enforces maxProfilesForTier cap on POST and rejects DELETE on primary profile", async ({
    playwright,
    memberSessionCookies,
  }) => {
    const api = await playwright.request.newContext({
      baseURL: BASE_URL,
      storageState: { cookies: memberSessionCookies, origins: [] },
      extraHTTPHeaders: {
        origin: BASE_URL,
        "sec-fetch-site": "same-origin",
      },
    });

    const createdIds: string[] = [];

    try {
      const listRes = await api.get("/api/account/profiles");
      expect(listRes.status()).toBe(200);

      const listData = (await listRes.json()) as {
        profiles: MemberSubProfile[];
        maxProfiles: number;
        tier: string;
      };

      const expectedCap = maxProfilesForTier(listData.tier);
      expect([1, 3, 5]).toContain(expectedCap);
      expect(listData.maxProfiles).toBe(expectedCap);
      expect(listData.profiles.length).toBeGreaterThanOrEqual(1);

      const primary = listData.profiles.find((p) => p.isDefault) ?? listData.profiles[0];
      expect(primary).toBeTruthy();
      expect(primary.isDefault).toBe(true);

      const slotsRemaining = Math.max(0, expectedCap - listData.profiles.length);
      for (let i = 0; i < slotsRemaining; i++) {
        const createRes = await api.post("/api/account/profiles", {
          data: {
            name: `E2E Temp ${Date.now()}-${i}`,
            avatarKey: "ocean",
            isKids: false,
            preferredDevices: ["web", "mobile"],
          },
        });
        expect(createRes.status()).toBe(201);

        const created = (await createRes.json()) as { profile: MemberSubProfile };
        expect(created.profile.id).toBeTruthy();
        expect(created.profile.isDefault).toBe(false);
        createdIds.push(created.profile.id);
      }

      const overLimitRes = await api.post("/api/account/profiles", {
        data: {
          name: `E2E OverLimit ${Date.now()}`,
          avatarKey: "amber",
          isKids: false,
          preferredDevices: ["web"],
        },
      });
      expect(overLimitRes.status()).toBe(403);

      const deletePrimaryRes = await api.delete(`/api/account/profiles/${primary.id}`);
      expect(deletePrimaryRes.status()).toBe(400);

      while (createdIds.length > 0) {
        const id = createdIds.pop()!;
        const delRes = await api.delete(`/api/account/profiles/${id}`);
        expect(delRes.status()).toBe(200);
      }
    } finally {
      for (const id of createdIds) {
        await api.delete(`/api/account/profiles/${id}`).catch(() => {});
      }
      await api.dispose();
    }
  });
});
