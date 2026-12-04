import { isCommonPassword } from "@/src/modules/identity/domain/common-passwords";
import { checkHibpRange } from "@/src/modules/identity/infrastructure/password-breach-hibp";

export type PasswordBreachDriver = "local" | "hibp";

/** Resolves the configured driver; anything other than "hibp" falls back to the offline local driver. */
export function resolvePasswordBreachDriver(): PasswordBreachDriver {
  const value = process.env.PASSWORD_BREACH_DRIVER?.trim().toLowerCase();

  return value === "hibp" ? "hibp" : "local";
}

/**
 * True when the password must be refused. The offline denylist always runs; the online HIBP layer
 * runs only when the driver is "hibp" and is fail-open — a timeout, a network error, or a non-2xx
 * response returns false (accept) after logging a structured warning.
 */
export async function checkPasswordBreached(password: string): Promise<boolean> {
  if (isCommonPassword(password)) {
    console.warn("[security] password_breached", JSON.stringify({ source: "local" }));

    return true;
  }

  if (resolvePasswordBreachDriver() === "local") {
    return false;
  }

  try {
    const hit = await checkHibpRange(password);

    if (hit) {
      console.warn("[security] password_breached", JSON.stringify({ source: "hibp" }));

      return true;
    }

    return false;
  } catch {
    console.warn("[security] password_breach_check_failed", JSON.stringify({ driver: "hibp" }));

    return false;
  }
}
