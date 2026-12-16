import type { AccessClaims } from "@/src/modules/identity/domain/auth-types";

export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type TaskActor = {
  id: string;
  roles: readonly string[];
  claims: AccessClaims;
};

export type AdminTask = {
  id: string;
  title: string;
  description: string;
  assigneeId?: string;
  assigneeName: string;
  priority: TaskPriority;
  status: TaskStatus;
  category: string;
  dueAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type CreateTaskInput = {
  title: string;
  description?: string;
  assigneeId?: string;
  assigneeName?: string;
  priority?: TaskPriority;
  category?: string;
  dueAt?: string;
};

export type UpdateTaskInput = {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  dueAt?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string;
  assigneeName?: string;
};

export type TaskRepository = {
  listTasks(): Promise<AdminTask[]>;
  getTaskById(id: string): Promise<AdminTask | undefined>;
  createTask(task: AdminTask): Promise<AdminTask>;
  updateTask(task: AdminTask): Promise<AdminTask>;
  deleteTask(id: string): Promise<boolean>;
};
