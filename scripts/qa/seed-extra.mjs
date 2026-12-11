#!/usr/bin/env node
// Idempotent QA seeder for the flow-relevant tables the demo/admin seeders leave empty: media,
// community reports/saves, curriculum, feedback, payouts, the operational calendar, QoE telemetry,
// the scholar waitlist, and video productions.
//
// Every statement uses ON CONFLICT DO NOTHING, so re-runs are no-ops for the fixed-id rows (the
// time-bucketed `qoe_rollup_*` rows use wall-clock `bucket_start`, so a re-run adds fresh buckets).
//
//   doppler run --project okkhor --config stg -- npm run qa:seed:extra
import { connect } from "./_db.mjs";

const ADMIN = "a35baa1a-16a5-44cb-a526-4a81dd2de9ea";
const MIRIAM = "11111111-1111-4111-8111-111111110101";
const ELENA = "11111111-1111-4111-8111-111111110102";
const ARNAB = "11111111-1111-4111-8111-111111110103";
const NADIA = "11111111-1111-4111-8111-111111110104";
const AHSAN = "3fda0aa1-0381-4fa2-91f7-5abec96378d7";

const thread = (n) => `55555555-5555-4555-8555-5555555501${n}`;
const reply = (n) => `55555555-5555-4555-8555-5555555511${n}`;

const EP_FREE = "aee72a9e-3b36-46c1-9792-2b23eb3d2343";
const EP_GATED = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60719";

const BATCH_ALPHA = "qa-batch-2026-alpha";
const BATCH_BETA = "qa-batch-2026-beta";

const { client } = await connect();

const results = [];

async function seed(label, sql, params = []) {
  try {
    const { rowCount } = await client.query(sql, params);
    results.push([label, rowCount]);
    console.log(`  ${label}: +${rowCount}`);
  } catch (error) {
    results.push([label, `ERR ${error.message}`]);
    console.log(`  ${label}: ERR ${error.message}`);
  }
}

// media_batches (media_assets FK target)
await seed(
  "media_batches",
  `INSERT INTO media_batches (id, owner_id, label, status, created_at, updated_at, published_at)
   VALUES ($1, $2, 'QA Launch Assets (Alpha)', 'published', now() - interval '20 days', now() - interval '18 days', now() - interval '18 days'),
          ($3, $2, 'QA Draft Assets (Beta)', 'draft', now() - interval '3 days', now() - interval '2 days', NULL)
   ON CONFLICT DO NOTHING`,
  [BATCH_ALPHA, ADMIN, BATCH_BETA],
);

await seed(
  "media_assets",
  `INSERT INTO media_assets (id, batch_id, filename, content_type, size_bytes, object_key, kind, tags, status, created_at, uploaded_at)
   VALUES ('qa-asset-cover-1', $1, 'cover-deep-atlantic.png', 'image/png', 184320, 'media/qa/cover-deep-atlantic.png', 'image', $3::jsonb, 'ready', now() - interval '19 days', now() - interval '19 days'),
          ('qa-asset-master-1', $1, 'multispectral-vellum.mp4', 'video/mp4', 734003200, 'media/qa/multispectral-vellum.mp4', 'video', $4::jsonb, 'ready', now() - interval '19 days', now() - interval '19 days'),
          ('qa-asset-captions-1', $1, 'vellum-captions-bn.vtt', 'text/vtt', 20480, 'media/qa/vellum-captions-bn.vtt', 'caption', $5::jsonb, 'ready', now() - interval '18 days', now() - interval '18 days'),
          ('qa-asset-audio-1', $2, 'narration-take-3.wav', 'audio/wav', 52428800, 'media/qa/narration-take-3.wav', 'audio', $6::jsonb, 'pending', now() - interval '2 days', NULL)
   ON CONFLICT DO NOTHING`,
  [
    BATCH_ALPHA,
    BATCH_BETA,
    JSON.stringify(["cover", "qa"]),
    JSON.stringify(["master", "video", "qa"]),
    JSON.stringify(["captions", "bn"]),
    JSON.stringify(["narration", "audio"]),
  ],
);

await seed(
  "media_transcode_jobs",
  `INSERT INTO media_transcode_jobs (id, asset_id, source_key, output_prefix, status, attempts, error, created_at, updated_at, started_at, completed_at)
   VALUES ('qa-job-1', 'qa-asset-master-1', 'media/qa/multispectral-vellum.mp4', 'media/qa/multispectral-vellum/', 'completed', 1, NULL, now() - interval '19 days', now() - interval '18 days', now() - interval '19 days', now() - interval '18 days'),
          ('qa-job-2', 'qa-asset-audio-1', 'media/qa/narration-take-3.wav', 'media/qa/narration-take-3/', 'queued', 0, NULL, now() - interval '2 days', now() - interval '2 days', NULL, NULL)
   ON CONFLICT DO NOTHING`,
);

