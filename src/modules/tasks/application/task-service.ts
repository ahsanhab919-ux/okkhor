import { randomUUID } from "node:crypto";

import { ZodError } from "zod";

import { hasScope } from "@/src/modules/identity/domain/staff-authorization";

import { createTaskSchema, TaskError, updateTaskSchema } from "../domain/task-schemas";
import type { AdminTask, CreateTaskInput, TaskActor, UpdateTaskInput } from "../domain/task-types";
import { getTaskRepository } from "../infrastructure/task-repository";

function assertAdmin(actor: TaskActor) {
  if (!hasScope(actor.claims, "task-manager")) {
    throw new TaskError("Only a task manager can manage operational tasks.", "TASK_FORBIDDEN", 403);
  }
}

function parseSchema<T>(schema: { parse: (value: unknown) => T }, input: unknown): T {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new TaskError(
        error.issues[0]?.message || "Task payload failed validation.",
        "TASK_VALIDATION_FAILED",
        400,
      );
    }

    throw error;
  }
}

export async function listAdminTasks(actor: TaskActor): Promise<AdminTask[]> {
  assertAdmin(actor);
  return getTaskRepository().listTasks();
}

export async function createAdminTask(actor: TaskActor, input: CreateTaskInput): Promise<AdminTask> {
  assertAdmin(actor);

  const parsed = parseSchema(createTaskSchema, input);
  const now = new Date().toISOString();
  const task: AdminTask = {
    id: randomUUID(),
    title: parsed.title,
    description: parsed.description,
    assigneeId: parsed.assigneeId,
    assigneeName: parsed.assigneeName,
    priority: parsed.priority,
    status: "todo",
    category: parsed.category,
    dueAt: parsed.dueAt,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  };

  return getTaskRepository().createTask(task);
}

export async function updateAdminTask(actor: TaskActor, input: UpdateTaskInput): Promise<AdminTask> {
  assertAdmin(actor);

  const parsed = parseSchema(updateTaskSchema, input);
  const repository = getTaskRepository();
  const existing = await repository.getTaskById(parsed.id);

  if (!existing) {
    throw new TaskError("Operational task was not found.", "TASK_NOT_FOUND", 404);
  }

  const updated: AdminTask = {
    ...existing,
    title: parsed.title ?? existing.title,
    description: parsed.description ?? existing.description,
    category: parsed.category ?? existing.category,
    dueAt: parsed.dueAt !== undefined ? parsed.dueAt : existing.dueAt,
    status: parsed.status ?? existing.status,
    priority: parsed.priority ?? existing.priority,
    assigneeId: parsed.assigneeId !== undefined ? parsed.assigneeId || undefined : existing.assigneeId,
    assigneeName: parsed.assigneeName ?? existing.assigneeName,
    updatedAt: new Date().toISOString(),
  };

  return repository.updateTask(updated);
}

export async function deleteAdminTask(actor: TaskActor, id: string): Promise<void> {
  assertAdmin(actor);

  const deleted = await getTaskRepository().deleteTask(id);

  if (!deleted) {
    throw new TaskError("Operational task was not found.", "TASK_NOT_FOUND", 404);
  }
}
