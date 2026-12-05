import { z } from "zod";

/** A heartbeat older than this makes a stream stale and frees its concurrency slot (D5). */
export const STREAM_STALE_AFTER_SECONDS = 120;
/** Matches the player's progress cadence so one client timer drives both writes (`watch-player.tsx`). */
export const STREAM_HEARTBEAT_INTERVAL_SECONDS = 5;

/** The open/heartbeat payload. `deviceId` is the trusted `auth_devices.id` the client is bound to. */
export const openStreamSchema = z.object({
  episodeId: z.string().trim().min(1, "An episode id is required.").max(100, "The episode id is too long."),
  deviceId: z.string().trim().min(1).max(100).optional(),
});

export type OpenStreamPayload = z.infer<typeof openStreamSchema>;
