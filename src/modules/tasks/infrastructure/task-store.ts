import type { AdminTask, TaskRepository } from "../domain/task-types";

declare global {
  var __okkhorTaskStore: Map<string, AdminTask> | undefined;
}

function getStore(): Map<string, AdminTask> {
  if (!globalThis.__okkhorTaskStore) {
    globalThis.__okkhorTaskStore = new Map<string, AdminTask>();
  }

  return globalThis.__okkhorTaskStore;
}

export function getMemoryTaskRepository(): TaskRepository {
  return {
    async listTasks() {
      return Array.from(getStore().values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async getTaskById(id) {
      return getStore().get(id);
    },
    async createTask(task) {
      getStore().set(task.id, { ...task });
      return { ...task };
    },
    async updateTask(task) {
      getStore().set(task.id, { ...task });
      return { ...task };
    },
    async deleteTask(id) {
      return getStore().delete(id);
    },
  };
}

export function resetTaskStoreForTesting() {
  globalThis.__okkhorTaskStore = new Map<string, AdminTask>();
}
