import { NextResponse } from "next/server";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Readiness probe (`GET /api/health/ready`): verifies PostgreSQL connectivity (`SELECT 1`) when
 * `DATABASE_URL` is configured, returning HTTP 503 if the database cannot be reached so load
 * balancers and container orchestrators do not route traffic to unhealthy instances.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();

  if (!process.env.DATABASE_URL) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        { status: "not_ready", database: "unconfigured", checkedAt },
        { status: 503 },
      );
    }

    return NextResponse.json({
      status: "ready",
      database: "memory",
      checkedAt,
    });
  }

  try {
    const pool = getSharedPostgresPool();
    await pool.query("SELECT 1");

    return NextResponse.json({
      status: "ready",
      database: "connected",
      checkedAt,
    });
  } catch (error) {
    console.error("[health/ready] PostgreSQL readiness check failed.", error);

    return NextResponse.json(
      {
        status: "not_ready",
        database: "unreachable",
        checkedAt,
      },
      { status: 503 },
    );
  }
}
