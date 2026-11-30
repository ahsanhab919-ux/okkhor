exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable("admin_tasks", {
    id: { type: "text", primaryKey: true },
    title: { type: "text", notNull: true },
    description: { type: "text", notNull: true, default: "" },
    assignee_id: { type: "text" },
    assignee_name: { type: "text", notNull: true, default: "Unassigned" },
    priority: { type: "text", notNull: true, default: "medium" },
    status: { type: "text", notNull: true, default: "todo" },
    category: { type: "text", notNull: true, default: "operations" },
    due_at: { type: "text" },
    created_by: { type: "text", notNull: true },
    created_at: { type: "text", notNull: true },
    updated_at: { type: "text", notNull: true },
  });

  pgm.addConstraint("admin_tasks", "admin_tasks_priority_check", {
    check: "priority IN ('low', 'medium', 'high', 'urgent')",
  });
  pgm.addConstraint("admin_tasks", "admin_tasks_status_check", {
    check: "status IN ('todo', 'in_progress', 'blocked', 'done')",
  });
  pgm.createIndex("admin_tasks", ["status", "updated_at"], {
    name: "admin_tasks_status_updated_idx",
  });
  pgm.createIndex("admin_tasks", ["assignee_id"], {
    name: "admin_tasks_assignee_idx",
  });
};

exports.down = (pgm) => {
  pgm.dropTable("admin_tasks", { ifExists: true });
};
