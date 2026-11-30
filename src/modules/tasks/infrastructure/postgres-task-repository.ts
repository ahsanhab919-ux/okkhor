import type { Pool } from "pg";

import { getSharedPostgresPool } from "@/src/modules/platform/infrastructure/postgres-config";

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
  due_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

declare global {
  var __okkhorPostgresTaskRepository: TaskRepository | undefined;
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
    dueAt: row.due_at || undefined,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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
      await pool.query(
        `
          UPDATE admin_tasks
          SET status = $2, priority = $3, assignee_id = $4, assignee_name = $5, updated_at = $6
          WHERE id = $1
        `,
        [
          task.id,
          task.status,
          task.priority,
          task.assigneeId ?? null,
          task.assigneeName,
          task.updatedAt,
        ],
      );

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
