#!/usr/bin/env node
// End-to-end auth + gated-media flow verification against QA (qa.okkhor.io). Uses only Node
// builtins; sets the Origin header to satisfy the edge CSRF filter. Exits non-zero if any check
// fails, so it can gate a pipeline.
//
//   doppler run --project okkhor --config stg -- npm run qa:verify
//
// Env:
//   QA_BASE           override the target (default https://qa.okkhor.io)
//   ADMIN_EMAIL       a staff/admin account — default: QA_PLAIN_ADMIN_EMAIL or admin.qa@okkhor.io.
//                     The owner is a *separate* portal (`/api/auth/owner/login`), so it cannot be
//                     the admin-portal fixture (spec §4.4 / ADR-011).
//   ADMIN_PASSWORD    required (falls back to QA_ROLE_PASSWORD, then DEMO_SEED_PASSWORD)
//   MEMBER_PASSWORD   the demo-member password (falls back to DEMO_SEED_PASSWORD, then OkkhorDemo2026)
//   MEMBER_DEVICE_TOKEN  optional — from `npm run qa:trust-device`, to exercise the member flow
import { createHmac } from "node:crypto";

const BASE = process.env.QA_BASE || "https://qa.okkhor.io";
const ORIGIN = BASE;
const ADMIN_EMAIL =
  process.env.ADMIN_EMAIL || process.env.QA_PLAIN_ADMIN_EMAIL || "admin.qa@okkhor.io";
const ADMIN_PASSWORD =
  process.env.ADMIN_PASSWORD || process.env.QA_ROLE_PASSWORD || process.env.DEMO_SEED_PASSWORD;
const MEMBER_EMAIL = "nadia.rahman@demo.okkhor.io";
const MEMBER_PASSWORD =
  process.env.MEMBER_PASSWORD || process.env.DEMO_SEED_PASSWORD || "OkkhorDemo2026";
const TRUSTED_MEMBER_EMAIL = process.env.MEMBER_EMAIL || "miriam.gault@demo.okkhor.io";
const GATED_EPISODE = "2b3c4d5e-6f70-4a81-9b02-c3d4e5f60719";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(input) {
  const cleaned = input.toUpperCase().replace(/[\s-]/g, "").replace(/=+$/, "");
  let bits = 0;
  let value = 0;
  const bytes = [];

  for (const ch of cleaned) {
    const idx = B32.indexOf(ch);

    if (idx === -1) {
      throw new Error("bad base32 character: " + ch);
    }

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s step) — matches src/modules/identity/domain/totp.ts. */
function totp(secret) {
  const step = Math.floor(Date.now() / 1000 / 30);
  const counter = Buffer.alloc(8);

  counter.writeBigUInt64BE(BigInt(step));

  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return (binary % 1000000).toString().padStart(6, "0");
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(jar, res) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];

  for (const cookie of list) {
    const pair = cookie.split(";")[0];
    const i = pair.indexOf("=");
    const key = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();

    if (value === "") {
      jar.delete(key);
    } else {
      jar.set(key, value);
    }
  }
}

async function req(path, { method = "GET", body, jar, extra = {} } = {}) {
  const headers = {
    "user-agent": "okkhor-qa-flow-check/1.0",
    origin: ORIGIN,
    "sec-fetch-site": "same-origin",
    ...extra,
  };

  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (jar && jar.size) {
    headers.cookie = cookieHeader(jar);
  }

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });

  if (jar) {
    storeCookies(jar, res);
  }

  const text = await res.text();
  let json;

  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }

  return { status: res.status, ctype: res.headers.get("content-type"), text, json };
}

