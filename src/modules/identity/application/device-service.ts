import { maskLastIp } from "@/src/modules/identity/domain/auth-devices";
import type { DeviceType } from "@/src/modules/identity/domain/device-classification";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import type { AuthDeviceRecord } from "@/src/modules/identity/domain/auth-types";
import { getAuthRepository } from "@/src/modules/identity/infrastructure/auth-repository";

export type DeviceSummary = {
  id: string;
  name: string;
  deviceType: DeviceType;
  firstSeenAt: string;
  lastSeenAt: string;
  lastIp?: string;
  isCurrent: boolean;
};

const DEFAULT_NAMES: Record<DeviceType, string> = {
  phone: "Phone",
  tablet: "Tablet",
  computer: "Computer",
  tv: "TV",
  other: "Unknown device",
};

function toSummary(device: AuthDeviceRecord, currentDeviceId?: string): DeviceSummary {
  const deviceType = device.deviceType ?? "other";

  return {
    id: device.id,
    name: device.deviceName?.trim() || DEFAULT_NAMES[deviceType],
    deviceType,
    firstSeenAt: device.firstSeenAt ?? device.createdAt,
    lastSeenAt: device.lastSeenAt,
    lastIp: device.lastIp ? maskLastIp(device.lastIp) : undefined,
    isCurrent: device.id === currentDeviceId,
  };
}

/** The member's own devices, newest-seen first (`§4.4 GET /api/account/devices`). */
export async function listDevices(
  userId: string,
  currentDeviceId?: string,
): Promise<DeviceSummary[]> {
  const devices = await getAuthRepository().listDevicesByUserId(userId);

  return devices.map((device) => toSummary(device, currentDeviceId));
}

/** Renames one of the caller's own devices. A name is trimmed and bounded to 60 characters. */
export async function renameDevice(
  actor: { id: string },
  deviceId: string,
  name: string,
): Promise<DeviceSummary> {
  const trimmed = name.trim();

  if (!trimmed || trimmed.length > 60) {
    throw new AuthError("A device name must be between 1 and 60 characters.", "AUTH_VALIDATION_FAILED", 400);
  }

  const repository = getAuthRepository();
  const device = await repository.getDeviceById(deviceId);

  if (!device || device.userId !== actor.id) {
    throw new AuthError("Device not found.", "AUTH_DEVICE_NOT_FOUND", 404);
  }

  await repository.setDeviceName(deviceId, trimmed);
  return toSummary({ ...device, deviceName: trimmed });
}

/**
 * Signs one device out (`§4.4 DELETE /api/account/devices/[id]`): every live session bound to that
 * device is revoked, then the device row is removed. A device that is unknown or owned by another
 * member raises `AUTH_DEVICE_NOT_FOUND` (404).
 */
export async function revokeDevice(
  actor: { id: string },
  deviceId: string,
): Promise<{ id: string }> {
  const repository = getAuthRepository();
  const device = await repository.getDeviceById(deviceId);

  if (!device || device.userId !== actor.id) {
    throw new AuthError("Device not found.", "AUTH_DEVICE_NOT_FOUND", 404);
  }

  const now = new Date().toISOString();
  const sessions = await repository.listSessionsByUserId(actor.id);

  for (const session of sessions) {
    if (session.deviceId === deviceId && !session.revokedAt) {
      await repository.updateSession({ ...session, revokedAt: now, revokeReason: "device_revoke" });
    }
  }

  await repository.deleteDevice(deviceId);
  return { id: deviceId };
}

/** Signs out every device except the caller's current one (`§4.4 POST /api/auth/sessions/revoke-all`). */
export async function revokeAllOtherDevices(
  actor: { id: string },
  currentDeviceId?: string,
): Promise<{ revoked: number }> {
  const repository = getAuthRepository();
  const sessions = await repository.listSessionsByUserId(actor.id);

  // Identify the caller's current family from the current device, then revoke every *other* family
  // whole. Revoking by family (like `logoutUser`/`changePassword`) also catches sessions with no
  // device id, which the previous per-row device check silently skipped.
  const currentFamilyId = currentDeviceId
    ? sessions.find((session) => session.deviceId === currentDeviceId && !session.revokedAt)?.familyId
    : undefined;

  const families = new Set(
    sessions
      .filter((session) => !session.revokedAt && session.familyId !== currentFamilyId)
      .map((session) => session.familyId),
  );

  for (const familyId of families) {
    await repository.revokeSessionsByFamilyId(familyId, "device_revoke");
  }

  await repository.deleteDevicesByUserId(actor.id, currentDeviceId);

  return { revoked: families.size };
}