await seed(
  "community_reports",
  `INSERT INTO community_reports (id, reporter_id, target_type, target_id, reason, detail, status, created_at, resolved_by, resolved_at, resolution_note)
   VALUES ('qa-report-1', $1, 'thread', $3, 'spam', 'Repeated promotional links in the opening post.', 'open', now() - interval '2 days', NULL, NULL, NULL),
          ('qa-report-2', $2, 'reply', $4, 'harassment', 'Ad hominem against another participant.', 'open', now() - interval '1 day', NULL, NULL, NULL),
          ('qa-report-3', $5, 'thread', $6, 'misinformation', 'Claims a retracted result as settled.', 'resolved', now() - interval '9 days', $5, now() - interval '8 days', 'Author added the retraction notice.')
   ON CONFLICT DO NOTHING`,
  [NADIA, AHSAN, thread("02"), reply("05"), ADMIN, thread("01")],
);

await seed(
  "community_thread_saves",
  `INSERT INTO community_thread_saves (thread_id, user_id, saved_at)
   VALUES ($1, $2, now() - interval '5 days'),
          ($3, $2, now() - interval '4 days'),
          ($4, $5, now() - interval '3 days'),
          ($6, $7, now() - interval '1 day')
   ON CONFLICT DO NOTHING`,
  [thread("05"), NADIA, thread("03"), thread("01"), ADMIN, thread("02"), AHSAN],
);

await seed(
  "curriculum_units",
  `INSERT INTO curriculum_units (id, title, class_level, subject, summary, status, created_by, created_at, updated_at)
   VALUES ('qa-unit-1', 'Ocean Circulation & Paleoclimate', 'HSC', 'Geography', 'A reading unit pairing the deep-circulation episode with primary literature.', 'published', $1, now() - interval '15 days', now() - interval '12 days'),
          ('qa-unit-2', 'Multispectral Imaging for Manuscripts', 'Undergraduate', 'Heritage Science', 'Hands-on unit on recovering faded text from vellum.', 'in_review', $1, now() - interval '6 days', now() - interval '5 days'),
          ('qa-unit-3', 'Bangla Computational Linguistics', 'Undergraduate', 'Bangla Studies', 'Corpus methods for 11th-century Bangla sources.', 'draft', $1, now() - interval '2 days', now() - interval '2 days')
   ON CONFLICT DO NOTHING`,
  [ADMIN],
);

await seed(
  "feedback_submissions",
  `INSERT INTO feedback_submissions (id, author_id, category, message, contact_email, created_at)
   VALUES ('qa-feedback-1', $1, 'accessibility', 'Screen-reader labels on the player timeline would help.', 'nadia.rahman@demo.okkhor.io', now() - interval '4 days'),
          ('qa-feedback-2', $2, 'content', 'Please add Bangla subtitles to the free episodes.', 'ahsanhab919@gmail.com', now() - interval '2 days'),
          ('qa-feedback-3', $3, 'billing', 'Does bKash confirmation sometimes need manual reconcile?', 'miriam.gault@demo.okkhor.io', now() - interval '1 day')
   ON CONFLICT DO NOTHING`,
  [NADIA, AHSAN, MIRIAM],
);

await seed(
  "payout_requests",
  `INSERT INTO payout_requests (id, scholar_id, amount, method, account_reference, status, note, requested_at, decided_by, decided_at, updated_at)
   VALUES ('qa-payout-1', $1, 18500, 'bkash', '01712345678', 'pending', 'Q4 revenue share, first tranche.', now() - interval '3 days', NULL, NULL, now() - interval '3 days'),
          ('qa-payout-2', $2, 9200, 'bank', 'City Bank ****4417', 'approved', 'Approved after verification.', now() - interval '12 days', $4, now() - interval '10 days', now() - interval '10 days'),
          ('qa-payout-3', $3, 5000, 'nagad', '01987654321', 'rejected', 'Payout method did not match a verified account.', now() - interval '8 days', $4, now() - interval '6 days', now() - interval '6 days')
   ON CONFLICT DO NOTHING`,
  [MIRIAM, ELENA, ARNAB, ADMIN],
);

await seed(
  "operational_calendar_events",
  `INSERT INTO operational_calendar_events (id, name, window_start, window_end, timezone, region, recurrence, recurrence_rule, confidence, expected_impact, critical_paths, expires_at, owner, notes)
   VALUES ('qa-ops-1', 'National ISP Peering Maintenance', now() + interval '5 days', now() + interval '5 days' + interval '4 hours', 'Asia/Dhaka', 'Bangladesh', 'none', NULL, 'high', 'Elevated startup latency on HLS for BD viewers', ARRAY['playback','cdn']::text[], NULL, 'network-ops', 'ISPs scheduled a joint window; expect partial packet loss.'),
          ('qa-ops-2', 'Scholar Revenue Settlement Cycle', now() + interval '2 days', now() + interval '2 days' + interval '2 hours', 'Asia/Dhaka', 'Global', 'monthly', 'FREQ=MONTHLY;BYMONTHDAY=1', 'medium', 'Spike in payout decisions in the admin queue', ARRAY['billing','payouts']::text[], NULL, 'finance', 'Settle outstanding scholar balances.'),
          ('qa-ops-3', 'Ramadan Reading Programme Launch', now() + interval '30 days', now() + interval '60 days', 'Asia/Dhaka', 'Bangladesh', 'annual', 'FREQ=YEARLY', 'low', 'Traffic uplift; curriculum push', ARRAY['catalog','community']::text[], now() + interval '90 days', 'content', 'Coordinate featured curriculum units and community threads.')
   ON CONFLICT DO NOTHING`,
);

