import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type MigrationPgm = {
  createTable: (table: string, columns: Record<string, unknown>) => void;
  createIndex: (table: string, columns: string[], options?: { name?: string; unique?: boolean }) => void;
  dropIndex: (table: string | string[], columns: string[], options?: unknown) => void;
  dropTable: (table: string) => void;
};

const migration = requireFromHere("../../migrations/20261128230000_create_journal_club_sessions.cjs") as {
  up: (pgm: MigrationPgm) => void;
  down: (pgm: MigrationPgm) => void;
};

describe("journal-club sessions migration", () => {
  it("creates both tables and indexes on up, and reverses them on down", () => {
    const events: string[] = [];
    const pgm: MigrationPgm = {
      createTable: (table, columns) => {
        events.push(`table:${table}:${Object.keys(columns).join(",")}`);
      },
      createIndex: (table, columns, options) => {
        events.push(
          `index:${table}:${columns.join(",")}:${options?.name ?? ""}:${options?.unique ? "unique" : "plain"}`,
        );
      },
      dropIndex: (table, columns) => {
        events.push(`dropIndex:${Array.isArray(table) ? table.join(",") : table}:${columns.join(",")}`);
      },
      dropTable: (table) => {
        events.push(`dropTable:${table}`);
      },
    };

    migration.up(pgm);
    migration.down(pgm);

    expect(events).toEqual([
      "table:journal_club_sessions:id,host_id,research_item_id,title,description,scheduled_at,duration_minutes,location,status,created_at,updated_at,cancelled_at",
      "table:session_rsvps:id,session_id,member_id,status,created_at,updated_at",
      "index:journal_club_sessions:scheduled_at,id:journal_club_sessions_scheduled_at_idx:plain",
      "index:session_rsvps:session_id,member_id:session_rsvps_session_member_uidx:unique",
      "index:session_rsvps:session_id,status:session_rsvps_session_status_idx:plain",
      "dropIndex:session_rsvps:session_id,status",
      "dropIndex:session_rsvps:session_id,member_id",
      "dropIndex:journal_club_sessions:scheduled_at,id",
      "dropTable:session_rsvps",
      "dropTable:journal_club_sessions",
    ]);
  });
});
