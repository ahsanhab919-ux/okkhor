import { describe, expect, it } from "vitest";

import { AuthError } from "@/src/modules/identity/domain/auth-errors";

describe("AuthError", () => {
  it("carries the AUTH_PASSWORD_BREACHED code with a 400 status", () => {
    const error = new AuthError(
      "Choose a different password — this one has appeared in a known data breach.",
      "AUTH_PASSWORD_BREACHED",
      400,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AuthError");
    expect(error.code).toBe("AUTH_PASSWORD_BREACHED");
    expect(error.status).toBe(400);
  });
});
