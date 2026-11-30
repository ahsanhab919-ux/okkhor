"use client";

import { useMemo, useState } from "react";

import type { AdminTask, TaskPriority, TaskStatus } from "@/src/modules/tasks/domain/task-types";

import { useScholarOsChrome } from "../scholar-os/scholar-os-chrome";

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: "bg-surface-container-high text-on-surface-variant",
  medium: "bg-primary/15 text-primary",
  high: "bg-tertiary/15 text-tertiary",
  urgent: "bg-error/15 text-error",
};

const STATUS_OPTIONS: readonly { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
];

/**
 * Ported `okhor-new` `TaskDelegationScreen`, backed by Okkhor's PostgreSQL `admin_tasks` module
 * and `/api/admin/tasks` REST API.
 */
export function AdminTasksConsoleScreen({
  initialTasks,
  assigneeOptions,
}: {
  initialTasks: AdminTask[];
  assigneeOptions: { id: string; displayName: string }[];
}) {
  const { showToast } = useScholarOsChrome();
  const [tasks, setTasks] = useState<AdminTask[]>(initialTasks);
  const [statusFilter, setStatusFilter] = useState<"ALL" | TaskStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [assigneeId, setAssigneeId] = useState("");
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "ALL" && task.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        task.title.toLowerCase().includes(q) ||
        task.assigneeName.toLowerCase().includes(q) ||
        task.category.toLowerCase().includes(q)
      );
    });
  }, [tasks, statusFilter, searchQuery]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (title.trim().length < 3) {
      showToast("Task title must be at least 3 characters.", "warning");
      return;
    }

    const chosenAssignee = assigneeOptions.find((a) => a.id === assigneeId);
    setCreating(true);

    try {
      const response = await fetch("/api/admin/tasks", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          priority,
          assigneeId: chosenAssignee?.id,
          assigneeName: chosenAssignee?.displayName ?? "Unassigned",
        }),
      });

      if (!response.ok) {
        showToast("Could not create operational task.", "warning");
        return;
      }

      const payload = (await response.json()) as { task?: AdminTask };
      if (payload.task) {
        setTasks((prev) => [payload.task!, ...prev]);
      }
      setTitle("");
      setDescription("");
      showToast("Operational task delegated.", "success");
    } catch {
      showToast("Network error while creating task.", "warning");
    } finally {
      setCreating(false);
    }
  }

  const [busyId, setBusyId] = useState<string | null>(null);

  async function handleStatusChange(task: AdminTask, status: TaskStatus) {
    if (busyId === task.id) {
      return;
    }

    setBusyId(task.id);
    try {
      const response = await fetch("/api/admin/tasks", {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: task.id, status }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        task?: AdminTask;
        error?: { message?: string };
      };

      if (!response.ok) {
        showToast(payload.error?.message || "Could not update task status.", "warning");
        return;
      }

      setTasks((prev) =>
        prev.map((row) => (row.id === task.id ? (payload.task ?? { ...row, status }) : row)),
      );
      showToast(`Task "${task.title}" moved to ${status}.`, "success");
    } catch {
      showToast("Network error while updating task.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(task: AdminTask) {
    if (busyId === task.id) {
      return;
    }

    setBusyId(task.id);
    try {
      const response = await fetch(`/api/admin/tasks?id=${encodeURIComponent(task.id)}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        showToast(payload.error?.message || "Could not delete task.", "warning");
        return;
      }

      setTasks((prev) => prev.filter((row) => row.id !== task.id));
      showToast(`Removed task "${task.title}".`, "info");
    } catch {
      showToast("Network error while deleting task.", "warning");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="mb-6">
        <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
          Editorial & Operations Workflow
        </span>
        <h1 className="font-headline text-2xl sm:text-3xl font-extrabold tracking-tight text-on-surface mt-0.5">
          Task Delegation
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Assign peer-review, regional readiness, and ingestion tasks across staff and verified
          scholars.
        </p>
      </div>

      {/* Create Task Form */}
      <form
        onSubmit={(event) => void handleCreate(event)}
        className="p-5 rounded-2xl bg-surface-container border border-outline-variant/20 mb-6 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="New operational task title…"
            className="md:col-span-5 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3.5 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
          <select
            value={assigneeId}
            onChange={(event) => setAssigneeId(event.target.value)}
            aria-label="Assignee"
            className="md:col-span-3 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
          >
            <option value="">Unassigned</option>
            {assigneeOptions.map((member) => (
              <option key={member.id} value={member.id}>
                {member.displayName}
              </option>
            ))}
          </select>
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value as TaskPriority)}
            aria-label="Task priority"
            className="md:col-span-2 bg-surface-container-low border border-outline-variant/25 rounded-xl px-3 py-2 text-xs font-semibold text-on-surface"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <button
            type="submit"
            disabled={creating}
            className="md:col-span-2 py-2 px-4 rounded-xl bg-gradient-to-br from-primary-container to-primary text-on-primary-container text-xs font-bold disabled:opacity-50"
          >
            {creating ? "Creating…" : "Delegate Task"}
          </button>
        </div>

        <input
          type="text"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Optional details or acceptance checklist…"
          className="w-full bg-surface-container-low border border-outline-variant/25 rounded-xl px-3.5 py-2 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />
      </form>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search tasks or assignees…"
          className="flex-1 bg-surface-container border border-outline-variant/25 rounded-xl px-4 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
        />
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "todo", "in_progress", "blocked", "done"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize ${
                statusFilter === status
                  ? "bg-primary text-on-primary-container"
                  : "bg-surface-container border border-outline-variant/20 text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {status === "ALL" ? `All (${tasks.length})` : status.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Task List */}
      <section className="space-y-3">
        {filtered.length === 0 ? (
          <div className="p-8 rounded-2xl bg-surface-container border border-outline-variant/20 text-center text-sm text-on-surface-variant">
            No operational tasks match this filter.
          </div>
        ) : (
          filtered.map((task) => (
            <article
              key={task.id}
              className="p-4 sm:p-5 rounded-2xl bg-surface-container border border-outline-variant/20 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-headline font-bold text-sm text-on-surface">
                    {task.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${PRIORITY_STYLES[task.priority]}`}
                  >
                    {task.priority}
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    Owner: <strong className="text-on-surface">{task.assigneeName}</strong>
                  </span>
                </div>
                {task.description && (
                  <p className="text-xs text-on-surface-variant mt-1">{task.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={task.status}
                  disabled={busyId === task.id}
                  aria-label={`Status for ${task.title}`}
                  onChange={(event) =>
                    void handleStatusChange(task, event.target.value as TaskStatus)
                  }
                  className="bg-surface-container-high border border-outline-variant/25 rounded-xl px-2.5 py-1.5 text-xs font-bold text-on-surface disabled:opacity-50"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyId === task.id}
                  onClick={() => void handleDelete(task)}
                  aria-label={`Delete ${task.title}`}
                  className="p-1.5 rounded-lg text-on-surface-variant hover:text-error hover:bg-error/10 disabled:opacity-50 transition-colors"
                >
                  <span className="material-symbols-outlined text-lg">delete</span>
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}
