import { createRequire } from "node:module";

const requireFromHere = createRequire(import.meta.url);

type Migration = {
  up: (pgm: { sql: (statement: string) => void }) => void;
  down: (pgm: { sql: (statement: string) => void }) => void;
};

const baseline = requireFromHere("../../migrations/20261130153259_phase_one_database_baseline.cjs") as Migration;
const complete = requireFromHere("../../migrations/20261130153300_complete_phase_one_database.cjs") as Migration;

function capture(migration: Migration, direction: "up" | "down") {
  const statements: string[] = [];
  migration[direction]({ sql: (statement) => statements.push(statement) });

  return statements.join("\n");
}

describe("phase-one database migrations", () => {
  it("baseline creates the episode lifecycle tables and enables row-level security", () => {
    const sql = capture(baseline, "up");

    for (const table of ["episodes", "memberships", "membership_payments", "watch_progress"]) {
      expect(sql).toContain(`CREATE TABLE public.${table}`);
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
    }

    // A published episode must carry a playable video and an approval.
    expect(sql).toContain("duration_seconds IS NOT NULL AND approved_by IS NOT NULL AND published_at IS NOT NULL");
  });

  it("baseline drops the episode lifecycle tables on down", () => {
    const sql = capture(baseline, "down");

    expect(sql).toContain("DROP TABLE public.episodes");
    expect(sql).toContain("DROP TABLE public.watch_progress");
  });

  it("complete migration adds the editorial columns, caption tracks, and publishers", () => {
    const sql = capture(complete, "up");

    expect(sql).toContain("CREATE TABLE public.episode_caption_tracks");
    expect(sql).toContain("CREATE TABLE public.episode_publishers");
    expect(sql).toContain("CREATE TABLE public.scholar_waitlist");
    expect(sql).toContain("ADD COLUMN discipline text");
    expect(sql).toContain("ADD COLUMN notes_en text");
    expect(sql).toContain("ADD COLUMN notes_bn text");
    expect(sql).toContain("ADD CONSTRAINT episodes_published_editorial_check");
    expect(sql).toContain("CREATE INDEX episodes_published_catalog_idx");
    expect(sql).toContain("ADD COLUMN paper_doi text");
    expect(sql).toContain("ADD CONSTRAINT content_items_paper_pdf_rights_check");
  });

  it("complete migration drops the phase-one additions on down", () => {
    const sql = capture(complete, "down");

    expect(sql).toContain("DROP TABLE public.scholar_waitlist, public.episode_publishers, public.episode_caption_tracks");
    expect(sql).toContain("public.episodes_published_catalog_idx");
    expect(sql).toContain("DROP CONSTRAINT episodes_published_editorial_check");
  });
});
