#!/usr/bin/env node
// Lists every `public` table with an exact row count, flagging the empty ones — to target QA seeding
// and to confirm QA data density after a seed run.
//
//   doppler run --project okkhor --config stg -- npm run qa:counts
import { connect } from "./_db.mjs";

const { client } = await connect();

const { rows } = await client.query(`
  SELECT relname AS table
  FROM pg_stat_user_tables
  WHERE schemaname = 'public'
  ORDER BY relname ASC`);

const empty = [];
const nonempty = [];

for (const r of rows) {
  const { rows: counted } = await client.query(`SELECT count(*)::int AS n FROM "${r.table}"`);
  (counted[0].n === 0 ? empty : nonempty).push([r.table, counted[0].n]);
}

console.log(`EMPTY (${empty.length}):`);
for (const [table] of empty) {
  console.log("  - " + table);
}

console.log(`\nNON-EMPTY (${nonempty.length}):`);
for (const [table, n] of nonempty) {
  console.log(`  ${table}: ${n}`);
}

await client.end();
