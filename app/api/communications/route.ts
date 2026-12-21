import type { NextRequest } from "next/server";

import {
  createAnnouncement,
  setAnnouncementStatus,
} from "@/src/modules/communications/application/announcement-service";
import { communicationsErrorResponse, communicationsJson } from "@/src/modules/communications/api/announcement-http";
import { hasScope } from "@/src/modules/identity/domain/staff-authorization";
import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";
import { CommunicationsError } from "@/src/modules/communications/domain/announcement-errors";
import { authErrorResponse } from "@/src/modules/identity/api/auth-http";
import { AuthError } from "@/src/modules/identity/domain/auth-errors";

import { broadcastAnnouncement } from "./broadcast-producers";
import { resolveCommunicationsActor } from "./communications-actor";

export const runtime = "nodejs";

/**
 * Composes a new announcement. Administrator-only; the announcement is stamped with the caller's id
 * as its creator and starts as a draft (`broadcast-center-slice.md` §6.1).
 */
export async function POST(request: NextRequest) {
  try {
    const actor = await resolveCommunicationsActor(request);
    const body = await request.json();
    const announcement = await createAnnouncement(actor, body);

    return communicationsJson({ announcement }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communicationsErrorResponse(error, request);
  }
}

/**
 * Sets an announcement's status. Administrator-only. When the announcement becomes `published`, the
 * route fans out one `announcement` notification per recipient of its segment **after** the write
 * commits; the fan-out is best-effort and never changes the response
 * (`broadcast-center-slice.md` §6.2, §8).
 */
export async function PATCH(request: NextRequest) {
  try {
    const actor = await resolveCommunicationsActor(request);
    const body = await request.json();
    const announcement = await setAnnouncementStatus(actor, body);

    if (announcement.status === "published") {
      await broadcastAnnouncement(actor, announcement);
    }

    return communicationsJson({ announcement });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }

    return communicationsErrorResponse(error, request);
  }
}

/** Deletes a draft or archived announcement by `?id=...`. Administrator (`communications`) only. */
export async function DELETE(request: NextRequest) {
  try {
    const actor = await resolveCommunicationsActor(request);
    if (!hasScope(actor.claims, "communications")) {
      throw new CommunicationsError("Only a communications admin can delete announcements.", "COMMUNICATIONS_FORBIDDEN", 403);
    }
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id) {
      throw new CommunicationsError("id query parameter is required.", "COMMUNICATIONS_VALIDATION_FAILED", 400);
    }
    const pool = getSharedPostgresPool();
    const res = await pool.query(`DELETE FROM announcements WHERE id = $1`, [id]);
    if (res.rowCount === 0) {
      throw new CommunicationsError("Announcement not found.", "COMMUNICATIONS_NOT_FOUND", 404);
    }
    return communicationsJson({ ok: true, id });
  } catch (error) {
    if (error instanceof AuthError) {
      return authErrorResponse(error, request);
    }
    return communicationsErrorResponse(error, request);
  }
}
