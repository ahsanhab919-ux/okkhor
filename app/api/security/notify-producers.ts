import { runOutboxHandlerBestEffort } from "@/app/outbox/dispatch-sync";
import { isOutboxEnabled } from "@/app/outbox/relay-config";

/**
 * Composition-root security producers: the **memory-mode fallback** for the account-security notices
 * the member cannot mute (`D9`).
 *
 * When the durable outbox is the delivery path (`isOutboxEnabled()`), the identity repository has
 * already appended the `security.new_device`/`security.password_changed`/`security.reset_requested`
 * event inside the write's own transaction and the relay delivers, so each helper is a no-op
 * (`transactional-outbox-design.md` §5, §8). They matter only in memory-mode development and tests,
 * where there is no transaction to join: each dispatches the very same handler synchronously, and
 * swallows a failure so a best-effort security notice never fails the sign-in, password change, or
 * reset it reports on.
 *
 * The handler bodies, copy, and dedupe keys live in exactly one place (`app/outbox/handlers.ts`), so
 * the durable and in-memory paths cannot drift (`security-settings-slice.md` §6, §8).
 */

/** A new device signed in. The device id is the dedupe key, so one notice is sent per device. */
export async function notifyNewDeviceSignIn(
  recipientId: string,
  input: { deviceId: string; deviceName: string },
): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("security.new_device", {
    userId: recipientId,
    deviceId: input.deviceId,
    deviceName: input.deviceName,
  });
}

export async function notifyPasswordChanged(recipientId: string): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("security.password_changed", {
    userId: recipientId,
    changedAt: new Date().toISOString(),
  });
}

export async function notifyPasswordResetRequested(recipientId: string): Promise<void> {
  if (isOutboxEnabled()) {
    return;
  }

  await runOutboxHandlerBestEffort("security.reset_requested", {
    userId: recipientId,
    requestedAt: new Date().toISOString(),
  });
}
