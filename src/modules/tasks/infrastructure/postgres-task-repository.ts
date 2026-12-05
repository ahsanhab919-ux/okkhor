import type { Pool } from "pg";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

import { TaskError } from "../domain/task-schemas";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  type AdminTask,
  type TaskPriority,
  type TaskRepository,
  type TaskStatus,
} from "../domain/task-types";

type PostgresTaskRow = {
  id: string;
  title: string;
  description: string;
  assignee_id: string | null;
  assignee_name: string;
  priority: string;
  status: string;
  category: string;
  due_at: Date | string | null;
  created_by: string;
  created_at: Date | string;
  updated_at: Date | string;
};

declare global {
  var __okkhorPostgresTaskRepository: TaskRepository | undefined;
}

/** Renders a `timestamptz` (a `Date` from `pg`) or a stored string as an ISO-8601 instant. */
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapPriority(value: string): TaskPriority {
  return (TASK_PRIORITIES as readonly string[]).includes(value) ? (value as TaskPriority) : "medium";
}

function mapStatus(value: string): TaskStatus {
  return (TASK_STATUSES as readonly string[]).includes(value) ? (value as TaskStatus) : "todo";
}

function mapRow(row: PostgresTaskRow): AdminTask {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    assigneeId: row.assignee_id || undefined,
    assigneeName: row.assignee_name,
    priority: mapPriority(row.priority),
    status: mapStatus(row.status),
    category: row.category,
    dueAt: toIso(row.due_at),
    createdBy: row.created_by,
    createdAt: toIsoRequired(row.created_at),
    updatedAt: toIsoRequired(row.updated_at),
  };
}

const COLUMNS =
  "id, title, description, assignee_id, assignee_name, priority, status, category, due_at, created_by, created_at, updated_at";

function createPostgresTaskRepository(pool: Pool): TaskRepository {
  return {
    async listTasks() {
      const result = await pool.query<PostgresTaskRow>(
        `SELECT ${COLUMNS} FROM admin_tasks ORDER BY updated_at DESC, id DESC LIMIT 200`,
      );

      return result.rows.map(mapRow);
    },

    async getTaskById(id) {
      const result = await pool.query<PostgresTaskRow>(
        `SELECT ${COLUMNS} FROM admin_tasks WHERE id = $1 LIMIT 1`,
        [id],
      );

      return result.rows[0] ? mapRow(result.rows[0]) : undefined;
    },

    async createTask(task) {
      await pool.query(
        `
          INSERT INTO admin_tasks (${COLUMNS})
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        `,
        [
          task.id,
          task.title,
          task.description,
          task.assigneeId ?? null,
          task.assigneeName,
          task.priority,
          task.status,
          task.category,
          task.dueAt ?? null,
          task.createdBy,
          task.createdAt,
          task.updatedAt,
        ],
      );

      return task;
    },

    async updateTask(task) {
      const result = await pool.query(
        `
          UPDATE admin_tasks
          SET title = $2,
              description = $3,
              category = $4,
              due_at = $5,
              status = $6,
              priority = $7,
              assignee_id = $8,
              assignee_name = $9,
              updated_at = $10
          WHERE id = $1
        `,
        [
          task.id,
          task.title,
          task.description,
          task.category,
          task.dueAt ?? null,
          task.status,
          task.priority,
          task.assigneeId ?? null,
          task.assigneeName,
          task.updatedAt,
        ],
      );

      if ((result.rowCount ?? 0) === 0) {
        throw new TaskError("Operational task was not found.", "TASK_NOT_FOUND", 404);
      }

      return task;
    },

    async deleteTask(id) {
      const result = await pool.query(`DELETE FROM admin_tasks WHERE id = $1`, [id]);
      return (result.rowCount ?? 0) > 0;
    },
  };
}

export function getPostgresTaskRepository(): TaskRepository {
  if (!globalThis.__okkhorPostgresTaskRepository) {
    globalThis.__okkhorPostgresTaskRepository = createPostgresTaskRepository(getSharedPostgresPool());
  }

  return globalThis.__okkhorPostgresTaskRepository;
}
