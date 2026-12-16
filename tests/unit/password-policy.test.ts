// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";

import {
  changePassword,
  confirmPasswordReset,
  provisionUser,
  registerUser,
  requestPasswordReset,
} from "@/src/modules/identity/application/auth-service";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";
import { resetAuthStoreForTesting } from "@/src/modules/identity/infrastructure/auth-store";

const STRONG_PASSWORD = "vX9!qLm2#Rw7pTz";
const BREACHED_PASSWORD = "password1";

beforeEach(() => {
  resetAuthStoreForTesting();
});

describe("breached-password policy", () => {
  it("refuses a bundled common password at registration", async () => {
    await expect(
      registerUser({
        email: "blocked@example.com",
        displayName: "Blocked Member",
        password: BREACHED_PASSWORD,
        locale: "bn-BD",
      }),
    ).rejects.toMatchObject({ code: "AUTH_PASSWORD_BREACHED", status: 400 });
  });

  it("accepts a strong password at registration", async () => {
    const registered = await registerUser({
      email: "allowed@example.com",
      displayName: "Allowed Member",
      password: STRONG_PASSWORD,
      locale: "bn-BD",
    });

    expect(registered.user.email).toBe("allowed@example.com");
  });

  it("does not apply the breach check to provisionUser", async () => {
    const provisioned = await provisionUser({
      email: "seed@example.com",
      displayName: "Seed Member",
      password: BREACHED_PASSWORD,
      locale: "bn-BD",
      roles: ["learner"],
    });

    expect(provisioned.user.email).toBe("seed@example.com");
  });

  it("refuses a bundled common password at reset confirm", async () => {
    await provisionUser({
      email: "reset@example.com",
      displayName: "Reset Member",
      password: STRONG_PASSWORD,
      locale: "bn-BD",
      roles: ["learner"],
    });

    const request = await requestPasswordReset({ email: "reset@example.com" });

    await expect(
      confirmPasswordReset({
        email: "reset@example.com",
        token: String(request.resetTokenPreview),
        newPassword: BREACHED_PASSWORD,
      }),
    ).rejects.toMatchObject({ code: "AUTH_PASSWORD_BREACHED", status: 400 });
  });

  it("refuses a bundled common password at password change", async () => {
    const session = await provisionUser({
      email: "change@example.com",
      displayName: "Change Member",
      password: STRONG_PASSWORD,
      locale: "bn-BD",
      roles: ["learner"],
    });
    const [record] = await getAuthRepository().listSessionsByUserId(session.user.id);

    await expect(
      changePassword(
        { id: session.user.id },
        record!.id,
        { currentPassword: STRONG_PASSWORD, newPassword: BREACHED_PASSWORD },
      ),
    ).rejects.toMatchObject({ code: "AUTH_PASSWORD_BREACHED", status: 400 });
  });
});