await seed(
  "operational_calendar_actions",
  `INSERT INTO operational_calendar_actions (id, event_id, kind, confirmed_by, note, created_at)
   VALUES ('qa-ops-act-1', 'qa-ops-1', 'acknowledged', $1, 'Network team confirmed the window.', now() - interval '1 day'),
          ('qa-ops-act-2', 'qa-ops-2', 'scheduled', $1, 'Finance batched the settlement run.', now() - interval '6 hours')
   ON CONFLICT DO NOTHING`,
  [ADMIN],
);

await seed(
  "qoe_sessions",
  `INSERT INTO qoe_sessions (id, user_id, episode_id, lane, expected_lane, lane_mismatch, startup_ms, played_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, rendition_height, rendition_switches, failures, completed, occurred_at)
   VALUES ('qa-qoe-1', $1, $6, 'hls', 'hls', false, 820, 1420.5, 184320000, 0, 0, 720, 3, 0, true, now() - interval '6 hours'),
          ('qa-qoe-2', $2, $6, 'hls', 'hls', false, 2450, 610.0, 73400320, 2, 3.4, 480, 5, 0, false, now() - interval '5 hours'),
          ('qa-qoe-3', $3, $7, 'stream', 'stream', false, 1180, 300.0, 52428800, 0, 0, 360, 0, 0, true, now() - interval '3 hours'),
          ('qa-qoe-4', $4, $7, 'stream', 'hls', true, 3900, 95.0, 12582912, 4, 9.1, 240, 6, 1, false, now() - interval '2 hours'),
          ('qa-qoe-5', $5, $6, 'hls', 'hls', false, 760, 1800.0, 220200960, 0, 0, 720, 2, 0, true, now() - interval '1 hour')
   ON CONFLICT DO NOTHING`,
  [MIRIAM, ELENA, ARNAB, NADIA, AHSAN, EP_GATED, EP_FREE],
);

await seed(
  "qoe_rollup_minute",
  `INSERT INTO qoe_rollup_minute (bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, failures, completions, mismatches)
   VALUES (date_trunc('minute', now() - interval '1 hour'), 'hls', $1, 3, 2895.5, 386924800, 1, 1.2, 0, 1, 0),
          (date_trunc('minute', now() - interval '1 hour'), 'hls', $2, 1, 60.0, 12582912, 0, 0, 0, 0, 0),
          (date_trunc('minute', now() - interval '30 minutes'), 'stream', $2, 2, 395.0, 65011712, 4, 9.1, 1, 1, 1)
   ON CONFLICT DO NOTHING`,
  [EP_GATED, EP_FREE],
);

await seed(
  "qoe_rollup_hour",
  `INSERT INTO qoe_rollup_hour (bucket_start, lane, episode_id, sessions, delivered_seconds, delivered_bytes, rebuffer_count, rebuffer_seconds, failures, completions, mismatches)
   VALUES (date_trunc('hour', now()), 'hls', $1, 12, 16420.0, 2202009600, 5, 7.8, 0, 8, 0),
          (date_trunc('hour', now()), 'stream', $2, 4, 640.0, 104857600, 6, 12.4, 1, 2, 1),
          (date_trunc('hour', now() - interval '1 day'), 'hls', $1, 40, 52000.0, 7301444400, 14, 22.1, 2, 27, 0)
   ON CONFLICT DO NOTHING`,
  [EP_GATED, EP_FREE],
);

await seed(
  "scholar_waitlist",
  `INSERT INTO scholar_waitlist (email, joined_at)
   VALUES ('tanvir.hossain@example.com', now() - interval '10 days'),
          ('farhana.akter@example.com', now() - interval '6 days'),
          ('rezaul.karim@example.com', now() - interval '2 days')
   ON CONFLICT DO NOTHING`,
);

await seed(
  "video_productions",
  `INSERT INTO video_productions (id, title, language, format, status, created_by, created_at, updated_at)
   VALUES ('qa-prod-1', 'Reading the Vellum Under Multispectral Light', 'en', 'explainer', 'published', $1, now() - interval '20 days', now() - interval '18 days'),
          ('qa-prod-2', 'Deep Atlantic Circulation, Explained', 'bn', 'explainer', 'in_production', $1, now() - interval '5 days', now() - interval '4 days'),
          ('qa-prod-3', 'Bangla Corpus Methods (pilot)', 'bn', 'tutorial', 'draft', $1, now() - interval '2 days', now() - interval '2 days')
   ON CONFLICT DO NOTHING`,
  [ADMIN],
);

console.log("\nSummary:");
for (const [label, n] of results) {
  console.log(`  ${label}: ${n}`);
}

await client.end();
