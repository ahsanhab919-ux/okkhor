import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";

import { resolveOwnerActor } from "@/app/api/auth/owner/security-actor";
import {
  authErrorResponse,
  authJson,
  getClientIdentifier,
} from "@/src/modules/identity/api/auth-http";
import { enforceAuthRateLimit } from "@/src/modules/identity/application/auth-rate-limit";
import { assertOwnerSecondFactor } from "@/src/modules/identity/application/auth-service";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

export const runtime = "nodejs";

/** Resets a non-owner staff account's TOTP credential so they can re-pair on next sign-in. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { actor } = await resolveOwnerActor(request);
    await enforceAuthRateLimit("ownerStaffMutation", `${actor.sub}:${getClientIdentifier(request)}`);

    const { id: targetUserId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { freshTotp?: string };

    await assertOwnerSecondFactor(actor.sub, { code: body.freshTotp ?? "" });

    if (targetUserId === actor.sub) {
      throw new AuthError("Use recovery codes to reset your own owner authenticator.", "AUTH_FORBIDDEN", 403);
    }

    const pool = getSharedPostgresPool();
    const target = await pool.query<{ id: string; account_kind: string; staff_tier: string | null }>(
      `SELECT id, account_kind, staff_tier FROM auth_users WHERE id = $1 LIMIT 1`,
      [targetUserId],
    );
    if (target.rowCount === 0 || target.rows[0].account_kind !== "staff") {
      throw new AuthError("Staff account not found.", "AUTH_USER_NOT_FOUND", 404);
    }
    if (target.rows[0].staff_tier === "owner") {
      throw new AuthError("Cannot reset another owner's authenticator here.", "AUTH_FORBIDDEN", 403);
    }

    await pool.query(`DELETE FROM auth_totp_credentials WHERE user_id = $1`, [targetUserId]);
    await pool.query(
      `UPDATE auth_sessions SET revoked_at = now(), revoke_reason = 'owner_totp_reset' WHERE user_id = $1 AND revoked_at IS NULL`,
      [targetUserId],
    );
    await pool.query(
      `INSERT INTO auth_admin_audit (id, user_id, event, ip, user_agent, metadata) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        randomUUID(),
        actor.sub,
        "owner.staff.totp_reset",
        getClientIdentifier(request),
        request.headers.get("user-agent") ?? "",
        JSON.stringify({ targetUserId }),
      ],
    );

    return authJson({ success: true });
  } catch (error) {
    return authErrorResponse(error, request);
  }
}
