import { z } from "zod";

import { TASK_PRIORITIES, TASK_STATUSES } from "./task-types";

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, "Task title must be at least 3 characters.").max(160),
  description: z.string().trim().max(2000).default(""),
  assigneeId: z.string().trim().max(64).optional(),
  assigneeName: z.string().trim().min(1).max(80).default("Unassigned"),
  priority: z.enum(TASK_PRIORITIES).default("medium"),
  category: z.string().trim().min(1).max(40).default("operations"),
  dueAt: z.string().trim().max(40).optional(),
});

export const updateTaskSchema = z.object({
  id: z.string().trim().min(1, "Task id is required.").max(64),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: z.string().trim().max(64).optional(),
  assigneeName: z.string().trim().min(1).max(80).optional(),
});

export class TaskError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "TASK_FORBIDDEN"
      | "TASK_VALIDATION_FAILED"
      | "TASK_NOT_FOUND"
      | "TASK_UNKNOWN",
    public readonly status: number,
  ) {
    super(message);
    this.name = "TaskError";
  }
}
