import { NextResponse } from "next/server";

import { checkDeliveryHealth } from "@/src/modules/media/infrastructure/delivery-health";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Readiness probe (`GET /api/health/ready`): verifies PostgreSQL connectivity (`SELECT 1`) when
 * `DATABASE_URL` is configured, returning HTTP 503 if the database cannot be reached so load
 * balancers and container orchestrators do not route traffic to unhealthy instances.
 *
 * The `delivery` sub-signal is advisory (`D9`): it reports whether the object-storage probe
 * succeeded, but never fails readiness on its own — the database is the hard dependency.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();
  const delivery = await checkDeliveryHealth();

  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { status: "not_ready", database: "unconfigured", delivery, checkedAt },
        { status: 503 },
      );
    }

    return NextResponse.json({
      status: "ready",
      database: "memory",
      delivery,
      checkedAt,
    });
  }

  try {
    const pool = getSharedPostgresPool();
    await pool.query("SELECT 1");

    return NextResponse.json({
      status: "ready",
      database: "connected",
      delivery,
      checkedAt,
    });
  } catch (error) {
    console.error("[health/ready] PostgreSQL readiness check failed.", error);

    return NextResponse.json(
      {
        status: "not_ready",
        database: "unreachable",
        delivery,
        checkedAt,
      },
      { status: 503 },
    );
  }
}
