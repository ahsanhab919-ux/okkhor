import { randomUUID } from "node:crypto";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import {
  PROFILE_AVATAR_KEYS,
  PROFILE_DEVICES,
  type MemberSubProfile,
  type ProfileAvatarKey,
  type ProfileDevice,
} from "../domain/member-profiles";

const memoryProfiles = new Map<string, MemberSubProfile[]>();

export function resetMemberProfilesForTesting(): void {
  memoryProfiles.clear();
}

type DbRow = {
  id: string;
  user_id: string;
  name: string;
  avatar_key: string;
  is_kids: boolean;
  preferred_devices: string[] | null;
  is_default: boolean;
  created_at: Date | string;
  updated_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapRow(row: DbRow): MemberSubProfile {
  const avatarKey = (PROFILE_AVATAR_KEYS as readonly string[]).includes(row.avatar_key)
    ? (row.avatar_key as ProfileAvatarKey)
    : "scholar";
  const preferredDevices = (row.preferred_devices ?? ["web"]).filter((d): d is ProfileDevice =>
    (PROFILE_DEVICES as readonly string[]).includes(d),
  );
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    avatarKey,
    isKids: row.is_kids,
    preferredDevices: preferredDevices.length > 0 ? preferredDevices : ["web"],
    isDefault: row.is_default,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function isMemoryMode(): boolean {
  const driver = process.env.AUTH_STORAGE_DRIVER;
  if (driver === "memory") return true;
  if (driver === "postgres") return false;
  return process.env.NODE_ENV === "test" && !process.env.DATABASE_URL;
}

export async function listProfilesByUserId(userId: string): Promise<MemberSubProfile[]> {
  if (isMemoryMode()) {
    return [...(memoryProfiles.get(userId) ?? [])];
  }

  const pool = getSharedPostgresPool();
  const { rows } = await pool.query<DbRow>(
    `SELECT id, user_id, name, avatar_key, is_kids, preferred_devices, is_default, created_at, updated_at
     FROM public.member_profiles
     WHERE user_id = $1
     ORDER BY created_at ASC, id ASC`,
    [userId],
  );
  return rows.map(mapRow);
}

export async function insertProfile(
  userId: string,
  input: {
    name: string;
    avatarKey: ProfileAvatarKey;
    isKids: boolean;
    preferredDevices: ProfileDevice[];
    isDefault: boolean;
  },
): Promise<MemberSubProfile> {
  const now = new Date().toISOString();
  const record: MemberSubProfile = {
    id: randomUUID(),
    userId,
    name: input.name,
    avatarKey: input.avatarKey,
    isKids: input.isKids,
    preferredDevices: input.preferredDevices,
    isDefault: input.isDefault,
    createdAt: now,
    updatedAt: now,
  };

  if (isMemoryMode()) {
    const list = memoryProfiles.get(userId) ?? [];
    list.push(record);
    memoryProfiles.set(userId, list);
    return record;
  }

  const pool = getSharedPostgresPool();
  const { rows } = await pool.query<DbRow>(
    `INSERT INTO public.member_profiles
       (id, user_id, name, avatar_key, is_kids, preferred_devices, is_default, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::text[], $7, $8::timestamptz, $9::timestamptz)
     RETURNING id, user_id, name, avatar_key, is_kids, preferred_devices, is_default, created_at, updated_at`,
    [
      record.id,
      record.userId,
      record.name,
      record.avatarKey,
      record.isKids,
      record.preferredDevices,
      record.isDefault,
      record.createdAt,
      record.updatedAt,
    ],
  );
  return mapRow(rows[0]);
}

export async function updateProfileRow(
  userId: string,
  profileId: string,
  patch: {
    name?: string;
    avatarKey?: ProfileAvatarKey;
    isKids?: boolean;
    preferredDevices?: ProfileDevice[];
  },
): Promise<MemberSubProfile | null> {
  if (isMemoryMode()) {
    const list = memoryProfiles.get(userId) ?? [];
    const idx = list.findIndex((p) => p.id === profileId);
    if (idx === -1) return null;
    const updated: MemberSubProfile = {
      ...list[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    return updated;
  }

  const pool = getSharedPostgresPool();
  const { rows } = await pool.query<DbRow>(
    `UPDATE public.member_profiles
     SET name = COALESCE($3, name),
         avatar_key = COALESCE($4, avatar_key),
         is_kids = COALESCE($5, is_kids),
         preferred_devices = COALESCE($6::text[], preferred_devices),
         updated_at = now()
     WHERE id = $1 AND user_id = $2
     RETURNING id, user_id, name, avatar_key, is_kids, preferred_devices, is_default, created_at, updated_at`,
    [
      profileId,
      userId,
      patch.name ?? null,
      patch.avatarKey ?? null,
      patch.isKids ?? null,
      patch.preferredDevices ?? null,
    ],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function deleteProfileRow(userId: string, profileId: string): Promise<boolean> {
  if (isMemoryMode()) {
    const list = memoryProfiles.get(userId) ?? [];
    const idx = list.findIndex((p) => p.id === profileId);
    if (idx === -1) return false;
    list.splice(idx, 1);
    return true;
  }

  const pool = getSharedPostgresPool();
  const result = await pool.query(
    `DELETE FROM public.member_profiles WHERE id = $1 AND user_id = $2`,
    [profileId, userId],
  );
  return (result.rowCount ?? 0) > 0;
}
