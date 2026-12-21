/**
 * Pillar 3 — SQLite-backed Durable Object for Strongly-Consistent Concurrent Stream Limiting.
 *
 * One instance per `userId` (`VIEWER_SESSIONS.get(VIEWER_SESSIONS.idFromName(userId))`).
 * Enforces Okkhor's plan concurrency limits (`1` Mobile ৳149, `2` Standard ৳299, `4` Premium ৳549)
 * with strong consistency at Cloudflare's edge, stopping multi-household password sharing without
 * adding write pressure to Supabase PostgreSQL.
 *
 * Uses structural SQLite interfaces so the exact same class is directly unit-testable in Node/Vitest
 * without requiring Cloudflare runtime globals.
 */

export const DEFAULT_STREAM_TTL_MS = 90_000;

export interface ActiveStreamRow {
  device_id: string;
  episode_id: string;
  last_seen_ms: number;
}

export interface SqlCursor<T = Record<string, unknown>> {
  toArray(): T[];
}

export interface SqlStorage {
  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): SqlCursor<T>;
}

export interface ViewerSessionStorage {
  sql: SqlStorage;
  setAlarm?(scheduledTime: number | Date): Promise<void>;
}

export interface ViewerSessionState {
  storage: ViewerSessionStorage;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

export type AdmitResult =
  | { allowed: true; activeCount: number; maxStreams: number; activeDevices: string[] }
  | { allowed: false; activeCount: number; maxStreams: number; activeDevices: string[] };

export class ViewerSessionDO {
  private readonly ctx: ViewerSessionState;

  constructor(ctx: ViewerSessionState) {
    this.ctx = ctx;
    void this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS active_streams (
          device_id TEXT PRIMARY KEY,
          episode_id TEXT NOT NULL,
          last_seen_ms INTEGER NOT NULL
        )
      `);
    });
  }

  private pruneStale(nowMs: number, ttlMs: number): void {
    const cutoff = nowMs - ttlMs;
    this.ctx.storage.sql.exec("DELETE FROM active_streams WHERE last_seen_ms < ?", cutoff);
  }

  private listActiveRows(): ActiveStreamRow[] {
    return this.ctx.storage.sql
      .exec<ActiveStreamRow>("SELECT device_id, episode_id, last_seen_ms FROM active_streams ORDER BY last_seen_ms DESC")
      .toArray();
  }

  /**
   * Admits or refreshes a device stream under the user's tier limit.
   * Re-admitting the same `deviceId` (heartbeat / episode switch) is always idempotent.
   */
  async admit(input: {
    deviceId: string;
    episodeId: string;
    maxStreams: number;
    nowMs?: number;
    ttlMs?: number;
  }): Promise<AdmitResult> {
    const nowMs = input.nowMs ?? Date.now();
    const ttlMs = input.ttlMs ?? DEFAULT_STREAM_TTL_MS;
    const maxStreams = Math.max(1, Math.floor(input.maxStreams));

    this.pruneStale(nowMs, ttlMs);
    const active = this.listActiveRows();
    const alreadyActive = active.some((row) => row.device_id === input.deviceId);

    if (!alreadyActive && active.length >= maxStreams) {
      return {
        allowed: false,
        activeCount: active.length,
        maxStreams,
        activeDevices: active.map((r) => r.device_id),
      };
    }

    this.ctx.storage.sql.exec(
      `INSERT INTO active_streams (device_id, episode_id, last_seen_ms)
       VALUES (?, ?, ?)
       ON CONFLICT(device_id) DO UPDATE SET episode_id = excluded.episode_id, last_seen_ms = excluded.last_seen_ms`,
      input.deviceId,
      input.episodeId,
      nowMs,
    );

    if (this.ctx.storage.setAlarm) {
      await this.ctx.storage.setAlarm(nowMs + ttlMs + 5_000).catch(() => {});
    }

    const updated = this.listActiveRows();
    return {
      allowed: true,
      activeCount: updated.length,
      maxStreams,
      activeDevices: updated.map((r) => r.device_id),
    };
  }

  async release(deviceId: string, nowMs = Date.now(), ttlMs = DEFAULT_STREAM_TTL_MS): Promise<{ activeCount: number }> {
    this.ctx.storage.sql.exec("DELETE FROM active_streams WHERE device_id = ?", deviceId);
    this.pruneStale(nowMs, ttlMs);
    const remaining = this.listActiveRows();
    return { activeCount: remaining.length };
  }

  async status(nowMs = Date.now(), ttlMs = DEFAULT_STREAM_TTL_MS): Promise<{
    activeCount: number;
    activeDevices: ActiveStreamRow[];
  }> {
    this.pruneStale(nowMs, ttlMs);
    const activeDevices = this.listActiveRows();
    return { activeCount: activeDevices.length, activeDevices };
  }

  async alarm(): Promise<void> {
    this.pruneStale(Date.now(), DEFAULT_STREAM_TTL_MS);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/admit") {
      const body = (await request.json()) as {
        deviceId?: string;
        episodeId?: string;
        maxStreams?: number;
      };
      if (!body.deviceId || !body.episodeId || typeof body.maxStreams !== "number") {
        return Response.json({ error: "Invalid admit payload" }, { status: 400 });
      }
      const result = await this.admit({
        deviceId: body.deviceId,
        episodeId: body.episodeId,
        maxStreams: body.maxStreams,
      });
      return Response.json(result, { status: result.allowed ? 200 : 409 });
    }

    if (request.method === "POST" && url.pathname === "/release") {
      const body = (await request.json()) as { deviceId?: string };
      if (!body.deviceId) {
        return Response.json({ error: "deviceId required" }, { status: 400 });
      }
      return Response.json(await this.release(body.deviceId));
    }

    if (request.method === "GET" && url.pathname === "/status") {
      return Response.json(await this.status());
    }

    return new Response("Not found", { status: 404 });
  }
}
