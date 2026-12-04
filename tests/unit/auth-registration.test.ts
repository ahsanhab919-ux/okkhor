import { describe, expect, it } from "vitest";

import { provisionUser, registerUser } from "@/src/modules/identity/application/auth-service";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const base = {
  email: "member@example.com",
  displayName: "Test Member",
  password: "Okkhor2026",
  locale: "bn-BD",
} as const;

describe("registration vs provisioning", () => {
  beforeEach(() => resetAuthStoreForTesting());

  it("registerUser always creates a learner, ignoring a roles field", async () => {
    const result = await registerUser({ ...base, roles: ["admin"] } as never);

    expect(result.user.roles).toEqual(["learner"]);
  });

  it("provisionUser sets the roles it is given", async () => {
    const result = await provisionUser({ ...base, roles: ["learner", "scholar"] });

    expect(result.user.roles).toEqual(["learner", "scholar"]);
  });

  it("provisionUser defaults to learner when roles are omitted", async () => {
    const result = await provisionUser({ ...base, email: "second@example.com" });

    expect(result.user.roles).toEqual(["learner"]);
  });
});
