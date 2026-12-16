import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

function migration(name: string): string {
  return readFileSync(join(MIGRATIONS, name), "utf8");
}

describe("episode_publishers archive migration", () => {
  const archive = migration("20261211135900_archive_episode_publishers.sql");
  const drop = migration("20261211140000_episode_self_publishing.sql");

  it("archives existing rows and drops the live table without CASCADE, before the applied drop", () => {
    expect(archive).toMatch(/INSERT INTO\s+"?public"?\."?episode_publishers_archive"?/i);
    expect(archive).toMatch(/FROM\s+"?public"?\."?episode_publishers"?/i);

    const dropStatements = archive
      .split("\n")
      .filter((line) => /^\s*DROP TABLE\b/i.test(line.trim()) && /episode_publishers\b/.test(line));

    expect(dropStatements.length).toBeGreaterThan(0);
    for (const statement of dropStatements) {
      expect(statement).not.toMatch(/CASCADE/i);
      expect(statement).toMatch(/episode_publishers(?!_archive)/);
    }

    // The archive file is ordered before the drop that QA has already applied, so a database
    // that has not run that drop copies rows first. The applied file itself is left unchanged.
    expect(drop).toMatch(/DROP TABLE IF EXISTS "public"."episode_publishers" CASCADE/);
  });

  it("documents a restore from the archive back into episode_publishers", () => {
    expect(archive).toMatch(/INSERT INTO\s+"?public"?\."?episode_publishers"(?!_archive)/i);
    expect(archive).toMatch(/episode_publishers_archive/);
  });
});
