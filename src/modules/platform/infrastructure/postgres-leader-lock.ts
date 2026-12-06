import { Client } from "pg";

import { getPostgresPoolConfig } from "@/src/modules/platform/infrastructure/postgres-config";

/**
 * A Postgres advisory lock used to elect a single scheduler leader.
 *
 * The recurring-job runner's last-attempt map is process-local, so running it on two replicas would
 * run every job twice (once per replica). A **session-level advisory lock** fixes that without a new
 * dependency: the first replica to `pg_try_advisory_lock` holds the lock for the life of its
 * dedicated connection; every other replica gets `false` and stays a follower. If the leader's
 * connection dies, Postgres releases the lock automatically and a follower can take over — the
 * failover the single-process assumption never had.
 *
 * The lock needs a connection that outlives a pooled checkout, so each attempt opens its **own**
 * `Client` (never the shared pool) and holds it for the leadership's duration.
 */

/** A held leadership: release it, or register a step-down callback for a lost connection. */
export type LeaderLockHandle = {
  /** Release the lock and close the dedicated connection. Idempotent. */
  release: () => Promise<void>;
  /** Register a handler invoked (once) if the held connection drops, so the holder can step down. */
  onLost: (handler: () => void) => void;
};

export type LeaderLock = {
  /** Try once to become leader. Resolves to a handle on success, or `null` when already held. */
  tryAcquire: () => Promise<LeaderLockHandle | null>;
};

/**
 * Builds a leader lock backed by `pg_try_advisory_lock(hashtext(name), 0)`. `hashtext` namespaces
 * the lock to this application (the second key is a fixed namespace `0`), keeping it off any other
 * advisory locks the database might use.
 */
export function createPostgresLeaderLock(name: string): LeaderLock {
  return {
    async tryAcquire(): Promise<LeaderLockHandle | null> {
      const client = new Client(getPostgresPoolConfig());

      let lost = false;
      let released = false;
      let onLost: (() => void) | undefined;

      // A dropped/killed backend must surface as a step-down, not an unhandled 'error' crash.
      const markLost = () => {
        if (lost || released) {
          return;
        }

        lost = true;
        onLost?.();
      };

      client.on("error", markLost);
      client.on("end", markLost);

      try {
        await client.connect();
        const result = await client.query<{ acquired: boolean }>(
          "SELECT pg_try_advisory_lock(hashtext($1), 0) AS acquired",
          [name],
        );

        if (result.rows[0]?.acquired !== true) {
          await client.end().catch(() => {});
          return null;
        }

        return {
          onLost: (handler) => {
            onLost = handler;
          },
          release: async () => {
            if (released) {
              return;
            }

            released = true;

            if (!lost) {
              await client.query("SELECT pg_advisory_unlock(hashtext($1), 0)", [name]).catch(() => {});
            }

            await client.end().catch(() => {});
          },
        };
      } catch (error) {
        await client.end().catch(() => {});

        throw error;
      }
    },
  };
}