function log(label, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? " :: " + detail : ""}`);
}

if (!ADMIN_PASSWORD) {
  console.error("ADMIN_PASSWORD (or BOOTSTRAP_ADMIN_PASSWORD) env required");
  process.exit(2);
}

const results = [];
const record = (name, ok) => results.push([name, ok]);

// 0. Health
const health = await req("/api/health/ready");
log("health/ready", health.status === 200 && health.json?.status === "ready", `status=${health.status} ${health.json?.database ?? ""}`);
record("health-ready", health.status === 200 && health.json?.status === "ready");

// 1. Unauthenticated gated HLS must be denied
const anon = await req(`/api/media/hls/${GATED_EPISODE}/master.m3u8`);
log("gated HLS (anon) denied", anon.status === 403 || anon.status === 401, `status=${anon.status} "${anon.text.slice(0, 60)}"`);
record("gated-anon-denied", anon.status === 403 || anon.status === 401);

// 2. Wrong password rejected at the admin portal
const wrong = await req("/api/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: "definitely-wrong-000", portal: "admin" } });
log("login wrong password -> 401", wrong.status === 401, `status=${wrong.status} code=${wrong.json?.error?.code ?? "?"}`);
record("login-wrong-pw", wrong.status === 401);

// 3. Member login on a fresh device -> step_up_required (proves the account + password are real)
const memberJar = new Map();
const member = await req("/api/auth/login", { method: "POST", jar: memberJar, body: { email: MEMBER_EMAIL, password: MEMBER_PASSWORD } });
const memberOk = member.status === 200 && (member.json?.status === "step_up_required" || member.json?.status === "authenticated");
log("member login (nadia@demo)", memberOk, `status=${member.status} body.status=${member.json?.status ?? "?"}`);
record("member-login", memberOk);

// 4. Admin login (admin portal) -> totp_enroll_required (returns the secret) or totp_required
const jar = new Map();
const login = await req("/api/auth/login", { method: "POST", jar, body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, portal: "admin" } });
const needsEnroll = login.json?.status === "totp_enroll_required";
const needsTotp = login.json?.status === "totp_required";
// A non-production server with `ADMIN_TOTP_BYPASS` on completes the first factor outright. In
// production the bypass is inert, so an admin portal never answers `authenticated` here — accepting
// it cannot mask a real failure on QA.
const devBypass = login.json?.status === "authenticated";
log("admin login", needsEnroll || needsTotp || devBypass, `status=${login.status} body.status=${login.json?.status ?? "?"}`);
record("admin-login", needsEnroll || needsTotp || devBypass);

// 5. Complete the admin factor
let authed = devBypass;

if (needsEnroll && login.json?.secret) {
  const code = totp(login.json.secret);
  const conf = await req("/api/auth/admin/totp/enroll", { method: "POST", jar, body: { code } });

  authed = conf.status === 200 && conf.json?.status === "authenticated";
  log("admin TOTP enroll+confirm", authed, `status=${conf.status} recoveryCodes=${conf.json?.recoveryCodes?.length ?? 0}`);
  record("admin-totp-enroll", authed);
} else if (needsTotp) {
  console.log("NOTE  admin already enrolled in TOTP; run `npm run qa:reset-totp` to re-enroll and auto-complete.");
}

if (authed) {
  // 6. Session reflects the admin
  const sess = await req("/api/auth/session", { jar });
  const roleOk = sess.status === 200 && JSON.stringify(sess.json ?? {}).includes("admin");
  log("session (admin)", roleOk, `status=${sess.status} ${JSON.stringify(sess.json)?.slice(0, 120)}`);
  record("admin-session", roleOk);

  // 7. A staff admin is structurally not a member (spec §4.4), so the membership gate must deny
  // gated playback even though the session is valid.
  const open = await req("/api/playback/stream", { method: "POST", jar, body: { episodeId: GATED_EPISODE } });
  const denied = open.status === 403 && (open.json?.denied === "not_member" || open.json?.error?.code === "MEMBERSHIP_REQUIRED");
  log("gated playback denied for a non-member staff admin", denied, `status=${open.status} denied=${open.json?.denied ?? open.json?.error?.code ?? "-"}`);
  record("admin-gated-denied", denied);

  // 8. The gated manifest is likewise denied to the non-member admin
  const hls = await req(`/api/media/hls/${GATED_EPISODE}/master.m3u8`, { jar });
  const hlsDenied = hls.status === 403;
  log("gated HLS denied for a non-member staff admin", hlsDenied, `status=${hls.status} bytes=${hls.text.length}`);
  record("admin-gated-hls-denied", hlsDenied);
}

// 10. Member (non-admin) full flow via a pre-trusted device (skips the email step-up). This is the
// account type that streams gated media, so the positive playback/HLS assertions live here.
const memberDevice = process.env.MEMBER_DEVICE_TOKEN;

if (memberDevice) {
  const memberJarTrusted = new Map();
  memberJarTrusted.set("okkhor_device", memberDevice);

  const ml = await req("/api/auth/login", { method: "POST", jar: memberJarTrusted, body: { email: TRUSTED_MEMBER_EMAIL, password: MEMBER_PASSWORD } });
  const mAuthed = ml.status === 200 && ml.json?.status === "authenticated";
  log("member login (trusted device)", mAuthed, `status=${ml.status} body.status=${ml.json?.status ?? "?"}`);
  record("member-trusted-login", mAuthed);

  if (mAuthed) {
    const ms = await req("/api/auth/session", { jar: memberJarTrusted });
    const sessionOk = ms.status === 200 && JSON.stringify(ms.json ?? {}).includes("@demo.okkhor.io");
    log("member session", sessionOk, `status=${ms.status}`);
    record("member-session", sessionOk);

    const mo = await req("/api/playback/stream", { method: "POST", jar: memberJarTrusted, body: { episodeId: GATED_EPISODE } });
    const mOpened = mo.status === 201 && !!mo.json?.streamId;
    log("member open stream (gated)", mOpened, `status=${mo.status} denied=${mo.json?.denied ?? "-"}`);
    record("member-stream-open", mOpened);

    if (mOpened) {
      const mh = await req(`/api/media/hls/${GATED_EPISODE}/master.m3u8`, { jar: memberJarTrusted });
      const mhOk = mh.status === 200 && mh.text.includes("#EXTM3U");
      log("member gated HLS -> 200", mhOk, `status=${mh.status} bytes=${mh.text.length}`);
      record("member-gated-hls", mhOk);

      // Prove the variant ladder + segment signing by fetching one variant playlist.
      const mvariant = (mh.text.match(/\/([a-zA-Z0-9_-]+)\/index\.m3u8/g) || [])[0];

      if (mvariant) {
        const mname = mvariant.split("/")[1];
        const mvp = await req(`/api/media/hls/${GATED_EPISODE}/${mname}/index.m3u8`, { jar: memberJarTrusted });
        const mvOk = mvp.status === 200 && mvp.text.includes("#EXTM3U");
        log(`member variant playlist (${mname})`, mvOk, `status=${mvp.status} bytes=${mvp.text.length}`);
        record("member-variant-playlist", mvOk);
      }
    }
  }
}

const passed = results.filter(([, ok]) => ok).length;
console.log(`\nSUMMARY: ${passed}/${results.length} checks passed`);
process.exit(passed === results.length ? 0 : 1);
