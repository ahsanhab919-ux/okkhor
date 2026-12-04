# Login E2E Validation & Timestamp-Regression Audit — 2026-12-04

## Scope

Comprehensive end-to-end validation of the Okkhor login flow via Chrome DevTools MCP, plus
remediation of a reproduced post-migration regression discovered during that validation.

- Environment: local dev (`next dev --turbopack`, `NODE_ENV=development`, Next.js 15.5.29)
- URL under test: `http://localhost:3000`
- Branch: `development`
- Account: `elena.rostova@demo.okkhor.io` (demo seed, roles `learner`+`scholar`, email verified)
- Harness: Chrome DevTools MCP, isolated browser context (`login-e2e-fresh`, clean cookie jar)

## 1. Login flow — PASS

Executed as a cold login in a fresh, cookie-less browser context so the step-up branch would be
exercised:

| # | Step | Result |
|---|------|--------|
| 1 | `GET /auth?next=%2Fhome` — sign-in page renders | 200 |
| 2 | Submit `elena.rostova@demo.okkhor.io` + password | `POST /api/auth/login` → **200** `step_up_required` |
| 3 | Unrecognised device → step-up screen | `GET /auth/step-up?next=%2Fhome` → 200 |
| 4 | 6-digit code delivered (dev `log` channel) and submitted | `POST /api/auth/login/step-up` → **200** |
| 5 | Post-login redirect to `next` | `GET /home` → **200**, renders the Research Desk |
| 6 | Session recognised on subsequent requests | `GET /api/auth/session` → **200** `{user, sessionId}` |

Authentication chain observed on the wire (no unexpected failures):

```
GET  /api/auth/session        [401]   (pre-auth: expected)
POST /api/auth/refresh        [401]   (pre-auth: expected)
POST /api/auth/login          [200]   step_up_required
GET  /auth/step-up?...        [200]
POST /api/auth/login/step-up  [200]   session minted
GET  /home?_rsc=...           [200]
```

- Session token creation: confirmed (`/api/auth/session` returns a populated session).
- Browser storage: `document.cookie` is empty while authenticated and `localStorage`/`sessionStorage`
  are empty — the session cookie is **HttpOnly** (not JS-readable), which is the intended posture.
- Console: only the two expected pre-auth `401` resource loads. **No errors during or after login.**

## 2. Finding A — withheld step-up code path (RESOLVED, no config change)

The step-up code is delivered by the notification layer. Under `NOTIFICATION_CHANNEL_DRIVER=auto`
in dev with no email gateway configured, delivery intentionally resolves to the `log` channel, so the
code is written to the server log by design:

```
[notification:log] elena.rostova@demo.okkhor.io :: Your Okkhor sign-in code is 093784. ...
```

Conclusion: **not a defect.** Cloudflare and Resend were left untouched — the reported failures were
not reproducible, and dev is intentionally `log`. (stg/prd are wired to the Resend `email` channel
via `NOTIFICATION_EMAIL_WEBHOOK_URL`.)

## 3. Finding B — timestamp-normalization regression (FIXED)

### Symptom
`/home` crashed client-side into the Next error boundary:

```
TypeError: session.scheduledAt.slice is not a function
  in <ConsumerHomeScreen> (home-screen.tsx:227)
```

### Root cause
Migration `20261203180000_normalize_timestamp_columns.cjs` converted every timestamp column across
the schema to `timestamptz`. With `pg`, those columns now arrive in Node as JS `Date` objects, but the
repository row types still declared `string` and the mapper passed the raw value through. The UI then
called `.slice(0, 10)` on a `Date`. Only 4 of the 22 PostgreSQL repositories had been normalised.

### Fix
Applied the idiomatic `toIso` / `toIsoRequired` helper convention to **all 18** previously
un-normalised PostgreSQL repositories: row types widened to `Date | string` for now-`timestamptz`
columns and every affected mapper assignment routed through the helper.

```
function toIso(value: Date | string | null): string | undefined {
  if (value === null || value === undefined) return undefined;
  return value instanceof Date ? value.toISOString() : value;
}
function toIsoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}
```

Repositories updated (18):

- `sessions` (primary — the `/home` crash), `analytics`, `communications`, `curriculum`,
  `feedback`, `library`, `notifications`, `operational-calendar`, `payments`, `search`,
  `sessions`, `settings`, `tasks`, `verification`, `video`,
  `media` (batches + assets), `media` (transcode jobs), `identity` (auth users + sessions),
  `community`.

### Secondary finding — stale in-process singleton
The fix did not take effect until the dev server was restarted. Each repository instance is memoised
on `globalThis` (`globalThis.__okkhorPostgresXRepository`), which survives Turbopack server-side HMR,
so the running process kept using the pre-fix mapper closure. Restart clears it. This is expected
dev-only behaviour, noted here for future operators.

### Verification
- `npx tsc --noEmit` → **exit 0**
- `npm test` → **197 files / 1283 tests passed**, 7 skipped (postgres suite gated on `DATABASE_URL`)
- `/home` reload: Journal Club Sessions render real dates (`2026-12-06 · 3 going`, `2026-12-09 · 3 going`,
  `2026-12-13 · 3 going`, `2026-12-18 · 3 going`); no error boundary; **zero console errors** for the
  navigation.

## 4. Configuration changes

| System | Change | Rationale |
|--------|--------|-----------|
| Cloudflare (DNS / SSL / WAF / rate-limit / email routing) | **None** | No authentication or email traffic was blocked; no failure reproduced. |
| Resend (API key / domain / templates / webhooks) | **None** | Dev delivery intentionally uses the `log` channel; stg/prd remainder verified as wired. |
| Local dev DB | Migration `20261204130000` applied (earlier in session) | `auth_devices` was missing, causing step-up 500; since applied. |

Policy applied throughout: *debug and change config only when a failure is reproduced.*

## 5. Residual / follow-ups

- Postgres integration suite (`tests/postgres/*`) remains gated on `DATABASE_URL`; it was not run
  against the shared dev database because its `afterAll` truncates seeded tables. Run it against a
  disposable database when a `DATABASE_URL` is available.
- The 18 touched repositories are uncommitted on `development` and are the remaining artefact of
  this fix.

## 6. Outcome

Login E2E: **PASS**. `/home` regression: **fixed and verified in-browser**. Type-check and unit
tests: **green**. No Cloudflare or Resend changes required.
