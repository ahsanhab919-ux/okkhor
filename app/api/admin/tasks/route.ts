import { NextRequest, NextResponse } from "next/server";

import { getSessionFromAccessToken } from "@/src/modules/identity/application/auth-service";
import {
  ACCESS_TOKEN_COOKIE,
  OWNER_ACCESS_TOKEN_COOKIE,
} from "@/src/modules/identity/domain/auth-config";
import { isStaff } from "@/src/modules/identity/domain/staff-authorization";
import {
  createAdminTask,
  deleteAdminTask,
  listAdminTasks,
  updateAdminTask,
} from "@/src/modules/tasks/application/task-service";
import { TaskError } from "@/src/modules/tasks/domain/task-schemas";
import type { TaskActor } from "@/src/modules/tasks/domain/task-types";

export const runtime = "nodejs";

async function resolveActor(request: NextRequest): Promise<TaskActor | undefined> {
  const ownerToken = request.cookies.get(OWNER_ACCESS_TOKEN_COOKIE)?.value;
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;

  let fallbackActor: TaskActor | undefined;

  for (const token of [ownerToken, accessToken]) {
    if (!token) continue;
    try {
      const session = await getSessionFromAccessToken(token);
      const actor: TaskActor = {
        id: session.user.id,
        roles: session.user.roles,
        claims: session.claims,
      };
      if (isStaff(session.claims)) {
        return actor;
      }
      fallbackActor ??= actor;
    } catch {
      // Try next cookie class if present.
    }
  }

  return fallbackActor;
}

function errorResponse(error: unknown) {
  if (error instanceof TaskError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { error: { code: "TASK_VALIDATION_FAILED", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }

  console.error("[tasks] Unexpected task management failure.", error);

  return NextResponse.json(
    { error: { code: "TASK_UNKNOWN", message: "Unexpected task management failure." } },
    { status: 500 },
  );
}

function unauthorizedResponse() {
  return NextResponse.json(
    { error: { code: "AUTH_UNAUTHORIZED", message: "Authentication is required." } },
    { status: 401 },
  );
}

export async function GET(request: NextRequest) {
  const actor = await resolveActor(request);

  if (!actor) {
    return unauthorizedResponse();
  }

  try {
    const tasks = await listAdminTasks(actor);
    return NextResponse.json({ tasks });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const actor = await resolveActor(request);

  if (!actor) {
    return unauthorizedResponse();
  }

  try {
    const body = await request.json();
    const task = await createAdminTask(actor, body);
    return NextResponse.json({ task }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await resolveActor(request);

  if (!actor) {
    return unauthorizedResponse();
  }

  try {
    const body = await request.json();
    const task = await updateAdminTask(actor, body);
    return NextResponse.json({ task });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  const actor = await resolveActor(request);

  if (!actor) {
    return unauthorizedResponse();
  }

  try {
    const id = request.nextUrl.searchParams.get("id")?.trim();

    if (!id) {
      throw new TaskError("Task id query parameter is required.", "TASK_VALIDATION_FAILED", 400);
    }

    await deleteAdminTask(actor, id);
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return errorResponse(error);
  }
}
