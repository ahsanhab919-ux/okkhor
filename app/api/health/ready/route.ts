import { NextResponse } from "next/server";

import { getSchedulerStatus } from "@/app/scheduler/scheduler-status";
import { checkDeliveryHealth } from "@/src/modules/media/infrastructure/delivery-health";
import { checkRedisHealth } from "@/src/modules/platform/infrastructure/cache-handler/redis-cache-store";
import { createLogger } from "@/src/modules/platform/infrastructure/logger";
import { getOutboxHealth, type OutboxHealth } from "@/src/modules/platform/infrastructure/outbox";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const log = createLogger("health.ready");

/**
 * Readiness probe (`GET /api/health/ready`): verifies PostgreSQL connectivity (`SELECT 1`) when
 * `DATABASE_URL` is configured, returning HTTP 503 if the database cannot be reached so load
 * balancers and container orchestrators do not route traffic to unhealthy instances.
 *
 * The probe reports **three distinct background signals** so an operator can tell a dead database
 * from a stalled loop:
 *
 * - `database` — the **hard dependency**. `connected` / `unreachable` / `memory` (no
 *   `DATABASE_URL` outside production) / `unconfigured` (no `DATABASE_URL` in production, 503).
 * - `scheduler` — the recurring-job runner's state (`running` / `standby` / `disabled` /
 *   `not_started`), its leader flag, and its last tick. Advisory: a standby is a healthy state.
 * - `outbox` — the outbox backlog: `{ pending, failed, oldestPendingAgeMs }`. Advisory: a growing
 *   backlog makes a stuck relay visible but never fails readiness on its own (`delivery` is advisory
 *   in the same way, per `D9`).
 */
export async function GET() {
  const checkedAt = new Date().toISOString();
  const [delivery, redis] = await Promise.all([checkDeliveryHealth(), checkRedisHealth()]);
  const scheduler = getSchedulerStatus();

  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        {
          status: "not_ready",
          database: "unconfigured",
          scheduler,
          outbox: null,
          delivery,
          redis,
          checkedAt,
        },
        { status: 503 },
      );
    }

    return NextResponse.json({
      status: "ready",
      database: "memory",
      scheduler,
      outbox: null,
      delivery,
      redis,
      checkedAt,
    });
  }

  try {
    const pool = getSharedPostgresPool();
    await pool.query("SELECT 1");

    let outbox: OutboxHealth | null = null;

    try {
      outbox = await getOutboxHealth();
    } catch (error) {
      // The database answered `SELECT 1`, so this is a read fault on one table, not un-readiness.
      log.warn("Outbox health read failed.", {
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }

    return NextResponse.json({
      status: "ready",
      database: "connected",
      scheduler,
      outbox,
      delivery,
      redis,
      checkedAt,
    });
  } catch (error) {
    log.error("PostgreSQL readiness check failed.", {}, error);

    return NextResponse.json(
      {
        status: "not_ready",
        database: "unreachable",
        scheduler,
        outbox: null,
        delivery,
        redis,
        checkedAt,
      },
      { status: 503 },
    );
  }
}
